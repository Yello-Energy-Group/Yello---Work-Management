// Server-only draft. Never bind session proof, source state or timestamps from an HTTP body.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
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
 confirmed:operation==='check',item,documentId,page
});
