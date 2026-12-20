import {createHmac,randomUUID} from 'node:crypto';
import {AccessError} from '../hosted-access-provider.mjs';
import {parseNativeRoute} from '../native-read-routes.mjs';

const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const need=value=>{if(!value)throw Error('Instruction unavailable');};

// Job Workspace access and allocation authority are checked separately.
// A caller cannot nominate a writer, instruction ID, event or assignment.
export function createJobInstruction({readNative,rpc,key,db}){
  return async function jobInstruction(req,native){
    try{
      const path=/^\/api\/job-instruction\/([a-f0-9-]{36})\/([1-9][0-9]{0,9})\/1$/.exec(req.url);
      need(path&&uuid.test(path[1])&&Number(path[2])<=2147483647&&/^[a-f0-9]{64}$/.test(native)&&
        req.headers['sec-fetch-site']==='same-origin'&&req.headers['x-wm-instruction']==='1'&&
        (req.method==='GET'||req.method==='POST'));
      const root=path[1],sv=Number(path[2]);
      let action=null;
      if(req.method==='POST'){
        need(req.headers['content-type']==='application/json'&&!req.headers['content-encoding']);
        const parts=[];let bytes=0;
        for await(const part of req){bytes+=part.length;need(bytes<=1024);parts.push(part);}
        action=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
        need(action&&Object.keys(action).sort().join(',')==='binding,choice,other'&&
          typeof action.binding==='string'&&['Matthew','Shane','Scott','Other'].includes(action.choice)&&
          typeof action.other==='string'&&action.other.trim()===action.other&&[...action.other].length<=100&&
          (action.choice==='Other')===(action.other.length>0));
      }
      let until=Infinity;
      const session=async()=>{
        const r=await rpc('read',[native,'native-active-read',null]),s=r?.binding;
        need(r?.status==='ok'&&s?.id===native&&s.role==='management'&&uuid.test(s.userId)&&uuid.test(s.providerId));
        until=Math.min(until,s.expiresAt,s.providerExpiresAt,s.authExpiresAt??Infinity);
        need(Number.isSafeInteger(until)&&until>Date.now());
        return [native,s.userId,s.providerId,root,sv];
      };
      const args=await session();
      const route=parseNativeRoute({method:'GET',url:'/api/job-workspace/'+root+'?view=workspace&sourceVersion='+sv+'&orderVersion=1'},'https://work.invalid');
      const access=await readNative(native,route),job=access.output.job;
      need(job?.id===root&&job.sourceVersion===sv&&job.orderVersion===1&&job.releaseCurrent===false);
      const instructions=job.jobFacts.filter(f=>f.kind==='instruction').sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
      const current=instructions[0];
      need(!current||current.sourceVersion===sv&&current.orderVersion===1&&
        (!instructions[1]||Date.parse(current.at)>Date.parse(instructions[1].at)));
      until=Math.min(until,access.until);
      const output=await db.transaction(async tx=>{
        const read=()=>tx.jobInstruction([...args,null,null,null,null]);
        const before=await read();
        need(before.head===(current?.id??null));
        const binding=createHmac('sha256',key).update(JSON.stringify(['job-instruction-v1',args,before])).digest('base64url');
        const id=action?randomUUID():before.head;
        if(action){
          need(action.binding===binding);
          await tx.jobInstruction([...args,id,before.head,action.choice,action.other]);
        }
        const after=await read();
        need(after.scope===before.scope&&after.event===before.event&&after.until===before.until&&after.head===id);
        until=Math.min(until,after.until);
        need((await session()).every((v,i)=>v===args[i])&&until>Date.now());
        return action?{saved:true}:{binding};
      });
      return {output,until,finance:access.finance};
    }catch{throw new AccessError(403,'Job instruction unavailable.');}
  };
}
