import assert from 'node:assert/strict';
import {sampleWorkflowClients} from './workflow-samples.mjs';
import {managerWork,weekCoverage} from '../public/manager-work.js';
import {updateClient} from './client-model.mjs';

const clients=sampleWorkflowClients();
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
