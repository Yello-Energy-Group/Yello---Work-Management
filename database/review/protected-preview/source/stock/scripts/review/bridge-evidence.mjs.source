// Private workflow boundary. Invoke inside the same root-locked transaction
// as the source edit. No browser payload, role names or local JSON imports.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {signedAdminInput,verifySignedProjection} from './bridge-intake.mjs';
import {savedApprovalId} from './admin-order-store.mjs';
import {gridProofs,staffHandoffSources} from './bridge-staff.mjs';
import {currentReservation} from './stock-evidence.mjs';
import {readWorkStock} from './stock-register.mjs';
import {readResolutions,verifyResolution,verifyCorrections} from './bridge-resolutions.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const check=value=>{if(!value)throw Error('Unverified crossover source');};
const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const text=v=>typeof v==='string'&&v.trim().length>0;
const keys=['order','products','pricing','grid','stc','inventory','documents','notes'];

// The instructions checklist displays every file. A name and label alone can
// survive replacement, so bind every displayed document to its private digest.
function adminFiles(r,documents,eventId){
  const orderVersion=r.contracts.at(-1).version;
  return r.documents.map(({id,orderVersion:version})=>{
    const matches=documents.filter(d=>d.id===id);
    check(text(id)&&version===orderVersion&&r.documents.filter(f=>f.id===id).length===1);
    check(matches.length===1&&matches[0].eventId===eventId&&/^[a-f0-9]{64}$/.test(matches[0].sha256));
    return {id,orderVersion,sha256:matches[0].sha256};
  });
}

// Internal reader only. Rebuild the checklist from the current owning record,
// never from a browser-supplied stamp or a previous approved revision.
export async function reopenAdmin(tx,admin,root,input){
  const {record:r,documents}=input;
  check(uuid.test(root)&&input.revision===r.revision&&Number.isSafeInteger(r.revision));
  const {rows}=await tx.query(`select a.actor,a.happened_at,a.proof,d.contract_sha256,d.supporting,w.snapshot
    from wm_endpoint.approved_intake i
    join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=w.source_id
    join wm_endpoint.bridge_revision v on v.event_id=w.event_id
    join wm_endpoint.bridge_source a on a.event_id=v.event_id and a.kind='admin' and a.id::text=v.sources->>'admin'
    where i.root_id=$1 and i.event_id=$2 and i.source_id=$3 and i.client_id=$4
      and i.sale_id=$5 and i.source_version=$6 and i.order_version=$7 and v.revision=$8
      and not exists(select from wm_endpoint.bridge_revision n where n.event_id=v.event_id and n.revision>v.revision)
      and not exists(select from wm_endpoint.signed_order n where n.root_id=i.root_id and n.event_id<>i.event_id)`,
    [root,input.eventId,input.sourceId,input.clientId,r.fields['Sale ID'],input.sourceVersion,r.contracts.at(-1)?.version,r.revision]);
  if(!rows.length)return null;
  check(rows.length===1);
  const [{actor,happened_at,proof,contract_sha256,supporting,snapshot}]=rows;
  check(isDeepStrictEqual(snapshot,input.snapshot)&&r.saleSubmissions.at(-1)?.version===input.sourceVersion);
  check(proof.signedDigest===contract_sha256&&isDeepStrictEqual(proof.supporting,supporting));
  const original=await signedAdminInput(tx,{root,eventId:input.eventId,sourceId:input.sourceId,
    sourceVersion:input.sourceVersion,orderVersion:r.contracts.at(-1).version});
  verifySignedProjection(input,original);
  const signedRecord=original.record;
  const current=adminFiles(r,documents,input.eventId);
  check(isDeepStrictEqual(proof.files,adminFiles(signedRecord,original.documents,input.eventId)));
  const [revision]=(await tx.query('select file_digest from wm_endpoint.bridge_revision where event_id=$1 and revision=$2',
    [input.eventId,input.revision])).rows;
  check(revision?.file_digest===digest(current));
  const sameFile=(id,sha)=>text(id)&&r.documents.filter(f=>f.id===id).length===1&&
    documents.filter(f=>f.id===id).length===1&&documents.some(f=>f.id===id&&f.eventId===input.eventId&&f.sha256===sha);
  check(sameFile(admin.currentSignedFile(r)?.id,contract_sha256));
  for(const [label,sha] of Object.entries(supporting)){
    const files=r.documents.filter(d=>d.label===label);
    check(files.length===1&&sameFile(files[0].id,sha));
  }
  const orderChecks={};
  for(const item of admin.adminOrderChecks(signedRecord)){
    const stored=proof.checks[item.id];
    check(stored&&sameFile(stored.id,stored.sha256));
    const stamp=admin.orderCheckEvidence(signedRecord,item,stored.id);
    check(text(stamp)&&digest(stamp)===stored.stamp);
    orderChecks[item.id]={actor:stored.actor,at:stored.at,documentId:stored.id,page:stored.page,stamp};
  }
  check(Object.keys(orderChecks).length===6);
  return {version:r.contracts.at(-1).version,review:proof.review,orderChecks,approval:{actor,at:new Date(happened_at).toISOString()}};
}

