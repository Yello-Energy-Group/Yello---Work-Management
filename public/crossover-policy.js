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
  if(!c.submission.independent)return legacyColumns.every(([k])=>legacyCheck(r,k)==="Done")&&c.release.stamp===JSON.stringify([bridgeSource(r),c.repCall?.at,legacyColumns.map(([k])=>legacyCheck(r,k))]);
  return ready(r)&&c.release.stamp===releaseStamp(r);
}
// Install intake requires the Systems-confirmed release for this exact order.
export function installationApproved(r){
  const {submission:s,release}=r.crossover||{};
  return Boolean(s?.workflow==='cross-bridge'&&s.independent===true&&s.id&&s.by&&s.at&&
    release?.id===s.id&&release.by===s.by&&s.version===currentOrder(r)?.version&&submitted(r));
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
export function releaseStamp(r){return JSON.stringify([bridgeCallStamp(r),r.crossover?.repCall?.at,bridgeColumns.map(([k])=>bridgeCheck(r,k))]);}
const legacyColumns=[
  ['order','Sales Check Done'],['grid','Grid Check Done'],['inventory','Stock Check Done'],
  ['extras','Extra Notes Done'],['pricing','Price Check Done'],['products','Product Check Done'],
  ['design','Design Check Done'],['battery','Battery Check Done'],['call','Final Call Rep Done'],['site','Site Check Done']
];
const assessmentItems={design:['pv-design'],battery:['battery-location','battery-match'],site:['inspection-done']};
export const findingTeams=['Sales','Admin','Grid','STC','Inventory','Accounts','Projects'];
export function findingSource(r,key,legacy=false){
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
  return !legacy&&bridgeColumns.some(([id])=>id===key)?sourceStamp(r,key):JSON.stringify([order?.version,evidence[key],r.documents.map(d=>d.id)]);
}
export function bridgeFindings(r,legacy=false){
  const findings=(r.crossover?.findings||[]).map(f=>{
    const source=findingSource(r,f.key,legacy||!f.kind);
    const corrected=f.responseSource===source||f.baseline!==source;
    const status=f.verifiedSource===source?'Verified':corrected||f.verifiedSource?'Awaiting verification':'Pending';
    return {...f,key:legacy?f.key:normalKey(f.key),status};
  });
  for(const c of r.reviewCorrections||[]){
    const key=Object.keys(assessmentItems).find(k=>assessmentItems[k].includes(c.itemId))||
      (bridgeColumns.some(([k])=>k===c.group)?c.group:normalKey(c.group));
    const verified=c.bridgeVerification?.resolvedAt===c.resolvedAt&&!!c.resolvedAt;
    const status=c.status!=='Resolved'?'Pending':verified||!c.requiresBridgeReview?'Verified':'Awaiting verification';
    findings.push({id:c.id,key:normalKey(key),status,revision:true,team:c.assignedTo==='Rep'?'Sales':'Admin',
      note:c.label+' · '+c.request,version:c.version,by:c.by,at:c.at,history:c.history,
      resolution:c.resolution,sourceStatus:c.status});
  }
  return findings;
}
export function bridgeApproval(r){
  return currentOrder(r)&&r.adminWork?.version===currentOrder(r).version?r.adminWork.approval:null;
}
function legacyCheck(r,key){
  if(bridgeFindings(r,true).some(f=>f.key===key&&f.status!=='Verified'))return 'Need Help';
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


export function bridgeSummary(r){
  const states=bridgeColumns.map(([k])=>bridgeCheck(r,k));
  const legacy=r.crossover?.submission&&!r.crossover.submission.independent&&submitted(r);
  const percent=legacy?null:bridgeProgress(r);
  const sent=submitted(r);
  const started=states.some(v=>v!=='New');
  let mode=0;
  if(sent||percent===100)mode=4;
  else if(percent===89&&states[8]==='Pending')mode=3;
  else if(states.includes('Correction Required'))mode=2;
  else if(started)mode=1;
  const status=sent?'Submitted':percent===100?'Ready to Submit':['New','Pending','Correction Required','Final Rep Voice'][mode];
  return {states:legacy?states.map(()=>'Historical'):states,percent,sent,mode,status};
}

export const bridgeColumns=[
  ['order','Client & Site Details'],['products','Product Check'],['pricing','Price & Extras Check'],
  ['grid','Grid Check'],['stc','STC Check'],['inventory','Inventory Check'],
  ['documents','Document Check'],['notes','Install Notes Check'],['call','Final Rep Voice']
];
export const sourceBoard=k=>['grid','stc','inventory'].includes(k)?k:'order';
function normalKey(k){
  return ({extras:'pricing',design:'order',battery:'products',site:'order'})[k]||
    (bridgeColumns.some(([id])=>id===k)?k:'order');
}
export function checkEvidence(r,k){
  const o=currentOrder(r),w=r.adminWork||{},c=r.crossover||{},fields=r.fields;
  const pick=pattern=>Object.fromEntries(Object.entries(fields).filter(([name])=>pattern.test(name)));
  const files=r.documents.map(({id,label,name})=>({id,label,name}));
  switch(k){
    case 'order':return {...pick(/name|contact|location|address|suburb|postcode|site type|roof|height|phase|building|email|inspection|design/i),Design:files.filter(d=>/design|site legend/i.test(d.label))};
    case 'products':return {System:o?.systemType,Products:o?.products};
    case 'pricing':return {Price:o?.price,Finance:o?.finance,Extras:o?.extras,Arrangements:c.extras};
    case 'grid':return {Number:w.gridNumber,Proof:(w.evidence||[]).filter(d=>d.label.startsWith('Grid ')),NMI:fields.NMI,Provider:fields['Grid Provider'],Application:w.grid,Approval:withGrid(r),Files:r.gridReview?.files?.filter(f=>f.group==='grid').map(f=>f.id)};
    case 'stc':return {STC:w.stc?{reference:w.stc.reference,proof:w.stc.proof,lockedAt:w.stc.lockedAt,createdAt:w.stc.createdAt,lockedElectrician:w.stc.lockedElectrician,
      ...(w.stc.instructionId?{instructionId:w.stc.instructionId}:{})}:c.stc};
    case 'inventory':return {Inventory:c.inventory,Products:o?.products};
    case 'documents':return {Documents:files,Evidence:r.contractEvidence,Signature:fields['Signed Contract Status']};
    case 'notes':return {...pick(/notes|advice|instruction/i),Instructions:(w.notes||[]).filter(n=>n.board==='order'&&n.section==='Install Notes')};
    default:return {};
  }
}
function withGrid(r){
  return Object.fromEntries(Object.entries(r.gridReview?.fields||{}).filter(([k])=>/grid|approval|nmi/i.test(k)));
}
export const sourceStamp=(r,k)=>JSON.stringify([currentOrder(r)?.version,bridgeApproval(r)?.at,checkEvidence(r,k)]);
export function sourceComplete(r,k){
  if(!bridgeApproval(r)||r.changes.some(c=>c.status==='Pending'))return false;
  const w=r.adminWork,c=r.crossover||{};
  if(k==='grid')return w.grid?!!w.grid.gridApproved:checkState(r,'grid').green;
  if(k==='stc')return w.stc?!!w.stc.lockedElectrician:checkState(r,'stc').green;
  if(k==='inventory'){
    const e=c.inventory,lines=productLines(r);
    // A private reservation can use the signed Quantity field of a reviewed
    // product alias. Keep the existing historical prototype projection intact.
    if(e&&Object.hasOwn(e,'reservationId')){
      return !!(e.status==='Reserved'&&e.owner&&e.reference&&e.completedAt&&e.reservationId&&
        /^[a-f0-9]{64}$/.test(e.stamp)&&lines.length&&e.lines?.length===lines.length&&
        lines.every(p=>{
          const q=Object.entries(p.fields).filter(([k])=>k==='Quantity'||k.startsWith('No Of '));
          const l=e.lines[p.index];
          return q.length===1&&Number.isSafeInteger(q[0][1])&&q[0][1]>0&&l?.index===p.index&&
            l.matched===true&&l.quantity===q[0][1]&&l.sku&&l.productId&&l.allocationId;
        }));
    }
    return !!(e?.owner&&e.completedAt&&e.reference&&['Reserved','Prepared'].includes(e.status)&&lines.length&&
      lines.every(p=>p.quantity&&e.lines?.[p.index]?.matched&&e.lines[p.index].quantity===p.quantity));
  }
  if(k==='pricing')return c.accounts?.stamp===sourceStamp(r,k);
  if(k==='products')return !!currentOrder(r).products?.length;
  return ['order','notes','documents'].includes(k);
}
export function verificationStamp(r,k){
  return JSON.stringify([sourceStamp(r,k),bridgeFindings(r).filter(f=>f.key===k).map(f=>[f.id,f.history?.at(-1)?.id,f.status])]);
}
export function bridgeCallStamp(r){
  return JSON.stringify(bridgeColumns.slice(0,8).map(([k])=>r.crossover?.systemsChecks?.[k]?.id));
}
export function bridgeCheck(r,k){
  if(k==='call'){
    if(!bridgeColumns.slice(0,8).every(([id])=>bridgeCheck(r,id)==='Done'))return 'New';
    return r.crossover?.repCall?.stamp===bridgeCallStamp(r)?'Done':'Pending';
  }
  const findings=bridgeFindings(r).filter(f=>f.key===k);
  if(findings.some(f=>f.status==='Pending'))return 'Correction Required';
  if(!sourceComplete(r,k)){
    const w=r.adminWork||{};
    return (k==='grid'&&w.grid?.gridApplied||k==='stc'&&w.stc?.createdAt||k==='inventory'&&r.crossover?.inventory)?'In Progress':'New';
  }
  const last=r.crossover?.systemsChecks?.[k];
  if(findings.some(f=>f.status!=='Verified'))return 'Resubmitted';
  if(last?.stamp===verificationStamp(r,k))return 'Done';
  return last||findings.length?'Resubmitted':'Pending';
}
export function bridgeProgress(r){
  return Math.round(100*bridgeColumns.filter(([k])=>bridgeCheck(r,k)==='Done').length/bridgeColumns.length);
}
