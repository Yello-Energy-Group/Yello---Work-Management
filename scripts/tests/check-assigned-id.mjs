// Local HTTP check against the protected Work entry point and a fictional provider.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHostedServer,hostedProviderVersion} from '../hosted-runtime.mjs';
let role='finance',reads=0,mismatch=false;
const rows=['YEG-002001','WM-SALE-903','YEG-9001011'].map(sale_id=>({sale_id,client_name:'Fiction only',invoice_cents:null,paid_cents:null}));
const provider={version:hostedProviderVersion,signIn(){throw Error()},revokeSession(){throw Error()},
  verifySession:async()=>({status:'verified',actorId:'fictional',role}),
  async readAssignedInvoices({saleId}){
    reads++;
    return {status:'ok',rows:mismatch?[rows[0]]:rows.filter(r=>!saleId||r.sale_id===saleId)};
  }};
const config={host:'localhost',origin:'https://localhost'};
const srv=createHostedServer(config,provider);
srv.listen(0,'127.0.0.1');
await once(srv,'listening');
try{
  config.host='127.0.0.1:'+srv.address().port;
  const get=async (id='',status=200)=>{
    const res=await fetch('http://'+config.host+'/api/assigned-invoices'+(id?'/'+id:''),{
      headers:{cookie:'__Host-wm-session='+'x'.repeat(40)}});
    assert.equal(res.status,status,id||'list');
    return res.json();
  };
  const list=await get();
  assert.deepEqual(list.records.map(r=>r.id),rows.map(r=>r.sale_id));
  assert.deepEqual((await get('YEG-9001011')).record,list.records[2]);
  assert.equal(list.records[2].paid,null);
  await get('YEG-9001010',404);
  const before=reads;
  for(const id of ['YEG-09001011','YEG-9007199254740992','WM-SALE-9030','YEG-9001011x'])await get(id,404);
  role='rep';
  await get('YEG-9001011',403);
  assert.equal(reads,before);
  role='finance';mismatch=true;
  await get('YEG-9001011',503);
  console.log('PASS mixed assigned list, seven-digit detail, missing amounts, malformed, unassigned, mismatched and non-Finance denial');
}finally{srv.close();}
