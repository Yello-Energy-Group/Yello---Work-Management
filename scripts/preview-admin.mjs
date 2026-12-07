// Start a disposable, loopback-only review with fictional orders.
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createClients} from './client-model.mjs';

import {updateAdmin} from './admin-actions.mjs';

const directory=await mkdtemp(path.join(tmpdir(),'work-admin-preview-'));
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date());
const demoUser={role:'management',actor:'Sample Admin'};
const records=createClients({soldPreview:true}).slice(0,10);

for(let index=0;index<records.length;index++){
  let r=records[index];
  r.fields['Sales Date']=today;r.fields['Grid Provider']='Example network';
  r.fields['Preferred Name']='Sample · '+r.fields['Preferred Name'];
  const act=(board,section,operation,more={})=>{r=updateAdmin(r,{revision:r.revision,board,section,operation,...more},demoUser);};
  if(process.argv.includes('--project-review')&&index<4){
    if(index>1)act('order','Order review','review');
    records[index]=r;
    continue;
  }
  act('order','Order review','review');
  act('order','Order review','approve',{confirmed:'yes'});
  if(index>1)act('order','Order review','welcome',{confirmed:'yes'});
  if(index>=5){
    const id='sample-evidence-'+index;
    await writeFile(path.join(directory,id),'Fictional evidence for workflow review only.');
    r.documents.push({id,name:'Example evidence.txt',label:'Other',type:'text/plain',bytes:43,at:new Date().toISOString()});
    act('grid','Grid application','gridApplied',{workType:'Standard',proof:id});
    if(index>=7)act('grid','Grid application','gridApproved',{proof:id,number:'DEMO-'+index});
    if(index>=8)act('grid','Grid application','notifyGrid',{confirmed:'yes'});
  }
  if(index===9){
    r.projectCompletion={installDate:today};
    r.payment={invoice:{amounts:{base:100,extra:0,stc:0}},sent:{date:today},receipts:[{kind:'client',paidOn:today,amount:100}],history:[],documents:[],followUps:[],escalations:[]};
  }
  records[index]=r;
}
await writeFile(path.join(directory,'clients.json'),JSON.stringify(records));
process.env.WORK_CRM_REVIEW_DATA_DIR=directory;
process.env.PORT??='3160';
await import('./serve.mjs');
