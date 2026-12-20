// Private, same-transaction reads. No route or database role is granted here.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {activeReview,reviewItems,reviewSignature} from '../../public/order-review-policy.js';
import {signedAdminInput} from './bridge-intake.mjs';
import {amendmentSource} from './amendment-source.mjs';

const check=ok=>{if(!ok)throw Error('Signed amendment unavailable or stale');};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

// Rebuild from the verified original. This is for preparation and application
// only. A receipt retry deliberately does not rebuild a now-superseded V1.
export async function originalAssessment(tx,order){
  const {root_id:root,event_id:eventId,source_id:sourceId,source_version:sourceVersion}=order;
  const input=await signedAdminInput(tx,{root,eventId,sourceId,sourceVersion,orderVersion:1});
  const {rows:files}=await tx.query(`select id::text,octet_length(pdf) bytes,encode(sha256(pdf),'hex') sha256
    from sales_intake.rep_contract where id=$1
    union all select submission::text||':'||label,octet_length(content),encode(sha256(content),'hex')
    from sales_intake.support_review where submission=$1`,[sourceId]);
  check(same(input.snapshot,order.snapshot));
  const {rows:[timeline]}=await tx.query(`select wm_endpoint.amendment_history($1,$2) as history,
    wm_endpoint.amendment_grid_source($2) as grid,wm_endpoint.amendment_stc_source($2) as stc,
    wm_endpoint.amendment_strata($2,$3) as strata`,[root,eventId,sourceId]);
  return amendmentSource(input,{acceptedOn:order.original_date,files,...timeline});
}

// Save the final round, evidence references and exact changes. Do not persist
// the supplied record or duplicate its signed source files. Rebuild prompts
// from the current rubric and reject changes to their meaning on reopen.
function encode(proof,original){
  const r=activeReview(proof.record),a=proof.acceptance,f=proof.file;
  check(r.signature===reviewSignature(original)&&same(r.items,reviewItems(original)));
  const {id,at,by,version,rubricVersion,signature,answers,firstFindings,finalizedAt,finalizedBy,score,scoreBreakdown}=r;
  const edits=proof.record.changes.filter(c=>c.target==='review'&&c.status==='Pending');
  const review={id,at,by,version,rubricVersion,signature,answers,firstFindings,finalizedAt,finalizedBy,score,scoreBreakdown};
  return JSON.stringify({review,rubric:hash(JSON.stringify(r.items)),edits,
    sourceId:proof.sourceId,sourceVersion:proof.sourceVersion,originalDigest:proof.originalDigest,
    batchId:proof.batchId,eventId:proof.eventId,scopeId:proof.scopeId,confirmedBy:proof.confirmedBy,
    changeIds:proof.changeIds,file:{id:f.id,type:f.type,sha256:f.sha256,storedAt:f.storedAt},
    acceptance:{id:a.id,verified:a.verified,verifiedBy:a.verifiedBy,scopeId:a.scopeId,fileId:a.fileId,digest:a.digest,batchId:a.batchId,
      eventId:a.eventId,signedOn:a.signedOn,reviewId:a.reviewId,changeIds:a.changeIds,snapshot:a.snapshot,
      reference:a.reference,viewId:a.viewId}});
}

export async function retain(tx,proof,original){
  const packet=encode(proof,original),fingerprint=hash(packet);
  await tx.query(`insert into wm_endpoint.amendment_evidence
    (batch_id,scope_id,prior_event,actor,review_id,file_id,acceptance_id,assessment,fingerprint,view_id,file_sha)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict(batch_id) do nothing`,
    [proof.batchId,proof.scopeId,proof.eventId,proof.confirmedBy,activeReview(proof.record).id,
      proof.file.id,proof.acceptance.id,packet,fingerprint,proof.acceptance.viewId,proof.file.sha256]);
  return fingerprint;
}

export async function reopen(tx,target,who,original){
  const {rows}=await tx.query(`select assessment::text packet,pdf,fingerprint,file_sha,file_id,review_id,acceptance_id,view_id
    from wm_endpoint.amendment_evidence join wm_endpoint.amendment_document using(batch_id,file_id,file_sha)
    where batch_id=$1 and prior_event=$2 and scope_id=$3 and actor=$4
    for share`,[target.batchId,target.eventId,who.scope,who.actor]);
  const [row]=rows;
  check(rows.length===1&&hash(row.packet)===row.fingerprint&&hash(row.pdf)===row.file_sha);
  const {review,rubric,edits,...proof}=JSON.parse(row.packet);
  const items=reviewItems(original);
  check(review.signature===reviewSignature(original)&&hash(JSON.stringify(items))===rubric&&
    review.id===row.review_id&&proof.acceptance.id===row.acceptance_id&&proof.acceptance.viewId===row.view_id&&
    proof.file.id===row.file_id&&proof.file.sha256===row.file_sha);
  // Keep the original independent when the model appends a replacement.
  const baseline=structuredClone({fields:original.fields,contract:original.contracts.at(-1),
    documents:original.documents,grid:original.gridReview??null});
  proof.record={...original,changes:edits,documentReview:{rounds:[{...review,items,baseline}]}};
  proof.file.bytes=Buffer.from(row.pdf);
  return {proof,fingerprint:row.fingerprint};
}
