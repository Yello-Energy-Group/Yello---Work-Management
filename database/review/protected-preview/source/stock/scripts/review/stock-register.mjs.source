// Internal register. Use only with a private transaction and a validated
// original-user session. No HTTP handler, inventory seed or implicit grants.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {readInventoryRequirements} from './staff-inventory.mjs';
import {currentReservation,requireStockForAction} from './stock-evidence.mjs';

const need=ok=>{if(!ok)throw Error('Stock unavailable or stale');};
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=256;
const uuid=v=>text(v)&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const exact=(v,keys)=>need(v&&same(Object.keys(v).sort(),keys.split(' ').sort()));
const one=({rows})=>{need(rows.length===1);return rows[0];};
const iso=value=>new Date(value).toISOString();

// All stock-changing calls lock the root first, then products in ID order.
// The availability query runs AFTER taking locks in READ COMMITTED. Packed
// allocations remain consumed. Only an explicit withdrawal frees units.
async function balances(tx,ids){
  const unique=[...new Set(ids)];
  need(unique.length>0&&unique.every(uuid));
  const {rows}=await tx.query(`select p.* from wm_endpoint.stock_product p
    join wm_endpoint.stock_action a on a.id=p.id and a.operation='opening'
    where p.id=any($1::uuid[]) order by p.id for update of p`,[unique]);
  need(rows.length===unique.length);
  const {rows:used}=await tx.query(`select l.product_id,sum(l.units)::int as used
    from wm_endpoint.stock_line l where l.product_id=any($1::uuid[])
    and not exists(select from wm_endpoint.stock_result r where r.hold_id=l.hold_id and r.operation='withdraw')
    group by l.product_id`,[unique]);
  const amounts=new Map(used.map(l=>[l.product_id,l.used]));
  return new Map(rows.map(p=>{
    const available=p.opening_units-(amounts.get(p.id)??0);
    need(Number.isSafeInteger(available)&&available>=0);
    return [p.id,{...p,available}];
  }));
}

async function active(tx,eventId){
  const {rows}=await tx.query(`select r.id,r.signed_digest,a.actor,a.happened_at,a.reference
    from wm_endpoint.stock_reservation r join wm_endpoint.stock_action a on r.id=a.id and a.operation='confirm'
    where r.event_id=$1 and not exists(select from wm_endpoint.stock_result x
      where x.hold_id=r.id and x.operation='withdraw') for share of r`,[eventId]);
  need(rows.length<=1);
  return rows[0];
}

function matches(p,s,line){
  need(p&&p.sku===line.sku&&p.model===s.name&&p.product_group===s.group&&p.capacity===s.capacity&&
    line.index===s.index&&line.quantity===s.quantity);
}

// Only use inside an already authorised, root-locked workflow.
export async function readWorkStock(tx,order){
  const h=await active(tx,order.eventId);
  need(h&&h.signed_digest===digest(order));
  const {rows:lines}=await tx.query(`select l.position as index,l.id as "allocationId",l.product_id as "productId",
      l.units as quantity,p.sku from wm_endpoint.stock_line l join wm_endpoint.stock_product p on p.id=l.product_id
      where l.hold_id=$1 order by l.position`,[h.id]);
  need(lines.length===order.lines.length);
  const products=await balances(tx,lines.map(l=>l.productId));
  const catalog=lines.map((l,i)=>{
    matches(products.get(l.productId),order.lines[i],l);
    return {index:i,productId:l.productId,sku:l.sku};
  });
  return {order,catalog,reservation:{id:h.id,status:'confirmed',confirmedBy:h.actor,
    confirmedAt:iso(h.happened_at),expiresAt:null,reference:h.reference,lines}};
}

// Packing cannot be carried across a new release, even for the same exact hold.
// Persist the server-verified release on every immutable line. Unbound old slips
// remain stock history but cannot be used to authorise a dispatch.
async function packingRelease(tx,key,expected,hold){
  need(uuid(expected.releaseId)&&uuid(expected.stamp));
  const release=one(await tx.query(`select j.id as "releaseId",r.stamp
    from wm_endpoint.job_fact j join wm_endpoint.readiness r using(root_id,source_version,order_version)
    join wm_endpoint.bridge_evidence b using(root_id,source_version,order_version,stamp)
    join wm_endpoint.bridge_confirmation c on c.release_id=j.id and c.stamp=r.stamp
    join wm_endpoint.bridge_source i on i.event_id=$4 and i.kind='inventory'
      and i.id::text=b.verification_ids->>'inventory'
    where j.root_id=$1 and j.source_version=$2 and j.order_version=$3
      and j.verified and j.kind='release' and j.readiness_stamp=r.stamp and r.ready
      and b.withdrawn_at is null and b.open_findings=0 and c.cancelled_at is null
      and j.source_kind='workflow' and j.audience='staff' and j.signer=c.actor::text
      and c.designation in ('systems','owner') and c.confirmed_at=j.recorded_at
      and c.confirmed_at<c.expires_at and c.confirmed_at<=clock_timestamp()
      and i.happened_at<=c.confirmed_at and i.happened_at>=$5 and i.proof->>'reservation'=$6
      and not exists(select from wm_endpoint.job_fact closed where closed.root_id=j.root_id
        and closed.verified and closed.kind in ('completion','signoff'))
    for share of j,r,b,c,i`,[key.root,key.sourceVersion,key.orderVersion,key.eventId,hold.completedAt,hold.stamp]));
  need(release.releaseId===expected.releaseId&&release.stamp===expected.stamp);
  return release;
}

