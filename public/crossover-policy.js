// Review workflow metadata; Sales CRM field labels inside fields stay unchanged.
import {formatCrmDate} from './crm-standards.js';
import {reviewBlockers,activeReview,reviewSignature} from './order-review-policy.js';
export const CHECKS=['order','grid','stc','products','inventory','pricing','extras'];
export const CHECK_LABELS={order:'Check Order',grid:'Check Grid',stc:'Check STC',products:'Check Product',inventory:'Check Inventory',pricing:'Pricing Checked',extras:'Extras Checked'};
export const WORK_STATUSES=['Awaiting','Working On it','Need Help','Approved'];
// Keep previously confirmed handovers readable under the rules that issued them.
export function submitted(r){
  const c=r.crossover;
  if(!c?.release||!c.submission||c.release.stamp!==c.submission.stamp)return false;
  if(c.submission.workflow!=='cross-bridge')return CHECKS.every(k=>checkState(r,k).green)&&c.release.stamp===JSON.stringify(CHECKS.map(k=>stampFor(r,k)));
  return ready(r)&&c.release.stamp===releaseStamp(r);
}
export function workStatus(r){return submitted(r)?'Approved':['Awaiting','Working On it','Need Help'].includes(r.crossover?.status)?r.crossover.status:Object.keys(r.crossover?.reviews||{}).length?'Working On it':'Awaiting';}
export function dateChecked(r){return Object.values(r.crossover?.reviews||{}).map(v=>v.at).filter(Boolean).sort().at(-1)||'';}
export function formatCheckedAt(value){return formatCrmDate(value,'Not checked');}
export function currentOrder(r){return r.contracts.at(-1);}
export function productLines(r){return (currentOrder(r)?.products||[]).map((p,index)=>({index,group:p.group,fields:p.fields,quantity:Number(Object.entries(p.fields).find(([k])=>/^No Of (Panels|Battery|Inverter|Cabinet|Racking Kits)$/.test(k))?.[1])||null}));}
export function evidenceFor(r,key){const c=r.crossover||{};return key==='grid'?r.gridReview:key==='order'?{fields:r.fields,documents:r.documents.map(d=>d.id)}:key==='products'?r.changes:key==='pricing'?{price:currentOrder(r)?.price,extras:currentOrder(r)?.extras,finance:currentOrder(r)?.finance}:c[key];}
export function stampFor(r,key){
  const fields={...r.fields};delete fields['Last Activity'];delete fields['Last Update'];
  const source=key==='order'?{fields,documents:r.documents.map(d=>d.id),assignment:r.crossover?.order}:evidenceFor(r,key);
  return JSON.stringify({version:currentOrder(r)?.version||0,changes:r.changes.map(c=>[c.id,c.status]),source,documentReview:r.reviewRequired||r.documentReview?activeReview(r):undefined});
}
export function blockers(r,key){
  if(!currentOrder(r))return ['Signed contract is not recorded.'];
  if(r.changes.some(c=>c.status==='Pending'))return ['Resolve pending order changes first.'];
  if(['order','grid','stc','products','pricing','extras','inventory'].includes(key)){const errors=reviewBlockers(r,key);if(errors.length)return errors;}
  const c=r.crossover||{},e=c[key]||{};
  if(key==='order'||key==='products')return [];
  if(key==='pricing'){const p=currentOrder(r).price;return p&&['Total Price','STC Value','Discount Applied','Deposit','OFP Balance','Extra Balance'].every(k=>Number.isFinite(p[k])&&p[k]>=0)?[]:['Signed pricing is incomplete or invalid.'];}
  if(key==='grid'){
    const f=r.gridReview?.fields||{};
    return f['Grid Status']==='Grid Approved'&&f['Approval Number']&&f['Approval Date']?[]:['Grid approval reference and date are required.'];
  }
  const result=[];
  if(key==='extras'){
    const extras=currentOrder(r).extras||[];
    if(extras.some((_,i)=>!e.items?.[i]?.organised||!e.items[i].owner||!e.items[i].reference||!e.items[i].completedAt))result.push('Organise every signed extra and record its owner, completion time and reference.');
    return result;
  }
  if(!e.owner||!e.completedAt||!e.reference)result.push('Record responsible person, completion time and evidence reference.');
  if(key==='stc'&&(!e.platform||!e.creator))result.push('Record platform and creator.');
  if(key==='inventory'){
    if(!['Reserved','Prepared'].includes(e.status))result.push('Ordered alone is not ready. Confirm Reserved or Prepared for this review.');
    for(const p of productLines(r)){
      const line=e.lines?.[p.index];
      if(!p.quantity||!line?.matched||line.quantity!==p.quantity)result.push(`${p.group}: match the current approved quantity and product specification.`);
    }
  }
  return result;
}
export function checkState(r,key){const errors=blockers(r,key),review=r.crossover?.reviews?.[key];return {green:!errors.length&&!!review&&review.stamp===stampFor(r,key),errors,review,stale:!!review&&review.stamp!==stampFor(r,key)};}
export function ready(r){return Boolean(bridgeApproval(r))&&bridgeProgress(r)===100;}
export function releaseStamp(r){return JSON.stringify([bridgeSource(r),r.crossover?.repCall?.at,bridgeColumns.map(([k])=>bridgeCheck(r,k))]);}
export const bridgeColumns=[
  ['order','Sales Check Done'],['grid','Grid Check Done'],['inventory','Stock Check Done'],
  ['extras','Extra Notes Done'],['pricing','Price Check Done'],['products','Product Check Done'],
  ['design','Design Check Done'],['battery','Battery Check Done'],['call','Final Call Rep Done'],['site','Site Check Done']
];
const assessmentItems={design:['pv-design'],battery:['battery-location','battery-match'],site:['inspection-done']};
export const findingTeams=['Sales','Admin','Grid','STC','Inventory','Accounts','Projects'];
export function findingSource(r,key){
  const order=currentOrder(r);
  const fields={...r.fields};
  delete fields['Last Activity'];
  delete fields['Last Update'];
  const evidence={
    order:[fields,order,r.adminWork?.approval],
    grid:[r.adminWork?.grid,r.gridReview?.fields,r.gridReview?.files?.map(f=>f.id)],
    inventory:r.crossover?.inventory,extras:[order?.extras,r.crossover?.extras],
    pricing:[order?.price,order?.finance],products:order?.products,
    design:[fields,r.adminWork?.grid],battery:[fields,order?.products],site:fields,
    call:r.crossover?.repCall?.at
  };
  return JSON.stringify([order?.version,evidence[key],r.documents.map(d=>d.id)]);
}
export function bridgeFindings(r){
  const findings=(r.crossover?.findings||[]).map(f=>{
    const source=findingSource(r,f.key);
    const corrected=f.responseSource===source||f.baseline!==source;
    const status=f.verifiedSource===source?'Verified':corrected||f.verifiedSource?'Awaiting verification':'Pending';
    return {...f,status};
  });
  for(const c of r.reviewCorrections||[]){
    const key=Object.keys(assessmentItems).find(k=>assessmentItems[k].includes(c.itemId))||
      (bridgeColumns.some(([k])=>k===c.group)?c.group:c.group==='stc'?'inventory':'order');
    const verified=c.bridgeVerification?.resolvedAt===c.resolvedAt&&!!c.resolvedAt;
    const status=c.status!=='Resolved'?'Pending':verified||!c.requiresBridgeReview?'Verified':'Awaiting verification';
    findings.push({id:c.id,key,status,revision:true,team:c.assignedTo==='Rep'?'Sales':'Admin',
      note:c.label+' · '+c.request,version:c.version,by:c.by,at:c.at,history:c.history,
      resolution:c.resolution,sourceStatus:c.status});
  }
  return findings;
}
export function bridgeApproval(r){
  return currentOrder(r)&&r.adminWork?.version===currentOrder(r).version?r.adminWork.approval:null;
}
export function bridgeCheck(r,key){
  if(bridgeFindings(r).some(f=>f.key===key&&f.status!=='Verified'))return 'Need Help';
  const blocked=r.changes.some(c=>c.status==='Pending');
  if(blocked||!bridgeApproval(r))return 'Need Help';
  if(key==='order')return r.reviewCorrections?.some(c=>c.group==='order'&&c.status!=='Resolved')?'Need Help':'Done';
  if(key==='grid'&&r.adminWork.grid?.gridApproved&&!r.reviewCorrections?.some(c=>c.group==='grid'&&c.status!=='Resolved'))return 'Done';
  if(key==='call'&&!r.adminWork.stc?.lockedElectrician&&!checkState(r,'stc').green)return 'Awaiting STC';
  if(key==='call')return r.crossover?.repCall?.stamp===bridgeSource(r)?'Done':'Pending';
  if(assessmentItems[key]){
    const round=activeReview(r);
    if(!round||round.signature!==reviewSignature(r))return 'Pending';
    if(r.reviewCorrections?.some(c=>c.status!=='Resolved'&&assessmentItems[key].includes(c.itemId)))return 'Need Help';
    const answers=assessmentItems[key].map(id=>round.answers?.[id]?.state);
    if(answers.includes('Needs Fix'))return 'Need Help';
    return answers.every(a=>a==='Checked'||a==='Not Applicable')?'Done':'Pending';
  }
  const s=checkState(r,key);
  if(s.green)return 'Done';
  return s.stale||r.reviewCorrections?.some(c=>c.group===key&&c.status!=='Resolved')?'Need Help':'Pending';
}
function bridgeSource(r){
  const reviews=[...(r.crossover?.findings||[]).map(f=>f.history.at(-1).id),
    ...(r.reviewCorrections||[]).filter(c=>c.requiresBridgeReview).map(c=>c.bridgeVerification?.id||c.id)];
  if(reviews.length)return JSON.stringify([baseSource(r),reviews]);
  return baseSource(r);
}
function baseSource(r){
  return JSON.stringify([currentOrder(r)?.version,bridgeApproval(r)?.at,r.adminWork?.grid?.gridApproved,r.adminWork?.stc?.lockedElectrician,reviewSignature(r),r.changes.map(c=>[c.id,c.status])]);
}
export function bridgeCallStamp(r){return bridgeSource(r);}
export function bridgeProgress(r){
  return bridgeColumns.filter(([key])=>bridgeCheck(r,key)==='Done').length*10;
}

export function bridgeSummary(r){
  const states=bridgeColumns.map(([k])=>bridgeCheck(r,k));
  const legacy=r.crossover?.submission&&r.crossover.submission.workflow!=='cross-bridge'&&submitted(r);
  const percent=legacy?null:states.filter(v=>v==='Done').length*10;
  const sent=submitted(r);
  const started=r.documentReview?.rounds?.length||Object.keys(r.crossover?.reviews||{}).length;
  let mode=0;
  if(sent||percent===100)mode=4;
  else if(percent===90&&states[8]==='Pending')mode=3;
  else if(states.includes('Need Help')||r.crossover?.status==='Need Help'||r.documentReview?.rounds?.at(-1)?.finalizedAt)mode=2;
  else if(started||percent>10)mode=1;
  const status=sent?'Submitted':percent===100?'Ready to Submit':['New Mode','Review Mode','Mark Mode','Rep Call Mode'][mode];
  return {states:legacy?states.map(()=>'Historical'):states,percent,sent,mode,status};
}
