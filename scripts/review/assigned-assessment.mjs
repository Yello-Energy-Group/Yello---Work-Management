// Fixed-function transport. Never pass the private packet to a browser.
import {isDeepStrictEqual as same} from 'node:util';
import {activeReview} from '../../public/order-review-policy.js';
import {amendmentSource} from './amendment-source.mjs';
import {mandatoryFiles,priceItems,replayAssessment,signatureDates,signedPageItems,stcItems,supportingRule,unsoldExtras,unsoldReason} from './amendment-assessment.mjs';

const matchState=item=>unsoldExtras.includes(item.itemId)||item.unsoldReason?'Not Applicable':'Checked';
const pageRule=item=>item.unsoldReason?null:item.itemId==='field-Strata Managed'&&item.strata==='Yes'?
  {labels:['Strata Approval'],compareSigned:true}:supportingRule(item.itemId);

const need=ok=>{if(!ok)throw Error('Amendment assessment unavailable');};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const keys=(o,list)=>o&&Object.keys(o).sort().join(',')===list;

// Both issuing and consuming a page proof resolve the same private file.
// Only accept a slot and page number with the proof for that rendered page.
export function assessmentPageProof(input,item,file,page,seal){
  if(item.itemId==='grid-approval'||item.itemId==='stc-electrician')return null;
  const d=input.documents[file],doc=input.record.documents[file],rule=pageRule(item);
  if(!Number.isSafeInteger(file)||file<0||file>7||!Number.isSafeInteger(page)||page<1||page>500||
     !d||!doc||d.id!==doc.id||d.eventId!==input.eventId||doc.orderVersion!==1)return null;
  if(item.itemId==='mandatory-documents'){
    if(!item.files.includes(file)||d.id!==(file===0?input.sourceId:input.sourceId+':'+doc.label))return null;
  }else if(file===0){
    if(d.id!==input.sourceId||doc.label!=='Signed Contract'||(rule&&!rule.compareSigned))return null;
  }else if(item.itemId==='stc-site'){
    if(doc.label!=='Electricity Bill'||d.id!==input.sourceId+':Electricity Bill')return null;
  }else if(!rule?.labels.includes(doc.label)||d.id!==input.sourceId+':'+doc.label)return null;
  return seal(['assessment-page',item.binding,file,d.id,d.sha256,page]);
}
export function approvalPageProof(grid,item,page,seal){
  const file=grid?.files.find(f=>f.kind==='approval');
  if(!file||item?.itemId!=='grid-approval'||item.state!==null||grid.history[3]?.operation!=='approval'||
    !Number.isSafeInteger(page)||page<1||page>500)return null;
  return seal(['grid-approval-page',item.binding,grid.source,grid.history[3].id,file.digest,page]);
}
export function stcComparisonProof(stc,item,page,seal){
  if(!stc?.lockedAt||!stc.proof||!stcItems.includes(item?.itemId)||item.state!==null||
     !Number.isSafeInteger(page)||page<1||page>500)return null;
  return seal(['stc-comparison',item.binding,stc.source,stc.lastId,stc.proof.id,stc.proof.digest,page]);
}
function matchReference(original,item,action,seal,grid,stc,instruction){
  if(item.itemId==='stc-electrician'){
    need(instruction&&keys(action,'binding,confirmed,itemId,page,proof,revision,step')&&
      typeof action.proof==='string'&&action.proof===stcComparisonProof(stc,item,action.page,seal));
    return {documentId:stc.proof.id+':stc',location:'Page '+action.page,referenceMethod:'source-reference',
      comparisons:[{documentId:instruction.id+':instruction',location:'Current Instructions'}]};
  }
  if(stcItems.includes(item.itemId)){
    const site=item.itemId==='stc-site';
    need(keys(action,site?'billPage,billProof,binding,confirmed,file,itemId,page,proof,revision,signedPage,signedProof,step':
      'binding,confirmed,itemId,page,proof,revision,signedPage,signedProof,step')&&
      typeof action.proof==='string'&&action.proof===stcComparisonProof(stc,item,action.page,seal)&&
      typeof action.signedProof==='string'&&action.signedProof===assessmentPageProof(original,item,0,action.signedPage,seal));
    const comparisons=[{documentId:original.sourceId,location:'Page '+action.signedPage}];
    if(site){
      need(action.file>0&&typeof action.billProof==='string'&&
        action.billProof===assessmentPageProof(original,item,action.file,action.billPage,seal));
      comparisons.push({documentId:original.documents[action.file].id,location:'Page '+action.billPage});
    }
    return {documentId:stc.proof.id+':stc',location:'Page '+action.page,referenceMethod:'source-reference',comparisons};
  }
  if(item.itemId==='grid-approval'){
    need(keys(action,'binding,confirmed,itemId,page,proof,revision,step')&&typeof action.proof==='string'&&
      action.proof===approvalPageProof(grid,item,action.page,seal));
    return {documentId:grid.history[3].id+':approval',location:'Page '+action.page,referenceMethod:'source-reference'};
  }
  if(item.itemId==='mandatory-documents'){
    need(keys(action,'binding,confirmed,itemId,pages,revision,step')&&Array.isArray(action.pages)&&
      action.pages.length===item.files.length);
    const [signed,...comparisons]=action.pages.map((ref,i)=>{
      need(keys(ref,'file,page,proof')&&ref.file===item.files[i]&&typeof ref.proof==='string'&&
        ref.proof===assessmentPageProof(original,item,ref.file,ref.page,seal));
      return {documentId:original.documents[ref.file].id,location:'Page '+ref.page};
    });
    return {...signed,referenceMethod:'source-reference',comparisons};
  }
  const rule=pageRule(item),file=rule?action.file:0;
  const shape=rule?(rule.compareSigned?'binding,confirmed,file,itemId,page,proof,revision,signedPage,signedProof,step':
    'binding,confirmed,file,itemId,page,proof,revision,step'):'binding,confirmed,itemId,page,proof,revision,step';
  need(keys(action,shape)&&(!rule||file>0)&&typeof action.proof==='string'&&
    action.proof===assessmentPageProof(original,item,file,action.page,seal));
  const ref={documentId:original.documents[file].id,location:'Page '+action.page,referenceMethod:'source-reference'};
  if(rule?.compareSigned){
    need(typeof action.signedProof==='string'&&action.signedProof===assessmentPageProof(original,item,0,action.signedPage,seal));
    if(item.itemId==='field-Strata Managed')return {documentId:original.sourceId,location:'Page '+action.signedPage,
      referenceMethod:'source-reference',comparisons:[{documentId:ref.documentId,location:ref.location}]};
    ref.comparisons=[{documentId:original.sourceId,location:'Page '+action.signedPage}];
  }
  return ref;
}

