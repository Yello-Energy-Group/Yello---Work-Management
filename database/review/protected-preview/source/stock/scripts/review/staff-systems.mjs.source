// Private Systems reader. The supplied authenticator must verify the original
// provider session. An account designation never replaces a job grant.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import * as policy from '../../public/crossover-policy.js';
import {reopenStaffInput} from './staff-bridge-input.mjs';
import {gridProofs} from './bridge-staff.mjs';
import {validAccessResult} from '../hosted-access-result.mjs';
import {bindingSurface,createNativeActiveReader} from '../native-active-reader.mjs';

export const keys=policy.bridgeColumns.slice(0,8).map(([key])=>key);
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
export function need(ok){if(!ok)throw Error('Systems review unavailable or stale');}

// Reuse the original-user identity-only path, including token verification,
// provider identity and native binding recheck. Never request a customer list.
export function systemsAuthentication({rpc,unseal,verify,exchange}){
  return async function authenticate(tx,native){
    let binding;
    const read=createNativeActiveReader({unseal,verify,exchange,rpc:async(name,args)=>{
      need(name==='read'&&same(args,[native,bindingSurface,null]));
      const result=await rpc(name,args);
      need(validAccessResult(name,args,result)&&result.status==='ok'&&result.binding.role==='management');
      binding=result.binding;
      return result;
    }});
    const {output,until}=await read(native,null);
    need(output.role==='management'&&output.actor===binding.actor);
    return {nativeSessionId:native,actor:binding.userId,providerSessionId:binding.providerId,
      grantVersion:binding.grantVersion,until};
  };
}

export async function identity(tx,authenticate,native,root,eventId){
  need(typeof authenticate==='function'&&typeof native==='string'&&/^[0-9a-f]{64}$/.test(native)&&uuid(root)&&uuid(eventId));
  const s=await authenticate(tx,native,{root,eventId});
  need(s?.nativeSessionId===native&&uuid(s.actor)&&uuid(s.providerSessionId)&&
    Number.isSafeInteger(s.until)&&s.until>Date.now());
  const {rows}=await tx.query(`select a.authority_version as version,g.version as grant_version
    from wm_endpoint.root r join wm_endpoint.signed_order w on w.root_id=r.id and w.event_id=$2
    join wm_endpoint.record_grant j on j.root_id=r.id and j.actor=$3 and j.kind='staff'
    join wm_endpoint.bridge_authority a on a.actor=j.actor and a.designation='systems' and a.revoked_at is null
    join wm_endpoint.member m on m.actor=a.actor and m.active and m.department='management'
    join wm_access.session t on t.user_id=m.actor and t.id=$4 and t.provider_id=$5 and t.retired_at is null
    join wm_access.reviewer g on g.user_id=m.actor and g.active and g.role='management' and g.version=t.grant_version
    join auth.sessions h on h.user_id=m.actor and h.id=t.provider_id
    join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
    where r.id=$1 and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
      and t.provider_expires_at>clock_timestamp() and t.expires_at>clock_timestamp()
      and (h.not_after is null or h.not_after>clock_timestamp()) and (u.banned_until is null or u.banned_until<=clock_timestamp())
      and not exists(select from wm_endpoint.job_fact f where f.root_id=r.id and f.verified and f.kind in ('completion','signoff'))
      and not exists(select from wm_endpoint.readiness ready where ready.root_id=r.id and ready.ready)
    for update of r for share of j,a,m,t,g,h,u`,[root,eventId,s.actor,native,s.providerSessionId]);
  need(rows.length===1&&String(rows[0].grant_version)===s.grantVersion&&s.until>Date.now());
  return {actor:s.actor,version:rows[0].version,session:digest([native,s.providerSessionId,s.actor,rows[0].grant_version])};
}

export function eligible(r,key){
  const c=r.crossover;
  if(!keys.includes(key)||!policy.sourceComplete(r,key)||policy.bridgeFindings(r).some(f=>f.status!=='Verified'))return false;
  if(key==='order'){
    const system=policy.currentOrder(r).systemType;
    const has=label=>r.documents.some(d=>d.label===label);
    return !!system&&(!system.includes('PV')||has('PV Design'))&&(!system.includes('Battery')||has('Battery Location'));
  }
  if(key==='inventory')return !!c.inventory?.reservationId;
  if(key==='stc')return !!r.adminWork.stc?.instructionId;
  return true;
}

