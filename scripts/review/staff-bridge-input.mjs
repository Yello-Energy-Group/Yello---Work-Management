// Private source revisions. Call only after order authorisation in the same
// transaction. A capture never creates a Systems decision or a release.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {bridgeColumns,sourceStamp} from '../../public/crossover-policy.js';
import {openStaffEvidence,openReservedStaffEvidence} from './bridge-staff-events.mjs';

const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const need=v=>{if(!v)throw Error('Refresh crossover evidence');};

async function stockHistory(tx,root,eventId){
  // Lock before reading reservations, including the absence of one.
  await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
  const {rows:holds}=await tx.query(`select r.id,x.id as withdrawal from wm_endpoint.stock_reservation r
    left join wm_endpoint.stock_result x on x.hold_id=r.id and x.operation='withdraw'
    join wm_endpoint.signed_order w on w.event_id=r.event_id
    where w.root_id=$1 and r.event_id=$2 order by r.id`,[root,eventId]);
  return holds;
}

async function snapshot(tx,root,eventId){
  const holds=await stockHistory(tx,root,eventId);
  const active=holds.filter(h=>!h.withdrawal);
  need(active.length<=1);
  const open=active.length?openReservedStaffEvidence:openStaffEvidence;
  const evidence=await open(tx,root,eventId);
  const {input}=evidence,r=input.record;
  need((active[0]?.id??null)===(r.crossover.inventory?.reservationId??null));
  // Preserve a withdrawal even if the unallocated product list looks exactly
  // as it did before the reservation. Packing alone does not reset Systems.
  const {rows:[corrections]}=await tx.query('select count(*)::int as total from wm_endpoint.admin_correction_event where event_id=$1',[eventId]);
  const heads={...evidence.heads,corrections:corrections.total,adminRevision:input.revision,reservation:evidence.heads.reservation??null,
    stockHistory:digest(holds)};
  const [signed]=r.saleSubmissions;
  const files=input.documents.map(f=>[f.id,f.sha256]);
  // The public display stamp alone omits the submission detail, file bytes
  // and verification IDs. Bind those dependencies to their owning checks.
  const fileKeys=pattern=>r.documents.filter(f=>pattern.test(f.label)).map(f=>files.find(([id])=>id===f.id));
  const dependencies={
    order:[signed.client,signed.project,signed.inspectionChoices,fileKeys(/design|site legend|battery location/i)],
    products:input.snapshot.products,pricing:heads.price,grid:[heads.gridHead,fileKeys(/^Grid |Voltage Rise|Single Line/)],
    stc:[heads.stcHead,heads.instruction,fileKeys(/STC|BridgeSelect/)],inventory:heads.reservation,
    documents:files,notes:signed.siteInstructions
  };
  heads.checks=Object.fromEntries(bridgeColumns.slice(0,8).map(([k])=>[k,digest([
    eventId,input.sourceId,input.sourceVersion,heads.approval,heads.corrections,sourceStamp(r,k),dependencies[k]
  ])]));
  const fingerprint=digest([root,eventId,input.sourceId,input.sourceVersion,1,heads,files]);
  const {rows:[last]}=await tx.query(`select revision,fingerprint,heads from wm_endpoint.staff_bridge_input
    where event_id=$1 order by revision desc limit 1`,[eventId]);
  const {rows:[writer]}=await tx.query(`select revision from wm_endpoint.bridge_revision
    where event_id=$1 order by revision desc limit 1`,[eventId]);
  const previous=Number(last?.revision??0),published=Number(writer?.revision??0);
  need(Number.isSafeInteger(previous)&&Number.isSafeInteger(published));
  const current=last?.fingerprint===fingerprint&&same(last.heads,heads)&&previous>=published;
  return {evidence,heads,fingerprint,current,previous,published};
}

// Capture on the owning workflow's save. Competing changes serialize on the
// order. Never overwrite an earlier Admin, Accounts or bridge revision.
export async function captureStaffInput(tx,root,eventId){
  const {current,heads,fingerprint,previous,published}=await snapshot(tx,root,eventId);
  if(current)return previous;
  const revision=Math.max(previous,published,heads.adminRevision,heads.priceRevision??0)+1;
  need(Number.isSafeInteger(revision));
  await tx.query(`insert into wm_endpoint.staff_bridge_input(event_id,revision,fingerprint,heads)
    values($1,$2,$3,$4::jsonb)`,[eventId,revision,fingerprint,JSON.stringify(heads)]);
  // Even when proof has not yet been replaced, a prior YES must stop working.
  await tx.query(`update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp()
    where root_id=$1 and withdrawn_at is null`,[root]);
  return revision;
}

// On save the caller must supply the revision actually reviewed. The server
// recomputes the fingerprint and reloads every source. No browser evidence.
export async function reopenStaffInput(tx,root,eventId,expected){
  need(Number.isSafeInteger(expected)&&expected>0);
  const {current,previous,evidence,heads}=await snapshot(tx,root,eventId);
  need(current&&expected===previous);
  const {input,verifyEvent}=evidence;
  input.record.revision=input.revision=previous;
  const history=heads.stockHistory;
  return {input,heads,verifyEvent:async(active,id,event)=>active===tx&&id===eventId&&
    await verifyEvent(active,id,event)&&digest(await stockHistory(tx,root,eventId))===history};
}
