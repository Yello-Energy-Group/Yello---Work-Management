import assert from 'node:assert/strict';
import {collectionPlan, collectionEmail, submitCollectionEmail} from './payment-collections.mjs';

const record = {fields:{'Sale ID':'QA'}, projectCompletion:{at:'2026-11-02T01:00:00Z'},
  payment:{invoice:{recipient:'qa@example.test'},sent:{at:'2026-11-03T01:00:00Z'},followUps:[],escalations:[]}};
const view = {complete:true,released:true,balance:12000,missing:[],amounts:{dueDate:'2026-11-09',balanceType:'Client'}};
const plan = day=>collectionPlan(record,view,Date.parse(day+'T01:00:00Z'));
assert.equal(plan('2026-11-15').state,'Scheduled');
const sent = [];
record.payment.collectionEmails=sent;
for(const day of ['2026-11-16','2026-11-23','2026-11-30','2026-12-07']){
  const next=plan(day);
  assert.equal(next.state,'Due');
  assert.equal(next.number,sent.length+1);
  const message=collectionEmail(record,view,next,Date.parse(day+'T01:00:00Z'));
  assert.match(message.text,/120\.00/);
  sent.push({...message,status:'Accepted by provider'});
  assert.notEqual(plan(day).state,'Due');
}
assert.equal(plan('2026-12-14').state,'Sequence complete');
record.payment.collectionEmails=[];
for(const kind of ['Conclusion recorded','Extension agreed','Contact on hold']){
  record.payment.collectionDecision={kind};
  assert.equal(plan('2026-12-14').state,kind);
}
delete record.payment.collectionDecision;
record.payment.objection='Invoice disputed';
assert.equal(plan('2026-12-14').state,'Manual review');
delete record.payment.objection;
view.balance=0;
assert.equal(plan('2026-12-14').state,'Settled');
view.balance=12000;
view.amounts.dueDate='2026-12-14';
assert.equal(plan('2026-12-14').state,'Scheduled');
view.amounts.balanceType='Finance Provider';
assert.equal(plan('2026-12-15').state,'Awaiting eligible client invoice');
globalThis.fetch=async (url,options)=>{
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.headers['Idempotency-Key'],sent[0].key);
  assert.deepEqual(JSON.parse(options.body).to,['qa@example.test']);
  return Response.json({id:'mock-receipt'});
};
assert.equal(await submitCollectionEmail(sent[0]),'mock-receipt');
console.log('Collection schedule, stop conditions and mock provider passed.');
