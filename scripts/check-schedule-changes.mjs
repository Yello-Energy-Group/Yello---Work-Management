import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {sampleWorkflowClients} from './workflow-samples.mjs';
import {changes,compareJobs} from '../public/schedule-priority.js';
import {releasedJob,makePlan,sydneyToday} from '../public/project-plan.js';

const temp=await mkdtemp(join(tmpdir(),'allocation-check-'));
Object.assign(process.env,{WORK_CRM_REVIEW_DATA_DIR:temp,WORK_CRM_PROJECTS_USER_IDS:'coordinator',WORK_CRM_PROJECTS_MANAGER_USER_IDS:'manager'});
await writeFile(join(temp,'clients.json'),JSON.stringify(sampleWorkflowClients(true)));
const {handleClients}=await import('./client-api.mjs');
let actor='coordinator';
const server=createServer((req,res)=>handleClients(req,res,new URL(req.url,'http://localhost'),{actor,role:'management'}));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
  const url='http://127.0.0.1:'+server.address().port+'/api/';
  const records=async()=> (await (await fetch(url+'job-management')).json()).records;
  const id='preview-install-8001';
  const read=async()=> (await records()).find(r=>r.id===id);
  const post=async(action,extra={},ok=true)=>{
    const revision=(await read()).revision;
    const res=await fetch(url+'job-workspace/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,revision,reason:'Test change',...extra})});
    const data=await res.json();
    assert.equal(res.ok,ok,data.error||action);
    return data;
  };
  const plan=async()=>makePlan((await records()).filter(r=>!r.projectCompletion).map(releasedJob),sydneyToday());
  await post('schedule-priority',{priority:'On Hold'});
  assert(!(await plan()).some(v=>v.job.id===id));
  await post('schedule-priority',{priority:'Critical'});
  assert.equal((await records()).map(releasedJob).sort(compareJobs)[0].id,id);
  const proposal=(await plan()).filter(v=>v.job.id===id).map(({date,work,people})=>({date,work,people}));
  await post('front-jobs-pick',{proposal});
  const {date,people}=proposal[0];
  const crew=people.filter(p=>p!=='Matt'&&p!=='Shane');
  const save=(who,ok=true)=>{
    const people=[who,...crew];
    return post('schedule',{date,visitDates:[date],crew:people.join(', '),visitCrews:[people]},ok);
  };
  await save('Matt');await save('Matt');
  assert.equal(changes(await read()),0);
  await save('Shane');await save('Matt');await save('Shane');
  assert.equal(changes(await read()),3);
  await save('Matt',false);
  await post('unlock-schedule',{},false);
  actor='manager';
  await post('unlock-schedule');
  actor='coordinator';
  await save('Matt');
  assert.equal(changes(await read()),4);
  await save('Shane',false);
  assert.equal((await read()).scheduleHistory.at(-1).previous[0].people[0],'Shane');
  console.log('Priority, hold, revision history and single-use manager unlock passed');
}finally{server.close();}
