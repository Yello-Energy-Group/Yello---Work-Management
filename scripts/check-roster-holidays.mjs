import assert from 'node:assert/strict';
import {nswHoliday} from '../public/nsw-holidays.js';
import {dayPlus,rosterOpen,makePlan} from '../public/project-plan.js';

// NSW statewide calendar, excluding the bank-only closure.
for(const [year,expected] of [
  [2026,'01-01 01-26 04-03 04-04 04-05 04-06 04-25 04-27 06-08 10-05 12-25 12-26 12-28'],
  [2027,'01-01 01-26 03-26 03-27 03-28 03-29 04-25 04-26 06-14 10-04 12-25 12-26 12-27 12-28']
]){
  const actual=[];
  for(let d=year+'-01-01';d.startsWith(String(year));d=dayPlus(d,1)){
    if(nswHoliday(d))actual.push(d.slice(5));
  }
  assert.deepEqual(actual,expected.split(' '));
}
const date='2027-01-01';
const overrides={[date]:{Anil:{open:true}}};
assert.equal(rosterOpen('Anil',date),false);
assert.equal(rosterOpen('Anil',date,overrides),true);
assert.equal(rosterOpen('Team A',date,overrides),false);
assert.equal(rosterOpen('Matt','2026-08-03'),true);
const job={id:'check',entry:date,work:['Installation'],kw:6};
assert.equal(makePlan([job],date)[0].date,'2027-01-04');
console.log('NSW holiday and roster checks passed');
