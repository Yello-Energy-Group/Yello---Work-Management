// Fixed-function transport. Never pass the private packet to a browser.
import {isDeepStrictEqual as same} from 'node:util';
import {activeReview} from '../../public/order-review-policy.js';
import {amendmentSource} from './amendment-source.mjs';
import {replayAssessment} from './amendment-assessment.mjs';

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
    const binding=seal([...args,scope,original.sourceId,original.sourceVersion,revision,corrections.sequence,
      p.batch,p.until,stamp,p.steps.length,p.steps.at(-1)?.step_id??null,'field-Site Type',source.fields['Site Type']]);
    return {stamp,binding,revision:record.revision,answered:Object.keys(round?.answers??{}).length,
      site:round?.answers['field-Site Type']?.state??null};
  };
  // An unsupported source must never take down ordinary Admin work. Withhold
  // the assessment controls. Failed saves must still abort the transaction.
  let current;
  try{current=parse(packet);}
  catch(error){if(action)throw error;return null;}
  need(current.revision===progress.revision&&current.answered===progress.answered);
  if(!action)return current;
  need(action.binding===current.binding&&action.confirmed===true&&action.revision===current.revision);
  let command;
  if(action.step==='start'){
    need(keys(action,'binding,confirmed,revision,step')&&current.revision===0);
    command={action:'review-start',revision:0};
  }else{
    need(current.revision>0&&action.step==='matchSite'&&keys(action,'binding,confirmed,page,proof,revision,step')&&
      corrections.openCount===0&&current.site===null&&Number.isSafeInteger(action.page)&&action.page>=1&&action.page<=500&&
      action.proof===seal(['signed-page',current.binding,original.documents[0].sha256,action.page]));
    command={action:'review-answer',revision:current.revision,itemId:'field-Site Type',state:'Checked',
      documentId:original.sourceId,location:'Page '+action.page,referenceMethod:'source-reference'};
  }
  const after=await rpc(packet.batch,current.revision,current.stamp,JSON.stringify(command));
  need(after?.batch===packet.batch&&after.acceptedOn===packet.acceptedOn&&same(after.files,packet.files)&&
    after.steps.length===packet.steps.length+1&&same(after.steps.slice(0,-1),packet.steps)&&
    same(after.steps.at(-1).command,command));
  const saved=parse(after);
  need(saved.stamp===current.stamp&&saved.revision===current.revision+1&&
    (action.step==='start'?saved.answered===0:saved.site==='Checked'&&saved.answered===current.answered+1));
  return saved;
}
