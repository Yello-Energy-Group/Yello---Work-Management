import {renderDocument} from '../hosted-document.mjs';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {AccessError} from '../hosted-access-provider.mjs';
import {bindingSurface} from '../native-active-reader.mjs';
import {validAccessResult} from '../hosted-access-result.mjs';
import {bridgeColumns} from '../../public/crossover-policy.js';
import {keys,need,uuid} from './staff-systems.mjs';

export function validateSystemsRow(r,args){
  const exact=(v,names)=>need(v&&same(Object.keys(v).sort(),names.split(' ').sort()));
  need(uuid(r?.event)&&Number.isSafeInteger(r.revision)&&r.revision>0);
  if(!['read','handover'].includes(args[7])){
    exact(r,'event revision saved');
    need(r.saved===args[6]&&r.revision===args[5]+1);
    return r;
  }
  exact(r,'event authority revision display done outcome prepared until');
  need(typeof r.prepared==='boolean'&&(!r.prepared||!!r.outcome));
  need(uuid(r.authority)&&Number.isSafeInteger(r.until)&&r.until>Date.now()&&
    Array.isArray(r.display)&&r.display.length===8&&Array.isArray(r.done)&&
    same(r.done,keys.filter(k=>r.done.includes(k)))&&
    (r.outcome===null||r.done.length===8&&typeof r.outcome==='string'&&r.outcome.trim()&&r.outcome.length<=500));
  for(const [i,line] of r.display.entries()){
    exact(line,'key eligible values');
    need(keys[i]===line.key&&typeof line.eligible==='boolean'&&(line.eligible||!r.done.includes(line.key))&&
      Array.isArray(line.values)&&line.values.length<=100&&line.values.every(v=>typeof v==='string'&&v.trim()&&v.length<=3000));
  }
  return r;
}

async function command(req){
  if(req.method==='GET')return null;
  need(req.method==='POST'&&req.headers['content-type']==='application/json'&&!req.headers['content-encoding']);
  let bytes=0;
  const parts=[];
  for await(const b of req){bytes+=b.length;need(bytes<=4096);parts.push(b);}
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
  need(typeof body?.binding==='string'&&/^[\w-]{43}$/.test(body.binding));
  if(body.action==='crossover-projects'){
    const op=body.operation;
    need(['prepare','cancel','submit'].includes(op)&&
      Object.keys(body).sort().join(',')===(op==='prepare'?'action,binding,operation':
        op==='cancel'?'action,binding,challenge,operation':'action,binding,challenge,confirmation,operation')&&
      (op==='prepare'||uuid(body.challenge))&&(op!=='submit'||body.confirmation==='YES'));
    return {binding:body.binding,op,challenge:body.challenge??null};
  }
  if(body.action==='systems-page'){
    need(Object.keys(body).sort().join(',')==='action,binding,page,slot'&&
      Number.isInteger(body.slot)&&body.slot>=1&&body.slot<=100&&
      Number.isInteger(body.page)&&body.page>=1&&body.page<=500);
    return {binding:body.binding,slot:body.slot,page:body.page};
  }
  if(body.action==='crossover-verify'&&body.key==='documents'){
    need(Object.keys(body).sort().join(',')==='action,binding,key,proofs'&&
      Array.isArray(body.proofs)&&body.proofs.length>0&&body.proofs.length<=100&&
      body.proofs.every(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(x)));
    return {binding:body.binding,step:'documents',proofs:body.proofs,answer:null};
  }
  if(body.action==='crossover-verify'){
    need(Object.keys(body).sort().join(',')==='action,binding,key'&&keys.includes(body.key));
    return {binding:body.binding,step:body.key,answer:null};
  }
  need(Object.keys(body).sort().join(',')==='action,binding,confirmed,note'&&body.action==='crossover-rep-call'&&
    body.confirmed===true&&typeof body.note==='string'&&body.note.trim()&&body.note.length<=500);
  return {binding:body.binding,step:'call',answer:body.note.trim()};
}

