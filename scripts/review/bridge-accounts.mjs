// Internal only. The caller holds the transaction through the owning workflow
// save and bridge sync. The independent Accounts designation has no default.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {signedAdminInput,verifySignedProjection} from './bridge-intake.mjs';
import {savedApprovalId} from './admin-order-store.mjs';
import {signedPrices,staffPricing} from './staff-accounts.mjs';
import {sourceStamp} from '../../public/crossover-policy.js';
export {signedPrices};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
function need(ok){if(!ok)throw Error('Accounts confirmation unavailable or stale');}

// The caller holds the root lock and has already replayed the signed approval.
// Always read the newest event, including a withdrawal, before checking authority.
export async function readStaffPrice(tx,input,approval){
 const {rows:[last]}=await tx.query(
   'select * from wm_endpoint.accounts_event where event_id=$1 order by revision desc limit 1',[input.eventId]);
 if(!last)return null;
 const revision=Number(last.revision);
 const stamp=sourceStamp(input.record,'pricing');
 need(Number.isSafeInteger(revision)&&revision>input.revision&&last.approval===approval&&
   last.pricing_digest===staffPricing(input)&&last.pricing_digest===digest(stamp));
 const {rows}=await tx.query(`select d.id from wm_endpoint.staff_accounts_scope d
   join wm_endpoint.accounts_event h on h.designation=d.id and h.event_id=d.event_id
     and h.actor=d.actor and h.approval=d.approval
   where h.id=$1 and h.at_time>=date_trunc('milliseconds',d.starts_at) and h.at_time<d.ends_at
     and not exists(select from wm_endpoint.staff_accounts_revocation r
       where r.scope_id=d.id and r.revoked_at<=h.at_time) for share of d`,[last.id]);
 need(rows.length===1&&['confirm','withdraw'].includes(last.operation));
 return {revision,id:last.id,confirmation:last.operation==='confirm'?
   {by:last.actor,at:new Date(last.at_time).toISOString(),stamp}:null};
}

export function accountsStore({admin,policy,authorize}){
 async function current(tx,root,input){
   const {record:r,eventId,revision}=input;
   need(uuid(eventId)&&uuid(root)&&r.revision===revision&&Number.isSafeInteger(revision));
   const {rows}=await tx.query(`select i.*,w.snapshot,d.contract_sha256,d.supporting
    from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=w.source_id
    where i.root_id=$1 and i.event_id=$2 and not exists(select from wm_endpoint.signed_order o
      where o.root_id=i.root_id and o.event_id<>i.event_id)`,[root,eventId]);
   need(rows.length===1);
   const o=rows[0];
   const base=await signedAdminInput(tx,{root,eventId,sourceId:o.source_id,sourceVersion:o.source_version,orderVersion:o.order_version});
   verifySignedProjection(input,base);
   need(input.sourceId===o.source_id&&input.sourceVersion===o.source_version&&input.clientId===o.client_id&&same(input.snapshot,o.snapshot));
   need(policy.bridgeApproval(r)&&r.contracts.at(-1).price);
   const approval=await savedApprovalId(tx,{...base,revision,record:{...base.record,revision,adminWork:r.adminWork}},o,admin);
   const stamp=policy.sourceStamp(r,'pricing');
   const [last]=(await tx.query('select * from wm_endpoint.accounts_event where event_id=$1 order by revision desc limit 1',[eventId])).rows;
   return {approval,stamp,last};
 }
 async function save(tx,session,root,input,request){
   const {eventId,revision,record:r}=input;
   const {operation,id,prior}=request;
   need(['confirm','withdraw'].includes(operation)&&uuid(id)&&(prior===null||uuid(prior))&&
     same(Object.keys(request).sort(),['id','operation','prior'])&&typeof authorize==='function');
   await tx.query('select id from wm_endpoint.root where id=$1 for update',[root]);
   async function identity(){
     const s=await authorize(tx,session,{root,eventId,operation});
     need(s?.accountsCheck===true&&s.eventId===eventId&&s.root===root&&uuid(s.actor)&&uuid(s.designation)&&
       uuid(s.providerSessionId)&&s.nativeSessionId===session&&typeof session==='string'&&/^[a-f0-9]{64}$/.test(session)&&
       Number.isSafeInteger(s.until)&&s.until>Date.now());
     const {rows}=await tx.query(`select g.version from wm_access.session t
       join wm_endpoint.member m on m.actor=t.user_id and m.active and m.department='management'
       join wm_access.reviewer g on g.user_id=t.user_id and g.version=t.grant_version and g.active and g.role='management'
       join auth.sessions h on h.id=t.provider_id and h.user_id=t.user_id
       join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
       where t.id=$1 and t.user_id=$2 and t.provider_id=$3 and t.retired_at is null
       and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
       and (u.banned_until is null or u.banned_until<=clock_timestamp()) and (h.not_after is null or h.not_after>clock_timestamp())
       for share of t,m,g,h,u`,[session,s.actor,s.providerSessionId]);
     need(rows.length===1&&s.until>Date.now());
     return [s.actor,s.designation,digest([session,s.providerSessionId,s.actor,rows[0].version])];
   }
   const who=await identity();
   const {approval,stamp,last}=await current(tx,root,input);
   if(operation==='confirm')signedPrices(input);
   need((last?.id??null)===prior&&revision>Number(last?.revision??0));
   need(operation==='withdraw'?last?.operation==='confirm':last?.operation!=='confirm'&&!policy.submitted(r));
   const {rows}=await tx.query(`insert into wm_endpoint.accounts_event
     (id,event_id,approval,revision,actor,designation,session_digest,pricing_digest,operation)
     values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning at_time`,
     [id,eventId,approval,revision,...who,operation==='withdraw'?last.pricing_digest:digest(stamp),operation]);
   await tx.query('update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp() where root_id=$1 and withdrawn_at is null',[root]);
   need(same(who,await identity()));
   return operation==='withdraw'?null:{by:who[0],at:new Date(rows[0].at_time).toISOString(),stamp};
 }
 async function verify(tx,root,input,ev){
   const {approval,stamp,last}=await current(tx,root,input);
   signedPrices(input);
   return ev.kind==='accounts'&&last?.operation==='confirm'&&last.approval===approval&&Number(last.revision)<=input.revision&&
     last.actor===ev.actor&&new Date(last.at_time).toISOString()===ev.at&&
     ev.proof.stamp===last.pricing_digest&&last.pricing_digest===digest(stamp);
 }
 return {save,verify};
}
