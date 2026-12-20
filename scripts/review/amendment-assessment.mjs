// Private assessment journal. Reuse the order model for every transition.
import {createHash,randomUUID} from 'node:crypto';
import {activeReview,reviewItems,reviewSignature} from '../../public/order-review-policy.js';
import {updateOrderReview,validSourceDate} from '../order-review-model.mjs';
import {inputDate} from '../../public/grid-model.js';
import {openCorrection,updateCorrection} from '../review-corrections.mjs';
import {supplied} from '../../public/sale-submission-policy.js';
import {signedPrices} from './staff-accounts.mjs';
import {salesSystemTypes} from '../../public/sales-management-policy.js';

const check=ok=>{if(!ok)throw Error('Assessment unavailable or stale');};
// Additional original documents may be compared only for these rubric items.
// The bill is the NMI source even when Sales transcribed it from another file.
const supporting=new Map([
  ['field-Legal Name',{labels:['Identification'],compareSigned:true}],
  ['client-address',{labels:['Identification','Electricity Bill'],compareSigned:true}],
  ['field-NMI',{labels:['Electricity Bill'],compareSigned:false}],
  ['inspection-done',{labels:['Site Legend'],compareSigned:false}],
  ['pv-design',{labels:['PV Design'],compareSigned:false,group:'Panels'}],
  ['battery-location',{labels:['Battery Location'],compareSigned:false,group:'Battery'}]
]);
export const supportingRule=id=>supporting.get(id);
export const priceItems=Object.freeze(['price-Total Price','price-OFP Balance','price-Extra Balance','price-Deposit','final-balance']);
export const unsoldExtras=Object.freeze(['extras-given','extras-match']);
export const unsoldReason='Signed order lists no extras and all extras amounts are zero.';
function noExtras(record){
  const contract=record.contracts[0],p=contract.price;
  return record.contracts.length===1&&Array.isArray(contract.extras)&&contract.extras.length===0&&
    record.crossover?.extras===undefined&&p['Total Extras']===0&&p['Extras Included / Discount']===0&&
    p['Extra Balance']===0&&Number.isFinite(p['OFP Balance'])&&p['Final OFP Balance']===p['OFP Balance'];
}
const productItems=['pv-match','battery-match','racking-match','extra-product-match'];
const equipmentItems=new Map([
  ['pv-design','PV'],['pv-match','PV'],['racking-match','PV'],
  ['battery-location','battery'],['battery-match','battery'],
  ['ev-location','EV charger'],['extra-product-match','EV charger and cabinet']
]);
const instructions='field-Site Instructions / Rep Advice';
export const stcItems=Object.freeze(['stc-correct','stc-electrician','stc-product','stc-client','stc-site']);
const signedItems=['Email 1','Contact 1','Site Type','System Type','Phase Type','Roof Type','Height','Building Type']
  .map(key=>'field-'+key).concat(priceItems,unsoldExtras,productItems,'field-Strata Managed','ev-location','signed-status',instructions,'mandatory-documents','grid-approval',stcItems,...supporting.keys());
const present=(v,max=300)=>typeof v==='string'&&supplied(v)&&[...v].length<=max&&
  !/^(?:unknown|n\/a|not applicable|unavailable|-|—)$/i.test(v.trim());

