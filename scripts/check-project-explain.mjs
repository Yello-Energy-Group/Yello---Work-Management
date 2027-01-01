import assert from 'node:assert/strict';
import {makePlan,teams,installDays,releasedJob,confirmable} from '../public/project-plan.js';
import {loadLabel,loadOptions} from '../public/schedule-priority.js';
import {crewError} from '../public/schedule-rules.js';
import {periodTotals} from '../public/schedule-dashboard.js';

const date='2027-02-01';
const job=(id,opts={})=>({id,entry:date,kw:8,work:['Installation'],...opts});
function plan(jobs,exceptions={}){
  const visits=makePlan(jobs,date,exceptions);
  const used=new Set();
  for(const v of visits){
    assert.equal(crewError(v.job,v,v.people),'');
    for(const person of v.people){
      const key=v.date+person;
      assert(!used.has(key),key);
      used.add(key);
    }
  }
  return visits;
}
assert.deepEqual(loadOptions,['3+0','3+1','3+2','3+3','3+4']);
const pair=plan([job('a'),job('b')]);
assert.deepEqual(pair.map(v=>v.people),[['Matt',...teams.A],['Shane',...teams.B]]);
assert.equal(loadLabel(pair[0]),'3+0');
assert.equal(installDays(job('a',{panels:34})),2);
assert.equal(installDays(job('a',{panels:34,daysAllowed:1})),1);
const tile=job('tile',{kw:6.6,roof:'Terracotta'});
assert.deepEqual(plan([tile])[0].people,['Shane',...teams.B]);
assert.notEqual(plan([tile],{[date]:{Venus:{open:false}}})[0].date,date);
for(const [kw,removalCount,expected] of [[15,0,'3+1'],[15,20,'3+2'],[20,0,'3+3'],[8,3,'3+1']]){
  assert.equal(loadLabel(plan([job('pv',{kw,removalCount})])[0]),expected);
}
const multi=plan([job('big',{kw:30})]);
assert.deepEqual(multi.map(v=>v.people.includes('Matt')),[false,false,true]);
assert.equal(periodTotals(multi,new Map([['big',{contracts:[{price:{'OFP Balance':18000}}]}]]),'2027-02',[date],'')[0].cents,1800000);
const build=releasedJob({id:'build',fields:{'Building Type':'New Build','Install Notes':'Re-string panels'},crossover:{submission:{id:'1',at:date}}});
assert.equal(build.workType,'Complex');
const visits=plan([build]);
assert.deepEqual(visits[0].people,['Anil','Pritom']);
assert(visits[1].date>visits[0].date);
assert.deepEqual(plan([job('battery',{battery:true})])[0].people,['Matt']);
assert.deepEqual(plan([job('fix',{work:['Rectification Electrician']})])[0].people,['Matt']);
assert.equal(confirmable('2027-02-14',date),true);
assert.equal(confirmable('2027-02-15',date),false);
const crossMonth=periodTotals(
  [{job:job('dec'),date:'2026-12-31'},{job:job('jan'),date:'2027-01-01'}],
  new Map(['dec','jan'].map(id=>[id,{contracts:[{price:{'OFP Balance':100}}]}])),
  '2027-01',['2026-12-28'],'',true);
assert.deepEqual(crossMonth.map(t=>[t.jobs,t.cents]),[[1,10000],[2,20000]]);
for(const work of ['Rectification Team','Rectification Electrician']){
  const fixes=Array.from({length:9},(_,i)=>job('fix'+i,{work:[work],site:'site'+i}));
  const proposed=makePlan(fixes,date);
  const first=proposed.filter(v=>v.date===date);
  assert.equal(first.length,8);
  assert(proposed[8].date>date);
  for(const v of proposed)assert.equal(crewError(v.job,v,v.people),'');
  const mixed=makePlan([job('pv'),...fixes],date).filter(v=>v.date===date);
  assert.equal(mixed.length,8);
  const pv=mixed.find(v=>v.work==='Installation');
  assert(mixed.filter(v=>v.work===work).every(v=>v.people.every(p=>!pv.people.includes(p))));
  const reserved=first.map(v=>({...v.job,saved:[{date,people:v.people,work}]}));
  const full=makePlan([...reserved,job('later',{battery:true})],date);
  assert(full.find(v=>v.job.id==='later').date>date);
}
console.log('Projects Explain planning and crew checks passed');
