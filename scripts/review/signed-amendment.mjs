// Internal candidate only. Never accept a review, file, scope or approval from
// an HTTP body as proof. No hosted route. Always verify the original session.
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {activeReview,reviewItems,reviewScore,reviewSignature} from '../../public/order-review-policy.js';
import {updateOrderReview,validSourceDate} from '../order-review-model.mjs';
import {renderDocument} from '../hosted-document.mjs';
import {originalAssessment,retain,reopen} from './amendment-evidence.mjs';
import {assessment} from './amendment-assessment.mjs';
import {replacementDocument} from './amendment-document.mjs';

const check=ok=>{if(!ok)throw Error('Signed amendment unavailable or stale');};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fields=new Map([['NMI','nmi'],['Site Type','site']]);
const providers=new Map([['431','endeavour'],['410','ausgrid'],['400','essential'],['420','essential']]);

// Only fields with an unambiguous review target and signed snapshot key.
// A mixed batch must wait for full mapping. Never apply a subset.
function replacement(order,proof,actor){
  const {record,acceptance:a,file,changeIds}=proof;
  const review=activeReview(record),score=reviewScore(review);
  check(uuid(review?.id)&&uuid(review.finalizedBy)&&review.version===1&&Number.isFinite(Date.parse(review.finalizedAt))&&
    review.signature===reviewSignature(record)&&same(review.items,reviewItems(record))&&
    same(review.baseline.contract,record.contracts.at(-1))&&same(review.baseline.fields,record.fields)&&
    same(review.baseline.documents,record.documents)&&review.score===score.score&&
    score.total===45&&score.covered===score.total&&!score.unclassified&&
    review.items.every(i=>[review.answers[i.id],review.firstFindings[i.id]].every(f=>
      uuid(f?.by)&&Date.parse(f.at)<=Date.parse(review.finalizedAt))));
  check(record.fields['Sale ID']===order.sale_id&&record.fields['Client ID']===order.client_id&&
    record.contracts.at(-1)?.version===1&&record.contractEvidence?.version===1&&
    record.contractEvidence.documentId===order.source_id&&proof.originalDigest===order.contract_sha256);
  const edits=record.changes.filter(c=>c.target==='review'&&c.status==='Pending');
  check(edits.length>0&&same(changeIds,edits.map(c=>c.id))&&new Set(changeIds).size===edits.length);
  check(uuid(file.id)&&file.type==='application/pdf'&&Buffer.isBuffer(file.bytes)&&Date.parse(file.storedAt)<=Date.now()&&
    file.bytes.length>=100&&file.bytes.length<=8388608&&file.bytes.subarray(0,5).toString()==='%PDF-'&&
    createHash('sha256').update(file.bytes).digest('hex')===file.sha256&&
    file.sha256!==order.contract_sha256&&!record.documents.some(d=>d.id===file.id));
  check(uuid(a.id)&&a.verified===true&&a.verifiedBy===actor&&a.scopeId===proof.scopeId&&
    a.fileId===file.id&&a.digest===file.sha256&&
    a.batchId===proof.batchId&&a.eventId===order.event_id&&validSourceDate(a.signedOn)&&
    validSourceDate(order.original_date)&&a.signedOn>=order.original_date&&
    a.reviewId===review.id&&same(a.changeIds,changeIds));
  const next=structuredClone(order.snapshot);
  const seen=new Set();
  for(const edit of edits){
    const field=edit.path?.field,key=fields.get(field);
    check(key&&!seen.has(key)&&uuid(edit.id)&&uuid(edit.requestedBy)&&edit.baseVersion===1&&edit.roundId===review.id&&
      edit.itemId==='field-'+field&&same(edit.path,review.items.find(i=>i.id===edit.itemId)?.target)&&
      edit.old===record.fields[field]&&edit.old===next[key]&&edit.old!==edit.value&&
      typeof edit.value==='string'&&edit.value.trim()===edit.value&&edit.value.length>0&&
      Date.parse(edit.requestedAt)>=Date.parse(review.finalizedAt)&&Date.parse(edit.requestedAt)<=Date.parse(file.storedAt));
    if(key==='site')check(['Residential','Commercial'].includes(edit.value));
    if(key==='nmi'){
      const provider=providers.get(edit.value.slice(0,3));
      check(/^\d{9,}$/.test(edit.value)&&provider&&provider===next.gridProvider?.trim().toLowerCase());
    }
    seen.add(key);next[key]=edit.value;
  }
  check(same(next,a.snapshot));
  // Replay the existing locked batch rules against a private copy. A new
  // version invalidates the prior review. No readiness is copied forward.
  const copy=structuredClone(record);
  copy.documents.push({id:file.id,label:'Signed Contract',type:file.type,bytes:file.bytes.length});
  updateOrderReview(copy,{action:'review-apply-change',revision:copy.revision,changeId:changeIds[0],
    documentId:file.id,acceptanceConfirmed:true,acceptanceReference:a.id,signedDate:a.signedOn},
    {role:'management',actor},()=>{});
  check(copy.contracts.at(-1).version===2&&same(copy.contracts.at(-1).approvalIds,changeIds)&&
    reviewSignature(copy)!==review.signature);
  return next;
}

