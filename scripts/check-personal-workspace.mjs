import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {workspace,recipients} from './personal-workspace.mjs';

const env={WORK_CRM_OWNER_USER_ID:'owner',WORK_CRM_ADMIN_USER_IDS:'a,b',
  WORK_CRM_SYSTEMS_USER_IDS:'s',WORK_CRM_PROJECTS_USER_IDS:'p',WORK_CRM_ACCOUNTS_REVIEW_USER_IDS:'f'};
const roles={owner:'company',s:'systems',a:'admin',b:'admin',p:'projects',f:'finance'};
const people=id=>recipients(id,roles[id],env);
assert.deepEqual(people('a').map(p=>p.id),['a']);
assert.deepEqual(people('s').map(p=>p.id),['s','a','b','p','f']);
assert.equal(people('owner').length,6);
const directory=mkdtempSync(join(tmpdir(),'personal-check-'));
const run=(actor,input)=>workspace(directory,actor,people(actor),input,['#grid-management/job/example']).items;
const item=kind=>({kind,id:randomUUID(),version:0,text:'Follow up',date:'2026-12-18'});
try{
  const note=run('a',{...item('note'),category:'Training',pinned:true,assignee:'s'})[0];
  assert.equal(note.pinned,true);
  assert.equal(note.category,'Training');
  assert.throws(()=>run('a',{...item('note'),category:'x'.repeat(33)}));
  run('a',{...item('event'),time:'13:00'});
  assert.deepEqual(run('owner'),[]);
  assert.deepEqual(run('s'),[]);
  assert.throws(()=>run('s',note));
  assert.throws(()=>run('a',{...item('event'),time:'25:00'}));
  const task={...item('task'),assignee:'a',priority:'High',reminder:'2026-12-17'};
  assert.throws(()=>run('a',{...task,assignee:'b'}));
  assert.throws(()=>run('s',{...task,url:'https://example.org'}));
  assert.throws(()=>run('s',{...task,reminder:'2026-12-19'}));
  const sent=run('s',{...task,url:'#grid-management/job/example'})[0];
  assert.equal(run('a').length,3);
  assert.equal(run('b').length,0);
  assert.throws(()=>run('a',{...sent,text:'Changed'}));
  run('a',{...sent,action:'status',status:'In progress'});
  const working=run('s')[0];
  run('a',{...working,action:'status',status:'Waiting'});
  assert.equal(run('s')[0].status,'Waiting');
  assert.equal(run('s')[0].priority,'High');
  const finish={...run('s')[0],action:'status',status:'Completed'};
  assert.throws(()=>run('s',finish));
  run('a',finish);
  assert.throws(()=>run('a',finish));
  const done=run('s')[0];
  assert.ok(done.completed&&!done.ack);
  assert.ok(run('s',{...done,action:'ack'})[0].ack);
  console.log('Workspace privacy, assignment, date checks, record links, stale writes and completion alerts passed.');
}finally{
  unlinkSync(join(directory,'workspace.json'));
  rmdirSync(directory);
}
