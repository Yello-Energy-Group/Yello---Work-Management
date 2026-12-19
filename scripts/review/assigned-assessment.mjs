// Fixed-function transport. Never pass the private packet to a browser.
import {isDeepStrictEqual as same} from 'node:util';
import {activeReview} from '../../public/order-review-policy.js';
import {amendmentSource} from './amendment-source.mjs';
import {priceItems,replayAssessment,signatureDates,signedPageItems} from './amendment-assessment.mjs';

const need=ok=>{if(!ok)throw Error('Amendment assessment unavailable');};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const keys=(o,list)=>o&&Object.keys(o).sort().join(',')===list;

// The authenticated caller holds the Admin transaction and original order
// lock. A saved assessment and the ordinary six Admin checks are independent.
export async function assignedAssessment({tx,args,scope,original,revision,corrections,progress,seal,action}){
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
    const source=amendmentSource(original,p);
    const {record,stamp}=replayAssessment(source,args[1],p.steps);
    const round=activeReview(record);
    need(!round?.finalizedAt&&!record.changes.length);
    const history=record.reviewCorrections??[],pending=new Map();
    const supported=signedPageItems(source,original);
    need(Array.isArray(p.threads)&&p.threads.length===history.length&&Array.isArray(p.available)&&
      (!p.available.some(id=>priceItems.includes(id))||priceItems.every(id=>p.available.includes(id)))&&
      same(p.available,supported.filter(item=>p.available.includes(item.id)).map(item=>item.id)));
    const binding=seal([...args,scope,original.sourceId,original.sourceVersion,revision,corrections.sequence,
      p.batch,p.until,stamp,p.steps.length,p.steps.at(-1)?.step_id??null,p.available,p.threads]);
    const items=supported.filter(item=>p.available.includes(item.id)).map(({id:itemId,value})=>({
      itemId,binding:seal(['signed-item',binding,itemId,value]),state:round?.answers[itemId]?.state??null,
      ...(itemId==='signed-status'?signatureDates(value):{}),
      revisionNote:null,responses:[],resolutions:[]
    }));
    need(items.length>0&&Object.entries(round?.answers??{}).every(([id,answer])=>
      answer.state==='Needs Fix'||items.some(item=>item.itemId===id&&item.state==='Checked')));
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
    (step==='resolve'?item.state==='Revision':item.state===null||item.state==='Checked'));
  if(step==='start'){
    need(keys(action,'binding,confirmed,revision,step')&&action.binding===current.binding&&current.revision===0&&answered===0);
    command={action:'review-start',revision:0};
  }else if(step==='unmatch'){
    need(keys(action,'binding,confirmed,itemId,revision,step')&&item.state==='Checked');
    command={action:'review-draft',revision:current.revision,itemId,
      note:'Match removed; current review required.'};
    answered--;
  }else if(step==='resolve'||step==='revise'){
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
      if(item.state==='Checked')answered--;
    }
  }else{
    need(step==='match'&&keys(action,'binding,confirmed,itemId,page,proof,revision,step')&&
      corrections.openCount===0&&item.state===null&&Number.isSafeInteger(action.page)&&action.page>=1&&action.page<=500&&
      action.proof===seal(['signed-page',item.binding,original.documents[0].sha256,action.page]));
    state='Checked';
    answered++;
    command={action:'review-answer',revision:current.revision,itemId,state,
      documentId:original.sourceId,location:'Page '+action.page,referenceMethod:'source-reference'};
  }
  const after=await rpc(packet.batch,current.revision,current.stamp,JSON.stringify(command));
  need(after?.batch===packet.batch&&after.acceptedOn===packet.acceptedOn&&same(after.files,packet.files)&&same(after.history,packet.history)&&
    after.steps.length===packet.steps.length+1&&same(after.steps.slice(0,-1),packet.steps)&&
    same(after.available,packet.available)&&same(after.steps.at(-1).command,command)&&same(after.threads,step==='revise'?
      [...packet.threads,{id:after.steps.at(-1).step_id,responses:[]}]:packet.threads));
  const saved=parse(after),updated=saved.items.find(v=>v.itemId===itemId);
  need(saved.stamp===current.stamp&&saved.revision===current.revision+1&&saved.answered===answered&&
    (step==='start'||updated?.state===state&&updated.revisionNote===revisionNote));
  return saved;
}
