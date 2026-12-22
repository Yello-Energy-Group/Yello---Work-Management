// This runs inside the private transaction owner, never as a browser database client.
import {createHmac} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {accountsStock} from './accounts.mjs';
import {systemsAuthentication} from '../../scripts/review/staff-systems.mjs';
import {openStaffEvidence} from '../../scripts/review/bridge-staff-events.mjs';
import {readInventoryRequirements} from '../../scripts/review/staff-inventory.mjs';
const need=v=>{if(!v)throw Error('Unavailable')};
const exact=(v,fields)=>need(v&&typeof v==='object'&&!Array.isArray(v)&&same(Object.keys(v).sort(),fields.split(' ').sort()));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const one=({rows})=>{need(rows.length===1);return rows[0]};

export function createPrivateStock(deps){
 const {key,db}=deps;
 need(Buffer.isBuffer(key)&&key.length===32&&typeof db?.transaction==='function');
 const authenticate=deps.authenticate??systemsAuthentication(deps);
 return async function execute(native,root,sv,raw){
  const action=structuredClone(raw);
  need(typeof native==='string'&&/^[a-f0-9]{64}$/.test(native)&&uuid(root)&&Number.isSafeInteger(sv)&&sv>0&&sv<=2147483647);
  const fields={requirements:'operation',balance:'operation index sku',opening:'operation index sku binding model group capacity units reference verified id',confirm:'operation binding skus reference verified id'};
  need(Object.hasOwn(fields,action.operation));exact(action,fields[action.operation]);
  const op=action.operation,count=op==='balance'||op==='opening';
  if(count)need(Number.isSafeInteger(action.index)&&action.index>=0&&typeof action.sku==='string'&&
    action.sku.trim()===action.sku&&action.sku.length>=1&&action.sku.length<=128);
  return db.transaction(async tx=>{
   const scope=async()=>{
    const s=await authenticate(tx,native);
     const row=one(await tx.query(`select i.event_id as event,i.source_id as source,d.id,d.task,
      floor(extract(epoch from d.ends_at)*1000)::bigint as until
     from wm_endpoint.first_direct_intake i
     join wm_endpoint.root r on r.id=i.root_id
     join wm_endpoint.record_grant g on g.root_id=r.id and g.actor=$3 and g.kind='staff'
     join wm_endpoint.member m on m.actor=g.actor and m.active and m.department='management'
     join wm_endpoint.stock_scope d on d.actor=g.actor and
       ((d.task=$4 and case when $4='opening' then d.sku=$5 and d.event_id is null else d.event_id=i.event_id and d.sku is null end)
       or ($6::boolean and d.task='opening' and not exists(
        select from wm_endpoint.stock_scope other where other.actor=g.actor and other.task='reservation'
        and other.event_id=i.event_id and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp()
        and not exists(select from wm_endpoint.stock_revocation revoked where revoked.scope_id=other.id))
       and d.id=(select tmp.id from wm_endpoint.stock_scope tmp where tmp.actor=g.actor and tmp.task='opening'
        and tmp.starts_at<=clock_timestamp() and tmp.ends_at>clock_timestamp()
        and not exists(select from wm_endpoint.stock_revocation revoked where revoked.scope_id=tmp.id)
        order by tmp.id limit 1)))
     where r.id=$1 and i.source_version=$2 and i.order_version=1 and i.approval_path='direct'
       and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
       and not exists(select from wm_endpoint.stock_revocation v where v.scope_id=d.id)
       and not exists(select from wm_endpoint.job_fact j where j.root_id=r.id and j.verified and j.kind in ('completion','release','signoff'))
       and not wm_endpoint.amendment_blocked(r.id,null)
     for update of r,d for share of m,g`,[root,sv,s.actor,count?'opening':'reservation',count?action.sku:null,op==='requirements']));
    const evidence=await openStaffEvidence(tx,root,row.event);
    need(evidence.input.record.crossover.accounts&&evidence.heads.price&&evidence.heads.stcHead&&evidence.heads.instruction);
    const order=await readInventoryRequirements(tx,{root,eventId:row.event,sourceId:row.source,sourceVersion:sv,orderVersion:1});
    need(order.lines.length>0);
    const until=Math.min(s.until,Number(row.until));
    need(Number.isSafeInteger(until)&&until>Date.now());
    const binding=createHmac('sha256',key).update(JSON.stringify(['accounts-stock-v1',native,s.actor,s.providerSessionId,s.grantVersion,
     row.id,until,order,evidence.heads,count?[action.index,action.sku]:null])).digest('base64url');
    return {order,until,binding,mayReserve:row.task==='reservation'};
   };
   const before=await scope(),{order,until,binding}=before;
   const stock=accountsStock({...deps,db:{transaction:fn=>fn(tx)}});
   if(op==='confirm'||op==='opening')need(action.binding===binding&&action.verified===true);
   let output;
   const evidence={id:action.id,reference:action.reference,verified:action.verified};
   if(count){
    const line=order.lines[action.index];need(line&&line.index===action.index);
    if(op==='opening')need(action.model===line.name&&action.group===line.group&&action.capacity===line.capacity);
    const v=await stock(native,op==='balance'?{operation:op,sku:action.sku}:
      {...evidence,operation:op,sku:action.sku,model:action.model,group:action.group,capacity:action.capacity,units:action.units});
    if(v.recorded)need(v.model===line.name&&v.group===line.group&&v.capacity===line.capacity);
    output={binding,recorded:v.recorded,sku:v.sku,index:action.index,...(v.recorded&&{units:v.openingUnits,available:v.availableUnits})};
   }else if(!before.mayReserve){
    need(op==='requirements');
    // No stock lookup for this path. A specific SKU assignment is checked on every count.
    output={binding,saleId:order.saleId,lines:order.lines,held:null,mayReserve:false};
   }else{
    const v=await stock(native,{operation:op,eventId:order.eventId,...(op==='confirm'&&{...evidence,digest:order.contractDigest,skus:action.skus})});
    output={binding,saleId:order.saleId,lines:v.lines,held:v.reservation?.skus??null,mayReserve:true};
   }
   need(same(before,await scope())&&until>Date.now());
   return {output,until,finance:false};
  });
 };
}
