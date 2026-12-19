// Server-only draft. Never bind session proof, source state or timestamps from an HTTP body.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {signedAdminInput} from './bridge-intake.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
function requireValid(ok){if(!ok)throw Error('Admin action unavailable or stale');}
export function fingerprint(input,o,{currentSignedFile,adminOrderChecks}){
 const r=input.record;
 requireValid(input.eventId===o.event_id&&input.sourceId===o.source_id&&input.sourceVersion===o.source_version&&
   input.clientId===o.client_id&&same(input.snapshot,o.snapshot)&&r.fields['Sale ID']===o.sale_id&&
   r.contracts.at(-1)?.version===o.order_version&&r.saleSubmissions.at(-1)?.version===o.source_version&&
   r.revision===input.revision&&Number.isSafeInteger(input.revision)&&input.revision>=0&&!r.adminWork);
 const docs=r.documents.map(f=>{
   const refs=input.documents.filter(d=>d.id===f.id);
   requireValid((uuid(f.id)||(Object.hasOwn(o.supporting,f.label)&&f.id===o.source_id+':'+f.label))&&
     refs.length===1&&refs[0].eventId===o.event_id&&/^[a-f0-9]{64}$/.test(refs[0].sha256)&&
     f.orderVersion===o.order_version&&r.documents.filter(d=>d.id===f.id).length===1);
   return [f.id,f.label,refs[0].sha256,f.type];
 });
 const signed=currentSignedFile(r);
 requireValid(signed&&docs.some(([id,,sha])=>id===signed.id&&sha===o.contract_sha256));
 for(const [label,digest] of Object.entries(o.supporting)){
   const matches=docs.filter(d=>d[1]===label);
   requireValid(matches.length===1&&matches[0][2]===digest);
 }
 return hash([o.event_id,o.source_id,o.source_version,o.order_version,o.receipt_id,docs,adminOrderChecks(r)]);
}
export const command=(operation,revision,item,documentId,page)=>({
 board:'order',section:'Order review',revision,
 operation:['check','remove'].includes(operation)?'confirmOrderCheck':operation,
 confirmed:operation==='approve'?'yes':operation==='check',item,documentId,page
});

// Only trust the last saved disposition for each item of this intake event.
// The same six source stamps are recomputed independently by bridgeWriter.
export async function savedApprovalId(tx,input,order,admin){
 const {record:r}=input,w=r.adminWork;
 const digest=fingerprint({...input,record:{...r,adminWork:undefined}},order,admin);
 const {rows}=await tx.query('select * from wm_endpoint.admin_order_event where event_id=$1 order by revision',[order.event_id]);
 const first=rows[0],last=rows.at(-1);
 const match=(ev,value)=>value&&ev.actor===value.actor&&new Date(ev.happened_at).toISOString()===value.at;
 requireValid(first?.operation==='review'&&last.operation==='approve'&&last.revision<=input.revision&&
   match(first,w.review)&&match(last,w.approval)&&rows.every((e,i)=>e.evidence_digest===digest&&e.revision===i+1));
 const current=new Map();
 for(const ev of rows.slice(1,-1)){
   requireValid(ev.operation==='check'||ev.operation==='remove');
   if(ev.operation==='check')current.set(ev.item,ev);
   else requireValid(current.delete(ev.item));
 }
 requireValid(current.size===6);
 for(const [item,event] of current){
   const check=w.orderChecks[item];
   requireValid(match(event,check)&&check.documentId===event.document_id&&check.page===event.page);
 }
 return last.action_id;
}

// Called with the root locked. The signed projection has no correction history.
// Only the owning server workflow may establish clearance for this exact revision.
export async function requireCorrectionClearance(tx,verifyCorrections,root,eventId,o,revision){
 requireValid(typeof verifyCorrections==='function'&&uuid(root)&&uuid(eventId)&&uuid(o.source_id)&&
   Number.isSafeInteger(o.source_version)&&o.source_version>0&&o.order_version===1&&
   Number.isSafeInteger(revision)&&revision>0);
 const key={root,eventId,sourceId:o.source_id,sourceVersion:o.source_version,orderVersion:o.order_version,revision};
 const verdict=await verifyCorrections(tx,{...key});
 requireValid(verdict?.verified===true&&verdict.openCount===0&&
   Object.entries(key).every(([field,value])=>Object.hasOwn(verdict,field)&&verdict[field]===value));
}