// amendmentSource has already reconciled every sold line with the original
// snapshot. Never collapse repeated models or manufacture an unsold answer.
function completeProduct({group,fields}){
  const quantities=Object.entries(fields).filter(([key])=>key==='Quantity'||key.startsWith('No Of '));
  if(!present(fields.Name)||quantities.length!==1||!Number.isSafeInteger(quantities[0][1])||quantities[0][1]<=0)return false;
  const capacity=fields.Capacity;
  if(group==='Racking')return capacity==null||present(capacity);
  return present(capacity)&&/^[0-9]+(?:\.[0-9]+)? *(?:W|kW|Wh|kWh|VA|kVA|Ah)$/i.test(capacity.trim())&&
    Number.parseFloat(capacity)>0;
}
// Only for the original staff order already reconciled by amendmentSource.
// The database independently requires the rep's signed schedule attestations.
function exclusion(record,id){
  const group=equipmentItems.get(id);
  if(!group||record.contracts.length!==1)return null;
  const {systemType,products}=record.contracts[0];
  if(!salesSystemTypes.includes(systemType)||record.fields['System Type']!==systemType||
     !products.length||!products.every(completeProduct))return null;
  const sold=new Set(products.map(p=>p.group));
  const pv=sold.has('Panels'),battery=sold.has('Battery'),ev=sold.has('EV Charger'),cabinet=sold.has('Cabinet');
  if(pv!==systemType.includes('PV')||battery!==systemType.includes('Battery')||
    ev!==systemType.includes('EV')||cabinet!==systemType.includes('Cabinet')||
    (!pv&&['Racking','Inverter 1','Inverter 2'].some(k=>sold.has(k)))||
    record.documents.some(d=>(!pv&&d.label==='PV Design')||(!battery&&d.label==='Battery Location')||
      (d.label==='Other'&&d.id!==record.crossover?.stc?.documentId)))return null;
  // Racking is unresolved on a PV order without a racking line.
  const excluded=group==='PV'?!pv:group==='battery'?!battery:group==='EV charger'?!ev:!ev&&!cabinet;
  return excluded?'Signed system and product schedule exclude '+group+'.':null;
}
export function signatureDates(value){
  const current=value['Sale Submission History'].at(-1);
  return {signedOn:value['Signed Contract Date'],submittedOn:inputDate(current.recordedAt).slice(0,10)};
}
// Use the exact order of the existing comparison rubric, not upload order.
// A document label cannot fill two slots or stand in for a missing source.
export function mandatoryFiles(source,item){
  const labels=['Signed Contract',...item.comparisons.map(c=>c.sources.length===1?c.sources[0]:null)];
  const indexes=labels.map(label=>source.documents.findIndex(d=>d.label===label&&d.bytes>0));
  if(indexes[0]!==0||indexes.includes(-1)||new Set(indexes).size!==labels.length||
     labels.length!==item.value.length||new Set(item.value.map(d=>d.sha256)).size!==labels.length)return null;
  return indexes;
}
function inspectionFile(record){
  const f=record.fields,remote=f['Remote Site Visit'];
  if(f['Site Visit']!=='Visit Done'||!Array.isArray(remote)||remote.length||
    !present(f['Site Visit Notes'],1500)||f['Remote Visit Notes']!=null)return null;
  const docs=record.documents.filter(d=>d.label==='Site Legend');
  const doc=docs[0];
  return docs.length===1&&doc.id===record.contractEvidence.documentId+':Site Legend'&&doc.orderVersion===1&&
    doc.bytes>0&&record.documents.filter(d=>d.sha256===doc.sha256).length===1?doc.id:null;
}
export function signedPageItems(source,original){
  // Use the same cent-level checks as Accounts. A missing or inconsistent
  // price group leaves unrelated signed fields reviewable.
  let amounts;
  try{amounts=signedPrices(original);}catch{amounts=null;}
  return reviewItems(source).map(item=>{
    const reason=item.optional&&exclusion(source,item.id);
    return reason?{...item,unsoldReason:reason}:item;
  }).filter(item=>{
    if(item.unsoldReason)return true;
    if(item.id==='ev-location')return false;
    if(item.id==='field-Strata Managed')return !item.optional&&present(source.fields['Building Type']?.[0])&&
      (item.value==='No'&&!source.documents.some(d=>d.label==='Strata Approval')||
       item.value==='Yes'&&item.comparisons?.[0].documentId===original.sourceId+':Strata Approval');
    if(item.id==='grid-approval')return !item.invalid&&source.gridReview?.files.length===1&&
      item.sources.length===1&&source.documents.some(d=>d.id===source.gridReview.files[0].id&&d.label===item.sources[0]);
    if(stcItems.includes(item.id)){
      if(item.id==='stc-electrician')return !!source.crossover?.stc?.instruction&&
        source.crossover.stc.documentId===source.documents.at(-1)?.id&&source.documents.at(-1).label==='Other'&&
        item.comparisons.length===1&&item.comparisons[0].key==='Authorised Job Instructions';
      const site=item.id==='stc-site';
      if(source.crossover?.stc?.documentId!==source.documents.at(-1).id||
        item.sources.length!==1||item.sources[0]!=='Other'||source.documents.at(-1).label!=='Other'||
        item.comparisons.length!==(site?2:1)||item.comparisons[0].sources[0]!=='Signed Contract')return false;
      if(item.id==='stc-product')return item.value.length>0&&item.value.every(completeProduct);
      if(site&&(item.comparisons[1].sources[0]!=='Electricity Bill'||item.value.NMI!==original.snapshot.nmi||
        item.value.Location!==original.snapshot.location||!source.documents.some(d=>
          d.label==='Electricity Bill'&&d.id===original.sourceId+':Electricity Bill')))return false;
      return Object.values(item.value).every(v=>present(v));
    }
    if(item.id==='mandatory-documents')return mandatoryFiles(source,item)!==null;
    if(item.id==='inspection-done')return !item.invalid&&!item.optional&&item.sources.includes('Site Legend')&&
      inspectionFile(source)===original.sourceId+':Site Legend';
    const rule=supportingRule(item.id);
    if(rule){
      const comparisons=item.comparisons??[];
      if(item.invalid||comparisons.length!==Number(rule.compareSigned)||
        (rule.compareSigned&&(comparisons[0].sources.length!==1||comparisons[0].sources[0]!=='Signed Contract'))||
        item.sources.length!==rule.labels.length||!rule.labels.every(label=>item.sources.includes(label))||
        !source.documents.some(d=>rule.labels.includes(d.label)&&d.id===original.sourceId+':'+d.label&&d.bytes>0))
        return false;
      if(rule.group){
        // The file enables a separate manual review. Neither the rep's
        // upload nor another answer constitutes a design approval.
        const lines=source.contracts[0].products.filter(p=>p.group===rule.group);
        const [doc]=item.value;
        return !item.optional&&lines.length>0&&lines.every(p=>present(p.fields.Name))&&
          item.value.length===1&&doc.id===original.sourceId+':'+rule.labels[0]&&doc.orderVersion===1&&
          doc.bytes>0&&source.documents.filter(d=>d.sha256===doc.sha256).length===1;
      }
      if(item.id==='client-address')return item.value.Location===original.snapshot.location&&
        ['Location','Suburb','Postcode'].every(key=>present(item.value[key]));
      if(item.id==='field-NMI')return item.value===original.snapshot.nmi&&typeof item.value==='string'&&
        /^[0-9]{10}$/.test(item.value)&&new Set(item.value).size>1;
      return present(item.value);
    }
    if(!signedItems.includes(item.id)||(item.id!==instructions&&item.sources.length!==1)||item.sources[0]!=='Signed Contract'||
      item.comparisons?.length||item.invalid)return false;
    if(item.id==='signed-status'){
      const current=source.submissionHistory?.at(-1);
      if(!present(source.fields['Legal Name'])||current?.path!=='Approved Submission'||
        current.version!==original.sourceVersion||current.sourceId!==original.sourceId||
        !Number.isFinite(Date.parse(current.recordedAt)))return false;
      const {signedOn,submittedOn}=signatureDates(item.value);
      return validSourceDate(signedOn)&&validSourceDate(submittedOn)&&signedOn<=submittedOn;
    }
    if(productItems.includes(item.id))return !item.optional&&item.value.length>0&&item.value.every(completeProduct);
    if(unsoldExtras.includes(item.id))return !!amounts&&item.optional&&noExtras(source)&&
      Array.isArray(original.snapshot.extras)&&noExtras(original.record);
    if(priceItems.includes(item.id)){
      if(!amounts)return false;
      if(item.id==='final-balance'){
        const p=item.value;
        return p['OFP Balance']===amounts.balance/100&&p['Extra Balance']===amounts.extra/100&&
          p['Final OFP Balance']===amounts.final/100&&p['OFP Pay Mode']===amounts.method&&
          p['Payment Notes']===original.record.contracts[0].price['Payment Notes'];
      }
      const key={'price-Total Price':'total','price-OFP Balance':'balance','price-Extra Balance':'extra','price-Deposit':'deposit'}[item.id];
      return item.value===amounts[key]/100;
    }
    const v=item.id==='field-Building Type'&&Array.isArray(item.value)&&item.value.length===1?item.value[0]:item.value;
    return present(v,item.id===instructions?1500:300)&&
      (item.id!=='field-Site Type'||['Residential','Commercial'].includes(v));
  });
}
const actions=new Map([
  ['review-start',[]],
  ['review-draft',['itemId','note']],
  ['correction-create',['itemId','request','confirmed','assignedTo']],
  ['correction-resolve',['itemId','correctionId','responseSequence','resolution','confirmed']],
  ['review-answer',['itemId','state','note','cause','location','documentId','comparisons','referenceMethod']],
  ['review-finalise',[]],
  ['review-request-change',['itemId','value','reason']]
]);
function validate(c,revision){
  const keys=actions.get(c?.action);
  check(keys&&c.revision===revision&&(revision===0)===(c.action==='review-start')&&
    Object.keys(c).every(k=>['action','revision',...keys].includes(k))&&
    keys.every(k=>k==='comparisons'||!Object.hasOwn(c,k)||(k==='confirmed'?c[k]===true:
      k==='responseSequence'?Number.isSafeInteger(c[k]):typeof c[k]==='string')));
  if(c.action==='review-draft')check(signedItems.includes(c.itemId)&&c.note==='Match removed; current review required.');
  if(c.action==='correction-create')check(signedItems.includes(c.itemId)&&c.confirmed===true&&c.assignedTo==='Rep'&&
    c.request&&c.request===c.request.trim()&&c.request.length<=1500);
  if(c.action==='correction-resolve')check(signedItems.includes(c.itemId)&&c.confirmed===true&&c.correctionId&&
    c.responseSequence>0&&c.resolution&&c.resolution===c.resolution.trim()&&c.resolution.length<=1500);
  if(c.comparisons!==undefined)check(Array.isArray(c.comparisons)&&c.comparisons.length<=10&&
    c.comparisons.every(v=>v&&Object.entries(v).every(([k,x])=>['documentId','location'].includes(k)&&typeof x==='string')));
  if(c.action==='review-request-change')check(['field-NMI','field-Site Type'].includes(c.itemId));
  check(JSON.stringify(c).length<=12000);
}