export function bridgeWriter({admin,policy,loadCurrent,verifyEvent,readStock=readWorkStock}){
  check(typeof loadCurrent==='function'&&typeof verifyEvent==='function');
  check(isDeepStrictEqual(policy.bridgeColumns.map(([k])=>k),[...keys,'call']));
  return async function sync(tx,root){
    check(uuid.test(root));
    const query=async(sql,args=[])=>(await tx.query(sql,args)).rows;
    const one=async(...args)=>{const rows=await query(...args);check(rows.length===1);return rows[0];};
    await one('select wm_endpoint.require_non_qa_order($1)',[root]);
    const order=await one(`select i.*,w.snapshot,s.contract_sha256,s.supporting
      from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
      join wm_endpoint.bridge_sales_documents s on s.event_id=w.event_id and s.submission=w.source_id
      where i.root_id=$1 and not exists(select from wm_endpoint.signed_order other
        where other.root_id=i.root_id and other.event_id<>i.event_id)`,[root]);
    const input=await loadCurrent(tx,structuredClone(order));
    const original=await signedAdminInput(tx,{root,eventId:order.event_id,sourceId:order.source_id,
      sourceVersion:order.source_version,orderVersion:order.order_version});
    verifySignedProjection(input,original);
    const {record:r,documents,revision}=input;
    check(Number.isSafeInteger(revision)&&revision>=0&&r.revision===revision);
    check(input.eventId===order.event_id&&input.sourceId===order.source_id&&
      input.clientId===order.client_id&&input.sourceVersion===order.source_version&&
      r.fields['Sale ID']===order.sale_id&&r.contracts.at(-1)?.version===order.order_version&&
      r.saleSubmissions.at(-1)?.version===order.source_version&&isDeepStrictEqual(input.snapshot,order.snapshot));
    const [prev]=await query('select * from wm_endpoint.bridge_revision where event_id=$1 order by revision desc limit 1',[order.event_id]);
    check(!prev||revision>=Number(prev.revision));
    const events=[];
    function add(kind,actor,at,proof){
      check(uuid.test(actor)&&typeof at==='string'&&Number.isFinite(Date.parse(at))&&Date.parse(at)<=Date.now());
      events.push({kind,actor,at,proof});
    }
    function file(id){
      const matches=documents.filter(d=>d.id===id);
      const d=matches[0];
      check(text(id)&&matches.length===1&&d.eventId===order.event_id&&/^[a-f0-9]{64}$/.test(d.sha256));
      check(r.documents.filter(f=>f.id===id).length===1);
      return {id,sha256:d.sha256};
    }
    async function project(){
      const approval=policy.bridgeApproval(r);
      if(!approval)return;
      const review=r.adminWork.review;
      if(!uuid.test(review?.actor)||!(Date.parse(review.at)<=Date.parse(approval.at)))return;
      const signed=admin.currentSignedFile(r);
      if(!signed||file(signed.id).sha256!==order.contract_sha256)return;
      const supporting={};
      for(const [label,sha] of Object.entries(order.supporting)){
        const matches=r.documents.filter(d=>d.label===label);
        if(matches.length!==1||file(matches[0].id).sha256!==sha)return;
        supporting[label]=sha;
      }
      const checks={};
      const signedRecord={...original.record,adminWork:r.adminWork,revision};
      for(const item of admin.adminOrderChecks(signedRecord)){
        const s=admin.savedOrderCheck(signedRecord,item);
        if(!s||!text(s.stamp)||!uuid.test(s.actor)||!(Date.parse(s.at)<=Date.parse(approval.at)))return;
        if(!(Date.parse(review.at)<=Date.parse(s.at)))return;
        if(s.page!=null&&(!Number.isSafeInteger(s.page)||s.page<1||
          r.documents.find(d=>d.id===s.documentId)?.type!=='application/pdf'))return;
        checks[item.id]={...file(s.documentId),actor:s.actor,at:s.at,page:s.page??null,stamp:digest(s.stamp)};
      }
      check(isDeepStrictEqual(Object.keys(checks),['contract','client','grid','equipment','price','instructions']));
      const actionId=await savedApprovalId(tx,{...original,revision,record:signedRecord},order,admin);
      const {rows:[approvalEvent]}=await tx.query(
        'select revision from wm_endpoint.admin_order_event where event_id=$1 and action_id=$2 and operation=$3',
        [order.event_id,actionId,'approve']);
      const clearance=await verifyCorrections(tx,{root,eventId:order.event_id,sourceId:order.source_id,
        sourceVersion:order.source_version,orderVersion:order.order_version,revision:approvalEvent?.revision});
      if(!clearance?.verified||clearance.openCount!==0)return;
      add('admin',approval.actor,approval.at,{actionId,review:{actor:review.actor,at:review.at},checks,supporting,signedDigest:order.contract_sha256,
        files:adminFiles(signedRecord,original.documents,order.event_id)});
      // A Sales decision admits an order but does not resolve its exceptions.
      const required=order.snapshot.outstanding;
      const resolved=required.length?await readResolutions(tx,order.event_id):[];
      if(resolved.length!==required.length||new Set(resolved.map(v=>v.id)).size!==required.length)return;
      for(const [index,v] of resolved.entries()){
        if(v.index!==index||!uuid.test(v.id)||!await verifyResolution(tx,{
          eventId:order.event_id,root,sourceId:order.source_id,sourceVersion:order.source_version,
          orderVersion:order.order_version,contractDigest:order.contract_sha256,approval:actionId,
          revision,index,item:required[index],id:v.id
        }))return;
      }
      const w=r.adminWork,c=r.crossover,s=w.stc;
      if(!c||!s?.lockedElectrician||s.lockedElectrician!==s.electricianName||!text(s.reference)||
        !w.evidence?.some(f=>f.label==='STC supporting evidence'&&f.id===s.proof))return;
      // Choose the evidence chain from the locked order. A projection cannot
      // opt out of staff verification by omitting its Grid action IDs.
      const {staff}=await one('select exists(select from wm_endpoint.staff_final_scope where event_id=$1) as staff',[order.event_id]);
      if(staff){
        const current=await staffHandoffSources(tx,order);
        const saved=current.input.record.adminWork;
        check(isDeepStrictEqual(c.accounts??null,current.price?.confirmation??null)&&
          (!current.price||revision>=current.price.revision));
        check(current.approval===actionId&&isDeepStrictEqual(saved.stc,s)&&
          isDeepStrictEqual(c.stc,current.input.record.crossover.stc)&&isDeepStrictEqual(saved.grid,w.grid)&&
          saved.gridNumber===w.gridNumber&&isDeepStrictEqual(saved.gridNotice,w.gridNotice));
        for(const d of current.input.documents)check(file(d.id).sha256===d.sha256);
      }else check(!w.grid?.applicationId&&!w.grid?.approvalId);
      add('electrician',s.lockedBy,s.lockedAt,{proof:file(s.proof),stamp:digest(policy.sourceStamp(r,'stc'))});
      if(!c.accounts||c.accounts.stamp!==policy.sourceStamp(r,'pricing'))return;
      add('accounts',c.accounts.by,c.accounts.at,{stamp:digest(c.accounts.stamp)});
      if(!w.grid?.gridApplied||!w.grid.gridApproved||!text(w.gridNumber)||
         !['Standard','Complex'].includes(w.grid.approvalType))return;
      const grid=staff?gridProofs(r,file):[];
      if(!staff){
        for(const label of ['Grid Application Screenshot','Grid Approval Letter']){
          const ref=w.evidence.findLast(f=>f.label===label);
          if(!ref)return;
          grid.push(file(ref.id));
        }
        if(w.grid.approvalType==='Complex'){
          for(const label of ['Voltage Rise Calculation (VRC)','Site Legend','Single Line Diagram (SLD)']){
            const docs=r.documents.filter(d=>d.label===label&&!original.documents.some(f=>f.id===d.id));
            if(docs.length!==1)return;
            grid.push(file(docs[0].id));
          }
        }
      }
      if(!policy.ready(r)||policy.bridgeFindings(r).some(f=>f.status!=='Verified')||
        r.changes.some(change=>change.status==='Pending'))return;
      // Do not trust a label, a local matching checkbox or a packing slip.
      // Bind the Systems check to the confirmed hold on this signed version.
      const hold=await currentReservation(tx,{root,eventId:order.event_id,sourceId:order.source_id,
        sourceVersion:order.source_version,orderVersion:order.order_version},readStock);
      check(isDeepStrictEqual(c.inventory,hold));
      for(const k of keys){
        const v=c.systemsChecks[k];
        check(v.key===k&&uuid.test(v.id)&&v.stamp===policy.verificationStamp(r,k));
        check(Date.parse(v.at)>=Date.parse(approval.at)&&Date.parse(v.at)<=Date.parse(c.repCall.at));
        if(k==='stc')check(Date.parse(v.at)>=Date.parse(s.lockedAt));
        if(k==='pricing')check(Date.parse(v.at)>=Date.parse(c.accounts.at));
        if(k==='inventory')check(Date.parse(v.at)>=Date.parse(hold.completedAt));
        add(k,v.by,v.at,{id:v.id,stamp:digest(v.stamp),...(k==='grid'?{grid}:{}),
          ...(k==='inventory'?{reservation:hold.stamp}:{}),
          ...(staff&&k==='stc'?{instructionId:s.instructionId}:{}),
          ...(k==='documents'?{files:r.documents.map(d=>file(d.id))}:{})});
      }
      check(new Set(keys.map(k=>c.systemsChecks[k].id)).size===8&&text(c.repCall.note));
      add('call',c.repCall.by,c.repCall.at,{outcome:c.repCall.note,stamp:digest(c.repCall.stamp),resolutions:resolved.map(v=>v.id)});
    }
    // Never start a revision while the owning workflow is still checking
    // exceptions. A failed read must abort the edit as well as the projection.
    await project();
    const sources={};
    for(const ev of events){
      // The owning service must corroborate actor, action, evidence and version.
      // Absence of a trusted source aborts the enclosing edit.
      check(await verifyEvent(tx,order.event_id,structuredClone(ev))===true);
      const values=[order.event_id,ev.kind,ev.actor,ev.at,digest(ev.proof),JSON.stringify(ev.proof)];
      await query(`insert into wm_endpoint.bridge_source(event_id,kind,actor,happened_at,digest,proof)
        values($1,$2,$3,$4,$5,$6) on conflict do nothing`,values);
      const row=await one(`select id from wm_endpoint.bridge_source where event_id=$1 and kind=$2 and actor=$3
        and happened_at=$4 and digest=$5 and proof=$6`,values);
      sources[ev.kind]=row.id;
    }
    const fileDigest=digest(adminFiles(r,documents,order.event_id));
    const hash=digest([events,fileDigest]);
    if(prev&&Number(prev.revision)===revision){
      check(prev.digest===hash);
      if(prev.stamp)await one('select stamp from wm_endpoint.bridge_evidence where stamp=$1 and withdrawn_at is null',[prev.stamp]);
      return prev.stamp;
    }
    let stamp=null;
    if(prev?.stamp&&prev.digest===hash){
      await one('select stamp from wm_endpoint.bridge_evidence where stamp=$1 and withdrawn_at is null',[prev.stamp]);
      stamp=prev.stamp;
    }else{
      if(prev?.stamp)await query('update wm_endpoint.bridge_evidence set withdrawn_at=now() where stamp=$1 and withdrawn_at is null',[prev.stamp]);
      if(events.length===12){
        const ids=Object.fromEntries(keys.map(k=>[k,sources[k]]));
        ({stamp}=await one(`insert into wm_endpoint.bridge_evidence
          (root_id,source_version,order_version,admin_approval,stc_lock,accounts_confirmation,
           verification_ids,open_findings,final_call,call_outcome)
          values($1,$2,$3,$4,$5,$6,$7,0,$8,$9) returning stamp`,
          [root,order.source_version,order.order_version,sources.admin,sources.electrician,sources.accounts,
            JSON.stringify(ids),sources.call,r.crossover.repCall.note]));
      }
    }
    await query('insert into wm_endpoint.bridge_revision(event_id,revision,digest,sources,stamp,file_digest) values($1,$2,$3,$4,$5,$6)',
      [order.event_id,revision,hash,JSON.stringify(sources),stamp,fileDigest]);
    return stamp;
  };
}