async function readPacking(tx,key){
  const hold=await currentReservation(tx,key,readWorkStock);
  const p=one(await tx.query(`select x.packed,a.actor,a.happened_at,a.reference
    from wm_endpoint.stock_result x join wm_endpoint.stock_action a on a.id=x.id
    join wm_endpoint.stock_scope s on s.id=a.scope_id and s.actor=a.actor
      and s.task='packing' and s.event_id=$2
    where x.operation='pack' and a.operation='pack' and x.hold_id=$1`,[hold.reservationId,key.eventId]));
  need(Array.isArray(p.packed)&&p.packed.length===hold.lines.length&&p.packed.length>0);
  const {releaseId,stamp,reservation}=p.packed[0];
  need(releaseId===key.releaseId&&reservation===hold.stamp);
  await packingRelease(tx,key,{releaseId,stamp},hold);
  const lines=p.packed.map(({releaseId:id,stamp:proof,reservation:held,...line})=>{
    need(id===releaseId&&proof===stamp&&held===reservation);
    return line;
  });
  return {status:'packed',releaseId,reservation,slipId:p.reference,
    packedBy:p.actor,packedAt:iso(p.happened_at),lines};
}
export async function requireWorkDispatch(tx,key,{releaseId,stamp}){
  one(await tx.query('select id from wm_endpoint.root where id=$1 for update',[key.root]));
  return requireStockForAction(tx,key,{operation:'dispatch',releaseId,stamp},readWorkStock,readPacking);
}

// The trusted session adapter supplies these IDs independently of the request.
// A designation must explicitly cover this SKU or signed event and task.
async function identify(tx,session,authorize,task,sku,eventId){
  const s=await authorize(tx,session,{task,sku,eventId});
  need(typeof session==='string'&&/^[a-f0-9]{64}$/.test(session)&&s?.nativeSessionId===session&&
    uuid(s.actor)&&uuid(s.providerSessionId)&&uuid(s.designation)&&s.task===task&&
    Number.isSafeInteger(s.until)&&s.until>Date.now());
  const row=one(await tx.query(`select g.version from wm_access.session t
    join wm_endpoint.member m on m.actor=t.user_id and m.active and m.department='management'
    join wm_access.reviewer g on g.user_id=t.user_id and g.version=t.grant_version and g.active and g.role='management'
    join auth.sessions h on h.id=t.provider_id and h.user_id=t.user_id
    join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
    join wm_endpoint.stock_scope d on d.actor=t.user_id and d.id=$4 and d.task=$5
      and d.sku is not distinct from $6 and d.event_id is not distinct from $7
    where t.id=$1 and t.user_id=$2 and t.provider_id=$3 and t.retired_at is null
      and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
      and (u.banned_until is null or u.banned_until<=clock_timestamp()) and (h.not_after is null or h.not_after>clock_timestamp())
      and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
      and not exists(select from wm_endpoint.stock_revocation v where v.scope_id=d.id)
    for share of t,m,g,h,u for update of d`,[session,s.actor,s.providerSessionId,s.designation,task,sku,eventId]));
  need(s.until>Date.now());
  return {actor:s.actor,scope:s.designation,sessionDigest:digest([session,s.providerSessionId,s.actor,row.version])};
}

async function confirm(tx,order,id,lines){
  need(!await active(tx,order.eventId)&&Array.isArray(lines)&&lines.length===order.lines.length);
  const products=await balances(tx,lines.map(l=>l.productId));
  for(const [i,l] of lines.entries()){
    exact(l,'index productId sku quantity');
    const p=products.get(l.productId);
    matches(p,order.lines[i],l);
    p.available-=l.quantity;
    need(p.available>=0);
  }
  await tx.query('insert into wm_endpoint.stock_reservation(id,event_id,signed_digest) values($1,$2,$3)',
    [id,order.eventId,digest(order)]);
  for(const l of lines)await tx.query('insert into wm_endpoint.stock_line(hold_id,position,product_id,units) values($1,$2,$3,$4)',
    [id,l.index,l.productId,l.quantity]);
}

