import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {canOpen} from '../public/work-permissions.js';

const directory=await mkdtemp(path.join(tmpdir(),'work-permissions-'));
async function as(id,fn) {
  const child=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0',
    WORK_CRM_REVIEW_USER_ID:id,WORK_CRM_REVIEW_DATA_DIR:directory,WORK_CRM_LEGACY_REVIEW:'',
    WORK_CRM_REVIEW_ROLE:'management'},stdio:['ignore','pipe','inherit']});
  try {
    let base;
    for await(const chunk of child.stdout) {
      base=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if(base) break;
    }
    assert.ok(base,'Server must report its address');
    const request=async(route,method='GET',data)=>fetch(base+'/api/'+route,{
      method,headers:{'Content-Type':'application/json'},body:data && JSON.stringify(data)});
    await fn(request);
  } finally {
    if(child.exitCode===null && child.signalCode===null){const done=once(child,'exit');child.kill();await done;}
  }
}
try {
  const companyUsers=['nivaa','nidhi','vinita','vick'];
  for (const id of [...companyUsers,'sam','reginald','daniel','rick','jack','unknown','']) {
    await as(id,async request=>{
      const session=await (await request('session')).json();
      for(const [route,permitted] of [
        ['dashboards/company-view',companyUsers.includes(id)],['reports/company-reports',companyUsers.includes(id)],
        ['dashboards/projects',['sam','reginald','vinita','vick','nidhi'].includes(id)],
        ['reports/finance',['daniel','vick','nidhi','vinita'].includes(id)],['permissions',id==='vick']]) {
        const response=await request(route);
        assert.equal(response.status,permitted?200:403,id+' '+route);
        assert.equal(canOpen(session,...route.split('/')),permitted);
        if (route==='dashboards/company-view' && permitted) {
          const {jobs}=await response.json();assert.ok(jobs.length>1);
          assert.ok(jobs.every(job=>Object.keys(job).every(key=>['client','sale','source'].includes(key))));
        }
      }
      assert.equal((await request('job-workspace')).status,403);
      assert.equal((await request('sales-orders')).status,['vick','vinita','nidhi'].includes(id)?200:403);
      if (id==='vinita') {
        const sale=await (await request('sales-orders/preview-18')).json();
        assert.ok(sale.record.fields);
        assert.ok(!Object.hasOwn(sale.record,'documentReview'));
        assert.equal((await request('clients/preview-18','POST',{action:'review-answer'})).status,403);
      }
      assert.equal((await request('completed-projects/1','POST',{action:'add-note'})).status,403);
      if(id==='nivaa') {
        assert.equal((await request('payments')).status,403);
        assert.equal((await request('job-management')).status,403);
        assert.equal((await request('clients/preview-18','POST',{action:'crossover-save'})).status,403);
      }
      if(id==='daniel') {
        assert.equal((await request('payments')).status,200);
        assert.equal((await request('clients')).status,403);
        assert.equal((await request('payments/preview-18','POST',{action:'full-completion'})).status,403);
      }
    });
  }
  let change;
  await as('vick',async request=>{
    const {people}=await (await request('permissions')).json();
    const original=people.find(p=>p.id==='sam');
    change={version:original.version,grants:{...original.grants},superAdmin:true};
    delete change.grants['dashboards/projects'];
    assert.equal((await request('permissions/sam','PUT',{...change,grants:{'reports/company':'view'}})).status,400);
    assert.equal((await request('permissions/sam','PUT',change)).status,200);
    assert.equal((await request('permissions/sam','PUT',change)).status,409);
    assert.equal((await request('permissions/vick','PUT',change)).status,403);
  });
  await as('sam',async request=>{
    assert.equal((await request('permissions')).status,200);
    assert.equal((await request('dashboards/projects')).status,403);
    assert.equal((await request('reports/projects')).status,200);
    assert.equal((await request('reports/company-reports')).status,403);
  });
  await as('vick',async request=>{
    assert.equal((await request('permissions/sam','PUT',{...change,version:1,superAdmin:false})).status,200);
  });
  await as('sam',async request=>assert.equal((await request('permissions')).status,403));
  console.log('Task 9 staff defaults, Company access, departmental scope, read-only restrictions, delegation, revocation, stale writes and persistence passed.');
} finally { await rm(directory,{recursive:true,force:true}); }