function apply(record,actor,command,prior){
  validate(command,record.revision);
  if(command.itemId==='stc-electrician'){
    const s=record.crossover?.stc;
    check(command.action==='review-draft'||(command.action==='review-answer'&&command.state==='Checked'&&
      command.referenceMethod==='source-reference'&&s?.instruction&&command.documentId===s.documentId&&
      /^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$/.test(command.location)&&command.comparisons?.length===1&&
      command.comparisons[0].documentId===s.instruction.id+':instruction'&&
      command.comparisons[0].location==='Current Instructions'&&Object.keys(command).length===8));
  }
  if(command.action==='review-answer'&&command.itemId==='inspection-done'&&command.state!=='Needs Fix'){
    check(command.state==='Checked'&&typeof command.documentId==='string'&&command.documentId===inspectionFile(record)&&
      command.referenceMethod==='source-reference'&&/^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$/.test(command.location)&&
      Object.keys(command).length===7);
  }
  if(command.action==='review-answer'&&command.itemId==='field-Strata Managed'&&command.state!=='Needs Fix'){
    const yes=record.fields['Strata Managed']==='Yes',page=/^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$/;
    check(command.state==='Checked'&&command.documentId===record.contractEvidence.documentId&&
      command.referenceMethod==='source-reference'&&page.test(command.location)&&
      Object.keys(command).length===(yes?8:7)&&(yes?
        command.comparisons?.length===1&&command.comparisons[0].documentId===command.documentId+':Strata Approval'&&
        page.test(command.comparisons[0].location):record.fields['Strata Managed']==='No'));
  }
  // The staff RPC checks the original rep's declaration. Preserve the same
  // signed-page requirement and precise reason when replaying the journal.
  if(command.action==='review-answer'&&command.state!=='Needs Fix'&&
      (unsoldExtras.includes(command.itemId)||equipmentItems.has(command.itemId)&&
       (command.state==='Not Applicable'||activeReview(record)?.items.find(i=>i.id===command.itemId)?.optional))){
    const reason=unsoldExtras.includes(command.itemId)?noExtras(record)&&unsoldReason:exclusion(record,command.itemId);
    check(reason&&command.state==='Not Applicable'&&command.note===reason&&
      command.referenceMethod==='source-reference'&&command.documentId===record.contractEvidence.documentId&&
      record.contractEvidence.version===1&&record.documents.some(d=>d.id===command.documentId&&
        d.label==='Signed Contract'&&d.bytes>0)&&/^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$/.test(command.location)&&
      Object.keys(command).length===8);
  }
  const previous=activeReview(record),before=previous?.firstFindings?.[command.itemId];
  if(command.action==='correction-resolve'){
    // Only replay the assigned manager's committed decision. A resolution
    // neither edits the signed field nor records a new assessment answer.
    const correction=record.reviewCorrections?.find(c=>c.id===command.correctionId);
    check(prior&&previous&&!previous.finalizedAt&&correction&&openCorrection(correction)&&
      correction.id===command.correctionId&&correction.itemId===command.itemId&&
      correction.roundId===previous.id&&correction.by===actor&&correction.assignedTo==='Rep'&&
      !previous.answers[command.itemId]);
    updateCorrection(record,command,{role:'management',actor},()=>{});
    const at=new Date(prior.recorded_at).toISOString();
    correction.resolvedAt=correction.history.at(-1).at=at;
    correction.responseSequence=command.responseSequence;
    return [prior.step_id,at];
  }
  check(!record.reviewCorrections?.some(c=>openCorrection(c)&&
    (c.itemId===command.itemId||['review-finalise','review-request-change'].includes(command.action))));
  if(command.action==='correction-create'||command.action==='review-draft'){
    // Only replay entries committed by the assigned RPC. The private writer
    // cannot create a correction or withdraw a match without its SQL guards.
    check(prior&&previous&&!previous.finalizedAt);
    const answer=previous.answers[command.itemId],at=new Date(prior.recorded_at).toISOString();
    check(answer?.state==='Checked'||(answer?.state==='Not Applicable'&&
      (unsoldExtras.includes(command.itemId)||equipmentItems.has(command.itemId)))||
      (!answer&&command.action==='correction-create'));
    if(command.action==='correction-create'){
      updateCorrection(record,command,{role:'management',actor},()=>{});
      const correction=record.reviewCorrections.at(-1);
      correction.id=prior.step_id;
      correction.at=correction.history[0].at=at;
    }else{
      updateOrderReview(record,command,{role:'management',actor},()=>{});
      previous.drafts[command.itemId].at=at;
    }
    return [prior.step_id,at];
  }
  updateOrderReview(record,command,{role:'management',actor},()=>{});
  const round=activeReview(record);
  // Preserve server-generated identifiers and timestamps on replay. Never
  // take either from a command. This model mutates its private working copy.
  if(command.action==='review-start'){
    if(prior){round.id=prior.step_id;round.at=new Date(prior.recorded_at).toISOString();}
    return [round.id,round.at];
  }
  if(command.action==='review-request-change'){
    const change=record.changes.at(-1);
    if(prior){change.id=prior.step_id;change.requestedAt=new Date(prior.recorded_at).toISOString();}
    return [change.id,change.requestedAt];
  }
  if(command.action==='review-finalise'){
    if(prior)round.finalizedAt=new Date(prior.recorded_at).toISOString();
    return [prior?.step_id??randomUUID(),round.finalizedAt];
  }
  const answer=round.answers[command.itemId],first=round.firstFindings[command.itemId];
  if(prior){
    const at=new Date(prior.recorded_at).toISOString();
    if(first!==before)first.at=at;
    answer.at=at;
  }
  return [prior?.step_id??randomUUID(),answer.at];
}

