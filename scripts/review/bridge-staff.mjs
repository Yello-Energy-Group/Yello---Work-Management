// Private input for the crossover writer, after job authorisation in the same
// locked transaction. Metadata only. No grant, release or Systems decision.
import * as admin from '../../public/admin-order-checklist.js';
import {command,savedApprovalId,requireCorrectionClearance} from './admin-order-store.mjs';
import {updateAdmin} from './admin-review-action.mjs';
import {signedAdminInput,verifySignedProjection} from './bridge-intake.mjs';
import {verifyCorrections} from './bridge-resolutions.mjs';
import {readStaffPrice} from './bridge-accounts.mjs';
import {validSourceDate} from '../order-review-model.mjs';
import {isDeepStrictEqual as same} from 'node:util';
import {validStcEvidence} from './staff-stc.mjs';

const requireCurrent=ok=>{if(!ok)throw Error('Current staff evidence unavailable');};
const iso=ts=>new Date(ts).toISOString();
const labels={application:'Grid Application Screenshot',approval:'Grid Approval Letter',
  vrc:'Voltage Rise Calculation (VRC)',legend:'Grid Site Legend',sld:'Single Line Diagram (SLD)'};
export function gridProofs(record,file){
  const w=record.adminWork,g=w.grid;
  const kinds=g.approvalType==='Complex'?Object.keys(labels):['application','approval'];
  return kinds.map(kind=>{
    const label=labels[kind];
    const id=(kind==='approval'?g.approvalId:g.applicationId)+':'+kind;
    const matches=record.documents.filter(d=>d.label===label);
    requireCurrent(matches.length===1&&matches[0].id===id&&w.evidence.some(d=>d.id===id&&d.label===label));
    return file(id);
  });
}

