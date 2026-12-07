// Start a disposable, loopback-only review with fictional projects.
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createClients} from './client-model.mjs';
import {createSampleOrders,sampleOrders} from '../public/sample-orders.js';
import {updateAdmin} from './admin-actions.mjs';

const directory=await mkdtemp(path.join(tmpdir(),'work-admin-preview-'));
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date());
const [year,month]=today.split('-').map(Number);
const lastMonth=new Date(Date.UTC(year,month-2,15)).toISOString().slice(0,10);
const names=[...sampleOrders.map(order=>order.fields['Client Name']),'Freya Mason','Hugo Bell','Ivy Brooks','Kai Foster','Leila Grant','Alex Finch','Casey Reed','Harriet West','Blair Lane','Ash Clarke'];
const orders=createSampleOrders(names);
for(const [index,{fields}] of orders.entries()){
  const saleDate=index>=20?lastMonth:today;
  fields['Sales Date']=saleDate;
  fields['Last Update']=saleDate+'T00:00:00Z';
  fields['Grid Provider']=['Ausgrid','Endeavour Energy','Essential Energy'][index%3];
}
const records=createClients({soldPreview:true,orders});
const demoUser={role:'management',actor:'Sample Admin'};

for(let index=0;index<records.length;index++){
  let r=records[index];
  r.fields['Preferred Name']='Sample · '+r.fields['Preferred Name'];
  const act=(board,section,operation,more={},at)=>{r=updateAdmin(r,{revision:r.revision,board,section,operation,...more},demoUser,at);};
  const archived=index>=20;
  const reviewTime=archived?lastMonth+'T01:00:00Z':undefined;
  if(index>=5)act('order','Order review','review',{},reviewTime);
  if(index>=10){
    act('order','Order review','approve',{confirmed:'yes'},archived?lastMonth+'T02:00:00Z':undefined);
    if(index>=12)act('order','Order review','welcome',{confirmed:'yes'},archived?lastMonth+'T03:00:00Z':undefined);
    if(index>=15){
      const gridTime=index>=30?lastMonth+'T04:00:00Z':undefined;
      const id='sample-evidence-'+index;
      const content='Fictional evidence for workflow review only.';
      await writeFile(path.join(directory,id),content);
      r.documents.push({id,name:'Example evidence.txt',label:'Other',type:'text/plain',bytes:Buffer.byteLength(content),at:new Date().toISOString()});
      act('grid','Grid application','gridApplied',{workType:'Standard',proof:id,australia:'yes'},gridTime);
      if(index>=18)act('grid','Grid application','gridApproved',{proof:id,number:'DEMO-'+index},gridTime);
      if(archived)act('grid','Grid application','notifyGrid',{confirmed:'yes'},gridTime);
    }
    if(index>=15){
      r.projectCompletion={installDate:today};
      r.payment={invoice:{amounts:{base:100,extra:0,stc:0}},sent:{date:today},receipts:[{kind:'client',paidOn:today,amount:100}],history:[],documents:[],followUps:[],escalations:[]};
    }
  }
  if(index>=15){
    r.fields['Retailer Name']=['Sample Energy','Example Power','Demo Electricity'][index%3];
    r.fields['Existing PV']=index%3===0?'yes':'no';
    if(index>=18){
      act('meter','Confirmation','confirmMeter',{confirmed:'yes',existingPV:r.fields['Existing PV'],dcSystem:'yes',analog:index%6===0?'Old analog meter requires a smart meter upgrade':''});
      if(index%6===0||index%3!==0){
        act('meter','Meter application','applyMeter',{proof:'sample-evidence-'+index,appliedDate:today,applicationSource:'Portal',requestType:'Meter Swap'});
        if(index%2===0)act('meter','Meter application','finishMeter',{source:'Platform update',meterDate:today,details:'Fictional retailer outcome'});
      }
    }
    if(index>=25)act('meter','Confirmation','approveMeterCompletion',{confirmed:'yes'});
  }
  if(index>=17){
    const createdAt=r.adminWork.grid.gridApplied;
    const stc=r.adminWork.stc={createdAt,createdBy:demoUser.actor,reference:'DEMO-STC-'+(index+1)};
    const proof='sample-stc-'+index,content='Fictional BridgeSelect application evidence.';
    await writeFile(path.join(directory,proof),content);
    r.documents.push({id:proof,name:stc.reference+'.txt',label:'STC supporting evidence',type:'text/plain',bytes:Buffer.byteLength(content),at:createdAt});
    stc.proof=proof;
    if(index>=18)stc.electricianName=['Matthew','Shane','Scott'][index%3];
    if(index>=19)stc.lockedElectrician=stc.electricianName;
    if(index>=23)stc['STC Submission Date']=today;
    if(index>=25){
      stc['STC Approved Date']=today;
      (r.adminWork.finished??={}).stc=today;
    }
  }
  records[index]=r;
}
await writeFile(path.join(directory,'clients.json'),JSON.stringify(records));
process.env.WORK_CRM_REVIEW_DATA_DIR=directory;
process.env.PORT??='3160';
await import('./serve.mjs');
