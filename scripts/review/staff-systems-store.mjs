// Inside the private owner service only. No browser grants or Projects actions.
import {isDeepStrictEqual as same} from 'node:util';
import * as policy from '../../public/crossover-policy.js';
import * as admin from '../../public/admin-order-checklist.js';
import {bridgeWriter} from './bridge-evidence.mjs';
import {digest,eligible,identity,keys,need,projectSystems,readRecheck,readSystems,summary,systemsAuthentication,uuid} from './staff-systems.mjs';

export function createStaffSystems({db,rpc,unseal,verify,exchange}){
  const deps={db,authenticate:systemsAuthentication({rpc,unseal,verify,exchange})};
  const save=saveSystems(deps);
  return {read:readSystems(deps),save,recheck:readRecheck(deps),
    act:(session,root,eventId,request)=>save(session,root,eventId,systemsCommand(request))};
}

// Only the two explicit actions from public/systems-review.js. The private
// job handler supplies the resolved order, request ID and displayed revision.
// Do not forward a submitted record or accept a release via this adapter.
export function systemsCommand(request){
  const {id,revision,action,key,confirmed,note}=request??{};
  need(uuid(id)&&Number.isSafeInteger(revision)&&revision>0);
  if(action==='crossover-verify'){
    need(same(Object.keys(request).sort(),['action','id','key','revision'])&&keys.includes(key));
    return {id,revision,key,confirmed:true};
  }
  need(action==='crossover-rep-call'&&confirmed===true&&typeof note==='string'&&note.trim()&&note.length<=500&&
    same(Object.keys(request).sort(),['action','confirmed','id','note','revision']));
  return {id,revision,key:'call',confirmed,outcome:note.trim()};
}

export function saveSystems({db,authenticate}){
  return async function save(session,root,eventId,body){
    const {id,revision,key,confirmed,outcome}=body??{};
    const voice=key==='call';
    need(uuid(id)&&Number.isSafeInteger(revision)&&revision>0&&Number.isSafeInteger(revision+1)&&
      (voice||keys.includes(key))&&confirmed===true&&
      same(Object.keys(body).sort(),voice?['confirmed','id','key','outcome','revision']:['confirmed','id','key','revision']));
    if(voice)need(typeof outcome==='string'&&outcome===outcome.trim()&&outcome.length>0&&outcome.length<=500);
    return db.transaction(async tx=>{
      const check=()=>identity(tx,authenticate,session,root,eventId);
      const who=await check();
      const next=revision+1;
      const {rows:[prior]}=await tx.query('select * from wm_endpoint.staff_systems_event where id=$1',[id]);
      if(prior){
        need(prior.actor===who.actor&&prior.authority_version===who.version&&prior.session_digest===who.session&&
          prior.kind===key&&prior.event_id===eventId&&Number(prior.reviewed)===revision&&prior.outcome===(outcome??null));
      }else{
        const {input,heads}=await projectSystems(tx,root,eventId,revision);
        const r=input.record;
        need(!r.crossover.repCall);
        if(voice)need(keys.every(k=>policy.bridgeCheck(r,k)==='Done'));
        else need(eligible(r,key)&&!r.crossover.systemsChecks[key]);
        const binding=voice?digest(policy.bridgeCallStamp(r)):heads.checks[key];
        await tx.query(`insert into wm_endpoint.staff_bridge_input(event_id,revision,fingerprint,heads)
          select event_id,$3,fingerprint,heads from wm_endpoint.staff_bridge_input
          where event_id=$1 and revision=$2`,[eventId,revision,next]);
        await tx.query(`insert into wm_endpoint.staff_systems_event
          (id,event_id,reviewed,revision,kind,actor,authority_version,session_digest,binding,outcome)
          values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [id,eventId,revision,next,key,who.actor,who.version,who.session,binding,outcome??null]);
      }
      const current=await projectSystems(tx,root,eventId,next);
      const r=current.input.record;
      need(policy.bridgeCheck(r,key)==='Done'&&policy.ready(r)===voice);
      if(!prior){
        const sync=bridgeWriter({admin,policy,loadCurrent:async()=>current.input,verifyEvent:current.verifyEvent});
        const stamp=await sync(tx,root);
        // 100% records a review snapshot only. Release still needs a separate YES.
        need(voice?uuid(stamp):stamp===null);
      }
      need(same(who,await check()));
      return summary(current);
    });
  };
}
