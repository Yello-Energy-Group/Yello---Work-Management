import assert from 'node:assert/strict';
import {reviewAccountsRegister,reconcileAssignedAccounts} from '../review/accounts-register.mjs';
import {createNativeActiveReader} from '../native-active-reader.mjs';

const today='2026-12-15';
const row={sale_id:'YEG-900001',client_name:'Fictional payment',booked_date:'2026-12-01',completed_date:null,
  due_date:'2026-12-06',invoice_no:'QA-1',invoice_cents:10000,paid_cents:10000,sourceStatus:'Sent Invoice'};
const event=(reference,date)=>({saleId:row.sale_id,invoiceId:'issue-1',reference,date,at:date+'T01:00:00Z',by:'Fictional Accounts',verified:true});
const invoice={saleId:row.sale_id,id:'issue-1',issue:event('issue','2026-12-02'),customerCents:2000,lenderCents:8000,
  lenderApproved:true,reconciled:true,receipts:[]};
const delivered={...invoice,delivery:event('delivery','2026-12-03')};
const customer={...event('co-pay','2026-12-04'),kind:'customer',amount:2000,id:'r1'};
const payout={...event('payout','2026-12-05'),kind:'lender',amount:8000,id:'r2'};
const completion=event('confirmation','2026-12-07');
const response=records=>({records,count:records.length});
function read(accountsInvoice,changes={}){
  const paid_cents=accountsInvoice?.receipts.reduce((sum,receipt)=>sum+receipt.amount,0)??row.paid_cents;
  return reviewAccountsRegister(response([{...row,paid_cents,accountsInvoice,...changes}]),row.sale_id,today).record;
}

assert.equal(read(null,{booked_date:null,approved_intake:true}).register,'New Clients');
assert.equal(read(null,{booked_date:null}).register,null);
assert.equal(read(null).issued,null);
assert.equal(read(null).customerBalance,null);
assert.equal(read(invoice).ageFrom,null);
for(const at of ['2026-12-01T12:59:59Z','2026-12-16T00:00:00Z','2026-02-30T00:00:00Z','2026-12-02']){
  assert.throws(()=>read({...invoice,issue:{...invoice.issue,at}}),{status:503});
}
assert.equal(read({...invoice,issue:{...invoice.issue,at:'2026-12-01T13:00:00Z'}}).issued,'2026-12-02');
assert.equal(read({...delivered,completion}).ageFrom,null);
assert.equal(read({...delivered,completion}).register,'Client Ready');
assert.equal(read({...delivered,receipts:[customer,payout]}).ageFrom,null);
assert.equal(read(invoice).lenderBalance,8000);
assert.equal(read({...delivered,remittanceAdvice:'pending',customerCents:0,lenderCents:10000}).ageFrom,null);
assert.equal(read({...delivered,remittanceAdvice:'pending'}).customerBalance,2000);
assert.equal(read({...delivered,receipts:[{...customer,amount:500}]}).customerBalance,1500);
assert.equal(read({...delivered,receipts:[{...payout,amount:10000}],completion}).register,'Client Ready');
assert.equal(read({...delivered,receipts:[{...payout,amount:10000}]}).ageFrom,null);
assert.equal(read({...delivered,receipts:[{...payout,amount:8100}]}).ageFrom,null);
assert.equal(read({...delivered,receipts:[customer,payout]}).ageFrom,null);
assert.equal(read({...delivered,receipts:[customer],completion}).lenderBalance,8000);
assert.equal(read({...delivered,receipts:[customer,payout],completion},{invoice_cents:null}).register,'Client Ready');
assert.equal(read({...delivered,delivery:{...delivered.delivery,verified:false}}).ageFrom,null);
assert.equal(read({...delivered,receipts:[payout]}).ageFrom,'2026-12-03');
assert.equal(read({...delivered,receipts:[{...payout,verified:false}]}).customerBalance,null);
assert.equal(read({...delivered,receipts:[customer],completion}).ageFrom,null);
assert.equal(read({...delivered,receipts:[customer],completion}).register,'Client Ready');
assert.equal(read({...delivered,receipts:[customer,payout]}).register,'Client Ready');
assert.equal(read({...delivered,receipts:[customer,payout],completion}).register,'Completed Clients');
assert.equal(read(null,{booked_date:'2025-12-31'}).register,'Previous Years');
assert.equal(read({...delivered,reconciled:false}).ageFrom,null);
assert.equal(read(delivered,{paid_cents:10000}).ageFrom,null);
assert.equal(read(delivered,{paid_cents:null}).customerBalance,null);
assert.equal(read({...delivered,receipts:[customer,payout],completion},{paid_cents:0}).register,'Client Ready');
assert.throws(()=>read({...invoice,saleId:'YEG-900002'}),{status:503});
assert.throws(()=>read({...delivered,receipts:[{...customer,saleId:'YEG-900002'}]}),{status:503});
assert.throws(()=>read({...delivered,receipts:[customer,customer]}),{status:503});
assert.throws(()=>read({...delivered,delivery:{...delivered.delivery,invoiceId:'earlier'}}),{status:503});
assert.throws(()=>reviewAccountsRegister(null,null,today),{status:403});
assert.throws(()=>reviewAccountsRegister(response([row]),'YEG-900002',today),{status:503});
assert.throws(()=>reviewAccountsRegister(response([]),row.sale_id,today),{status:404});
assert.throws(()=>reviewAccountsRegister(response([row,row]),null,today),{status:503});
assert.deepEqual(reviewAccountsRegister(response([row]),null,today).records,[read(null)]);
const verified={...delivered,receipts:[customer,payout],completion,invoiceNo:row.invoice_no,
  invoiceCents:row.invoice_cents,paidCents:row.paid_cents};
