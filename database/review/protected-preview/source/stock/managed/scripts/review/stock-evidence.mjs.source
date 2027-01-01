// Private order-scoped reads only. The authorising service must supply the
// current Accounts allocation and warehouse packing records under lock.
// Never accept these values, a stock flag or a clock from a browser.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {readInventoryRequirements} from './staff-inventory.mjs';

const need=ok=>{if(!ok)throw Error('Current stock evidence unavailable');};
const text=v=>typeof v==='string'&&v.length>0&&v.trim()===v&&v.length<=256;
const uuid=v=>text(v)&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const time=v=>text(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const now=async tx=>Number((await tx.query('select floor(extract(epoch from clock_timestamp())*1000)::bigint as ms')).rows[0].ms);
function byIndex(lines,count){
  need(Array.isArray(lines)&&count>0&&lines.length===count);
  const sorted=[...lines].sort((a,b)=>a.index-b.index);
  need(sorted.every((line,i)=>line.index===i));
  return sorted;
}

// A submission demand is never a confirmation. The provider must verify the
// original actor's Accounts authority, current physical hold and controlled
// mapping separately. No inference from product names, capacity or cost.
export async function currentReservation(tx,key,readStock){
  need(typeof readStock==='function');
  const signed=await readInventoryRequirements(tx,key);
  const source=await readStock(tx,structuredClone(signed));
  need(same(source?.order,signed));
  const h=source.reservation,count=signed.lines.length;
  need(h?.status==='confirmed'&&text(h.id)&&text(h.reference)&&uuid(h.confirmedBy)&&time(h.confirmedAt));
  const mapping=byIndex(source.catalog,count),held=byIndex(h.lines,count);
  const allocations=new Set();
  const lines=held.map((l,index)=>{
    const p=mapping[index],s=signed.lines[index];
    need(text(p.sku)&&text(p.productId)&&l.sku===p.sku&&l.productId===p.productId&&
      text(l.allocationId)&&!allocations.has(l.allocationId)&&l.quantity===s.quantity);
    allocations.add(l.allocationId);
    return {index,productId:p.productId,sku:p.sku,allocationId:l.allocationId,quantity:s.quantity,matched:true};
  });
  const at=await now(tx);
  need(Date.parse(h.confirmedAt)<=at&&(h.expiresAt===null||(time(h.expiresAt)&&Date.parse(h.expiresAt)>at)));
  const stamp=digest([signed,h.id,h.reference,h.confirmedBy,h.confirmedAt,h.expiresAt,lines]);
  return {status:'Reserved',owner:h.confirmedBy,completedAt:h.confirmedAt,reference:h.reference,
    reservationId:h.id,expiresAt:h.expiresAt,stamp,lines};
}

// Called inside the corresponding protected release or dispatch transaction.
// Re-read the hold recorded in the independent Systems verification. Never
// replace it with a different hold just because the quantities match.
export async function requireStockForAction(tx,key,action,readStock,readPacking){
  const {root,eventId,sourceId,sourceVersion,orderVersion}=key;
  need(uuid(root)&&uuid(eventId)&&uuid(sourceId)&&Number.isSafeInteger(sourceVersion)&&sourceVersion>0&&orderVersion===1);
  const dispatch=action?.operation==='dispatch';
  need((dispatch||['prepare','submit'].includes(action?.operation))&&uuid(action.stamp)&&
    (dispatch?uuid(action.releaseId):action.releaseId===undefined));
  await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
  const {rows}=await tx.query(`select s.proof->>'reservation' as reservation,s.happened_at
    from wm_endpoint.signed_order w join wm_endpoint.bridge_evidence b
      using(root_id,source_version,order_version)
    join wm_endpoint.bridge_source s on s.event_id=w.event_id and s.kind='inventory'
      and s.id::text=b.verification_ids->>'inventory'
    where w.root_id=$1 and w.event_id=$2 and w.source_id=$3 and w.source_version=$4 and w.order_version=$5
      and b.stamp=$6 and b.withdrawn_at is null and b.open_findings=0
      and not exists(select from wm_endpoint.job_fact closed where closed.root_id=w.root_id
        and closed.verified and closed.kind in ('completion','signoff'))
      and ($7::uuid is null or exists(select from wm_endpoint.job_fact j join wm_endpoint.readiness r
        using(root_id,source_version,order_version)
        where j.id=$7 and j.root_id=w.root_id and j.source_version=w.source_version and j.order_version=w.order_version
          and r.ready and r.stamp=b.stamp and j.kind='release' and j.verified and j.readiness_stamp=b.stamp))
    for share of b`,[root,eventId,sourceId,sourceVersion,orderVersion,action.stamp,action.releaseId??null]);
  need(rows.length===1);
  const hold=await currentReservation(tx,key,readStock);
  const checkedAt=new Date(rows[0].happened_at).getTime();
  need(hold.stamp===rows[0].reservation&&Date.parse(hold.completedAt)<=checkedAt&&checkedAt<=await now(tx));
  if(!dispatch)return {reservation:hold.stamp};
  need(typeof readPacking==='function');
  const slip=await readPacking(tx,{root,eventId,sourceId,sourceVersion,orderVersion,releaseId:action.releaseId});
  need(slip?.status==='packed'&&slip.releaseId===action.releaseId&&slip.reservation===hold.stamp&&
    uuid(slip.packedBy)&&text(slip.slipId)&&time(slip.packedAt)&&Date.parse(slip.packedAt)>=Date.parse(hold.completedAt));
  const packed=byIndex(slip.lines,hold.lines.length);
  for(const l of hold.lines){
    const p=packed[l.index];
    need(p.allocationId===l.allocationId&&p.sku===l.sku&&p.productId===l.productId&&p.quantity===l.quantity);
  }
  // A packing lookup cannot keep an obsolete reservation alive.
  const refreshed=await currentReservation(tx,key,readStock);
  need(hold.stamp===refreshed.stamp);
  const at=await now(tx);
  need(Date.parse(slip.packedAt)<=at&&(hold.expiresAt===null||Date.parse(hold.expiresAt)>at));
  return {reservation:hold.stamp,slipId:slip.slipId};
}
