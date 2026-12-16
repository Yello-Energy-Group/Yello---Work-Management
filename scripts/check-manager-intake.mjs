import assert from 'node:assert/strict';
import {createNativeActiveReader} from './native-active-reader.mjs';
import {createProtectedNativeUi} from './protected-native-ui.mjs';
const root='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222';
const url='/api/admin/'+root+'?sourceVersion=1&orderVersion=1',until=Math.ceil(Date.now()/1000)*1000+60000;
async function read({role='management',change={},path=url,site='same-origin',revoked=false,empty=false}={}){
 const scope={actor,role,finance:false,expiresAt:until};
 const record={id:root,saleId:'OFFLINE',jobStatus:'New Order',releaseCurrent:false,orderVersion:1,sourceVersion:1,signed:{kind:'Management Approval Submission',clientName:'Offline',outstanding:['Check'],private:'omit'}};
 let n=0,out;
 const readNative=createNativeActiveReader({
   unseal:()=>'',verify:()=>({sub:actor,session_id:'provider',exp:until/1000}),
   exchange:async p=>({ok:true,body:p.endsWith('wm_identity')?scope:{scope,count:1,records:[record]}}),
   rpc:async(name,args)=>{
    if(name==='read')return {status:'ok',binding:{id:'native',userId:actor,providerId:'provider',role,expiresAt:until,providerExpiresAt:until,authExpiresAt:null}};
    assert.equal(name,'intake');
    const list=path==='/api/admin';
    assert.deepEqual(args,['native',actor,'provider',list?null:root,list?null:1,list?null:1]);
    if(++n===2&&revoked)return null;
    return {nativeSessionId:'native',actorId:actor,providerSessionId:'provider',root:list?null:root,until,
      records:empty?[]:[record],...(n===2?change:{})};
   }});
 const ui=createProtectedNativeUi({readNative,archiveReads:false});
 await ui.handle({method:'GET',url:path,headers:{'sec-fetch-site':site}},{writeHead(){},end(s){out=JSON.parse(s)}},path.split('?')[0],'native');
 return {out,n};
}
const {out,n}=await read();assert.equal(n,2);assert.equal(out.record.id,root);assert.equal(out.record.signed.private,undefined);
assert.deepEqual(out.record.signed.outstanding,['Check']);
const list=await read({path:'/api/admin'});assert.equal(list.out.records[0].signed.outstandingCount,1);
assert.equal(list.out.records[0].signed.outstanding,undefined);
assert.deepEqual((await read({path:'/api/admin',empty:true})).out.records,[]);
for(const opts of [{role:'rep'},{role:'projects'},{role:'finance'},{role:'administration'},{revoked:true},{site:'cross-site'},
 {path:url.slice(0,-1)+'2'},{path:url+'?other=1'},{empty:true},{change:{records:[]}},
 ...['actorId','root','providerSessionId','nativeSessionId','until'].map(k=>({change:{[k]:k==='until'?0:'changed'}}))])
 await assert.rejects(read(opts));
console.log('PASS: intake list, detail, no rows, wrong role, revocation and mismatched session');
