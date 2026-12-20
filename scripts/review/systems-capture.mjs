// Private workflow owner only. This module and the release writer stay out
// of the web image. Never accept the evidence or eligibility from a request.
import * as policy from '../../public/crossover-policy.js';
import * as admin from '../../public/admin-order-checklist.js';
import {captureStaffInput} from './staff-bridge-input.mjs';
import {keys,eligible,need,projectSystems,systemsAuthentication,uuid,verifySystemsSnapshot} from './staff-systems.mjs';
import {stockRegister,readOpeningBalance} from './stock-register.mjs';
import {bridgeWriter} from './bridge-evidence.mjs';

function display({input:{record:r}}){
  const s=r.saleSubmissions[0],o=policy.currentOrder(r),w=r.adminWork,c=r.crossover;
  const details={
    order:[s.client.Location,s.client['Site Type'],s.project['Roof Type'],s.project['Phase Type'],
      ...r.documents.filter(f=>/design|site legend|battery location/i.test(f.label)).map(f=>f.label)],
    products:o.products.map(p=>[p.group,p.fields.Name,p.fields.Capacity].filter(Boolean).join(' · ')),
    pricing:['Total Price','STC Value','Deposit','OFP Balance','Total Extras','Final OFP Balance']
      .filter(k=>Number.isFinite(o.price[k])).map(k=>k+' $'+o.price[k].toFixed(2)),
    grid:[s.grid['Grid Provider'],w.gridNumber,w.grid.gridApproved,w.grid.approvalType],
    stc:[w.stc.lockedElectrician,w.stc.reference],
    inventory:c.inventory?.lines.map(l=>l.sku+' × '+l.quantity)??[],
    documents:r.documents.map(f=>f.label),
    notes:[s.siteInstructions]
  };
  return keys.map(key=>{
    const values=details[key].filter(v=>typeof v==='string'&&v.trim());
    need(values.length<=100&&values.every(v=>v.length<=3000));
    return {key,eligible:eligible(r,key),values};
  });
}

// Call under the same root lock after a verified department save. A missing
// or changed packet prevents the protected server from making any decision.
export async function prepareSystemsReview(tx,root,eventId){
  const revision=await captureStaffInput(tx,root,eventId);
  const current=await projectSystems(tx,root,eventId,revision);
  const values=JSON.stringify(display(current));
  await tx.query(`insert into wm_endpoint.systems_packet(event_id,revision,source_digest,display)
    values($1,$2,wm_endpoint.systems_guard($1),$3::jsonb) on conflict do nothing`,[eventId,revision,values]);
  const {rows}=await tx.query(`select 1 from wm_endpoint.systems_packet
    where event_id=$1 and revision=$2 and source_digest=wm_endpoint.systems_guard($1) and display=$3::jsonb`,
    [eventId,revision,values]);
  need(rows.length===1);
  return revision;
}

// Private Accounts work only. A SKU assignment covers its own count. A
// reservation also requires the staff job grant. Never infer warehouse rights.
export function createReviewStock(deps){
  const {db}=deps,authenticate=systemsAuthentication(deps);
  async function authorize(tx,session,{task,sku,eventId}){
    need(task==='opening'||task==='reservation');
    const s=await authenticate(tx,session);
    const {rows}=await tx.query(`select d.id from wm_endpoint.stock_scope d
      join wm_access.session t on t.user_id=d.actor and t.id=$1 and t.provider_id=$2 and t.grant_version=$3
      where d.actor=$4 and d.task=$5 and d.sku is not distinct from $6 and d.event_id is not distinct from $7
        and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
        and not exists(select from wm_endpoint.stock_revocation v where v.scope_id=d.id)
        and (d.task='opening' or exists(select from wm_endpoint.signed_order w
          join wm_endpoint.record_grant j on j.root_id=w.root_id and j.actor=d.actor and j.kind='staff'
          where w.event_id=d.event_id for share of j))
      for update of d`,[session,s.providerSessionId,s.grantVersion,s.actor,task,sku,eventId]);
    need(rows.length===1&&uuid(rows[0].id));
    return {...s,task,designation:rows[0].id};
  }
  const save=stockRegister({db,authorize,onReserve:prepareSystemsReview});
  return Object.freeze({
    opening:(session,sku)=>readOpeningBalance({db,authorize},session,sku),
    save:(session,request)=>save(session,request)
  });
}

// Materialise the twelve verified sources before preparing a separate YES.
// Only the trusted owner can do this. It does not create a release.
export async function syncSystemsReview(tx,root,eventId,revision){
  const current=await projectSystems(tx,root,eventId,revision);
  need(policy.ready(current.input.record));
  const sync=bridgeWriter({admin,policy,loadCurrent:async()=>current.input,verifyEvent:current.verifyEvent});
  const stamp=await sync(tx,root);
  need(uuid(stamp));
  return stamp;
}

// Private transaction runner only. The persisted call is the work item. A
// trusted invocation pins one job and signed event, never a browser revision,
// supplied outcome or list of customers. A retry must revalidate the sources.
export async function syncSavedFinalCall(db,root,eventId){
  need(uuid(root)&&uuid(eventId));
  return db.transaction(async tx=>{
    const locked=await tx.query(`select w.source_id,w.source_version from wm_endpoint.root r
      join wm_endpoint.signed_order w on w.root_id=r.id and w.order_version=1
      where r.id=$1 and w.event_id=$2 and not exists(
        select from unnest(array[r.sale_id::text,r.client_id::text]) as ids(ident)
        where btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG-|CID-)?0*900(0[0-9]{3}|100[0-9])$)')
      for update of r`,[root,eventId]);
    need(locked.rows.length===1);
    await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
    const {source_id:sourceId,source_version:sourceVersion}=locked.rows[0];
    const key={root,eventId,sourceId,sourceVersion,orderVersion:1};
    const {rows}=await tx.query(`select i.revision,p.source_digest from wm_endpoint.staff_bridge_input i
      join wm_endpoint.staff_systems_event c using(event_id,revision)
      join lateral (
        select packet.source_digest from wm_endpoint.systems_packet packet
        join wm_endpoint.staff_bridge_input old using(event_id,revision)
        where packet.event_id=i.event_id and packet.revision<=i.revision
          and old.fingerprint=i.fingerprint and old.heads=i.heads
        order by packet.revision desc limit 1
      ) p on true
      where i.event_id=$1 and c.kind='call'
        and not exists(select from wm_endpoint.staff_bridge_input n where n.event_id=$1 and n.revision>i.revision)
        and not exists(select from wm_endpoint.readiness a where a.root_id=$2 and a.ready)
        and not exists(select from wm_endpoint.job_fact f where f.root_id=$2 and f.verified and f.kind in ('completion','signoff'))`,
      [eventId,root]);
    if(!rows.length)return false;
    const revision=Number(rows[0].revision);
    const current=async()=>need((await tx.query(
      'select 1 where wm_endpoint.systems_guard($1)=$2',[eventId,rows[0].source_digest])).rows.length===1);
    await current();
    const stamp=await syncSystemsReview(tx,root,eventId,revision);
    need(await verifySystemsSnapshot(tx,key,stamp)===revision);
    await current();
    return true;
  });
}