export function amendmentWriter({db,verifySession,verifyFinding,render=renderDocument}={}){
  check([db?.transaction,verifySession,render].every(v=>typeof v==='function'));
  return async function run(session,{root,eventId,batchId},operation,expected=null){
    check(digest(session)&&[root,eventId,batchId].every(uuid));
    const hasInput=['assess','upload','view','prepare'].includes(operation);
    check(hasInput?expected&&Object.getPrototypeOf(expected)===Object.prototype:
      operation==='apply'?digest(expected):['open','progress'].includes(operation)&&expected===null);
    const request=hasInput?structuredClone(expected):null;
    if(operation==='upload'){
      check(Buffer.isBuffer(expected.pdf)&&expected.pdf.length<=8388608);
      request.pdf=Buffer.from(expected.pdf);
    }
    const command=operation==='assess'?request:null;
    const target=Object.freeze({root,eventId,batchId});
    return db.transaction(async tx=>{
      async function authority(){
        const s=await verifySession(tx,session,target);
        check(s?.nativeSessionId===session&&[s.actor,s.providerSessionId].every(uuid)&&s.role==='management'&&
          Number.isSafeInteger(s.until)&&s.until>Date.now());
        // The batch designation and the Admin assignment must both be live.
        // Recheck the original login without the Admin open RPC's V1-only gate.
        const {rows}=await tx.query(`select g.id from wm_endpoint.amendment_scope b
          join wm_endpoint.admin_order_scope g on g.id=b.scope_id and g.actor=b.actor and g.event_id=b.prior_event
          join wm_endpoint.signed_order w on w.event_id=g.event_id and w.root_id=$1 and w.order_version=1
          join wm_endpoint.member m on m.actor=g.actor and m.active and m.department='management'
          join wm_access.session t on t.user_id=m.actor and t.retired_at is null
          join wm_access.reviewer r on r.user_id=m.actor and r.active and r.role='management' and r.version=t.grant_version
          join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
          join auth.sessions h on h.id=t.provider_id and h.user_id=u.id
          where b.prior_event=$2 and b.batch_id=$3 and b.actor=$4 and t.id=$5 and t.provider_id=$6
            and current_setting('transaction_isolation')='read committed'
            and b.starts_at<=clock_timestamp() and b.ends_at>clock_timestamp()
            and not exists(select from wm_endpoint.amendment_revocation v where v.batch_id=b.batch_id)
            and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
            and (h.not_after is null or h.not_after>clock_timestamp())
            and (u.banned_until is null or u.banned_until<=clock_timestamp())
          for update of b,g for share of m,t,r,u,h`,[root,eventId,batchId,s.actor,session,s.providerSessionId]);
        check(rows.length===1&&uuid(rows[0].id));
        return {actor:s.actor,provider:s.providerSessionId,scope:rows[0].id};
      }
      await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
      const who=Object.freeze(await authority());
      const currentOrder=()=>tx.query(`select i.*,w.snapshot,d.contract_sha256,sub.accepted_on::text as original_date
        from wm_endpoint.first_direct_intake i join wm_endpoint.signed_order w using(event_id)
        join sales_intake.sale s on s.root_id=i.root_id and s.sale_id=i.sale_id and s.client_id=i.client_id
        join sales_intake.signed_submission sub on sub.id=i.source_id and sub.sale_id=i.sale_id and sub.revision=i.source_version
        join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=w.source_id
        join wm_endpoint.admin_correction_origin o on o.event_id=w.event_id and o.root_id=i.root_id
          and o.submission=i.source_id and o.contract_sha256=d.contract_sha256
        join wm_endpoint.admin_order_scope g on g.event_id=w.event_id and g.id=$3 and g.actor=$4
        where i.root_id=$1 and i.event_id=$2 and i.order_version=1 and i.approval_path='direct'
          and s.lead_id ~ '[^[:space:]]'
          and not exists(select from unnest(array[s.sale_id::text,s.client_id::text,s.lead_id::text]) ident
            where btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG|PL)-9000[0-9]{3}$)')
          and not exists(select from sales_intake.qa_monday_preflight p
            where p.lead_id=s.lead_id or p.client_id=s.client_id)
          and g.starts_at<=clock_timestamp() and g.ends_at>clock_timestamp()
          and not exists(select from wm_endpoint.admin_order_revocation x where x.scope_id=g.id)
          and not exists(select from wm_endpoint.job_fact f where f.root_id=i.root_id and f.verified
            and f.kind in ('booking','schedule','completion','signoff','release'))
        for update of g for share of s`,[root,eventId,who.scope,who.actor]);
      const {rows:orders}=await currentOrder();
      const [order]=orders;
      check(orders.length===1&&digest(order.contract_sha256));
      const stillCurrent=async()=>same(who,await authority())&&same(orders,(await currentOrder()).rows);
      const {rows:other}=await tx.query(`select w.event_id,w.order_version,w.source_id,m.batch_id,m.actor,m.scope_id,e.fingerprint
        from wm_endpoint.signed_order w left join wm_endpoint.amendment_receipt m
          on m.event_id=w.event_id and m.prior_event=$2
        left join wm_endpoint.amendment_evidence e on e.batch_id=m.batch_id
        where w.root_id=$1 and w.event_id<>$2`,[root,eventId]);
      if(other.length){
        const [saved]=other;
        check((operation==='open'||operation==='apply'&&saved.fingerprint===expected)&&
          other.length===1&&saved.source_id===order.source_id&&saved.order_version===2&&
          saved.batch_id===batchId&&saved.actor===who.actor&&saved.scope_id===who.scope&&await stillCurrent());
        return {eventId:saved.event_id,orderVersion:2};
      }
      const original=await originalAssessment(tx,order);
      const record=await assessment(tx,target,who,original,command,verifyFinding);
      const round=activeReview(record);
      if(operation==='assess'||operation==='progress'){
        check(await stillCurrent());
        return {revision:record.revision,answered:Object.keys(round?.answers??{}).length,
          finalized:Boolean(round?.finalizedAt),proposed:record.changes.length};
      }
      check(round?.finalizedAt&&record.changes.length);
      const validated=proof=>{
        check(proof?.eventId===eventId&&proof.batchId===batchId&&proof.confirmedBy===who.actor&&
          proof.sourceId===order.source_id&&proof.sourceVersion===order.source_version&&proof.scopeId===who.scope);
        return replacement(order,proof,who.actor);
      };
      if(['upload','view','prepare'].includes(operation)){
        const evidence=await replacementDocument(tx,{target,who,order,record,session,operation,request,render});
        if(operation!=='prepare'){
          check(await stillCurrent());
          return evidence;
        }
        const input={...evidence,record};
        validated(input);
        expected=await retain(tx,input,original);
      }
      const {proof,fingerprint}=await reopen(tx,target,who,original);
      check(operation==='open'||fingerprint===expected);
      const saved=activeReview(proof.record);
      check(same(proof.record.changes,record.changes)&&saved.id===round.id&&
        same(saved.answers,round.answers)&&same(saved.firstFindings,round.firstFindings)&&
        saved.finalizedAt===round.finalizedAt&&saved.finalizedBy===round.finalizedBy);
      const snapshot=validated(proof);
      // Revoking the exact batch withdraws authority to use its acceptance.
      check(uuid(proof.acceptance.viewId)&&typeof proof.acceptance.reference==='string'&&
        proof.acceptance.reference.trim().length>0);
      if(operation!=='apply'){
        check(await stillCurrent());
        return {orderVersion:1,status:'prepared',fingerprint};
      }
      const id=randomUUID();
      await tx.query('select wm_endpoint.ingest($1,$2,$3,$4,$5,$6,2,$7)',
        [root,order.sale_id,order.client_id,order.source_id,order.source_version,id,snapshot]);
      await tx.query(`insert into wm_endpoint.amendment_receipt
        (event_id,prior_event,scope_id,actor,review_id,batch_id,file_id,file_sha,acceptance_id,signed_on,change_ids)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id,eventId,who.scope,who.actor,activeReview(proof.record).id,batchId,proof.file.id,
          proof.file.sha256,proof.acceptance.id,proof.acceptance.signedOn,proof.changeIds]);
      const {rows:[result]}=await tx.query(`select not exists(select from wm_endpoint.bridge_evidence
         where root_id=$1 and withdrawn_at is null) and not exists(select from wm_endpoint.readiness
         where root_id=$1 and ready) as cleared`,[root]);
      check(result.cleared&&await stillCurrent());
      return {eventId:id,orderVersion:2};
    });
  };
}