export function replayAssessment(original,actor,rows){
  const r=structuredClone(original);
  // Keep the journal anchored to the original Sales evidence even when Grid
  // arrives later. The immutable Work event and file are checked separately.
  const stc=r.crossover?.stc;
  if(stc)check(r.gridReview&&r.documents.at(-1)?.label==='Other'&&stc.documentId===r.documents.at(-1).id);
  const letter=r.documents.at(stc?-2:-1);
  if(r.gridReview)check(letter?.label==='Grid + Meter File'&&
    r.gridReview.files.length===1&&r.gridReview.files[0].id===letter.id);
  const base=r.gridReview?{...r,gridReview:undefined,crossover:undefined,documents:r.documents.slice(0,stc?-2:-1)}:r;
  const stamp=createHash('sha256').update(JSON.stringify([reviewSignature(base),base.documents,reviewItems(base)])).digest('hex');
  for(const step of rows){
    check(step.revision===r.revision+1&&step.source_sha===stamp);
    if(step.command.itemId==='grid-approval'&&step.command.state==='Checked')
      check(r.gridReview&&step.command.documentId===r.gridReview.files[0].id);
    const c=step.command;
    if(stcItems.includes(c.itemId)&&c.state==='Checked'&&!currentStcReference(stc,c.itemId,c)){
      // Never substitute the replacement for a page the reviewer saw earlier.
      // Preserve the original finding for history and any subsequent undo.
      const round=activeReview(r),page=/^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$/;
      validate(c,r.revision);
      check(round&&!round.finalizedAt&&c.action==='review-answer'&&c.referenceMethod==='source-reference'&&
        /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}:stc$/.test(c.documentId)&&page.test(c.location)&&
        c.comparisons?.length===(c.itemId==='stc-site'?2:1)&&
        (c.itemId==='stc-electrician'?
          /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}:instruction$/.test(c.comparisons[0].documentId)&&
            c.comparisons[0].location==='Current Instructions'&&Object.keys(c).length===8:
          c.comparisons[0].documentId===r.contractEvidence.documentId&&c.comparisons.every(v=>page.test(v.location)))&&
        (c.itemId!=='stc-site'||c.comparisons[1].documentId===r.contractEvidence.documentId+':Electricity Bill'));
      const answer={state:c.state,documentId:c.documentId,location:c.location,referenceMethod:c.referenceMethod,
        comparisons:structuredClone(c.comparisons),at:new Date(step.recorded_at).toISOString(),by:actor,note:'',cause:''};
      round.firstFindings[c.itemId]??=structuredClone(answer);
      round.answers[c.itemId]=answer;
    }else{
      if(c.action==='review-finalise')check(!obsoleteStc(r).length);
      apply(r,actor,c,step);
    }
    r.revision++;
  }
  for(const id of obsoleteStc(r))delete activeReview(r).answers[id];
  return {record:r,stamp};
}
function currentStcReference(stc,id,answer){
  return stc&&answer.documentId===stc.documentId&&(id!=='stc-electrician'||
    !!stc.instruction&&answer.comparisons?.[0]?.documentId===stc.instruction.id+':instruction');
}
function obsoleteStc(record){
  const answers=activeReview(record)?.answers;
  return stcItems.filter(id=>answers?.[id]?.state==='Checked'&&!currentStcReference(record.crossover?.stc,id,answers[id]));
}
export async function assessment(tx,target,who,original,command,verifyFinding){
  const {rows}=await tx.query('select * from wm_endpoint.amendment_step where batch_id=$1 order by revision',[target.batchId]);
  const {record:r,stamp}=replayAssessment(original,who.actor,rows);
  if(command){
    validate(command,r.revision);
    const {rows:locked}=await tx.query('select 1 from wm_endpoint.amendment_document where batch_id=$1',[target.batchId]);
    check(!locked.length);
    if(command.action==='review-answer'&&command.state!=='Needs Fix'){
      // A checked box is insufficient without its bound evidence. Even an
      // optional item must have an independently verified source reason.
      check(typeof verifyFinding==='function'&&await verifyFinding(tx,target,who,structuredClone(r),structuredClone(command))===true);
    }
    const [id,at]=apply(r,who.actor,command);
    await tx.query(`insert into wm_endpoint.amendment_step(batch_id,revision,step_id,source_sha,command,recorded_at)
      values($1,$2,$3,$4,$5,$6)`,[target.batchId,++r.revision,id,stamp,command,at]);
  }
  return r;
}
