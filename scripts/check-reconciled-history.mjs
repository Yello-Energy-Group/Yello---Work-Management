import assert from 'node:assert/strict';
import {createNativeActiveReader} from './native-active-reader.mjs';
import {createProtectedNativeUi} from './protected-native-ui.mjs';
const root='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222';
const url='/api/reconciled-history/'+root+'/1/1',until=Math.ceil(Date.now()/1000)*1000+60000;
const evidence={visitDay:'2026-01-01',arrivalFrom:'08:00',arrivalTo:'09:00',bookingEmailAt:'2025-12-28T01:00:00Z',
  bookingNoteAt:'2025-12-28T01:01:00Z',completionEmailAt:'2026-01-02T02:00:00Z',invoiceNoteAt:'2026-01-03T03:00:00Z',
  revisionNoteAt:'2026-01-03T04:00:00Z',followupNoteAt:'2026-01-05T00:00:00Z',attachmentNoteAt:'2026-01-05T00:30:00Z'};
async function read({notes,role='management',change={},path=url,site='same-origin',revoked=false,enabled=true}={}){
 const scope={actor,role,finance:false,expiresAt:until};
 const record={id:root,saleId:'HIST-TEST-OFFLINE',orderVersion:1,sourceVersion:1,signed:{kind:'Management Approval Submission',clientName:'Offline'}};
 let n=0,out;
 const readNative=createNativeActiveReader({
   unseal:()=>'',verify:()=>({sub:actor,session_id:'provider',exp:until/1000}),
   exchange:async p=>({ok:true,body:p.endsWith('wm_identity')?scope:{scope,count:1,records:[record]}}),
   rpc:async(name,args)=>{
    if(name==='read')return {status:'ok',binding:{id:'native',userId:actor,providerId:'provider',role,expiresAt:until,providerExpiresAt:until,authExpiresAt:null}};
    assert.equal(name,'reconciled');assert.deepEqual(args,['native',actor,'provider',root]);
    if(++n===2&&revoked)return null;
    return {nativeSessionId:'native',actorId:actor,providerSessionId:'provider',root,until,
      booking:'2026-01-01',battery:'2026-01-02',installation:'2026-01-02',panel:null,electrician:'Offline',
      sent:'2026-01-03 08:00',done:'2026-01-05',paidCents:0,invoice:'0001',privateField:'excluded',...(notes?{evidence:notes}:{}),...(n===2?change:{})};
   }});
 const ui=createProtectedNativeUi({readNative,archiveReads:enabled});
 await ui.handle({method:'GET',url:path,headers:{'sec-fetch-site':site,'x-wm-history':'1'}},{writeHead(){},end(s){out=JSON.parse(s)}},path,'native');
 return {out,n};
}
const {out,n}=await read();assert.equal(n,2);assert.deepEqual(Object.keys(out).sort(),['battery','booking','done','electrician','installation','invoice','paidCents','panel','sent']);
assert.equal(out.invoice,'0001');assert.equal(out.paidCents,0);assert.equal(out.panel,null);
for(const opts of [{role:'rep'},{role:'projects'},{role:'finance'},{revoked:true},{enabled:false},{site:'cross-site'},{path:url.slice(0,-1)+'2'},{path:url+'?other=1'},...['actorId','root','providerSessionId','nativeSessionId','electrician','until'].map(k=>({change:{[k]:k==='until'?0:'changed'}}))])await assert.rejects(read(opts));
assert.deepEqual((await read({notes:{...evidence,raw:'omit'}})).out.evidence,evidence);
for(const bad of [{visitDay:'2026-01-02'},{arrivalTo:'07:30'},{arrivalFrom:'24:00'},{bookingNoteAt:null},
  {revisionNoteAt:evidence.invoiceNoteAt},{followupNoteAt:'2026-02-30T01:00:00Z'}])
  await assert.rejects(read({notes:{...evidence,...bad}}));
await assert.rejects(read({notes:evidence,change:{evidence:{...evidence,arrivalFrom:'07:00'}}}));
console.log('Protected history route and denial checks passed');