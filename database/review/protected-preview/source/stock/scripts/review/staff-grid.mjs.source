// The authenticated Admin reader supplies identity and revision. No recipient,
// approval, actor, sent timestamp or file digest is accepted from the browser.
import {isDeepStrictEqual as same} from 'node:util';
import {createHash} from 'node:crypto';
import {renderDocument} from '../hosted-document.mjs';
import {validSourceDate} from '../order-review-model.mjs';
const need=ok=>{if(!ok)throw Error('Grid evidence unavailable');};
const keys=(v,list)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&same(Object.keys(v).sort(),list?list.split(','):[]);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const filename=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_(). -]{0,119}[.](pdf|png|jpe?g)$/i.test(v)&&!v.includes('..');
const number=v=>typeof v==='string'&&v===v.trim()&&/^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,79}$/.test(v);
const kinds=['application','vrc','legend','sld','approval'];
const steps=[['welcomeEmail','welcomeSms'],['welcomeEmail','welcomeSms'],['application'],['approval'],
  ['noticeEmail','noticeSms'],['noticeEmail','noticeSms']];
const fileKinds=type=>type==='Complex'?kinds.slice(0,4):['application'];
const metadata=f=>filename(f.filename)&&kinds.includes(f.kind)&&sha(f.digest);
const maxBytes=3*1024*1024;
let rendering=0;

export function staffResult(r,args){
  const op=args[6];
  if(r===null){need(op==='read');return null;}
  need(sha(r.source));
  if(op==='file'){
    need(keys(r,'content,digest,filename,kind,source')&&metadata(r)&&r.source===args[7]&&
      r.kind===JSON.parse(args[9]).kind&&typeof r.content==='string'&&r.content.length<=4194304);
    return r;
  }
  need(keys(r,'approvalDate,files,history,nmi,number,provider,source,stage,workType')&&
    typeof r.nmi==='string'&&/^[0-9]{10}$/.test(r.nmi)&&typeof r.provider==='string'&&r.provider.trim()&&
    Number.isInteger(r.stage)&&r.stage>=0&&r.stage<=6&&Array.isArray(r.history)&&r.history.length===r.stage&&
    r.history.every((h,i)=>keys(h,'at,id,operation')&&uuid(h.id)&&steps[i].includes(h.operation)&&
      typeof h.at==='string'&&Number.isFinite(Date.parse(h.at)))&&
    new Set(r.history.map(h=>h.id)).size===r.stage&&new Set(r.history.map(h=>h.operation)).size===r.stage&&
    (r.stage<3?r.workType===null:['Standard','Complex'].includes(r.workType))&&
    (r.stage<4?r.number===null&&r.approvalDate===null:number(r.number)&&validSourceDate(r.approvalDate)));
  const required=r.stage<3?[]:fileKinds(r.workType);
  if(r.stage>=4)required.push('approval');
  need(Array.isArray(r.files)&&r.files.length===required.length&&
    required.every(k=>r.files.some(f=>keys(f,'digest,filename,kind')&&f.kind===k&&metadata(f))));
  if(op!=='read')need(r.history.at(-1)?.operation===op&&r.history.at(-1)?.id===args[8]);
  return r;
}

function validate(a){
  need(sha(a.source));
  if(a.operation==='staffGridFile'){
    need(keys(a,'kind,operation,page,revision,source')&&kinds.includes(a.kind)&&
      Number.isInteger(a.page)&&a.page>0&&a.page<=500);
    return;
  }
  need(a.operation==='staffGrid'&&keys(a,'confirmed,id,operation,payload,revision,source,step')&&
    steps.some(options=>options.includes(a.step))&&uuid(a.id)&&a.confirmed==='yes');
  const p=a.payload;
  if(!['application','approval'].includes(a.step)){need(keys(p,''));return;}
  if(a.step==='application')need(keys(p,'australia,files,workType')&&typeof p.australia==='boolean'&&
      ['Standard','Complex'].includes(p.workType));
  else need(keys(p,'approvalDate,files,number')&&number(p.number)&&validSourceDate(p.approvalDate));
  const required=a.step==='application'?fileKinds(p.workType):['approval'];
  need(Array.isArray(p.files)&&p.files.length===required.length&&required.every(k=>p.files.some(f=>
    keys(f,'content,filename,kind')&&f.kind===k&&filename(f.filename)&&typeof f.content==='string'&&
    f.content.length>0&&f.content.length<=4194304)));
}

// Shared only by the private evidence readers. No client-supplied file paths.
export {keys,filename,sha,uuid};

// Render outside the write transaction, after checking the exact assignment.
// The subsequent write repeats the authority and source checks under lock.
export async function inspectUpload(a,preflight){
  validate(a);
  if(!a.payload?.files)return;
  const {input}=await preflight();
  const state=input.staffGrid;
  need(input.revision===a.revision&&state&&
    (state.source===a.source||state.history.at(-1)?.id===a.id));
  await inspectFiles(a.payload.files);
}

export async function inspectFiles(files){
  need(rendering<2);
  rendering++;
  try{
    let total=0;
    for(const f of files){
      const bytes=Buffer.from(f.content,'base64');
      try{
        total+=bytes.length;
        need(bytes.length>=100&&total<=maxBytes&&bytes.toString('base64')===f.content);
        const ext=f.filename.split('.').pop().toLowerCase();
        const marker=ext==='pdf'?'255044462d':ext==='png'?'89504e470d0a1a0a':'ffd8ff';
        need(bytes.subarray(0,marker.length/2).toString('hex')===marker);
        await renderDocument(bytes,1);
      }finally{bytes.fill(0);}
    }
  }finally{rendering--;}
}

export async function assignedGrid(tx,args,input,action){
  const read=()=>tx.staffGrid([...args,input.revision,'read',null,null,null]);
  const current=await read();
  if(current)need(current.nmi===input.snapshot.nmi&&current.provider===input.snapshot.gridProvider);
  input.staffGrid=current;
  if(!action)return;
  validate(action);
  need(current&&action.revision===input.revision);
  const {source,id,step,payload,kind}=action;
  if(action.operation==='staffGridFile'){
    need(source===current.source);
    const file=await tx.staffGrid([...args,input.revision,'file',source,null,JSON.stringify({kind})]);
    need(current.files.some(f=>f.kind===kind&&f.digest===file.digest&&f.filename===file.filename));
    input.staffGridFile=file;
    return;
  }
  const retry=current.history.at(-1)?.id===id;
  need(retry||source===current.source&&steps[current.stage]?.includes(step));
  const saved=await tx.staffGrid([...args,input.revision,step,source,id,JSON.stringify(payload)]);
  need(saved.stage===current.stage+Number(!retry)&&same(saved.history.slice(0,current.stage),current.history)&&
    saved.nmi===current.nmi&&saved.provider===current.provider);
  for(const file of payload.files??[]){
    const digest=createHash('sha256').update(file.content,'base64').digest('hex');
    need(saved.files.some(f=>f.kind===file.kind&&f.digest===digest&&f.filename===file.filename));
  }
  if(step==='approval')need(saved.number===payload.number&&saved.approvalDate===payload.approvalDate);
  else need(saved.number===current.number&&saved.approvalDate===current.approvalDate);
  if(step==='application')need(saved.workType===payload.workType);
  input.staffGrid=await read();
  need(same(input.staffGrid,saved));
}
