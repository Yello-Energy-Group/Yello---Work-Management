import {createHmac,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {AccessError} from '../hosted-access-provider.mjs';
import {parseNativeRoute} from '../native-read-routes.mjs';

const need=ok=>{if(!ok)throw Error('Visit unavailable');};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>=1&&x<=2147483647;
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===fields;
const current=x=>Number.isSafeInteger(x)&&x>Date.now();
const text=(x,max)=>typeof x==='string'&&x.trim()===x&&x.length>0&&[...x].length<=max&&
 !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(x);
const sydney=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'});
const dayKey=x=>typeof x==='string'&&/^[1-9]\d{3}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;

async function command(req){
 need(req.headers['content-type']==='application/json'&&!req.headers['content-encoding']);
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;need(size<=4096);chunks.push(chunk);}
 const a=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
 need(exact(a,'binding,channel,day,operation,purpose,reference,revision,visitId,work')&&text(a.work,100)&&
   typeof a.binding==='string'&&/^[A-Za-z0-9_-]{43}$/.test(a.binding)&&
   ['propose','move','confirm','cancel'].includes(a.operation));
 need(a.operation==='confirm'?['installation','other'].includes(a.purpose):a.purpose===null);
 need(a.operation==='propose'?a.visitId===null&&a.revision===0:uuid(a.visitId)&&positive(a.revision));
 need(a.operation==='cancel'?a.day===null:dayKey(a.day)&&a.day>=sydney.format(Date.now()));
 need(a.operation==='confirm'?['phone','email','sms','in-person'].includes(a.channel)&&text(a.reference,160):
   a.channel===null&&a.reference===null);
 return a;
}

function packet(p){
 need(exact(p,'release,scope,source,stamp,until,visits')&&uuid(p.scope)&&uuid(p.release)&&uuid(p.stamp)&&
   digest(p.source)&&current(p.until)&&Array.isArray(p.visits));
 const ids=new Set();
 for(const v of p.visits){
   need(exact(v,'day,id,purpose,revision,state,work')&&(v.purpose===null||v.state==='confirmed'&&['installation','other'].includes(v.purpose))&&uuid(v.id)&&!ids.has(v.id)&&positive(v.revision)&&
     text(v.work,100)&&['proposed','confirmed','cancelled'].includes(v.state)&&
     (v.state==='cancelled'?v.day===null:dayKey(v.day)));
   ids.add(v.id);
 }
 return p;
}

function transition(a,before){
 const old=before.visits.find(v=>v.id===a.visitId);
 if(a.operation!=='propose'){
   need(old&&old.state!=='cancelled'&&old.revision===a.revision&&old.work===a.work);
   if(a.operation==='move')need(old.day!==a.day);
   if(a.operation==='confirm')need(old.state==='proposed'&&old.day===a.day);
 }
 return after=>{
   need(after.source!==before.source);
   const remaining=new Map(after.visits.map(v=>[v.id,v]));
   for(const v of before.visits)if(v!==old){
     need(same(v,remaining.get(v.id)));remaining.delete(v.id);
   }
   const [changed]=remaining.values();
   const state=a.operation==='cancel'?'cancelled':a.operation==='confirm'?'confirmed':'proposed';
   need(remaining.size===1&&(!old||changed.id===old.id)&&changed.revision===a.revision+1&&
     changed.purpose===a.purpose&&changed.work===a.work&&changed.day===a.day&&changed.state===state);
 };
}

export function createProjectVisits({readNative,rpc,key,db}){
 return async function visits(req,native){
  try{
   const path=/^\/api\/project-visits\/([a-f0-9-]{36})\/([1-9]\d{0,9})\/1$/.exec(req.url);
   need(path&&uuid(path[1])&&positive(+path[2])&&digest(native)&&Buffer.isBuffer(key)&&key.length===32&&
     req.headers['sec-fetch-site']==='same-origin'&&req.headers['x-wm-visits']==='1'&&
     (req.method==='GET'||req.method==='POST'));
   const root=path[1],sv=+path[2],action=req.method==='POST'?await command(req):null;
   const route=parseNativeRoute({method:'GET',url:'/api/job-management/'+root+'?view=jobpack&sourceVersion='+sv+'&orderVersion=1'},'https://work.invalid');
   // The native Jobpack projection checks current release before returning its signed fields.
   async function verify(){
     const r=await rpc('read',[native,'native-active-read',null]),b=r?.binding;
     need(r?.status==='ok'&&b?.id===native&&b.role==='projects'&&uuid(b.userId)&&uuid(b.providerId)&&
       typeof b.grantVersion==='string'&&/^[1-9]\d{0,18}$/.test(b.grantVersion)&&
       current(b.expiresAt)&&current(b.providerExpiresAt)&&(b.authExpiresAt===null||current(b.authExpiresAt)));
     const access=await readNative(native,route),record=access?.output?.record;
     need(current(access?.until)&&record?.id===root&&record.sourceVersion===sv&&record.orderVersion===1&&
       (!Object.hasOwn(record,'releaseCurrent')||record.releaseCurrent===true));
     return {binding:b,record,until:Math.min(b.expiresAt,b.providerExpiresAt,b.authExpiresAt??Infinity,access.until)};
   }
   const original=await verify(),b=original.binding;
   const args=[native,b.userId,b.providerId,root,sv];
   const sign=p=>createHmac('sha256',key).update(JSON.stringify(['project-visits-v1',args,b.grantVersion,1,
     p.scope,p.release,p.stamp,p.source,p.until,original.until])).digest('base64url');
   const result=await db.transaction(async tx=>{
     const read=async()=>packet(await tx.projectVisits([...args,'read',null,null,null,null,null,null,null]));
     const before=await read();
     const scoped=p=>p.scope===before.scope&&p.release===before.release&&p.stamp===before.stamp&&p.until===before.until;
     let receipt=before;
     if(action){
       need(current(original.until)&&timingSafeEqual(Buffer.from(action.binding),Buffer.from(sign(before))));
       const check=transition(action,before);
       const {operation,visitId,revision,day,work,channel,reference}=action;
       receipt=packet(await tx.projectVisits([...args,operation==='confirm'?'confirm-'+action.purpose:operation,visitId,revision,day,work,channel,reference,before.source]));
       need(scoped(receipt));check(receipt);
     }
     need(same(original,await verify()));
     const after=await read();
     need(scoped(after)&&same(receipt,after));
     const until=Math.min(original.until,after.until);
     need(current(until));
     return {output:{binding:sign(after),visits:after.visits},until,finance:false};
   });
   need(current(result.until));return result;
  }catch{throw new AccessError(403,'Project visits unavailable.');}
 };
}
