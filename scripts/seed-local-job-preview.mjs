import {readFile,writeFile,rename} from 'node:fs/promises';
import {createClients} from './client-model.mjs';
import {createGridSamples} from '../public/grid-data.js';
const file=new URL('../output/client-review/clients.json',import.meta.url);
const records=JSON.parse(await readFile(file,'utf8'));
const examples=['Sample · Cedar Lane','Sample · Banksia Court','Sample · Wattle Road'];
for(const [i,name] of examples.entries()){
  const id='demo-job-'+(i+1);
  if(records.some(r=>r.id===id))continue;
  const r=createClients().filter(r=>r.contracts.length)[i];
  const grid=createGridSamples().find(g=>g.id===r.id);
  r.id=grid.id=id;
  for(const f of [r.fields,grid.fields])Object.assign(f,{'Client Name':name,'Preferred Name':name,'Legal Name':name,'Sale ID':'DEMO-JOB-0'+(i+1),'Lead ID':'DEMO-LEAD-0'+(i+1),'Contact 1':'','Email 1':'','Location':name});
  if(i===0){
    r.fields['Sale Submission Path']='Management Approval Submission';
    r.submissionHistory[0].path='Management Approval Submission';
  }
  Object.assign(grid.fields,{'Grid Status':i===2?'Grid Approved':'Grid Waiting','Approval Number':i===2?'DEMO-GRID-03':'','Approval Date':i===2?r.submissionHistory[0].at:null,'Meter Applied':'Waiting','Meter Date + Time':null,'Payment Done':'Pending','Payment Proof Received':null,'Install Date':null});
  grid.events=[];grid.files=[];r.gridReview=grid;
  r.events=[{id:id+'-created',at:r.submissionHistory[0].at,person:'Preview',source:'Sales Submission',action:'Sample job created for register preview.'}];
  records.unshift(r);
}
await writeFile(new URL(file.href+'.seed'),JSON.stringify(records));
await rename(new URL(file.href+'.seed'),file);