let activeDocumentRenders=0;
export function createSystemsInterface({db,rpc,readNative,key,projectsSubmit=false,render=renderDocument}){
  return async function systemsReview(req,native){
    try{
      const list=req.url==='/api/systems-review/rechecks',returned=req.url.startsWith('/api/systems-review/recheck/');
      const path=/^\/api\/systems-review\/(?:recheck\/)?([a-f0-9-]{36})\/([1-9][0-9]{0,9})\/1$/.exec(req.url);
      if(list||returned)need(projectsSubmit===true&&(!list||req.method==='GET'));
      need((list||path&&uuid(path[1])&&Number(path[2])<=2147483647)&&/^[a-f0-9]{64}$/.test(native)&&
        req.headers['sec-fetch-site']==='same-origin'&&req.headers['x-wm-systems']==='1');
      const root=list?null:path[1],sv=list?null:Number(path[2]),change=await command(req);
      let until=Infinity;
      const session=async()=>{
        const args=[native,bindingSurface,null],res=await rpc('read',args);
        need(validAccessResult('read',args,res)&&res.status==='ok'&&res.binding.role==='management');
        const b=res.binding;
        until=Math.min(until,b.expiresAt,b.providerExpiresAt,b.authExpiresAt??Infinity);
        need(b.id===native&&until>Date.now());
        return [native,b.userId,b.providerId,root,sv];
      };
      const args=await session();
      const rechecks=async tx=>{
        const result=await tx.rechecks(args);
        need(uuid(result?.authority)&&Number.isSafeInteger(result.until)&&result.until>Date.now()&&Array.isArray(result.records));
        until=Math.min(until,result.until);
        const seen=new Set();
        const records=result.records.map(({id,sourceVersion,orderVersion,withdrawnAt,saleId,clientName})=>{
          need(uuid(id)&&!seen.has(id)&&Number.isSafeInteger(sourceVersion)&&sourceVersion>0&&orderVersion===1&&
            Number.isSafeInteger(withdrawnAt)&&withdrawnAt>0&&Number.isFinite(new Date(withdrawnAt).getTime())&&
            [saleId,clientName].every(s=>typeof s==='string'&&s.trim()&&s.length<=256));
          seen.add(id);
          return {id,sourceVersion,orderVersion,withdrawnAt,saleId,clientName};
        });
        return {authority:result.authority,records};
      };
      if(list){
        const identity=await readNative(native,null);
        need(identity.output.role==='management'&&identity.output.actor===args[1]);
        until=Math.min(until,identity.until);
        const records=await db.transaction(async tx=>{
          const before=await rechecks(tx);
          need(same(args,await session())&&same(before,await rechecks(tx))&&until>Date.now());
          return before.records;
        });
        return {output:{records},until,finance:identity.finance};
      }
      const access=await readNative(native,{...(returned?{area:'job-workspace'}:{area:'admin',intake:true}),
        id:root,version:{p_sv:sv,p_ov:1}});
      const job=returned?access.output.job:access.output.record;
      need(job?.id===root&&job.sourceVersion===sv&&job.orderVersion===1&&job.releaseCurrent===false&&
        job.signed?.kind==='Approved Submission'&&Array.isArray(job.signed.outstanding)&&!job.signed.outstanding.length);
      until=Math.min(until,access.until);
      const review=async (tx,after=null)=>{
        const document=async (row,slot=0)=>{
          const line=row.display[6];
          if(!line.eligible||!line.values.length||!tx.systemsDocument)return null;
          need(slot<=line.values.length&&new Set(line.values).size===line.values.length);
          const file=await tx.systemsDocument([...args,row.event,row.revision,slot]);
          if(!file)return null;
          need(file.event===row.event&&file.revision===row.revision&&file.slot===slot&&
            typeof file.stamp==='string'&&/^[a-f0-9]{64}$/.test(file.stamp)&&
            (slot?typeof file.content==='string'&&file.content.length<=16777216&&
              typeof file.digest==='string'&&/^[a-f0-9]{64}$/.test(file.digest):
              file.content===null&&file.digest===null));
          return file;
        };
        const run=async values=>validateSystemsRow(await tx.systems(values),values);
        const read=()=>run([...args,null,null,projectsSubmit===true?'handover':'read',null]);
        const sign=r=>createHmac('sha256',key).update(JSON.stringify(['systems-v1',args,r])).digest('base64url');
        let row=await read();
        if(returned){
          const {authority,records}=await rechecks(tx);
          need(records.length===1&&authority===row.authority&&records[0].id===root&&records[0].sourceVersion===sv&&
            records[0].saleId===job.saleId&&records[0].clientName===job.signed.clientName);
        }
        until=Math.min(until,row.until);
        const proof=(stamp,slot)=>sign(['systems-document-v1',row,stamp,slot]);
        if(change?.slot){
          need(sign(row)===change.binding&&!row.done.includes('documents')&&!row.outcome);
          const file=await document(row,after?0:change.slot);
          need(file&&same(args,await session())&&until>Date.now());
          if(after){
            need(file.stamp===after.stamp);
            return proof(file.stamp,change.slot);
          }
          return file;
        }
        if(change?.op){
          const {op,challenge}=change;
          need(projectsSubmit===true&&row.prepared&&row.outcome&&row.done.length===8&&sign(row)===change.binding&&until>Date.now());
          const response=await tx.projects([...args,1,row.revision,op,challenge,op==='submit']);
          if(op==='prepare')need(uuid(response?.challenge)&&same(response,{challenge:response.challenge}));
          else need(same(response,{operation:op}));
          need(same(args,await session())&&until>Date.now());
          return response;
        }
        if(change){
          const {step,answer}=change;
          need(sign(row)===change.binding&&!row.outcome&&until>Date.now()&&
            (step==='call'?row.done.length===8:!row.done.includes(step)&&row.display.find(x=>x.key===step)?.eligible));
          if(step==='documents'){
            const file=await document(row);
            need(file&&same(change.proofs,row.display[6].values.map((_,i)=>proof(file.stamp,i+1)))&&until>Date.now());
          }
          const receipt=await run([...args,row.revision,randomUUID(),step,answer]);
          const saved=await read();
          need(receipt.event===row.event&&saved.event===row.event&&saved.authority===row.authority&&
            saved.until===row.until&&saved.revision===receipt.revision&&same(saved.display,row.display)&&
            same(saved.done,keys.filter(k=>row.done.includes(k)||k===step))&&saved.outcome===answer);
          row=saved;
        }
        need(same(args,await session())&&until>Date.now());
        const documentsAvailable=!row.done.includes('documents')&&!!await document(row);
        need(until>Date.now());
        const checks=row.display.map(({key,eligible,values},i)=>({key,label:bridgeColumns[i][1],values,
          state:row.done.includes(key)?'Done':eligible?'Pending':'New'}));
        checks.push({key:'call',label:bridgeColumns[8][1],values:row.outcome?[row.outcome]:[],
          state:row.outcome?'Done':row.done.length===8?'Pending':'New'});
        if(checks[6].state==='Pending'){
          if(documentsAvailable)checks[6].viewable=true;
          else checks[6].state='Unavailable';
        }
        return {binding:sign(row),checks,progress:Math.round(100*(row.done.length+(row.outcome?1:0))/9),
          ...(projectsSubmit===true&&row.prepared&&{projectsSubmit:true})};
      };
      let output=await db.transaction(tx=>review(tx));
      if(change?.slot){
        const bytes=Buffer.from(output.content,'base64');
        try{
          need(bytes.length>=100&&bytes.length<=12582912&&
            createHash('sha256').update(bytes).digest('hex')===output.digest);
          need(activeDocumentRenders<2);
          activeDocumentRenders++;
          let rendered;
          try{rendered=await render(bytes,change.page);}finally{activeDocumentRenders--;}
          const {page,pages,image}=rendered;
          need(page===change.page&&Number.isInteger(pages)&&pages>=page&&pages<=500&&
            typeof image==='string'&&image.length>0&&image.length<=3400000);
          const proof=await db.transaction(tx=>review(tx,output));
          need(until>Date.now());
          output={slot:change.slot,page,pages,image,proof};
        }finally{bytes.fill(0);}
      }
      return {output,until,finance:access.finance};
    }catch{throw new AccessError(403,'Systems review unavailable. Reopen the order.');}
  };
}
