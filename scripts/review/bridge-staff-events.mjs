// Private, read-only input for one root-locked crossover sync. Call only after
// job authorisation. No Systems checks, call, release or authority of its own.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import * as checklist from '../../public/admin-order-checklist.js';
import {sourceStamp} from '../../public/crossover-policy.js';
import {signedAdminInput} from './bridge-intake.mjs';
import {staffHandoffSources} from './bridge-staff.mjs';
import {currentReservation} from './stock-evidence.mjs';
import {readWorkStock} from './stock-register.mjs';

// Separate entry for Systems after independent order authorisation. Re-read
// the same allocation before accepting any evidence from this snapshot.
export async function openReservedStaffEvidence(tx,root,eventId){
  const evidence=await openStaffEvidence(tx,root,eventId);
  const {input,heads,verifyEvent}=evidence;
  const key={root,eventId,sourceId:input.sourceId,sourceVersion:input.sourceVersion,orderVersion:1};
  const hold=await currentReservation(tx,key,readWorkStock);
  const stamp=hold.stamp;
  input.record.crossover.inventory=hold;
  return {input,heads:{...heads,reservation:stamp},async verifyEvent(active,id,event){
    if(!await verifyEvent(active,id,event))return false;
    return (await currentReservation(active,key,readWorkStock)).stamp===stamp;
  }};
}

const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const need=ok=>{if(!ok)throw Error('Current crossover evidence unavailable');};

