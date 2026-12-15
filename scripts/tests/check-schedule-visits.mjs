import assert from 'node:assert/strict';
import {reviewVisitDay} from '../review/schedule-visits.mjs';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const link = {scheduleId:id(1),rootId:id(2),sourceVersion:1,orderVersion:2,
  releaseId:id(3),readinessStamp:id(4)};
const scope = {...link,releaseCurrent:true};
const today = '2026-12-15', later = '2026-12-16';
const data = {...link,complete:true,heads:[],visits:[],evidence:[]};
const read = (date=today,crew=null) => reviewVisitDay(scope,data,date,crew);
function add(n,state,kind,date,crew) {
  const visitId = id(n);
  let head = data.heads.find(h => h.visitId === visitId);
  if (!head) data.heads.push(head = {visitId,revision:0});
  const revision = ++head.revision;
  const base = {...link,visitId,revision,date,work:'Installation'};
  const assignment = crew ? {visitId,revision,date,id:id(100+data.visits.length),resourceIds:[id(crew)]} : null;
  const evidenceId = id(200+data.visits.length);
  data.evidence.push({...base,id:evidenceId,kind,verified:true,actorId:id(9),
    at:'2026-12-14T15:00:00Z',assignmentId:assignment?.id ?? null,resourceIds:[...(assignment?.resourceIds ?? [])]});
  data.visits.unshift({...base,state,assignment,evidenceId,privateNote:'omit'});
}
add(10,'proposed','schedule',today,20);
add(11,'confirmed','booking',today,20);
assert.deepEqual(read().map(v => v.state).sort(),['confirmed','proposed']);
assert.equal('privateNote' in read()[0],false);
add(10,'confirmed','booking',today,21);
assert.deepEqual(read(today,id(20)).map(v => v.visitId),[id(11)]);
assert.equal(read(today,id(21)).length,1);
add(10,'confirmed','booking',later,null);
assert.equal(read(today,id(21)).length,0);
assert.deepEqual(read(later)[0].resourceIds,[]);
add(10,'cancelled','cancellation',null,null);
assert.deepEqual(read(later),[]);
assert.deepEqual(read().map(v => v.visitId),[id(11)]);
add(11,'completed','completion',today,20);
assert.equal(read()[0].state,'completed');
function reject(change) {
  const copy = structuredClone(data);
  change(copy);
  assert.throws(() => reviewVisitDay(scope,copy,today),/Visit data unavailable/);
}
reject(d => d.visits.splice(1,1)); // cancellation head missing
reject(d => d.visits.push(d.visits[0]));
reject(d => d.visits[0].assignment.revision--);
reject(d => d.visits[0].assignment.resourceIds[0] = id(30));
reject(d => d.evidence.at(-1).resourceIds = []);
reject(d => d.evidence.at(-2).assignmentId = id(25));
reject(d => d.visits[0].assignment.date = later);
reject(d => d.evidence.at(-1).kind = 'dispatch');
// A completion at midnight Sydney is valid, one second earlier is the prior day.
const midnight=structuredClone(data);
midnight.evidence.at(-1).at='2026-12-14T13:00:00Z';
assert.equal(reviewVisitDay(scope,midnight,today)[0].state,'completed');
reject(d => d.evidence.at(-1).at='2026-12-14T12:59:59Z');
reject(d => d.visits[0].date = d.evidence.at(-1).date = later);
reject(d => d.evidence.at(-1).verified = false);
reject(d => d.evidence.at(-1).visitId = id(10));
reject(d => d.visits[0].date = d.evidence.at(-1).date = '2026-02-30');
reject(d => d.complete = false);
for (const field of Object.keys(link)) reject(d => d.visits[0][field] = null);
assert.throws(() => reviewVisitDay({...scope,releaseCurrent:false},data,today),/unavailable/);
console.log('Fictional schedule visit contract passed');
