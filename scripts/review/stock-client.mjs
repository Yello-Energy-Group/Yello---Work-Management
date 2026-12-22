// Server only. No bearer token, cookie, database login or web session key leaves Work.
import {request} from 'node:https';
import {validAccessResult} from '../hosted-access-result.mjs';
const need=v=>{if(!v)throw Error('Stock unavailable')};
const origin='https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app';
export function stockClient(env,config){
 if(env.WORK_CRM_STOCK===undefined)return null;
 need(env.WORK_CRM_STOCK==='enabled'&&config.projectRef==='bbkgwqoigmznxirztkii'&&config.origin===origin
  &&env.WORK_CRM_PROTECTED_READS==='enabled'&&env.WORK_CRM_ADMIN_REVIEW==='enabled');
 const url=new URL(env.WORK_CRM_STOCK_ORIGIN);
 need(url.protocol==='https:'&&url.origin===env.WORK_CRM_STOCK_ORIGIN);
 const {WORK_CRM_STOCK_CLIENT_CERT:cert,WORK_CRM_STOCK_CLIENT_KEY:key,WORK_CRM_STOCK_CA:ca}=env;
 need([cert,key,ca].every(v=>typeof v==='string'&&v.trim()));
 return data=>new Promise((resolve,reject)=>{
  const body=Buffer.from(JSON.stringify(data));
  need(body.length<=32768);
  const req=request(new URL('/v1/accounts-stock',url),{method:'POST',agent:false,cert,key,ca,
    minVersion:'TLSv1.3',rejectUnauthorized:true,signal:AbortSignal.timeout(12000),
    headers:{'content-type':'application/json','content-length':body.length}},async res=>{
    try{
     need(res.statusCode===200&&res.headers['content-type']==='application/json');
     let size=0;const chunks=[];
     for await(const chunk of res){size+=chunk.length;need(size<=65536);chunks.push(chunk)}
     resolve(JSON.parse(Buffer.concat(chunks)));
    }catch{res.destroy();reject(Error('Stock unavailable'))}
  });
  req.on('error',()=>reject(Error('Stock unavailable')));
  req.end(body);
 });
}
export function bindStock(send,readNative,rpc){
 return async(native,root,sv,action)=>{
  const identity=async()=>{
   const args=[native,'native-active-read',null];
   const r=await rpc('read',args);
   need(validAccessResult('read',args,r)&&r.status==='ok');
   const s=r.binding;
   need(s.id===native&&s.role==='management'&&s.userId===s.actor);
   const {output,until}=await readNative(native,null);
   need(output.role==='management'&&output.actor===s.actor&&Number.isSafeInteger(until)&&until>Date.now());
   return {actor:s.userId,provider:s.providerId,version:s.grantVersion,until:Math.min(until,s.expiresAt,s.providerExpiresAt,s.authExpiresAt??Infinity)};
  };
  const before=await identity();
  need(before.until>Date.now());
  const result=await send({native,...before,root,sv,action});
  const after=await identity();
  need(JSON.stringify(before)===JSON.stringify(after)&&result?.until<=after.until&&result.until>Date.now());
  return result;
 };
}
