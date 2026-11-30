import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {advanceGrid,meterReasons,gridDocumentLabels} from '../public/grid-completion.js';

for(const sourceDates of [{},{installDate:'2020-03-01'},{paymentDate:'2020-03-02'}]){
  for(const action of ['install','payment','acknowledgeMeter','meterApplied','close','closeExempt']){
    assert.throws(()=>advanceGrid({gridApproved:true,sourceDates},{action,installDate:'2020-03-01',paymentDate:'2020-03-02'},'Admin',new Date().toISOString()),/Waiting for/);
  }
}
const dir=await mkdtemp(path.join(tmpdir(),'grid-completion-check-'));
process.env.WORK_CRM_REVIEW_DATA_DIR=dir;
process.env.WORK_CRM_GRID_APPROVALS_SNAPSHOT=path.join(dir,'snapshot.json');
process.env.WORK_CRM_REVIEW_ROLE='management';
const ids=['1001','1002','1003'];
const {createClients}=await import('./client-model.mjs');
const clients=createClients().slice(0,3);
for(const client of clients){
  client.projectCompletion={installDate:'2020-03-01',at:'2020-03-03T12:00:00Z'};
  client.payment={details:{},invoice:{amounts:{base:100,extra:0,stc:0}},sent:{date:'2020-03-01'},receipts:[{kind:'client',amount:100,paidOn:'2020-03-02'}],documents:[],history:[],followUps:[],escalations:[]};
}
await writeFile(path.join(dir,'clients.json'),JSON.stringify(clients));
await writeFile(process.env.WORK_CRM_GRID_APPROVALS_SNAPSHOT,JSON.stringify({
  board:{id:'18440106270',columns:[{id:'text_mm99a7ws',title:'NMI'}]},
  items:ids.map((id,i)=>({id,saleId:clients[i].fields['Sale ID'],name:'Workflow test '+id,column_values:{}}))
}));
const {handleClients}=await import('./client-api.mjs');
const server=http.createServer((req,res)=>handleClients(req,res,new URL(req.url,'http://localhost')));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port+'/api/grid-approvals';
try{
  for(const [i,id] of ids.entries()){
    let revision=0;
    async function send(action,fields={},expected=200){
      const res=await fetch(base+'/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,action,...fields})});
      const saved=await res.json();assert.equal(res.status,expected,JSON.stringify(saved));
      if(expected===200)revision=saved.revision;
      return saved;
    }
    const attach=label=>send('attach',{label,name:'capture.png',content:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKn8AAAAASUVORK5CYII='});
    await send('meterApplied',{},400);
    await send('urgent');
    assert.equal((await (await fetch(base)).json()).items.find(item=>item.id===id).workflow.stage,'Urgent');
    await send('normal');
    await send('setup',{existingPV:i===0?'no':'yes',reasons:i===1?[meterReasons[1]]:[],approvalType:'Standard'});
    await send('gridApplied',{},400);
    const upload=await attach(gridDocumentLabels[3]);
    assert.equal((await fetch(base+'/'+id+'/documents/'+upload.documents[0].id)).status,200);
    await send('gridApplied');await send('gridApproved',{},400);await attach(gridDocumentLabels[0]);await send('gridApproved');
    await send('note',{section:'Installation and Payment Confirmation',note:'Confirmation requested.'});
    await send('note',{note:'Stale',revision:0},409);
    if(i===1){await send('payment',{paymentDate:'2020-03-02'});await send('meterApplied',{},400);await send('install',{installDate:'2020-03-01'});}
    else{await send('install',{installDate:'2020-03-01'});await send('meterApplied',{},400);await send('payment',{paymentDate:'2020-03-02'});}
    await send('meterApplied',{},400);
    const confirmation={source:'Platform update',note:'Fictional verification for test.',meterDate:'2020-04-01'};
    if(i<2){
      await send('close',confirmation,400);
      await send('meterApplied',{},400);
      await send('acknowledgeMeter',{},400);
      const acknowledged=await send('acknowledgeMeter',{acknowledged:'yes'});
      assert.ok(acknowledged.meterAcknowledgement.actor);
      assert.equal(acknowledged.paymentDate,'2020-03-02');
      await send('meterApplied',{},400);
      if(i===0)await attach('Net Meter Application Screenshot');
      await send('meterApplied',{},400);
      const fields={appliedDate:'2020-04-01',applicationSource:'Portal',requestType:'Meter Swap'};
      if(i===1)Object.assign(fields,{name:'meter-proof.png',content:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKn8AAAAASUVORK5CYII='});
      if(i===1)fields.meterInstallDate='2020-04-14';
      const saved=await send('meterApplied',fields);
      assert.ok(saved.documents.some(d=>d.label==='Meter Work Proof'));
      assert.deepEqual(saved.meterApplication,{appliedDate:fields.appliedDate,source:'Portal',requestType:'Meter Swap',...(i===1?{installDate:'2020-04-14'}:{})});await send('close',{...confirmation,meterDate:''},400);
      await send('close',{...confirmation,source:''},400);
      await send('close',confirmation);
    }else{
      await attach(gridDocumentLabels[4]);await send('meterApplied',{},400);
      await send('closeExempt',{source:'',note:''},400);await send('closeExempt',confirmation);
    }
    const list=await (await fetch(base)).json();
    const persisted=list.items.find(item=>item.id===id).workflow;
    assert.ok(persisted.closed);assert.equal(persisted.history.find(e=>e.note==='Confirmation requested.').section,'Confirmation');
    assert.equal(persisted.revision,revision);
  }
  console.log('Grid completion API passed: standard, existing PV with upgrade, exemption, evidence, notes, concurrency, stage gates and closure.');
}finally{
  await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});
}