// The authenticated caller holds the Admin transaction and original order
// lock. A saved assessment and the ordinary six Admin checks are independent.
export async function assignedAssessment({tx,args,scope,original,revision,corrections,progress,seal,action,staffGrid,staffStc}){
  need(progress.scope===scope&&progress.event===args[4]&&progress.adminRevision===revision&&
    progress.stage==='assessment'&&!progress.finalized&&corrections.verified&&
    original.eventId===args[4]&&original.documents[0]?.id===original.sourceId);
  const rpc=(...values)=>tx.amendmentStep([...args,revision,...values]);
  const packet=await rpc(null,null,null,null);
  if(packet===null){need(!action);return null;}
  const parse=p=>{
    need(p.event===args[4]&&p.adminRevision===revision&&p.scope===scope&&uuid(p.batch)&&
      p.until===progress.until&&p.until>Date.now()&&Array.isArray(p.steps)&&
      p.steps.every(s=>uuid(s.step_id)&&Number.isFinite(Date.parse(s.recorded_at)))&&
      new Set(p.steps.map(s=>s.step_id)).size===p.steps.length);
    if(p.grid!==null){
      const letter=staffGrid?.files.find(f=>f.kind==='approval'),g=p.grid;
      need(letter&&staffGrid.history[3]?.operation==='approval'&&g.id===staffGrid.history[3].id&&
        g.sha256===letter.digest&&g.filename===letter.filename&&g.number===staffGrid.number&&
        g.approvalDate===staffGrid.approvalDate&&g.nmi===staffGrid.nmi&&g.provider===staffGrid.provider);
    }
    if(p.stc!==null){
      const s=staffStc,d=p.stc;
      need(p.grid&&staffGrid.stage===6&&s?.lockedAt&&s.proof&&s.proof.id===d.id&&s.lastId===d.lock&&
        s.proof.digest===d.sha256&&s.proof.filename===d.filename&&s.reviewedPage===d.reviewedPage&&
        s.reference===d.reference&&same(s.evidence,d.evidence));
      if(d.instruction)need(d.instruction.electrician===s.electrician&&d.instruction.other===s.other);
    }
    const source=amendmentSource(original,p);
    const {record,stamp}=replayAssessment(source,args[1],p.steps);
    const round=activeReview(record);
    need(!round?.finalizedAt&&!record.changes.length);
    const history=record.reviewCorrections??[],pending=new Map();
    const supported=signedPageItems(source,original);
    need(Array.isArray(p.threads)&&p.threads.length===history.length&&Array.isArray(p.available)&&
      (!p.available.some(id=>priceItems.includes(id))||priceItems.every(id=>p.available.includes(id)))&&
      (!p.available.some(id=>unsoldExtras.includes(id))||[...priceItems,...unsoldExtras].every(id=>p.available.includes(id)))&&
      same(p.available,supported.filter(item=>p.available.includes(item.id)).map(item=>item.id)));
    const binding=seal([...args,scope,original.sourceId,original.sourceVersion,revision,corrections.sequence,
      p.batch,p.until,stamp,p.steps.length,p.steps.at(-1)?.step_id??null,p.available,p.threads,p.grid,p.stc]);
    const items=supported.filter(item=>p.available.includes(item.id)).map(item=>{
      const {id:itemId,value}=item;
      return {itemId,binding:seal(['signed-item',binding,itemId,value,item.unsoldReason??null]),state:round?.answers[itemId]?.state??null,
        ...(item.unsoldReason?{unsoldReason:item.unsoldReason}:{}),
        ...(itemId==='field-Strata Managed'?{strata:value}:{}),
        ...(itemId==='stc-electrician'?{assignment:p.stc.instruction.other||p.stc.instruction.electrician}:{}),
        ...(itemId==='signed-status'?signatureDates(value):{}),
        ...(itemId==='mandatory-documents'?{files:mandatoryFiles(source,item)}:{}),
        revisionNote:null,responses:[],resolutions:[]};
    });
    need(items.length>0&&Object.entries(round?.answers??{}).every(([id,answer])=>
      answer.state==='Needs Fix'||items.some(item=>item.itemId===id&&item.state===matchState(item))));
    for(const [index,c] of history.entries()){
      const thread=p.threads[index],item=items.find(v=>v.itemId===c.itemId);
      need(item&&!pending.has(c.itemId)&&keys(thread,'id,responses')&&thread.id===c.id&&
        c.roundId===round?.id&&c.assignedTo==='Rep'&&c.by===args[1]&&
        Array.isArray(thread.responses)&&thread.responses.every((v,i)=>
          keys(v,'at,response,sequence')&&v.sequence===i+1&&typeof v.at==='string'&&Number.isFinite(Date.parse(v.at))&&
          typeof v.response==='string'&&v.response&&v.response===v.response.trim()&&[...v.response].length<=1500));
      if(c.status==='Resolved'){
        need(c.responseSequence===thread.responses.length&&c.resolvedBy===args[1]);
        item.resolutions.push({request:c.request,at:c.resolvedAt,reason:c.resolution,responses:thread.responses});
      }else{
        need(item.state===null);
        pending.set(c.itemId,c.id);
        item.state='Revision';
        item.revisionNote=c.request;
        item.responses=thread.responses;
      }
    }
    return {stamp,binding,revision:record.revision,answered:Object.keys(round?.answers??{}).length,items,pending};
  };
  // An unsupported source must never take down ordinary Admin work. Withhold
  // the assessment controls. Failed saves must still abort the transaction.
  let current;
  try{current=parse(packet);}
  catch(error){if(action)throw error;return null;}
  need(current.revision===progress.revision&&current.answered===progress.answered);
  if(!action)return current;
  const {itemId,step}=action,item=current.items.find(v=>v.itemId===itemId);
  need(action.confirmed===true&&action.revision===current.revision);
  let command,state=null,answered=current.answered,revisionNote=null;
  if(step!=='start')need(item&&action.binding===item.binding&&current.revision>0&&
    (step==='resolve'?item.state==='Revision':item.state===null||item.state===matchState(item)));
  if(step==='start'){
    need(keys(action,'binding,confirmed,revision,step')&&action.binding===current.binding&&current.revision===0&&answered===0);
    command={action:'review-start',revision:0};
  }else if(step==='unmatch'){
    need(keys(action,'binding,confirmed,itemId,revision,step')&&item.state===matchState(item));
    command={action:'review-draft',revision:current.revision,itemId,
      note:'Match removed; current review required.'};
    answered--;
  }else if(step==='resolve'||step==='revise'){
    need(itemId!=='stc-electrician');
    need(keys(action,'binding,confirmed,itemId,note,revision,step')&&typeof action.note==='string'&&
      action.note.trim()&&action.note.length<=1500);
    if(step==='resolve'){
      const correctionId=current.pending.get(itemId);
      need(item.responses.length>0&&uuid(correctionId));
      command={action:'correction-resolve',revision:current.revision,itemId,correctionId,
        responseSequence:item.responses.length,resolution:action.note.trim(),confirmed:true};
    }else{
      state='Revision';
      revisionNote=action.note.trim();
      command={action:'correction-create',revision:current.revision,itemId,
        request:revisionNote,confirmed:true,assignedTo:'Rep'};
      if(item.state===matchState(item))answered--;
    }
  }else{
    need(step==='match'&&corrections.openCount===0&&item.state===null);
    state=matchState(item);
    answered++;
    command={action:'review-answer',revision:current.revision,itemId,state,...matchReference(original,item,action,seal,staffGrid,staffStc,packet.stc?.instruction)};
    if(state==='Not Applicable')command.note=item.unsoldReason??unsoldReason;
  }
  const after=await rpc(packet.batch,current.revision,current.stamp,JSON.stringify(command));
  need(after?.batch===packet.batch&&after.acceptedOn===packet.acceptedOn&&after.strata===packet.strata&&same(after.grid,packet.grid)&&same(after.stc,packet.stc)&&
    same(after.files,packet.files)&&same(after.history,packet.history)&&
    after.steps.length===packet.steps.length+1&&same(after.steps.slice(0,-1),packet.steps)&&
    same(after.available,packet.available)&&same(after.steps.at(-1).command,command)&&same(after.threads,step==='revise'?
      [...packet.threads,{id:after.steps.at(-1).step_id,responses:[]}]:packet.threads));
  const saved=parse(after),updated=saved.items.find(v=>v.itemId===itemId);
  need(saved.stamp===current.stamp&&saved.revision===current.revision+1&&saved.answered===answered&&
    (step==='start'||updated?.state===state&&updated.revisionNote===revisionNote));
  return saved;
}