export function adminStore({db,verifySession,verifyCorrections,updateAdmin,admin}){
 return async function run(session,scope,body=null){
   const {root,eventId}=scope;
   body=structuredClone(body);
   requireValid(uuid(root)&&uuid(eventId));
   return db.transaction(async tx=>{
     const identity=async()=>{
       const s=await verifySession(tx,session,{root,eventId});
       requireValid(s?.role==='management'&&s.nativeSessionId===session&&
         uuid(s.actor)&&uuid(s.providerSessionId)&&typeof session==='string'&&/^[a-f0-9]{64}$/.test(session)&&
         Number.isSafeInteger(s.until)&&s.until>Date.now());
       const {rows}=await tx.query(`select a.id,t.grant_version
         from wm_endpoint.admin_order_scope a
         join wm_endpoint.approved_intake i on i.event_id=a.event_id
         join wm_endpoint.member m on m.actor=a.actor and m.active and m.department='management'
         join wm_access.session t on t.user_id=m.actor and t.retired_at is null
         join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
         join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
         join auth.sessions h on h.user_id=u.id and h.id=t.provider_id
         where t.id=$1 and t.user_id=$2 and t.provider_id=$3 and i.root_id=$4 and a.event_id=$5
          and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
          and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
          and (h.not_after is null or h.not_after>clock_timestamp())
          and (u.banned_until is null or u.banned_until<=clock_timestamp())
          and not exists(select from wm_endpoint.admin_order_revocation v where v.scope_id=a.id)
          and not exists(select from wm_endpoint.job_fact j where j.root_id=i.root_id and j.kind='release' and j.verified)
         for share of a,m,t,g,u,h`,[session,s.actor,s.providerSessionId,root,eventId]);
       requireValid(rows.length===1&&s.until>Date.now());
       return {role:s.role,actor:s.actor,scopeId:rows[0].id,sessionDigest:hash([s.actor,session,s.providerSessionId,rows[0].grant_version])};
     };
     await tx.query('select id from wm_endpoint.root where id=$1 for update',[root]);
     const who=await identity();
     const {rows}=await tx.query(`select i.*,w.snapshot,d.contract_sha256,d.supporting
       from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
       join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=w.source_id
       where i.root_id=$1 and i.event_id=$2 and not exists(select from wm_endpoint.signed_order other
         where other.root_id=i.root_id and other.event_id<>i.event_id)`,[root,eventId]);
     requireValid(rows.length===1);
     const o=rows[0];
     const input=await signedAdminInput(tx,{root,eventId,sourceId:o.source_id,sourceVersion:o.source_version,orderVersion:o.order_version});
     const evidence=fingerprint(input,rows[0],admin);
     let r=input.record;
     const {rows:history}=await tx.query('select * from wm_endpoint.admin_order_event where event_id=$1 order by revision',[eventId]);
     for(const e of history){
       requireValid(e.evidence_digest===evidence&&e.revision===r.revision+1);
       r=updateAdmin(r,command(e.operation,r.revision,e.item,e.document_id,e.page),
          {actor:e.actor,role:'management'},new Date(e.happened_at).toISOString());
       r.events.at(-1).id=e.action_id;
     }
     if(body!==null){
       requireValid(body.board==='order'&&body.section==='Order review'&&
         ['confirmOrderCheck','review','approve'].includes(body.operation)&&
         Object.keys(body).every(k=>['board','section','operation','revision','item','confirmed','documentId','page'].includes(k)));
       const op=body.operation==='confirmOrderCheck'?(body.confirmed?'check':'remove'):body.operation;
       if(op==='approve')await requireCorrectionClearance(tx,verifyCorrections,root,eventId,o,r.revision);
       r=updateAdmin(r,body,who);
       const e=r.events.at(-1),item=['check','remove'].includes(op)?body.item:null;
       const proof=op==='check'?r.adminWork.orderChecks[item]:null;
       await tx.query(`insert into wm_endpoint.admin_order_event
         (event_id,revision,action_id,actor,happened_at,session_digest,evidence_digest,operation,item,document_id,page,scope_id)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
         [eventId,r.revision,e.id,e.person,e.at,who.sessionDigest,evidence,op,item,proof?.documentId??null,proof?.page??null,who.scopeId]);
     }
     if(r.adminWork?.approval)await requireCorrectionClearance(tx,verifyCorrections,root,eventId,o,r.revision);
     requireValid(same(who,await identity()));
     // Private projection for downstream workflow adapters only. Contains signed values.
     return {...input,revision:r.revision,record:r};
   });
 };
}
