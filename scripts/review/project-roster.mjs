import {createHmac,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {AccessError} from '../hosted-access-provider.mjs';

const need=ok=>{if(!ok)throw Error('Roster unavailable');};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const live=t=>Number.isSafeInteger(t)&&t>Date.now();
const text=(s,n)=>typeof s==='string'&&s===s.trim()&&s.length>0&&[...s].length<=n&&!/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(s);
const keys=(p,names)=>p&&Object.keys(p).sort().join(',')===names;
function check(p,day,manager){
 need(keys(p,'crews,day,source,until')&&p.day===day&&live(p.until)&&typeof p.source==='string'&&/^[a-f0-9]{64}$/.test(p.source)&&Array.isArray(p.crews));
 const seen=new Set();
 for(const c of p.crews){
  need(keys(c,'id,label,selected,state,version')&&uuid(c.id)&&!seen.has(c.id)&&text(c.label,80)&&
    Number.isSafeInteger(c.version)&&c.version>=0&&typeof c.selected==='boolean'&&
    (manager?!c.selected&&['available','unavailable','unknown','exception'].includes(c.state):c.version>0&&c.state==='available'));
  seen.add(c.id);
 }
 return p;
}
export function createRoster({rpc,readNative,db,key}){
 need(Buffer.isBuffer(key)&&key.length===32);
 return async function roster(req,native){
  try{
   const parts=/^\/api\/project-roster\/(?:manager|([a-f0-9-]{36})\/([1-9]\d{0,8})\/([a-f0-9-]{36})\/([1-9]\d{0,8}))\/(\d{4}-\d{2}-\d{2})$/.exec(req.url);
   need(parts&&typeof native==='string'&&/^[a-f0-9]{64}$/.test(native)&&req.headers['sec-fetch-site']==='same-origin'&&
     req.headers['x-wm-roster']==='1'&&['GET','POST'].includes(req.method));
   const manager=!parts[1],day=parts[5];
   need(new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day&&(manager||uuid(parts[1])&&uuid(parts[3])));
   let action=null;
   if(req.method==='POST'){
    need(req.headers['content-type']==='application/json'&&!req.headers['content-encoding']);
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;need(size<=8192);chunks.push(chunk);}
    action=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    need(keys(action,'binding,ids,note,operation')&&typeof action.binding==='string'&&/^[A-Za-z0-9_-]{43}$/.test(action.binding)&&
     Array.isArray(action.ids)&&action.ids.every(uuid)&&new Set(action.ids).size===action.ids.length&&
     (manager?action.ids.length===1&&['available','unavailable','exception'].includes(action.operation):
        action.operation==='select'&&action.ids.length<=100)&&
     (action.operation==='exception'?text(action.note,256):action.note===null));
   }
   async function identity(){
    const r=await rpc('read',[native,'native-active-read',null]),b=r?.binding;
    need(r?.status==='ok'&&b.id===native&&b.role==='projects'&&uuid(b.userId)&&uuid(b.providerId)&&
      /^[1-9]\d{0,18}$/.test(b.grantVersion)&&live(b.expiresAt)&&live(b.providerExpiresAt)&&
      (b.authExpiresAt===null||live(b.authExpiresAt)));
    const state=await readNative(native,null);
    need(state.output?.role==='projects'&&state.output.actor===b.actor&&live(state.until));
    return [b.userId,b.providerId,b.grantVersion,Math.min(state.until,b.expiresAt,b.providerExpiresAt,b.authExpiresAt??Infinity)];
   }
   const start=await identity();
   const args=[native,start[0],start[1],...(manager?[null,null,null,null]:[parts[1],+parts[2],parts[3],+parts[4]]),day];
   const sign=p=>createHmac('sha256',key).update(JSON.stringify(['wm-crew-v1',args,start,p.source,p.until])).digest('base64url');
   return await db.transaction(async tx=>{
    const read=async()=>check(await tx.projectRoster([...args,'read',null,null,null]),day,manager);
    const before=await read();
    let result=before;
    if(action){
     need(timingSafeEqual(Buffer.from(action.binding),Buffer.from(sign(before)))&&live(start[3])&&
       action.ids.every(id=>before.crews.some(c=>c.id===id)));
     result=check(await tx.projectRoster([...args,action.operation,JSON.stringify(action.ids),action.note,before.source]),day,manager);
     need(result.until===before.until);
     if(manager)need(result.crews.find(c=>c.id===action.ids[0])?.state===action.operation);
     else need(same(result.crews.filter(c=>c.selected).map(c=>c.id).sort(),[...action.ids].sort()));
    }
    need(same(start,await identity())&&same(result,await read())&&live(start[3]));
    return {output:{binding:sign(result),day,crews:result.crews.map(({id,label,state,selected})=>({id,label,state,selected}))},
      until:Math.min(start[3],result.until),finance:false};
   });
  }catch{throw new AccessError(403,'Crew roster unavailable.');}
 };
}
