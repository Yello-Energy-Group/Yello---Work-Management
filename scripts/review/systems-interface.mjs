import {createHmac,randomUUID} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {AccessError} from '../hosted-access-provider.mjs';
import {bindingSurface} from '../native-active-reader.mjs';
import {validAccessResult} from '../hosted-access-result.mjs';
import {bridgeColumns} from '../../public/crossover-policy.js';
import {keys,need,uuid} from './staff-systems.mjs';

export function validateSystemsRow(r,args){
  const exact=(v,names)=>need(v&&same(Object.keys(v).sort(),names.split(' ').sort()));
  need(uuid(r?.event)&&Number.isSafeInteger(r.revision)&&r.revision>0);
  if(args[7]!=='read'){
    exact(r,'event revision saved');
    need(r.saved===args[6]&&r.revision===args[5]+1);
    return r;
  }
  exact(r,'event authority revision display done outcome until');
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
  if(body.action==='crossover-verify'){
    need(Object.keys(body).sort().join(',')==='action,binding,key'&&keys.includes(body.key));
    return {binding:body.binding,step:body.key,answer:null};
  }
  need(Object.keys(body).sort().join(',')==='action,binding,confirmed,note'&&body.action==='crossover-rep-call'&&
    body.confirmed===true&&typeof body.note==='string'&&body.note.trim()&&body.note.length<=500);
  return {binding:body.binding,step:'call',answer:body.note.trim()};
}

export function createSystemsInterface({db,rpc,readNative,key}){
  return async function systemsReview(req,native){
    try{
      const path=/^\/api\/systems-review\/([a-f0-9-]{36})\/([1-9][0-9]{0,9})\/1$/.exec(req.url);
      need(path&&uuid(path[1])&&Number(path[2])<=2147483647&&/^[a-f0-9]{64}$/.test(native)&&
        req.headers['sec-fetch-site']==='same-origin'&&req.headers['x-wm-systems']==='1');
      const root=path[1],sv=Number(path[2]),change=await command(req);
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
      const access=await readNative(native,{area:'admin',intake:true,id:root,version:{p_sv:sv,p_ov:1}});
      const job=access.output.record;
      need(job?.id===root&&job.sourceVersion===sv&&job.orderVersion===1&&job.releaseCurrent===false&&
        job.signed?.kind==='Approved Submission'&&Array.isArray(job.signed.outstanding)&&!job.signed.outstanding.length);
      until=Math.min(until,access.until);
      const output=await db.transaction(async tx=>{
        const run=async values=>validateSystemsRow(await tx.systems(values),values);
        const read=()=>run([...args,null,null,'read',null]);
        const sign=r=>createHmac('sha256',key).update(JSON.stringify(['systems-v1',args,r])).digest('base64url');
        let row=await read();
        until=Math.min(until,row.until);
        if(change){
          const {step,answer}=change;
          need(sign(row)===change.binding&&!row.outcome&&until>Date.now()&&
            (step==='call'?row.done.length===8:!row.done.includes(step)&&row.display.find(x=>x.key===step)?.eligible));
          const receipt=await run([...args,row.revision,randomUUID(),step,answer]);
          const saved=await read();
          need(receipt.event===row.event&&saved.event===row.event&&saved.authority===row.authority&&
            saved.until===row.until&&saved.revision===receipt.revision&&same(saved.display,row.display)&&
            same(saved.done,keys.filter(k=>row.done.includes(k)||k===step))&&saved.outcome===answer);
          row=saved;
        }
        need(same(args,await session())&&until>Date.now());
        const checks=row.display.map(({key,eligible,values},i)=>({key,label:bridgeColumns[i][1],values,
          state:row.done.includes(key)?'Done':eligible?'Pending':'New'}));
        checks.push({key:'call',label:bridgeColumns[8][1],values:row.outcome?[row.outcome]:[],
          state:row.outcome?'Done':row.done.length===8?'Pending':'New'});
        return {binding:sign(row),checks,progress:Math.round(100*(row.done.length+(row.outcome?1:0))/9)};
      });
      return {output,until,finance:access.finance};
    }catch{throw new AccessError(403,'Systems review unavailable. Reopen the order.');}
  };
}
