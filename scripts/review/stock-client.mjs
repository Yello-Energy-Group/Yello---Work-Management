// Server only. No user bearer token, cookie, database login or web session key leaves Work.
// A single, fixed recipient. Never forward browser headers, cookies or query parameters.
import {readFile} from 'node:fs/promises';
const endpoint='https://yello-work-stock-test-preview-yello-energy-group.vercel.app/v1/accounts-stock';
const workOrigin='https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app';
const approved=env=>env.VERCEL_ENV==='preview'&&env.VERCEL_PROJECT_ID==='prj_MkdAVfXzjF9SKk0CL7qDzWIOr5Iy'&&
 env.WORK_CRM_HOSTED_ORIGIN===workOrigin&&env.WORK_CRM_SUPABASE_PROJECT_REF==='bbkgwqoigmznxirztkii';

async function workload(env,request,phase){
 need(approved(env)&&request.headers.host===new URL(workOrigin).host);
 phase('workload');
 const tokenFile=env.VERCEL_OIDC_TOKEN_FILE;
 let jwt=request.headers['x-vercel-oidc-token'];
 if(!jwt&&tokenFile)jwt=(await readFile(tokenFile,'utf8')).trim();
 if(!jwt)jwt=env.VERCEL_OIDC_TOKEN;
 need(typeof jwt==='string'&&jwt.length<12288&&/^[\w-]+\.[\w-]+\.[\w-]+$/.test(jwt));
 // The private service verifies signatures against Vercel independently.
 phase('claims');
 const p=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString('utf8'));
 need(/^dpl_[A-Za-z0-9]{16,48}$/.test(env.VERCEL_DEPLOYMENT_ID??''));
 need(p.project_id===env.VERCEL_PROJECT_ID&&p.owner_id==='team_HwzO0aKWirdTSL3lJWudD9t1'&&p.environment==='preview'&&
   p.deployment_id===env.VERCEL_DEPLOYMENT_ID&&p.exp*1000>Date.now());
 return jwt;
}
export function vercelStock(env){
 need(approved(env));
 return async(data,req,phase=()=>{})=>{
  const token=await workload(env,req,phase);
  phase('connection');
  const body=JSON.stringify(data);
  need(Buffer.byteLength(body)<=32768);
  const res=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{'content-type':'application/json','x-vercel-trusted-oidc-idp-token':token,'x-work-identity':token},
   body});
  phase(res.status===401?'protection':res.status===403?'denied':res.status===503?'service':'reply');
  need(res.status===200&&res.headers.get('content-type')?.split(';')[0]==='application/json');
  const chunks=[];let n=0;
  for await(const chunk of res.body){n+=chunk.length;need(n<=65536);chunks.push(chunk)}
  return JSON.parse(Buffer.concat(chunks));
 };
}
// The probe accepts no input, returns no identity or DB data, and never opens a stock task.
export async function stockProbe(req,res){
 let stage='configuration';
 try{
  need(req.method==='GET'&&req.url==='/api/accounts-stock/ready'&&approved(process.env));
  const reply=await vercelStock(process.env)({check:'stock-v1'},req,s=>{stage=s});
  need(['identity','connected'].includes(reply?.state));
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify({stock:reply.state}));
 }catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({stock:'unavailable',stage}))}
}

import {request} from 'node:https';
import {validAccessResult} from '../hosted-access-result.mjs';
const need=v=>{if(!v)throw Error('Stock unavailable')};
const origin='https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app';
export function stockClient(env,config){
 if(env.WORK_CRM_STOCK===undefined)return null;
 if(env.WORK_CRM_STOCK==='preview-oidc'){
  need(config.origin===workOrigin&&config.projectRef==='bbkgwqoigmznxirztkii'&&env.WORK_CRM_PROTECTED_READS==='enabled'&&env.WORK_CRM_ADMIN_REVIEW==='enabled');
  return vercelStock(env);
 }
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
 return async(native,root,sv,action,req)=>{
  // The native actor label and the provider UUID are separate session fields.
  // Keep the label local and send only the verified original-user identity.
  let label;
  const identity=async()=>{
   const args=[native,'native-active-read',null];
   const r=await rpc('read',args);
   need(validAccessResult('read',args,r)&&r.status==='ok');
   const s=r.binding;
   need(s.id===native&&s.role==='management'&&(label===undefined||label===s.actor));
   const {output,until}=await readNative(native,null);
   need(output.role==='management'&&output.actor===s.actor&&Number.isSafeInteger(until)&&until>Date.now());
   label=s.actor;
   return {actor:s.userId,provider:s.providerId,version:s.grantVersion,until:Math.min(until,s.expiresAt,s.providerExpiresAt,s.authExpiresAt??Infinity)};
  };
  const before=await identity();
  need(before.until>Date.now());
  const result=await send({native,...before,root,sv,action},req);
  const after=await identity();
  need(JSON.stringify(before)===JSON.stringify(after)&&result?.until<=after.until&&result.until>Date.now());
  return result;
 };
}