export async function openStaffEvidence(tx,root,eventId){
  await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
  const {rows}=await tx.query(`select i.*,w.snapshot,d.contract_sha256,d.supporting,
      pg_current_xact_id_if_assigned()::text as locked_tx,
      (select count(*)::int from wm_endpoint.admin_correction_event where event_id=i.event_id) as corrections
    from wm_endpoint.first_direct_intake i join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
    where i.root_id=$1 and i.event_id=$2 and i.order_version=1 and i.approval_path='direct'
      and not wm_endpoint.amendment_blocked(i.root_id,null)`,[root,eventId]);
  need(rows.length===1&&rows[0].locked_tx);
  const order=rows[0];
  const {input,approval,gridHead,stcHead,price}=await staffHandoffSources(tx,order);
  const {record:r,sourceId,sourceVersion}=input;
  const w=r.adminWork,s=w.stc;
  const original=await signedAdminInput(tx,{root,eventId,sourceId,sourceVersion,orderVersion:1});
  const signed={...original.record,adminWork:w,revision:input.revision};
  const file=(docs,id)=>{
    const found=docs.filter(f=>f.id===id);
    need(found.length===1&&found[0].eventId===eventId&&/^[a-f0-9]{64}$/.test(found[0].sha256));
    return {id,sha256:found[0].sha256};
  };
  const files=original.record.documents.map(f=>({...file(original.documents,f.id),orderVersion:f.orderVersion}));
  const checks={};
  for(const item of checklist.adminOrderChecks(signed)){
    const c=checklist.savedOrderCheck(signed,item);
    need(c?.stamp&&c.actor&&c.at);
    checks[item.id]={...file(original.documents,c.documentId),actor:c.actor,at:c.at,page:c.page??null,stamp:digest(c.stamp)};
  }
  need(same(Object.keys(checks),['contract','client','grid','equipment','price','instructions']));
  // The event tables bind actor, order and designation by foreign key.
  // Retiring a permission later doesn't erase a valid historical action.
  const {rows:[history]}=await tx.query(`select
    (select count(*)::int from wm_endpoint.admin_order_event e
      join wm_endpoint.admin_order_scope d on d.id=e.scope_id
      where e.event_id=$1 and e.happened_at>=date_trunc('milliseconds',d.starts_at)
        and e.happened_at<d.ends_at and not exists(select from wm_endpoint.admin_order_revocation v
          where v.scope_id=d.id and v.revoked_at<=e.happened_at)) as admin,
    (select count(*)::int from wm_endpoint.staff_grid_event e
      join wm_endpoint.staff_grid_scope d on d.id=e.scope_id
      where e.event_id=$1 and e.approval=$2 and e.happened_at>=date_trunc('milliseconds',d.starts_at)
        and e.happened_at<d.ends_at and not exists(select from wm_endpoint.staff_grid_revocation v
          where v.scope_id=d.id and v.revoked_at<=e.happened_at)) as grid`,[eventId,approval]);
  need(history.admin===input.revision&&history.grid===6);
  const {rows:authority}=await tx.query(`select e.id from wm_endpoint.staff_stc_event e
    join wm_endpoint.staff_stc_scope d on d.id=e.scope_id and d.event_id=e.event_id
      and d.actor=e.actor and d.approval=e.approval
    where e.event_id=$1 and e.approval=$2 and e.grid_head=$3 and (e.id in ($4,$5) or e.id=(
        select correction_id from wm_endpoint.staff_stc_event where event_id=$1 and id=$4))
      and e.happened_at>=date_trunc('milliseconds',d.starts_at) and e.happened_at<d.ends_at
      and not exists(select from wm_endpoint.staff_stc_revocation v
        where v.scope_id=d.id and v.revoked_at<=e.happened_at) for share of d`,
    [eventId,approval,gridHead,stcHead,s.proof]);
  need(authority.length===(r.documents.some(d=>d.label==='BridgeSelect correction evidence')?3:2));
  const expected=new Map([
    ['admin',{kind:'admin',actor:w.approval.actor,at:w.approval.at,proof:{
      actionId:approval,review:w.review,checks,supporting:order.supporting,signedDigest:order.contract_sha256,files}}],
    ['electrician',{kind:'electrician',actor:s.lockedBy,at:s.lockedAt,proof:{
      proof:file(input.documents,s.proof),stamp:digest(sourceStamp(r,'stc'))}}]
  ]);
  if(price?.confirmation){
    const {by,at,stamp}=price.confirmation;
    expected.set('accounts',{kind:'accounts',actor:by,at,proof:{stamp:digest(stamp)}});
  }
  // Recheck the heads even if the owning workflow edits the same order in
  // this transaction. A reused connection must not revive an old snapshot.
  async function verifyEvent(active,id,event){
    if(active!==tx||id!==eventId||!expected.has(event?.kind)||!same(expected.get(event.kind),event))return false;
    const {rows:current}=await tx.query(`select 1 from wm_endpoint.staff_final_scope f
      where pg_current_xact_id_if_assigned()::text=$1 and f.event_id=$2
        and not exists(select from wm_endpoint.staff_final_revocation where scope_id=f.scope_id)
        and not wm_endpoint.amendment_blocked($3,null)
        and (select count(*) from wm_endpoint.admin_correction_event where event_id=$2)=$4
        and (select action_id from wm_endpoint.admin_order_event where event_id=$2 order by revision desc limit 1)=$5
        and (select id from wm_endpoint.staff_grid_event where event_id=$2 order by sequence_no desc limit 1)=$6
        and (select id from wm_endpoint.staff_stc_event where event_id=$2 order by sequence_no desc limit 1)=$7
        and (wm_endpoint.locked_instruction($2,$7)->>'id')=$8
        and (select id from wm_endpoint.accounts_event where event_id=$2 order by revision desc limit 1)
          is not distinct from $9::uuid`,
      [order.locked_tx,eventId,root,order.corrections,approval,gridHead,stcHead,s.instructionId,price?.id??null]);
    return current.length===1;
  }
  // Never share the comparison state with the editable projection. The caller
  // owns the combined revision and must obtain separate Systems evidence.
  return {
    input:structuredClone(input),
    heads:{approval,gridHead,stcHead,instruction:s.instructionId,price:price?.id??null,priceRevision:price?.revision??null},
    verifyEvent
  };
}
