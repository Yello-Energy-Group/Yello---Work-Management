// Private Admin entry. A lock records the allocation for later Systems review.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {keys,filename,sha,uuid,inspectFiles} from './staff-grid.mjs';
import {inputDate,HOUR} from '../../public/grid-model.js';

function need(value){if(!value)throw Error('STC evidence unavailable');}
const text=(s,n)=>typeof s==='string'&&s.length>0&&s.trim()===s&&s.length<=n&&!/[\u0000-\u001f\u007f-\u009f]/.test(s);
const supplied=(s,n)=>text(s,n)&&!/^(?:not given|not supplied|not selected|not used|awaiting|unknown|n\/a|not applicable|unavailable|-|—)$/i.test(s);
const validPage=n=>Number.isSafeInteger(n)&&n>=1&&n<=500;
export function validStcEvidence(e,now=Date.now()){
  if(!keys(e,'completedAt,creator,kind,owner,platform'))return false;
  const ms=Date.parse(e.completedAt);
  return e.platform==='Bridgeselect'&&
    ['export','screenshot'].includes(e.kind)&&supplied(e.creator,100)&&supplied(e.owner,100)&&
    typeof e.completedAt==='string'&&/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(e.completedAt)&&
    ms<=now&&new Date(ms).toISOString()===e.completedAt&&
    ![ms-HOUR,ms+HOUR].some(t=>inputDate(t)===inputDate(ms));
}
const allocated=s=>['Matthew','Shane','Scott','Other'].includes(s.electrician)&&
  (s.electrician==='Other'?text(s.other,100):s.other==='');
const name=s=>s.electrician==='Other'?s.other:s.electrician;
const file=f=>keys(f,'digest,filename,id')&&uuid(f.id)&&sha(f.digest)&&filename(f.filename);
const base64=s=>typeof s==='string'&&s.length>=136&&s.length<=4194304;

export function stcResult(r,args){
  const op=args[6];
  if(r===null){need(op==='read');return null;}
  need(sha(r.source));
  if(op==='file'){
    need(keys(r,'content,digest,filename,id,source')&&r.source===args[7]&&
      r.id===JSON.parse(args[9]).id&&uuid(r.id)&&filename(r.filename)&&sha(r.digest)&&base64(r.content));
    return r;
  }
  need(keys(r,'correction,electrician,evidence,lastId,lockedAt,other,proof,reference,reviewedPage,sequence,source')&&
    (r.proof===null?r.evidence===null:validStcEvidence(r.evidence))&&
    (r.lockedAt===null?r.reviewedPage===null:validPage(r.reviewedPage))&&
    Number.isSafeInteger(r.sequence)&&r.sequence>=0);
  if(!r.sequence){
    need(op==='read'&&r.lastId===null&&r.electrician===null&&r.other===null&&
      r.proof===null&&r.correction===null&&r.reference===null&&r.lockedAt===null);
    return r;
  }
  need(uuid(r.lastId)&&allocated(r)&&(r.correction===null||file(r.correction))&&
    (r.reference===null?r.proof===null:supplied(r.reference,150)&&file(r.proof))&&
    (!r.proof||!r.correction||r.proof.id!==r.correction.id&&r.proof.digest!==r.correction.digest)&&
    (r.lockedAt===null||r.proof&&typeof r.lockedAt==='string'&&Number.isFinite(Date.parse(r.lockedAt))));
  if(op!=='read')need(r.lastId===args[8]);
  return r;
}

