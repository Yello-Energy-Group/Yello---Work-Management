// Private transaction helpers. The caller must first authorise this exact job
// and action. No route, permission, visit, booking or dispatch side effect.
import {need,uuid,verifySystemsSnapshot} from './staff-systems.mjs';
import {requireWorkDispatch} from './stock-register.mjs';

// A ready flag or a verified job fact on its own cannot prove a handover.
export async function currentProjectsRelease(tx,key){
  const {root,eventId,sourceId,sourceVersion,orderVersion}=key;
  need(uuid(root)&&uuid(eventId)&&uuid(sourceId)&&Number.isSafeInteger(sourceVersion)&&sourceVersion>0&&orderVersion===1);
  await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
  const {rows}=await tx.query(`select j.id,r.stamp from wm_endpoint.signed_order w
    join wm_endpoint.readiness r using(root_id,source_version,order_version)
    join wm_endpoint.job_fact j using(root_id,source_version,order_version)
    join wm_endpoint.bridge_confirmation c on c.release_id=j.id and c.stamp=r.stamp
    where w.root_id=$1 and w.event_id=$2 and w.source_id=$3 and w.source_version=$4 and w.order_version=$5
      and r.ready and j.kind='release' and j.verified and j.readiness_stamp=r.stamp
      and j.source_kind='workflow' and j.audience='staff' and j.signer=c.actor::text
      and c.designation in ('systems','owner') and c.cancelled_at is null
      and c.confirmed_at=j.recorded_at and c.confirmed_at<c.expires_at and c.confirmed_at<=clock_timestamp()
      and not exists(select from wm_endpoint.job_fact closed where closed.root_id=w.root_id
        and closed.verified and closed.kind in ('completion','signoff'))
    for share of r,j,c`,[root,eventId,sourceId,sourceVersion,orderVersion]);
  need(rows.length===1&&uuid(rows[0].id)&&uuid(rows[0].stamp));
  const {id:releaseId,stamp}=rows[0];
  await verifySystemsSnapshot(tx,key,stamp);
  return {rootId:root,sourceVersion,orderVersion,releaseId,readinessStamp:stamp,releaseCurrent:true};
}

export async function dispatchProof(tx,key,releaseId){
  const current=await currentProjectsRelease(tx,key);
  need(current.releaseId===releaseId);
  return requireWorkDispatch(tx,key,{releaseId,stamp:current.readinessStamp});
}
