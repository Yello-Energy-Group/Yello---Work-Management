// Called only inside the assigned manager's locked transaction.
import {createHash,randomUUID} from 'node:crypto';
import {activeReview} from '../../public/order-review-policy.js';
import {validSourceDate} from '../order-review-model.mjs';

const check=ok=>{if(!ok)throw Error('Replacement contract unavailable or stale');};
const hash=v=>createHash('sha256').update(v).digest('hex');
const exact=(v,keys)=>v&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));

export async function replacementDocument(tx,{target,who,order,record,session,operation,request,render}){
  const {batchId,eventId}=target;
  const changeIds=record.changes.map(c=>c.id);
  const binding=hash(JSON.stringify([session,who.provider,who.actor,who.scope,eventId,batchId,record.revision]));
  check(request.revision===record.revision);
  if(operation==='upload'){
    check(exact(request,['revision','pdf'])&&Buffer.isBuffer(request.pdf));
    const pdf=request.pdf;
    check(pdf.length>=100&&pdf.length<=8388608&&pdf.subarray(0,5).toString()==='%PDF-');
    const digest=hash(pdf);
    check(!record.documents.some(d=>d.sha256===digest));
    const first=await render(pdf,1);
    check(first?.page===1&&first.pages>=1&&first.pages<=500&&hash(pdf)===digest);
    const {rows}=await tx.query(`insert into wm_endpoint.amendment_document(batch_id,revision,file_id,pdf,file_sha)
      values($1,$2,$3,$4,$5) on conflict(batch_id) do nothing returning file_id`,
      [batchId,record.revision,randomUUID(),pdf,digest]);
    if(!rows.length){
      const saved=await tx.query('select file_sha from wm_endpoint.amendment_document where batch_id=$1',[batchId]);
      check(saved.rows[0]?.file_sha===digest);
    }
    return {status:'uploaded',revision:record.revision};
  }
  const {rows:[d]}=await tx.query(`select pdf,file_sha,file_id,stored_at from wm_endpoint.amendment_document
    where batch_id=$1 and revision=$2 for share`,[batchId,record.revision]);
  check(d&&hash(d.pdf)===d.file_sha);
  const file={id:d.file_id,type:'application/pdf',sha256:d.file_sha,bytes:Buffer.from(d.pdf),storedAt:new Date(d.stored_at).toISOString()};
  const snapshot=structuredClone(order.snapshot);
  const changes=record.changes.map(c=>{
    const field=c.path.field;
    check(field==='NMI'||field==='Site Type');
    snapshot[field==='NMI'?'nmi':'site']=c.value;
    return {field,from:c.old,to:c.value};
  });
  if(operation==='view'){
    check(exact(request,['revision','page'])&&Number.isInteger(request.page)&&request.page>=1&&request.page<=500);
    const {page,pages,image}=await render(file.bytes,request.page);
    check(page===request.page&&Number.isSafeInteger(pages)&&page<=pages&&pages<=500&&typeof image==='string'&&image.length>0);
    const viewId=randomUUID();
    await tx.query('insert into wm_endpoint.amendment_view(view_id,batch_id,session_digest,page) values($1,$2,$3,$4)',
      [viewId,batchId,binding,page]);
    return {page,pages,image,viewId,changes,revision:record.revision};
  }
  // The assigned manager explicitly verifies the acceptance reference and
  // the entire displayed batch. Rendering a page does not record acceptance.
  const {viewId,signedOn,reference}=request;
  check(operation==='prepare'&&exact(request,['revision','viewId','signedOn','reference','accepted','allChanges'])&&
    request.accepted===true&&request.allChanges===true&&typeof viewId==='string'&&
    typeof reference==='string'&&reference.trim()===reference&&reference.length>0&&reference.length<=200&&
    validSourceDate(signedOn)&&signedOn>=order.original_date);
  const {rows}=await tx.query(`select e.acceptance_id from wm_endpoint.amendment_view v
    left join wm_endpoint.amendment_evidence e using(batch_id)
    where v.view_id=$1 and v.batch_id=$2 and v.session_digest=$3
    and v.viewed_at between clock_timestamp()-interval '10 minutes' and clock_timestamp()`,[viewId,batchId,binding]);
  check(rows.length===1);
  return {file,originalDigest:order.contract_sha256,eventId,batchId,confirmedBy:who.actor,scopeId:who.scope,
    sourceId:order.source_id,sourceVersion:order.source_version,changeIds,acceptance:{
      id:rows[0].acceptance_id??randomUUID(),verified:true,verifiedBy:who.actor,scopeId:who.scope,
      viewId,reference,fileId:file.id,digest:file.sha256,batchId,eventId,signedOn,
      reviewId:activeReview(record).id,changeIds,snapshot}};
}