function validate(a){
  need(sha(a.source)&&uuid(a.id));
  if(a.operation==='staffStcFile'){
    need(keys(a,'id,operation,page,revision,source')&&Number.isInteger(a.page)&&a.page>=1&&a.page<=500);
    return;
  }
  need(a.operation==='staffStc'&&keys(a,'confirmed,id,operation,payload,revision,source,step')&&a.confirmed==='yes');
  const p=a.payload;
  if(a.step==='lockElectrician'){
    need(keys(p,'page,proof')&&validPage(p.page)&&typeof p.proof==='string'&&/^[\w-]{43}$/.test(p.proof));return;
  }
  if(a.step==='electrician'){
    need((keys(p,'electrician,other')||keys(p,'electrician,file,other'))&&allocated(p));
    if(!Object.hasOwn(p,'file'))return;
  }else need(a.step==='createSTC'&&keys(p,'evidence,file,reference')&&supplied(p.reference,150)&&validStcEvidence(p.evidence));
  need(keys(p.file,'content,filename')&&filename(p.file.filename)&&base64(p.file.content));
}

export async function inspectStc(a,preflight){
  validate(a);
  if(!a.payload.file)return;
  const {input}=await preflight(),s=input.staffStc;
  need(input.revision===a.revision&&s&&(s.source===a.source||s.lastId===a.id));
  await inspectFiles([a.payload.file]);
}

// Issue only after the scoped renderer rechecks the original assignment.
// Persist the exact page and file reference, never the browser proof.
export function stcPageProof(args,scope,input,source,page,seal){
  const s=input.staffStc;
  need(s?.proof&&validStcEvidence(s.evidence)&&validPage(page)&&uuid(scope)&&sha(source));
  return seal(['staff-stc-lock',...args,scope,input.sourceId,input.sourceVersion,input.revision,
    input.corrections.sequence,source,s.proof.id,s.proof.digest,s.reference,s.electrician,s.other,page]);
}

export async function assignedStc(tx,args,input,a,scope,seal){
  const call=(op='read',source=null,id=null,p=null)=>tx.staffStc([...args,input.revision,op,source,id,p&&JSON.stringify(p)]);
  const current=input.staffStc=await call();
  if(!a)return;
  validate(a);
  need(current&&a.revision===input.revision);
  const {source,id,step,payload:p}=a;
  if(a.operation==='staffStcFile'){
    const meta=[current.proof,current.correction].find(f=>f?.id===id);
    need(source===current.source&&meta);
    const saved=await call('file',source,null,{id});
    need(meta.filename===saved.filename&&meta.digest===saved.digest);
    input.staffStcFile=saved;
    return;
  }
  const retry=current.lastId===id;
  if(!retry){
    need(source===current.source);
    if(step==='electrician')need(name(p)!==name(current)&&Boolean(p.file)===Boolean(current.reference||current.correction));
    if(step==='createSTC')need(current.electrician);
    if(step==='lockElectrician')need(current.proof&&current.reference&&!current.lockedAt);
  }
  let command=p;
  if(step==='lockElectrician'){
    need(p.proof===stcPageProof(args,scope,input,source,p.page,seal));
    command={page:p.page,proofId:current.proof.id,digest:current.proof.digest};
  }
  const saved=await call(step,source,id,command);
  if(retry)need(same(saved,current));
  else need(saved.source!==source&&saved.sequence===current.sequence+1);
  if(step==='electrician')need(saved.electrician===p.electrician&&saved.other===p.other&&!saved.reference&&!saved.lockedAt);
  else need(saved.electrician===current.electrician&&saved.other===current.other&&same(saved.correction,current.correction));
  if(step==='createSTC')need(saved.reference===p.reference&&same(saved.evidence,p.evidence)&&!saved.lockedAt);
  if(step==='lockElectrician')need(saved.lockedAt&&saved.reviewedPage===p.page&&same(saved.evidence,current.evidence)&&
    saved.reference===current.reference&&same(saved.proof,current.proof));
  if(p.file){
    const meta=step==='createSTC'?saved.proof:saved.correction;
    need(meta?.id===id&&meta.filename===p.file.filename&&
      meta.digest===createHash('sha256').update(p.file.content,'base64').digest('hex'));
  }
  input.staffStc=await call();
  need(same(input.staffStc,saved));
}
