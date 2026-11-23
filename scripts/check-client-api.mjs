import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {CHECKS,productLines} from '../public/crossover-policy.js';
import {directMatchRequest} from '../public/direct-match.js';
import {inputDate} from '../public/grid-model.js';
const base='http://127.0.0.1:3115';
const directory=path.resolve('output',`api-test-${Date.now()}`);
const child=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'3115',WORK_CRM_REVIEW_DATA_DIR:directory,WORK_CRM_PAYMENT_REVIEW_AUTHORITY:'senior-management'},stdio:'pipe',windowsHide:true});
let bootOutput='';child.stdout.on('data',chunk=>bootOutput+=chunk);child.stderr.on('data',chunk=>bootOutput+=chunk);
try{
  let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(base+'/api/session')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(ready,'API did not start: '+bootOutput);
  const request=async(url,body)=>{const response=await fetch(base+url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});return {status:response.status,value:await response.json()};};
  assert.equal((await request('/api/clients',{})).status,405);
  let result=await request('/api/clients/preview-01'),record=result.value.record;assert.equal(record.documents.length,0);
  const noFile=await request('/api/clients/preview-01/documents',{revision:record.revision,label:'Meter Pic',name:'meter.txt',content:''});assert.equal(noFile.status,400);
  assert.equal((await request('/api/clients/preview-01')).value.record.documents.length,0);
  const uploaded=await request('/api/clients/preview-01/documents',{revision:record.revision,label:'Meter Pic',name:'meter.txt',content:Buffer.from('Sample meter evidence').toString('base64')});assert.equal(uploaded.status,200);record=uploaded.value.record;assert.equal(record.documents[0].label,'Meter Pic');
  const fileResponse=await fetch(base+`/api/clients/preview-01/documents/${record.documents[0].id}`);assert.equal(await fileResponse.text(),'Sample meter evidence');
  const note=await request('/api/clients/preview-01',{revision:record.revision,action:'add-note',note:'Shared API test note'});assert.equal(note.status,200);
  const repView=await request('/api/rep-clients/preview-01');assert.equal(repView.value.record.events.at(-1).action,'Shared API test note');
  assert.equal((await request('/api/rep-clients/preview-02')).status,404);
  const signed=(await request('/api/clients/preview-13')).value.record;
  const direct=await request('/api/clients/preview-13',{revision:signed.revision,action:'save-profile',page:'Price',fields:{'Total Price':'1'}});assert.equal(direct.status,400);
  assert.deepEqual((await request('/api/clients/preview-13')).value.record.contracts,signed.contracts);
  const cross=await fetch(base+'/api/clients/preview-01',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://unrelated.example'},body:'{}'});assert.equal(cross.status,403);
  let job=(await request('/api/clients/preview-18')).value.record;
  const changeJob=async(action,body={})=>{const result=await request('/api/clients/preview-18',{revision:job.revision,action,...body});assert.equal(result.status,200,result.value.error);job=result.value.record;};
  const completedAt=new Date(Date.now()-3600000).toISOString();
  await changeJob('crossover-save',{key:'order',evidence:{owner:'API Test Admin'}});
  const grid=structuredClone(job.gridReview);grid.fields['Grid Status']='Grid Approved';
  grid.files.push({id:'api-grid-source',name:'Grid proof.txt',group:'grid',sample:false});
  await changeJob('save-grid-review',{grid,expectedGridUpdate:job.gridReview.fields['Last Update']});
  const imported=await request('/api/clients/preview-18/documents',{revision:job.revision,label:'Grid + Meter File',gridFileId:'api-grid-source',name:'Grid proof.txt',content:Buffer.from('Fictional Grid approval source for this API test.').toString('base64')});assert.equal(imported.status,200);job=imported.value.record;assert.equal(job.documents.at(-1).gridSourceFileId,'api-grid-source');
  const beforeImport=job.documents.length;
  const invalidImport=await request('/api/clients/preview-18/documents',{revision:job.revision,label:'Grid + Meter File',gridFileId:'not-a-source',name:'Bad source.txt',content:Buffer.from('Not a Grid source.').toString('base64')});assert.equal(invalidImport.status,400);assert.equal((await request('/api/clients/preview-18')).value.record.documents.length,beforeImport);
  await changeJob('crossover-save',{key:'stc',evidence:{owner:'STC Admin',creator:'STC Creator',platform:'Bridgeselect',reference:'SAMPLE-STC',completedAt}});
  await changeJob('crossover-save',{key:'inventory',evidence:{owner:'Warehouse Admin',reference:'SAMPLE-PO',status:'Prepared',completedAt,lines:productLines(job).map(p=>({quantity:p.quantity,packed:p.quantity,matched:true}))}});
  await changeJob('crossover-save',{key:'extras',evidence:{items:job.contracts.at(-1).extras.map(()=>({organised:true,owner:'Extras Admin',reference:'SAMPLE-EXTRA',completedAt}))}});
  for(const label of ['Identification','Electricity Bill','Grid + Meter File','Battery Location','Other','Other']){
    const result=await request('/api/clients/preview-18/documents',{revision:job.revision,label,name:'Sample review evidence.txt',content:Buffer.from('Fictional source for API review testing.').toString('base64')});assert.equal(result.status,200);job=result.value.record;
  }
  await changeJob('save-profile',{page:'Grid Details',fields:{NMI:'43123456789'}});
  await changeJob('review-contract-date',{date:'2026-10-22',documentId:job.documents.find(d=>d.label==='Signed Contract').id});
  await changeJob('review-start');
  const legalItem=job.documentReview.rounds.at(-1).items.find(i=>i.id==='field-Legal Name'),directMatched=directMatchRequest(job,legalItem,job.documents.find(d=>d.label==='Identification').id);
  await changeJob(directMatched.action,directMatched);assert.equal((await request('/api/clients/preview-18')).value.record.documentReview.rounds.at(-1).answers[legalItem.id].state,'Checked');
  await changeJob('review-draft',{itemId:legalItem.id,note:'Checkbox unchecked.'});assert.equal(job.documentReview.rounds.at(-1).answers[legalItem.id],undefined);
  for(const item of job.documentReview.rounds.at(-1).items){const source=job.documents.find(d=>item.sources.includes(d.label));await changeJob('review-answer',{itemId:item.id,state:item.optional?'Not Applicable':'Checked',documentId:source?.id,location:'Sample section 1',note:item.optional?'Not sold or not applicable in this fixture.':'API fixture reviewed',comparisons:(item.comparisons||[]).map(proof=>({documentId:job.documents.find(d=>d.id!==source?.id&&proof.sources.includes(d.label)&&(!proof.documentId||d.id===proof.documentId))?.id,location:'Sample comparison section 1'}))});}
  await changeJob('review-finalise');
  for(const key of CHECKS)await changeJob('crossover-check',{key});
  assert.equal((await request('/api/job-management')).value.records.length,0,'All green must not automatically release');
  const timerDirectory=path.join(directory,'reminder-restart');await mkdir(timerDirectory,{recursive:true});
  const dueJob=structuredClone(job);dueJob.crossover.readyWindow.readyAt=new Date(Date.now()-25*3600000).toISOString();dueJob.crossover.readyWindow.dueAt=new Date(Date.now()-3600000).toISOString();
  await writeFile(path.join(timerDirectory,'clients.json'),JSON.stringify([dueJob]));
  for(let boot=0;boot<2;boot++){
    const timerChild=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'3117',WORK_CRM_REVIEW_DATA_DIR:timerDirectory},stdio:'pipe',windowsHide:true});
    try{
      let result;for(let i=0;i<40;i++){try{const response=await fetch('http://127.0.0.1:3117/api/clients/preview-18');if(response.ok){result=await response.json();break;}}catch{}await new Promise(r=>setTimeout(r,100));}
      assert.ok(result,'Reminder test server did not start');assert.equal(result.record.crossover.interactions.length,2,'Restart must not duplicate overdue reminders');assert.ok(result.record.crossover.interactions.every(i=>i.kind==='submission-reminder'&&i.status.startsWith('Queued')));
    }finally{const stopped=new Promise(resolve=>timerChild.once('exit',resolve));timerChild.kill();await stopped;}
  }
  await changeJob('crossover-prepare-submission');let token=job.crossover.confirmation.token;
  await changeJob('crossover-cancel-submission',{token});assert.equal((await request('/api/job-management')).value.records.length,0);
  await changeJob('crossover-prepare-submission');token=job.crossover.confirmation.token;
  await changeJob('crossover-submit',{token,confirmed:true});
  assert.deepEqual((await request('/api/job-management')).value.records.map(r=>r.id),['preview-18']);
  assert.equal(job.crossover.interactions.length,2);assert.ok(job.crossover.interactions.every(i=>i.status.startsWith('Queued')));
  assert.equal((await request('/api/clients/preview-18',{revision:job.revision,action:'crossover-submit',token,confirmed:true})).status,400);
  const paymentPath='/api/payments/preview-18';
  const currentDay=inputDate(new Date().toISOString()).slice(0,10);
  assert.equal((await request(paymentPath)).status,404,'Crossover alone must not create a payment record');
  const bookingPath='/api/job-management/preview-18/booking';
  assert.equal((await request(bookingPath,{revision:job.revision,date:'2026-02-30'})).status,400);
  const booked=await request(bookingPath,{revision:job.revision,date:currentDay});
  assert.equal(booked.status,200,booked.value.error);
  assert.equal(booked.value.record.installBooking.date,currentDay);
  assert.equal((await request(bookingPath,{revision:job.revision,date:currentDay})).status,400,'Stale booking must not change the job');
  let payment=(await request(paymentPath)).value.record;
  assert.equal(payment.status,'Install Scheduled');assert.equal(payment.bookedDate,currentDay);
  assert.equal((await request('/api/payments')).value.records.length,1);
  const pay=async(body,suffix='')=>{
    const out=await request(paymentPath+suffix,{revision:payment.revision,...body});
    assert.equal(out.status,200,out.value.error);payment=out.value.record;
  };
  await pay({action:'full-completion',evidence:'Sample completion reference'});assert.equal(payment.status,'Missing Data');
  await pay({action:'save-details',base:'1200.20',extra:'50.30',stc:'300',balanceType:'Split',dueDate:currentDay,extrasConfirmed:true,stcSignature:'Verified sample signature'});
  for(const label of ['CCEW','Owner Manual','Invoice'])await pay({label,name:'Sample.txt',content:Buffer.from('Sample payment package').toString('base64')},'/documents');
  assert.equal(payment.status,'Invoice to Send');assert.equal(payment.totalInvoice,125050);assert.equal(payment.total,155050);
  await pay({action:'prepare-invoice',recipient:'client@example.test',confirm:true});assert.equal(payment.status,'Invoice to Send');
  const draft=await fetch(base+paymentPath+'/invoice-email');assert.equal(draft.status,200);
  const emailText=await draft.text();assert.match(emailText,/To: client@example\.test/);assert.equal((emailText.match(/Content-Disposition: attachment/g)||[]).length,3);
  await pay({action:'record-invoice-sent',sentDate:currentDay,reference:'Sample delivery reference',confirm:true});assert.equal(payment.status,'Invoice Sent');
  await pay({action:'receipt',kind:'stc',amount:'300',reference:'STC1',paidOn:currentDay});assert.equal(payment.balance,125050);assert.equal(payment.netMeterReadyAt,undefined);
  await pay({action:'receipt',kind:'client',amount:'500',reference:'PARTIAL1',paidOn:currentDay});assert.equal(payment.balance,75050);
  await pay({action:'objection',reason:'Sample payment objection'});assert.equal(payment.status,'Payment Objection');
  await pay({action:'escalate',owner:'Sample Manager',reason:'Route to manager',nextDate:currentDay});
  await pay({action:'escalate',owner:'Sample Manager',reason:'Record authorised decision',nextDate:currentDay,decision:'Higher management follow-up'});assert.equal(payment.escalations.length,2);
  await pay({action:'follow-up',channel:'Phone',outcome:'Spoke with the client',nextDate:currentDay});
  await pay({action:'receipt',kind:'client',amount:'750.50',reference:'FINAL1',paidOn:currentDay});assert.equal(payment.status,'Client Paid');
  job=(await request('/api/clients/preview-18')).value.record;
  assert.equal(job.paymentHandoff.at,payment.netMeterReadyAt);
  assert.equal((await request('/api/job-management')).value.records.length,1,'Payment metadata must not invalidate crossover');
  await changeJob('correction-create',{confirmed:true,itemId:'field-Height',request:'Confirm updated height.',assignedTo:'Rep',requiresSignedChange:true});const updateCorrectionId=job.reviewCorrections.at(-1).id;
  await changeJob('review-request-change',{itemId:'field-Height',value:'Double',reason:'Accepted signed height correction.'});const updateChangeId=job.changes.at(-1).id,originalSnapshot=structuredClone(job.contracts[0]);
  const replacementFile=await request('/api/clients/preview-18/documents',{revision:job.revision,label:'Signed Contract',name:'Replacement signed source.txt',content:Buffer.from('Fictional replacement signed source for API testing.').toString('base64')});assert.equal(replacementFile.status,200);job=replacementFile.value.record;
  await changeJob('correction-prepare-update',{correctionId:updateCorrectionId,changeId:updateChangeId,documentId:job.documents.at(-1).id,signedDate:'2026-10-23',acceptanceReference:'Verified API fixture replacement acceptance',acceptanceConfirmed:true,resolution:'Accepted height revision.'});
  const updateToken=job.reviewCorrections.at(-1).updateConfirmation.token;assert.equal(job.contracts.length,1,'Update preview cannot apply the new version.');
  assert.equal((await request('/api/clients/preview-18',{revision:job.revision,action:'correction-confirm-update',correctionId:updateCorrectionId,token:'wrong',confirmed:true})).status,400);
  await changeJob('correction-confirm-update',{correctionId:updateCorrectionId,token:updateToken,confirmed:true});assert.equal(job.fields.Height,'Double');assert.deepEqual(job.contracts[0],originalSnapshot);assert.equal(job.contracts.length,2);
  await changeJob('save-profile',{page:'Project Details',fields:{'Site Visit Notes':'API test changed access'}});
  assert.equal((await request('/api/job-management')).value.records.length,0);assert.ok(job.crossover.interactions.every(i=>i.status.startsWith('Cancelled')));
  assert.equal(job.paymentHandoff,undefined,'An invalidated handover must not appear in Grid');
  let revisionJob=(await request('/api/clients/preview-13')).value.record;
  const internal=await request('/api/clients/preview-13/documents',{revision:revisionJob.revision,label:'Other',name:'Internal stock source.txt',content:Buffer.from('Internal stock counts must not be shown to the rep.').toString('base64')});assert.equal(internal.status,200);revisionJob=internal.value.record;const internalId=revisionJob.documents.at(-1).id;
  let correctionResult=await request('/api/clients/preview-13',{revision:revisionJob.revision,action:'review-start'});assert.equal(correctionResult.status,200);revisionJob=correctionResult.value.record;
  correctionResult=await request('/api/clients/preview-13',{revision:revisionJob.revision,action:'correction-create',confirmed:true,itemId:'field-Roof Type',request:'Confirm the roof against the source.',assignedTo:'Rep'});assert.equal(correctionResult.status,200);revisionJob=correctionResult.value.record;const correctionId=revisionJob.reviewCorrections[0].id;
  correctionResult=await request('/api/clients/preview-13',{revision:revisionJob.revision,action:'correction-message',correctionId,message:'Please confirm the roof using the site file.',waitingFor:'Rep'});assert.equal(correctionResult.status,200);revisionJob=correctionResult.value.record;
  const repChild=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'3116',WORK_CRM_REVIEW_DATA_DIR:directory,WORK_CRM_REVIEW_ROLE:'rep'},stdio:'pipe',windowsHide:true});
  try{
    const repBase='http://127.0.0.1:3116';let repReady=false;for(let i=0;i<40;i++){try{repReady=(await fetch(repBase+'/api/session')).ok;if(repReady)break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.ok(repReady);
    const repList=await(await fetch(repBase+'/api/clients')).json();assert.ok(repList.records.length<25);assert.ok(repList.records.every(r=>r.fields['Rep Name']==='Jack'));
    assert.equal((await fetch(repBase+'/api/job-management')).status,403);
    assert.equal((await fetch(repBase+'/api/payments')).status,403);
    let repRecord=await(await fetch(repBase+'/api/clients/preview-13')).json();repRecord=repRecord.record;assert.ok(!repRecord.documents.some(d=>d.id===internalId));assert.equal(repRecord.reviewCorrections[0].id,correctionId);
    assert.equal((await fetch(repBase+'/api/clients/preview-13/documents/'+internalId)).status,404);
    const repPost=async(path,body)=>{const response=await fetch(repBase+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:repRecord.revision,...body})});return {status:response.status,value:await response.json()};};
    assert.equal((await repPost('/api/clients/preview-13',{action:'save-profile',page:'Project Details',fields:{'Roof Type':'Metal'}})).status,400);
    assert.equal((await repPost('/api/clients/preview-13',{action:'correction-message',correctionId,message:'Pretend Admin',waitingFor:'Admin'})).status,400);
    assert.equal((await repPost('/api/clients/preview-13',{action:'correction-prepare-update',correctionId,changeId:'fake',resolution:'Rep update'})).status,400);
    assert.equal((await repPost('/api/clients/preview-13/documents',{label:'Other',name:'Unscoped.txt',content:Buffer.from('Unscoped').toString('base64')})).status,400);
    const repUpload=await repPost('/api/clients/preview-13/documents',{label:'Other',correctionId,name:'Rep clarification.txt',content:Buffer.from('Fictional rep source clarification.').toString('base64')});assert.equal(repUpload.status,200);repRecord=repUpload.value.record;const responseFile=repRecord.documents.at(-1);assert.equal(responseFile.responseForCorrectionId,correctionId);
    const reply=await repPost('/api/clients/preview-13',{action:'correction-respond',correctionId,response:'The original roof type is correct.',proposed:revisionJob.fields['Roof Type'],evidenceIds:[responseFile.id],status:'Resolved'});assert.equal(reply.status,200);assert.equal(reply.value.record.reviewCorrections[0].status,'Responded');assert.equal(reply.value.record.reviewCorrections[0].messages.length,1);assert.equal(reply.value.record.reviewCorrections[0].waitingFor,'Admin');assert.deepEqual(reply.value.record.contracts,revisionJob.contracts);
    const forged=await fetch(repBase+'/api/clients/preview-13',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:signed.revision,role:'management',actor:'Forged Manager',action:'decide-change',changeId:'fake',decision:'Approved'})});assert.notEqual(forged.status,200);assert.match((await forged.json()).error,/Management permission/);
  }finally{repChild.kill();}
  console.log('Client API checks passed: shared history, file evidence, permissions, seven-stage YES/NO gating, queued channels, persisted 24-hour reminder catch-up without restart duplicates, and stale handover withdrawal.');
}finally{child.kill();}
