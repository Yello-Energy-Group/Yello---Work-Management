import assert from 'node:assert/strict';
import {sampleWorkflowClients} from './workflow-samples.mjs';
import {managerWork,weekCoverage} from '../public/manager-work.js';
import {updateClient} from './client-model.mjs';

import {installationApproved} from '../public/crossover-policy.js';
const clients=sampleWorkflowClients();
assert(!installationApproved(clients[3]));
assert(installationApproved(clients[4]));
const invalid=structuredClone(clients[4]);
invalid.crossover.release.id='different-release';
assert(!installationApproved(invalid));
assert(!managerWork([invalid],[],{},'2026-12-16').rows.some(t=>t.dept==='projects'));
const today='2026-12-16';
function snapshot(){
  return managerWork(clients,[],{},today).rows;
}
const initial=snapshot();
const systems=initial.filter(t=>t.notification&&t.dept==='systems');
assert.equal(systems.length,3);
assert.equal(new Set(systems.map(t=>t.r.id)).size,3);
assert(initial.some(t=>t.r===clients[0]&&t.dept==='admin'&&t.area==='Order'));
assert(!initial.some(t=>t.r===clients[0]&&t.dept!=='admin'));
assert(initial.some(t=>t.r===clients[1]&&t.dept==='finance'&&t.area==='Price & Extras'));
assert(initial.some(t=>t.dept==='projects'&&t.url.includes('/client/')));
assert(!initial.some(t=>t.r===clients[1]&&t.dept==='projects'));
const change=(body,context={role:'management',actor:'Systems',systemsReview:true})=>{
  clients[1]=updateClient(clients[1],{revision:clients[1].revision,...body},context);
};
change({action:'crossover-verify',key:'order'});
assert(snapshot().some(t=>t.r===clients[1]&&t.url.endsWith('check-products')));
change({action:'crossover-finding',step:'raise',team:'Admin',key:'products',kind:'Correction + Training Required',category:'Brand',note:'Correct the product',employee:'Coordinator',procedure:'Check contract',training:'Check model too'});
assert(snapshot().some(t=>t.dept==='admin'&&t.risk&&t.area==='Correction'));
assert(snapshot().some(t=>t.dept==='systems'&&t.area==='Training'));
change({action:'crossover-finding',step:'respond',id:clients[1].crossover.findings[0].id,note:'Updated product evidence'},{role:'management',actor:'Coordinator'});
assert(snapshot().some(t=>t.dept==='systems'&&t.status==='Resubmitted'&&t.url.endsWith('check-products')));
assert(!snapshot().some(t=>t.area==='Correction'));
const invoice={id:clients[7].id,amounts:{base:5000},sent:{date:'2026-12-01'},balance:5000,invoice:{amounts:{dueDate:'2026-12-20'}}};
const payment=()=>managerWork(clients,[invoice],{},today).rows.find(t=>t.area==='Payments');
assert.equal(payment().risk,false);
invoice.invoice.amounts.dueDate='2026-12-15';
assert.equal(payment().status,'Overdue');
const week=weekCoverage([{date:today,people:['Matt','Venus'],job:{}}],{},today);
assert.equal(week.length,7);
assert.equal(week[0].resources[0],'Planned');
assert.equal(week[0].resources[4],'Planned');
assert.equal(week[3].resources[0],'Off');
console.log('Manager dashboard checks passed for review routing, corrections, training, release gates and roster coverage.');

const {dashboardScope,dashboardData,financeDashboard}=await import('./manager-dashboard.mjs');
const env={WORK_CRM_ADMIN_USER_IDS:'a',WORK_CRM_PROJECTS_USER_IDS:'p',WORK_CRM_ACCOUNTS_REVIEW_USER_IDS:'f',WORK_CRM_COMPANY_USER_IDS:'c'};
const scopeFor=actor=>dashboardScope({actor,role:'management'},env);
assert.equal(scopeFor('c'),'company');
assert.equal(dashboardScope({systemsReview:true,role:'management'},env),'systems');
assert.equal(scopeFor('other'),null);
assert.equal(dashboardScope({role:'rep',actor:'c'},env),null);
assert.equal(dashboardScope({role:'management',actor:'a'},{...env,WORK_CRM_PROJECTS_USER_IDS:'a'}),null);
for(const [user,expected] of Object.entries({a:'admin',p:'projects',f:'finance'})){
  assert.equal(scopeFor(user),expected);
  const result=dashboardData(expected,clients,[invoice],{});
  assert(result.rows.length>0);
  assert(result.rows.every(t=>t.dept===expected&&!t.r.contracts&&!t.r.crossover&&!t.r.events));
  assert.equal(result.week.length,expected==='projects'?7:0);
}
const company=dashboardData(scopeFor('c'),clients,[invoice],{});
assert.deepEqual(company.rows,dashboardData('systems',clients,[invoice],{}).rows);
assert.equal(financeDashboard([],today).rows.length,0);
assert.throws(()=>dashboardData(null,clients,[],{}));
console.log('Dashboard checks passed for departmental isolation, missing and conflicting roles, and shared company oversight.');