// Only the latest action per check may survive, and only if every intervening
// source revision still matches. A restore of an old value cannot revive it.
export async function projectSystems(tx,root,eventId,revision){
  const view=await reopenStaffInput(tx,root,eventId,revision);
  const {input,heads}=view,r=input.record,c=r.crossover;
  need(keys.every(k=>heads.checks?.[k])&&policy.bridgeApproval(r)&&
    !policy.bridgeFindings(r).some(f=>f.status!=='Verified')&&!r.changes.some(x=>x.status==='Pending'));
  const {rows}=await tx.query(`with latest as (
      select distinct on(kind) * from wm_endpoint.staff_systems_event where event_id=$1 order by kind,revision desc
    ) select e.* from latest e
    where e.revision<=$2 and (case when e.kind='call' then e.revision=$2 else not exists(
      select from wm_endpoint.staff_bridge_input i where i.event_id=e.event_id and i.revision>=e.reviewed
      and i.revision<=$2 and (i.heads->'checks'->>e.kind) is distinct from e.binding) end)`,[eventId,revision]);
  c.systemsChecks={};
  const expected=new Map();
  const file=id=>{
    const matches=input.documents.filter(d=>d.id===id&&d.eventId===eventId);
    need(matches.length===1&&/^[0-9a-f]{64}$/.test(matches[0].sha256));
    return {id,sha256:matches[0].sha256};
  };
  for(const row of rows.filter(v=>v.kind!=='call')){
    const {kind:key,id,actor}=row;
    need(eligible(r,key)&&row.binding===heads.checks[key]);
    const at=new Date(row.happened_at).toISOString(),stamp=policy.verificationStamp(r,key);
    c.systemsChecks[key]={key,id,at,by:actor,stamp};
    const proof={id,stamp:digest(stamp)};
    if(key==='inventory')proof.reservation=heads.reservation;
    if(key==='grid')proof.grid=gridProofs(r,file);
    if(key==='stc')proof.instructionId=heads.instruction;
    if(key==='documents')proof.files=r.documents.map(d=>file(d.id));
    expected.set(key,{kind:key,actor,at,proof});
  }
  const call=rows.find(v=>v.kind==='call');
  if(call){
    const stamp=policy.bridgeCallStamp(r);
    need(keys.every(k=>policy.bridgeCheck(r,k)==='Done')&&call.binding===digest(stamp)&&call.outcome?.trim());
    const at=new Date(call.happened_at).toISOString();
    c.repCall={note:call.outcome,by:call.actor,at,stamp};
    expected.set('call',{kind:'call',actor:call.actor,at,proof:{outcome:call.outcome,stamp:call.binding,resolutions:[]}});
  }
  return {input,heads,verifyEvent:async(active,id,event)=>{
    if(active!==tx||id!==eventId)return false;
    if(expected.has(event.kind))return same(expected.get(event.kind),event);
    return view.verifyEvent(active,id,event);
  }};
}

// Never expose the private input, internal actors, stamps or source IDs.
export function summary({input:{record:r,revision}}){
  const checks=policy.bridgeColumns.map(([key,label])=>({key,label,state:policy.bridgeCheck(r,key),
    available:key==='call'?policy.bridgeCheck(r,key)==='Pending':eligible(r,key)&&!r.crossover.systemsChecks[key]}));
  return {revision,checks,progress:policy.bridgeProgress(r),outcome:r.crossover.repCall?.note??null};
}

// A separate, job-scoped recheck of previously released work. Do not put
// these jobs back in New Orders or expose the previous approver and token.
export function readRecheck({db,authenticate}){
  return async function recheck(session,root,eventId){
    return db.transaction(async tx=>{
      const check=()=>identity(tx,authenticate,session,root,eventId);
      const who=await check();
      await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
      const {rows}=await tx.query(`select v.source_version,v.order_version,v.withdrawn_at
        from wm_endpoint.bridge_recheck v join wm_endpoint.signed_order w using(root_id,source_version,order_version)
        where w.root_id=$1 and w.event_id=$2 and v.order_version=1`,[root,eventId]);
      need(rows.length<=1&&same(who,await check()));
      return rows.map(v=>({sourceVersion:v.source_version,orderVersion:v.order_version,
        withdrawnAt:new Date(v.withdrawn_at).toISOString()}));
    });
  };
}

export function readSystems({db,authenticate}){
  return async function read(session,root,eventId){
    return db.transaction(async tx=>{
      const check=()=>identity(tx,authenticate,session,root,eventId);
      const who=await check();
      const {rows:[last]}=await tx.query('select revision from wm_endpoint.staff_bridge_input where event_id=$1 order by revision desc limit 1',[eventId]);
      const result=summary(await projectSystems(tx,root,eventId,Number(last?.revision)));
      need(same(who,await check()));
      return result;
    });
  };
}

// Called under the release transaction's root lock after independent access
// checks. Validate the exact saved projection, including the current call.
// No caller-supplied source data and no side effect on a stale revision.
export async function verifySystemsSnapshot(tx,key,stamp){
  const {root,eventId,sourceId,sourceVersion,orderVersion}=key;
  need(uuid(stamp)&&orderVersion===1);
  const {rows}=await tx.query(`select r.revision,b.call_outcome,s.kind,s.actor,s.happened_at,s.proof
    from wm_endpoint.bridge_evidence b join wm_endpoint.signed_order w using(root_id,source_version,order_version)
    join wm_endpoint.bridge_revision r on r.event_id=w.event_id and r.stamp=b.stamp
    join lateral jsonb_each_text(r.sources) part on true
    join wm_endpoint.bridge_source s on s.event_id=w.event_id and s.kind=part.key and s.id::text=part.value
    where b.root_id=$1 and w.event_id=$2 and w.source_id=$3 and b.source_version=$4 and b.order_version=$5
      and b.stamp=$6 and b.withdrawn_at is null and b.open_findings=0
      and r.sources=b.verification_ids || jsonb_build_object('admin',b.admin_approval,'electrician',b.stc_lock,
        'accounts',b.accounts_confirmation,'call',b.final_call)
      and not exists(select from wm_endpoint.bridge_revision v where v.event_id=w.event_id and v.revision>r.revision)
    for share of b`,[root,eventId,sourceId,sourceVersion,orderVersion,stamp]);
  const kinds=['admin','accounts','electrician',...keys,'call'];
  need(rows.length===kinds.length&&kinds.every(k=>rows.some(v=>v.kind===k)));
  const projection=await projectSystems(tx,root,eventId,Number(rows[0].revision));
  const r=projection.input.record;
  need(policy.ready(r)&&r.crossover.repCall.note===rows[0].call_outcome);
  for(const row of rows)need(await projection.verifyEvent(tx,eventId,{
    kind:row.kind,actor:row.actor,at:new Date(row.happened_at).toISOString(),proof:row.proof
  }));
  return projection.input.revision;
}
