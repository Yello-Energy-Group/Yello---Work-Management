import assert from 'node:assert/strict';
import {reviewHistoryFactory,detailDigest} from '../review/monday-history-reader.mjs';
import {historySource} from '../review/monday-history-detail.mjs';
import {createProtectedNativeUi} from '../protected-native-ui.mjs';
import {archiveHash,parseHash} from '../../public/db-routes.js';
import {scopedHistoryProvider} from '../review/monday-history-provider.mjs';
import {hostedHistory} from '../hosted-history.mjs';

const actorId='00000000-0000-4000-8000-000000000001',providerSessionId='00000000-0000-4000-8000-000000000002';
const nativeSessionId='a'.repeat(64),exp=Math.floor(Date.now()/1000)+120,expiresAt=exp*1000;
const sales='18440106617',grid='18440106270';
let grant=sales,mode='',reads=0,checks=0,role='management';
const ports={
  enabled:true,
  authorizeCurrent({boardId,token,...identity}){
    checks++;
    assert.equal(token,'fictional');
    assert.deepEqual(identity,{actorId,providerSessionId,nativeSessionId});
    if(boardId===grid&&mode==='outage')throw Error('Unavailable');
    if(boardId===grid&&mode==='wrong-scope')return {...identity,boardId:sales,status:'authorized'};
    if(boardId===grid&&mode==='expired')return {...identity,boardId,status:'unauthenticated'};
    return {...identity,boardId,status:grant===boardId||grant==='both'?'authorized':'denied'};
  },
  verifiedManifest(source){
    const {boardId}=source;
    assert.deepEqual(source,{...historySource,boardId});
    const entries=Array.from({length:boardId===sales?2029:1064},(_,i)=>{
      const id=String(i+1);
      return {id,digest:detailDigest({boardId,itemId:id,...(boardId===sales?
        {year:2024,saleDate:null,historicalRep:null,systemSize:null,retailer:null}:
        {status:'Pending',provider:null,approvalNumber:null,appliedDate:null,approvalDate:null})})};
    });
    if(mode==='duplicate')entries[1]=entries[0];
    return {...source,entries};
  },
  readSnapshot(source){
    reads++;
    const {boardId,itemId}=source;
    assert.deepEqual(source,{...historySource,boardId,itemId});
    if(mode==='withdraw')grant=null;
    const rows=Array.from({length:itemId===null?(boardId===sales?2029:1064):1},(_,i)=>({
      board_id:boardId,item_id:itemId??String(i+1),fields:boardId===sales?
        {color:['Year',mode==='edit'?'2023':'2024']}:{status:['Grid Status','Pending']}
    }));
    if(mode==='contact')rows[0].fields.contact=['Contact','fictional'];
    if(mode==='other-board')rows[0].fields.status=['Grid Status','Pending'];
    if(mode==='raw')rows[0].raw={};
    if(mode==='missing')rows.pop();
    if(mode==='swapped')rows[0].board_id=grid;
    if(mode==='extra')rows.push(rows[0]);
    return {...source,rows,...(mode==='stale'?{transferSha256:'old'}:{})};
  }
};
assert.equal(reviewHistoryFactory({...ports,enabled:false}),undefined);
assert.throws(()=>reviewHistoryFactory({...ports,verifiedManifest:null}));
const dependencies={
  rpc:async()=>({status:'ok',binding:{id:nativeSessionId,userId:actorId,providerId:providerSessionId,actor:'test',
    role,token:'sealed',expiresAt,providerExpiresAt:expiresAt,authExpiresAt:null}}),
  unseal:()=> 'fictional',verify:()=>({sub:actorId,session_id:providerSessionId,exp}),
  async exchange(path){
    assert.equal(path,'/rest/v1/rpc/wm_identity');
    return {ok:true,status:200,body:{actor:actorId,role,finance:false,expiresAt}};
  }
};
const native=reviewHistoryFactory(ports)(dependencies);
const read=async (id,archive='completedSales')=>(await native(nativeSessionId,{area:'archive',archive,id})).output;
const sale=(await read('1')).record;
assert.equal(checks,2);
assert.deepEqual(Object.keys(sale),['boardId','itemId','year','saleDate','historicalRep','systemSize','retailer']);
assert.equal((await read(null)).count,2029);
await assert.rejects(read('1','gridHistory'),{status:403});
await assert.rejects(read('99999'),{status:404});
role='rep';
await assert.rejects(read('1'),{status:403});
role='management';
assert.equal(reads,2);
for(mode of ['duplicate','missing','extra','swapped','stale','edit','raw','contact','other-board'])await assert.rejects(read('1'),{status:503});
mode='missing';
await assert.rejects(read(null),{status:503});
mode='withdraw';
await assert.rejects(read('1'),{status:403});
mode='';
grant=grid;
const list=await read(null,'gridHistory');
assert.equal(list.count,1064);
assert.deepEqual(list.records[0],(await read('1','gridHistory')).record);
assert.deepEqual(Object.keys(list.records[0]),['boardId','itemId','status','provider','approvalNumber','appliedDate','approvalDate']);
const session=async (archiveReads=true)=>{
  const ui=createProtectedNativeUi({readNative:native,archiveReads});
  let result;
  await ui.handle({method:'GET',url:'/api/session'},{writeHead(code){assert.equal(code,200);},
    end(body){result=JSON.parse(body);}},'/api/session',nativeSessionId);
  return result;
};
const expectAccess=async (...names)=>{
  const actual=await session();
  assert.deepEqual(actual,{actor:'test',role,protectedReadOnly:true,
    ...(names.length?{archives:Object.fromEntries(names.map(name=>[name,true]))}:{})});
  for(const name of ['completedSales','gridHistory']){
    const route=parseHash(archiveHash(name,'1'),role,false,actual.archives);
    assert.equal(route.archive===name,names.includes(name));
  }
};
const beforeDiscovery=reads,priorChecks=checks;
grant='both';
assert.equal((await session(false)).archives,undefined);
role='rep';
await expectAccess();
assert.equal(checks,priorChecks);
role='management';
grant=null;await expectAccess();
grant=sales;await expectAccess('completedSales');
grant=grid;await expectAccess('gridHistory');
grant='both';await expectAccess('completedSales','gridHistory');
for(mode of ['outage','wrong-scope'])await expectAccess('completedSales');
mode='expired';await assert.rejects(session(),{status:401});
mode='';grant=sales;await expectAccess('completedSales');
for(const id of [null,'1'])await assert.rejects(read(id,'gridHistory'),{status:403});
assert.equal(reads,beforeDiscovery);
mode='withdraw';
await assert.rejects(read(null),{status:403});
mode='';await expectAccess();
grant=sales;
let detailCalls=0;
const sampleReader=flag=>scopedHistoryProvider(ports.verifiedManifest,flag)({...dependencies,
  async exchange(path,options){
    if(path.endsWith('/wm_identity'))return dependencies.exchange(path);
    const args=JSON.parse(options.body);
    assert.equal(args.p_native_id,nativeSessionId);
    const boardId=args.p_board_id,itemId=args.p_item_id;
    const scope={actorId,providerSessionId,nativeSessionId,boardId};
    const ok=body=>({ok:true,status:200,body});
    if(args.p_authorize_only)return ok({...scope,status:grant===boardId?'authorized':'denied'});
    const {rows}=ports.readSnapshot({...historySource,boardId,itemId});
    const base={...scope,status:'ok',itemId,rows};
    if(path.endsWith('_exact'))return ok(base);
    assert.equal(path,'/rest/v1/rpc/wm_history_20261216_detail');
    assert.ok(itemId);
    assert.equal(Object.hasOwn(args,'p_authorize_only'),false);
    detailCalls++;
    if(mode==='revoke-files')grant=null;
    if(mode==='stale-session')base.providerSessionId=actorId;
    if(mode==='wrong-item')base.itemId='2';
    const attachments={total:4,sampled:mode==='invalid-count'?5:Number(itemId)};
    if(mode==='path')attachments.url='private';
    return ok({...base,attachments});
  }
});
const details=sampleReader(true);
const lookup=(id,reader=details)=>reader(nativeSessionId,{area:'archive',archive:'completedSales',id});
assert.equal((await lookup('1',sampleReader(false))).output.attachments,undefined);
assert.equal((await lookup(null)).output.attachments,undefined);
role='rep';await assert.rejects(lookup('1'),{status:403});role='management';
assert.equal(detailCalls,0);
const results=await Promise.all(['1','2'].map(id=>lookup(id)));
assert.deepEqual(results.map(r=>r.output.attachments),[{total:4,sampled:1},{total:4,sampled:2}]);
for(mode of ['wrong-item','path','invalid-count','stale-session'])await assert.rejects(lookup('1'),{status:503});
mode='revoke-files';await assert.rejects(lookup('1'),{status:403});
mode='';await assert.rejects(lookup('1'),{status:403});
console.log('Exact item attachment counts, concurrent reads and revocation passed.');
console.log('Archive discovery, session scope, exact membership and independent revocation checks passed.');
const until=Date.now()+60000;
const trial=hostedHistory({...dependencies,async rpc(name,args){
  if(name==='read')return dependencies.rpc();
  assert.equal(name,'archive');
  const [native,actor,provider,boardId,itemId,kind]=args;
  assert.deepEqual([native,actor,provider],[nativeSessionId,actorId,providerSessionId]);
  const scope={actorId,providerSessionId,nativeSessionId,boardId};
  if(grant!==boardId)return {...scope,status:'denied'};
  if(kind==='check')return {...scope,status:'authorized',until:mode==='expired'?1:until};
  assert.equal(kind,'read');
  if(mode==='revoke')grant=null;
  const proof=boardId===sales?'c2672b18fa8a8493c3ec9635c26f23015cf17c5e91df9c018abf662a4bf45ca8':
    '0ad0fec20a13d3504d99913bde4d52ffbc866bd0e331f375d117bb2f08f4015c';
  return {...scope,status:'ok',itemId,until,proof:mode==='stale-pin'?'':proof,
    rows:ports.readSnapshot({...historySource,boardId,itemId}).rows,
    attachments:itemId===null?null:{total:2,sampled:mode==='over'?3:1}};
}});
for(const archive of ['completedSales','gridHistory']){
  const detail=(id='1')=>trial(nativeSessionId,{area:'archive',archive,id});
  grant=null;mode='';
  await assert.rejects(detail(),{status:403});
  grant=archive==='completedSales'?sales:grid;
  assert.deepEqual((await trial(nativeSessionId,null,true)).archives,{[archive]:true});
  const result=await detail();
  assert.deepEqual(result.output.attachments,{total:2,sampled:1});
  assert.equal(result.output.record.boardId,grant);
  assert.equal(result.until,until);
  // Fictional lists cannot match the independent real-board digest.
  await assert.rejects(detail(null),{status:503});
  for(mode of ['expired','over','raw','stale-pin'])await assert.rejects(detail(),{status:503});
  mode='revoke';await assert.rejects(detail(),{status:403});
}
console.log('Private archive trial expiry, scope, pinned membership and counts passed.');