async function finish(tx,key,request){
  const {id,operation,holdId,lines}=request;
  const h=await currentReservation(tx,key,readWorkStock);
  need(h.reservationId===holdId);
  const packing=operation==='pack';
  let packed=null;
  if(packing){
    need(same(lines,h.lines.map(({matched,...l})=>l)));
    const release=await packingRelease(tx,key,request,h);
    packed=JSON.stringify(lines.map(line=>({...line,...release,reservation:h.stamp})));
  }
  await tx.query('insert into wm_endpoint.stock_result(id,hold_id,operation,packed) values($1,$2,$3,$4::jsonb)',
    [id,holdId,operation,packed]);
  if(!packing)await tx.query(`update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp()
    where root_id=$1 and source_version=$2 and order_version=$3 and withdrawn_at is null`,
    [key.root,key.sourceVersion,key.orderVersion]);
}

// One Accounts designation covers one SKU. Return no other stock or job data.
export async function readOpeningBalance({db,authorize},session,sku){
  need(text(sku)&&typeof authorize==='function');
  return db.transaction(async tx=>{
    const identity=()=>identify(tx,session,authorize,'opening',sku,null);
    const who=await identity();
    const {rows}=await tx.query('select id from wm_endpoint.stock_product where sku=$1',[sku]);
    let result=null;
    if(rows.length){
      const id=rows[0].id;
      const p=(await balances(tx,[id])).get(id);
      result={productId:id,sku,model:p.model,group:p.product_group,capacity:p.capacity,
        openingUnits:p.opening_units,availableUnits:p.available};
    }
    need(same(who,await identity()));
    return result;
  });
}

export function stockRegister({db,authorize,onReserve}){
  need(typeof db?.transaction==='function'&&typeof authorize==='function');
  return async function save(session,input){
    const request=structuredClone(input);
    const {id,operation,reference,key}=request;
    const opening=operation==='opening';
    need(uuid(id)&&text(reference)&&request.verified===true&&['opening','confirm','withdraw','pack'].includes(operation));
    exact(request,'id operation reference verified '+(opening?'sku model group capacity units':
      operation==='confirm'?'key contractDigest lines':operation==='pack'?'key holdId lines releaseId stamp':'key holdId'));
    if(opening)need(text(request.sku)&&text(request.model)&&text(request.group)&&
      (request.capacity===null||text(request.capacity))&&Number.isSafeInteger(request.units)&&request.units>=0);
    else{
      exact(key,'root eventId sourceId sourceVersion orderVersion');
      need(uuid(key.root)&&uuid(key.eventId)&&uuid(key.sourceId)&&Number.isSafeInteger(key.sourceVersion)&&key.sourceVersion>0&&key.orderVersion===1);
    }
    const task=opening?'opening':operation==='pack'?'packing':'reservation';
    return db.transaction(async tx=>{
      need(one(await tx.query('show transaction_isolation')).transaction_isolation==='read committed');
      if(key)one(await tx.query('select id from wm_endpoint.root where id=$1 for update',[key.root]));
      const identity=()=>identify(tx,session,authorize,task,request.sku??null,key?.eventId??null);
      const who=await identity();
      const hash=digest(request);
      const prior=(await tx.query('select * from wm_endpoint.stock_action where id=$1',[id])).rows[0];
      if(prior){
        // Historical receipt only. Re-read current state separately before use.
        need(prior.request_digest===hash&&prior.actor===who.actor&&prior.scope_id===who.scope);
      }else{
        let order;
        if(key){
          await tx.query('select wm_endpoint.require_non_qa_order($1)',[key.root]);
          one(await tx.query(`select i.event_id from wm_endpoint.first_direct_intake i
            where i.event_id=$1 and i.root_id=$2 and i.approval_path='direct'
              and not wm_endpoint.amendment_blocked(i.root_id,null)
              and not exists(select from wm_endpoint.job_fact f where f.root_id=i.root_id
                 and f.verified and f.kind in ('completion','signoff'))`,[key.eventId,key.root]));
          order=await readInventoryRequirements(tx,key);
        }
        await tx.query(`insert into wm_endpoint.stock_action(id,scope_id,actor,operation,reference,request_digest,session_digest)
          values($1,$2,$3,$4,$5,$6,$7)`,[id,who.scope,who.actor,operation,reference,hash,who.sessionDigest]);
        if(opening){
          await tx.query(`insert into wm_endpoint.stock_product(id,sku,model,product_group,capacity,opening_units)
            values($1,$2,$3,$4,$5,$6)`,[id,request.sku,request.model,request.group,request.capacity,request.units]);
        }else if(operation==='confirm'){
          need(request.contractDigest===order.contractDigest);
          await confirm(tx,order,id,request.lines);
          // A private crossover reservation prepares its review before commit.
          // Retries return their receipt without replaying source changes.
          if(onReserve!==undefined)await onReserve(tx,key.root,key.eventId);
        }else await finish(tx,key,request);
      }
      need(same(who,await identity()));
      return {receipt:id,operation};
    });
  };
}
