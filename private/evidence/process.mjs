// Private, one signed event only. No HTTP handler, action payload or release.
import {need,uuid} from '../../scripts/review/staff-systems.mjs';
import {prepareSystemsReview,syncSavedFinalCall} from '../../scripts/review/systems-capture.mjs';

export async function processEvidence(db,root,eventId){
  need(uuid(root)&&uuid(eventId));
  return db.transaction(async tx=>{
    // Serialize the choice and its writes with department edits and YES.
    const lock=await tx.query(`select r.id from wm_endpoint.root r
      join wm_endpoint.signed_order w on w.root_id=r.id
      where r.id=$1 and w.event_id=$2 and w.order_version=1 for update of r`,[root,eventId]);
    need(lock.rows.length===1);
    await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
    const task=async()=>{
      const {rows}=await tx.query('select wm_endpoint.evidence_task($1,$2) as task',[root,eventId]);
      need(rows.length===1);
      return rows[0].task;
    };
    const operation=await task();
    if(operation===null||operation==='idle')return 'idle';
    if(operation==='capture'){
      await prepareSystemsReview(tx,root,eventId);
    }else{
      need(operation==='sync');
      // Reuse this exact transaction. Do not reconnect while holding the root lock.
      need(await syncSavedFinalCall({transaction:fn=>fn(tx)},root,eventId));
    }
    need(await task()==='idle');
    return operation;
  });
}
