// Private owner process only. No web credentials, warehouse authority or customer projection.
import {createReviewStock} from '../../scripts/review/systems-capture.mjs';
import {createReviewStock as scopedStock} from './stock-owner.mjs';
import {systemsAuthentication} from '../../scripts/review/staff-systems.mjs';
import {readInventoryRequirements} from '../../scripts/review/staff-inventory.mjs';
import {readWorkStock} from '../../scripts/review/stock-register.mjs';
import {isDeepStrictEqual as same} from 'node:util';
const need=value=>{if(!value)throw Error('Assigned stock unavailable')};
const exact=(value,names)=>need(value&&typeof value==='object'&&!Array.isArray(value)&&same(Object.keys(value).sort(),names.split(' ').sort()));
const text=(s,max)=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const one=({rows})=>{need(rows.length===1);return rows[0]};
export function accountsStock(deps){
 need(typeof deps?.db?.transaction==='function');
 const authenticate=deps.authenticate??systemsAuthentication(deps);
 return async function run(session,input){
  try{
   const a=structuredClone(input),op=a.operation;
   need(typeof session==='string'&&/^[a-f0-9]{64}$/.test(session));
   const fields={balance:'sku',opening:'sku model group capacity units id verified reference',requirements:'eventId',
     confirm:'eventId digest skus id verified reference'};
   need(Object.hasOwn(fields,op));exact(a,'operation '+fields[op]);
   if(['opening','confirm'].includes(op))need(uuid(a.id)&&a.verified===true&&text(a.reference,256));
   if(op==='balance'||op==='opening')need(text(a.sku,128));else need(uuid(a.eventId));
   if(op==='opening')need(text(a.model,256)&&text(a.group,128)&&(a.capacity===null||text(a.capacity,128))&&
    Number.isSafeInteger(a.units)&&a.units>=0&&a.units<=2147483647);
   if(op==='confirm')need(Array.isArray(a.skus)&&a.skus.length&&a.skus.every(s=>text(s,128)));
   return await deps.db.transaction(async tx=>{
    const api=(deps.authenticate?scopedStock:createReviewStock)({...deps,db:{transaction:fn=>fn(tx)}});
    if(op==='balance'||op==='opening'){
     const receipt=op==='opening'?await api.save(session,a):null;
     const row=await api.opening(session,a.sku);
     if(!row){need(!receipt);return {sku:a.sku,recorded:false}}
     const {sku,model,group,capacity,openingUnits,availableUnits}=row;
     if(receipt)need(receipt.receipt===row.productId&&openingUnits===a.units&&model===a.model&&group===a.group&&capacity===a.capacity);
     return {sku,recorded:true,model,group,capacity,openingUnits,availableUnits};
    }
    // Never use a client name, supplied job key or caller-selected role to resolve a release.
    const resolve=async()=>{
     const s=await authenticate(tx,session);
     const row=one(await tx.query(`select i.root_id as root,i.event_id as "eventId",i.source_id as "sourceId",
       i.source_version as "sourceVersion",i.order_version as "orderVersion",d.id as designation
       from wm_endpoint.first_direct_intake i
       join wm_endpoint.root r on r.id=i.root_id
       join wm_endpoint.record_grant j on j.root_id=i.root_id and j.kind='staff' and j.actor=$1
       join wm_endpoint.stock_scope d on d.event_id=i.event_id and d.task='reservation' and d.actor=j.actor
       join wm_access.session t on t.id=$3 and t.user_id=j.actor and t.provider_id=$4 and t.grant_version=$5
       join wm_endpoint.member m on m.actor=j.actor and m.active and m.department='management'
       where i.event_id=$2 and i.approval_path='direct' and i.order_version=1
         and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
         and not exists(select from wm_endpoint.stock_revocation v where v.scope_id=d.id)
         and not wm_endpoint.amendment_blocked(r.id,null)
         and not exists(select from wm_endpoint.job_fact f where f.root_id=r.id and f.verified and f.kind in ('completion','signoff'))
       for update of r,d for share of j,m,t`,[s.actor,a.eventId,session,s.providerSessionId,s.grantVersion]));
     need(s.until>Date.now());
     return {row,actor:s.actor,provider:s.providerSessionId,version:s.grantVersion};
    };
    const start=await resolve();
    const {designation,...key}=start.row;
    await tx.query('select wm_endpoint.require_non_qa_order($1)',[key.root]);
    const signed=await readInventoryRequirements(tx,key);
    need(signed.lines.length>0);
    const result={saleId:signed.saleId,sourceVersion:key.sourceVersion,orderVersion:key.orderVersion,
     digest:signed.contractDigest,lines:signed.lines.map(({index,name,group,capacity,quantity})=>({index,name,group,capacity,quantity}))};
    if(op==='confirm'){
     need(a.digest===signed.contractDigest&&a.skus.length===signed.lines.length);
     const lines=[];
     for(const [i,line] of signed.lines.entries()){
      const sku=a.skus[i];
      const {id}=one(await tx.query(`select id from wm_endpoint.stock_product
       where sku=$1 and model=$2 and product_group=$3 and capacity is not distinct from $4`,[sku,line.name,line.group,line.capacity]));
      lines.push({index:line.index,sku,productId:id,quantity:line.quantity});
     }
     const saved=await api.save(session,{id:a.id,operation:'confirm',verified:true,reference:a.reference,
       key,contractDigest:signed.contractDigest,lines});
     need(saved.receipt===a.id);
    }
    const active=(await tx.query(`select h.id from wm_endpoint.stock_reservation h where h.event_id=$1 and
      not exists(select from wm_endpoint.stock_result x where x.hold_id=h.id and x.operation='withdraw')`,[key.eventId])).rows;
    need(active.length<=1);
    if(active.length){
     const {reservation}=await readWorkStock(tx,signed);
     if(op==='confirm')need(active[0].id===a.id&&reservation.id===a.id);
     result.reservation={id:reservation.id,skus:reservation.lines.map(l=>l.sku)};
    }else{need(op==='requirements');result.reservation=null}
    need(same(start,await resolve()));
    return result;
   });
  }catch{throw Error('Assigned stock unavailable')}
 };
}
