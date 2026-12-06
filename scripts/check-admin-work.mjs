import assert from 'node:assert/strict';
import {createClients} from './client-model.mjs';
import {updateAdmin} from './admin-actions.mjs';
import {eligible,currentStatus,inPeriod} from '../public/admin-model.js';
let record=createClients().find(r=>eligible(r,'order'));
const admin={role:'management',actor:'Test admin'};
const change=(board,section,operation,fields={})=>{
  record=updateAdmin(record,{board,section,operation,revision:record.revision,...fields},admin);
};
assert(!eligible(record,'grid'));
assert.throws(()=>change('order','Order review','approve'));
change('order','Order review','approve',{confirmed:'yes'});
assert(eligible(record,'grid'));
assert.throws(()=>change('order','Order review','approve',{confirmed:'yes'}));
change('order','Order review','note',{note:'Reviewed evidence'});
assert.equal(record.adminWork.notes[0].actor,admin.actor);
change('order','Order review','welcome',{confirmed:'yes'});
assert.equal(currentStatus(record,'order'),'Welcome sent');
assert(!inPeriod(record,'order','2030','01'));