const reconcile=(rows,evidence,selection=null)=>reconcileAssignedAccounts(rows,evidence,selection,today);
assert.deepEqual(reconcile([row],[verified]).records,[reconcile([row],[verified],row.sale_id).record]);
assert.equal(reconcile([row],[verified]).records[0].register,'Completed Clients');
assert.equal(reconcile([{...row,accountsInvoice:verified}],[]).records[0].customerBalance,null);
assert.throws(()=>reconcile(null,[]),{status:403});
assert.throws(()=>reconcile([],[verified]),{status:503});
assert.throws(()=>reconcile([row],[verified,verified]),{status:503});
for(const change of [{saleId:'YEG-900002'},{invoiceNo:'QA-old'},{paidCents:0},{invoiceCents:9999}]){
  assert.throws(()=>reconcile([row],[{...verified,...change}]),{status:503});
}

// Exercise the current protected reader with only its eight columns and a fictional binding.
const actor='00000000-0000-4000-8000-000000000001',providerId='00000000-0000-4000-8000-000000000002';
const exp=Math.floor(Date.now()/1000)+60,expiresAt=exp*1000;
let finance=true,reads=0;
const native=createNativeActiveReader({
  rpc:async(name,[id])=>({status:'ok',binding:{id,userId:actor,providerId,role:'management',
    expiresAt,providerExpiresAt:expiresAt,authExpiresAt:null}}),
  unseal:()=> 'fictional',verify:()=>({sub:actor,session_id:providerId,exp}),
  async exchange(path,request){
    if(path.endsWith('/wm_identity'))return {ok:true,status:200,body:{actor,role:'management',finance,expiresAt}};
    assert.equal(path,'/rest/v1/rpc/wm_payment_register');
    const {p_sale}=JSON.parse(request.body);
    const {sourceStatus,...assigned}=row;
    reads++;
    return {ok:true,status:200,body:response(p_sale===null||p_sale===row.sale_id?[assigned]:[])};
  },
});
const get=async id=>(await native('a'.repeat(64),{area:'payments',id})).output;
assert.deepEqual((await get(null)).records,[(await get(row.sale_id)).record]);
await assert.rejects(get('YEG-900002'),{status:404});
const before=reads;
finance=false;
await assert.rejects(get(row.sale_id),{status:403});
assert.equal(reads,before);
console.log('Fictional Accounts register distinctions and protected invoice scope passed.');