const {assignedDashboard}=await import('../public/manager-dashboard.js');
assert.throws(()=>assignedDashboard({scope:'unknown'}),/no assigned/);
for(const scope of ['company','systems','admin','projects','finance']){
  const data=dashboardData(scope,clients,[invoice],{});
  const view=assignedDashboard(data);
  assert.equal(view.key,scope);
  assert.equal(view.id,scope==='finance'?'accounts':scope);
  assert.equal(Boolean(view.performance),scope==='company');
  assert.deepEqual(view.rows,data.rows);
  const expected=scope==='company'?['company','systems','admin','projects','finance']:scope==='systems'?['systems','admin','projects','finance']:[scope];
  assert.deepEqual(view.choices.map(v=>v.role),expected);
  for(const role of ['company','systems','admin','projects','finance']){
    const selected=assignedDashboard(data,role==='finance'?'accounts':role);
    assert.equal(selected.key,expected.includes(role)?role:scope);
    assert.deepEqual(selected.choices.map(v=>v.role),expected);
    const tabs=selected.key==='company'?['company','systems','admin','projects','accounts']:
      selected.key==='systems'?['systems','admin','projects','accounts']:[];
    assert.deepEqual(selected.tabs.map(v=>v.id),tabs,scope+' viewing '+role);
    for(const target of ['company','systems','admin','projects','accounts']){
      const nested=assignedDashboard(data,selected.id,target);
      assert.equal(nested.id,selected.id);
      assert.equal(nested.selected,tabs.includes(target)?target:selected.id);
      assert.deepEqual(nested.tabs.map(t=>t.id),tabs);
      assert.equal(Boolean(nested.performance),nested.selected==='company');
      if(!['company','systems'].includes(nested.selected))assert(nested.rows.every(t=>t.dept===nested.key));
    }
    assert.equal(Boolean(selected.performance),selected.key==='company');
    if(!['company','systems'].includes(selected.key))assert(selected.rows.every(t=>t.dept===selected.key));
  }
}
const {managerPerformance}=await import('./manager-dashboard.mjs');
const review={by:'Reviewer',at:'2026-11-30T14:00:00Z',key:'order'};
const example={crossover:{checkHistory:[review,review],systemsChecks:{order:review},findings:[{history:[{...review,action:'Verified'}]}],submission:{...review,workflow:'cross-bridge',invalidatedAt:review.at}}};
assert.deepEqual(managerPerformance([example],'2026-12-15'),{month:'2026-12',checks:1,reviewed:1,corrections:1,releases:0});
console.log('Dashboard access matrix verified for all five roles.');

const {dashboardActivity}=await import('./manager-dashboard.mjs');
const activitySample=['Grid Management','Payment Management','Job Booking','Job Crossover'].map(source=>({source,at:'2026-12-17'}));
for(const [scope,source] of [['admin','Grid Management'],['finance','Payment Management'],['projects','Job Booking']]){
  assert.deepEqual(dashboardActivity(scope,scope,activitySample).map(e=>e.source),[source]);
  assert.equal(dashboardActivity(scope,'systems',activitySample),null);
  assert.equal(dashboardActivity('systems',scope,activitySample).length,1);
}
assert.equal(dashboardActivity('systems','company',activitySample),null);
assert.equal(dashboardActivity('company','company',activitySample).length,4);
assert.equal(dashboardActivity('company','systems',activitySample).length,4);
console.log('Dashboard activity visibility verified.');