export async function staffHandoffSources(tx,order){
  const {root_id:root,event_id:eventId,source_id:sourceId,source_version:sourceVersion,order_version:orderVersion}=order;
  requireCurrent(orderVersion===1&&Number.isSafeInteger(sourceVersion)&&sourceVersion>0&&order.approval_path==='direct');
  await tx.query('select wm_endpoint.require_non_qa_order($1)',[root]);
  const base=await signedAdminInput(tx,{root,eventId,sourceId,sourceVersion,orderVersion});
  const input=structuredClone(base);
  const rows=async(sql,args=[eventId])=>(await tx.query(sql,args)).rows;
  const history=await rows('select * from wm_endpoint.admin_order_event where event_id=$1 order by revision');
  let r=input.record;
  for(const h of history){
    requireCurrent(h.revision===r.revision+1&&['review','check','remove','approve'].includes(h.operation));
    // Match the protected Admin history reader. Only replay a saved terminal
    // decision. The checklist action itself may never authorise approval.
    if(h.operation==='approve'){
      requireCurrent(h===history.at(-1)&&r.adminWork?.review&&!r.adminWork.approval&&
        admin.adminOrderChecks(r).every(item=>admin.savedOrderCheck(r,item)));
      r.adminWork.approval={actor:h.actor,at:iso(h.happened_at)};
      r.revision=h.revision;
      continue;
    }
    r=updateAdmin(r,command(h.operation,r.revision,h.item,h.document_id,h.page),
      {actor:h.actor,role:'management'},iso(h.happened_at));
    r.events.at(-1).id=h.action_id;
  }
  input.record=r;
  input.revision=r.revision;
  const approval=await savedApprovalId(tx,input,order,admin);
  await requireCorrectionClearance(tx,verifyCorrections,root,eventId,order,r.revision);
  const assigned=await rows(`select a.action_id from wm_endpoint.staff_final_scope f
    join wm_endpoint.first_direct_intake i on i.event_id=f.event_id
      and i.root_id=$3 and i.source_id=$4 and i.source_version=$5
    join wm_endpoint.admin_order_event a on a.scope_id=f.scope_id and a.event_id=f.event_id
      and a.actor=f.actor and a.evidence_digest=f.evidence_digest
    where a.event_id=$1 and a.operation='approve' and a.action_id=$2
      and a.happened_at>=date_trunc('milliseconds',f.starts_at) and a.happened_at<f.ends_at
      and not exists(select from wm_endpoint.staff_final_revocation v where v.scope_id=f.scope_id)
    for share of f`,[eventId,approval,root,sourceId,sourceVersion]);
  requireCurrent(assigned.length===1);
  const events=await rows(`select id,sequence_no,operation,actor,happened_at,work_type,australia,approval_number,
      to_char(approval_date,'YYYY-MM-DD') approval_date
    from wm_endpoint.staff_grid_event where event_id=$1 and approval=$2 order by sequence_no`,[eventId,approval]);
  requireCurrent(events.length===6&&events.every((e,i)=>e.sequence_no===i+1)&&
    events.slice(0,2).map(e=>e.operation).sort().join()==='welcomeEmail,welcomeSms'&&
    events.slice(4).map(e=>e.operation).sort().join()==='noticeEmail,noticeSms');
  const [,,applied,approved,,notice]=events;
  requireCurrent(applied.operation==='application'&&approved.operation==='approval'&&approved.approval_number&&
    validSourceDate(approved.approval_date)&&['Standard','Complex'].includes(applied.work_type));
  const w=r.adminWork;
  w.evidence=[];
  w.grid={applicationId:applied.id,approvalId:approved.id,approvalType:applied.work_type,australia:applied.australia,
    gridApplied:iso(applied.happened_at),gridApproved:approved.approval_date,approvalRecordedAt:iso(approved.happened_at)};
  w.gridNumber=approved.approval_number;
  w.gridNotice={actor:notice.actor,at:iso(notice.happened_at)};
  r.fields.NMI=input.snapshot.nmi;
  r.fields['Grid Provider']=input.snapshot.gridProvider;
  function add(id,label,f){
    requireCurrent(label&&!r.documents.some(d=>d.id===id||d.label===label)&&/^[a-f0-9]{64}$/.test(f.digest));
    const type=/\.pdf$/i.test(f.filename)?'application/pdf':/\.png$/i.test(f.filename)?'image/png':'image/jpeg';
    r.documents.push({id,label,orderVersion,type,name:f.filename});
    input.documents.push({id,eventId,sha256:f.digest});
    w.evidence.push({id,label});
  }
  const files=await rows(`select kind,request_id,filename,digest from wm_endpoint.staff_grid_file
    where event_id=$1 order by kind`);
  requireCurrent(files.length===(applied.work_type==='Complex'?5:2));
  for(const f of files)add(f.request_id+':'+f.kind,labels[f.kind],f);
  gridProofs(r,id=>id);
  const [h]=await rows(`select id,operation,sequence_no,grid_head,approval,actor,happened_at,
    electrician,other_name,reference,proof_id,correction_id,evidence,reviewed_page from wm_endpoint.staff_stc_event
    where event_id=$1 order by sequence_no desc limit 1`);
  requireCurrent(h?.operation==='lockElectrician'&&h.grid_head===notice.id&&h.approval===approval);
  const docs=await rows(`select f.id,f.filename,f.digest,a.operation,a.happened_at,a.reference,
      a.sequence_no,a.evidence,a.electrician,a.other_name,a.correction_id
    from wm_endpoint.staff_stc_file f join wm_endpoint.staff_stc_event a using(event_id,id)
    where f.event_id=$1 and a.approval=$2 and a.grid_head=$3 and f.id in ($4,$5)
      and encode(sha256(f.body),'hex')=f.digest
    order by a.sequence_no`,[eventId,approval,notice.id,h.proof_id,h.correction_id]);
  const proof=docs.at(-1);
  requireCurrent(docs.length===(h.correction_id?2:1)&&proof.id===h.proof_id&&proof.operation==='createSTC'&&
    proof.reference===h.reference&&proof.sequence_no===h.sequence_no-1&&proof.correction_id===h.correction_id&&
    proof.electrician===h.electrician&&proof.other_name===h.other_name&&same(proof.evidence,h.evidence)&&
    validStcEvidence(proof.evidence,Date.parse(iso(proof.happened_at)))&&
    Number.isSafeInteger(h.reviewed_page)&&h.reviewed_page>=1&&h.reviewed_page<=500);
  if(h.correction_id){
    requireCurrent(docs[0].id===h.correction_id&&docs[0].operation==='electrician');
    add(h.correction_id,'BridgeSelect correction evidence',docs[0]);
  }
  add(h.proof_id,'STC supporting evidence',proof);
  const name=h.electrician==='Other'?h.other_name:h.electrician;
  const [assignment]=await rows('select wm_endpoint.locked_instruction($1,$2) as current',[eventId,h.id]);
  requireCurrent(assignment?.current?.id&&assignment.current.electrician===h.electrician&&assignment.current.other===h.other_name);
  w.stc={electrician:h.electrician,electricianName:name,reference:h.reference,proof:h.proof_id,
    instructionId:assignment.current.id,
    evidence:h.evidence,reviewedPage:h.reviewed_page,createdAt:iso(proof.happened_at),
    lockedElectrician:name,lockedAt:iso(h.happened_at),lockedBy:h.actor};
  verifySignedProjection(input,base);
  const price=await readStaffPrice(tx,input,approval);
  r.crossover={stc:{...proof.evidence,reference:h.reference},...(price?.confirmation?{accounts:price.confirmation}:{})};
  // Leave the Admin revision untouched. The release writer needs the owning
  // transaction's separate revision covering all workflows before it can sync.
  return {input,approval,gridHead:notice.id,stcHead:h.id,price};
}
