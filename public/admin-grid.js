import {advanceGrid} from './grid-completion.js';
export function attachEvidence(r,w,id,label){
  const doc=r.documents.find(d=>d.id===id);
  if(!doc)throw Error('Attach the required evidence.');
  (w.evidence??=[]).push({id:doc.id,label});
}
export const complexGridDocuments=['Voltage Rise Calculation (VRC)','Site Legend','Single Line Diagram (SLD)'];
export function gridApprovalFile(r){
  const proof=r.adminWork?.evidence?.findLast(item=>item.label==='Grid Approval Letter');
  return proof && r.documents?.find(doc=>doc.id===proof.id);
}
export const gridMilestones={
  'Total Applications':()=>true,
  'New Order':w=>Boolean(w.approval),
  'Grid Applied':w=>Boolean(w.grid?.gridApplied),
  'Grid Approved':w=>Boolean(w.grid?.gridApproved),
  'Client Interaction':w=>Boolean(w.gridNotice)
};
function gridDate(at){
  return at && new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date(at));
}
export const gridBoard={
  title:'Grid Management',icon:'grid',description:'Record grid applications, approvals and client confirmations.',sections:['Grid application','Documents','Activity'],
  statuses:['Waiting for welcome','New Order','Grid Applied','Grid Approved','Client notified'],
  columns:['Grid Provider','NMI','Work Type','Grid Applied Date','Approval Number'],
  status(w){return w.gridNotice?'Client notified':w.grid?.gridApproved?'Grid Approved':w.grid?.gridApplied?'Grid Applied':w.welcome?'New Order':'Waiting for welcome';},
  value(r,c){const w=r.adminWork||{};return ({'Work Type':w.grid?.approvalType,'Grid Applied Date':gridDate(w.grid?.gridApplied),'Grid Approval Date':gridDate(w.grid?.gridApproved),'Approval Number':w.gridNumber})[c]??r.fields[c];},
  update(r,w,b,actor,at){
    if(!w.welcome)throw Error('Record the sent welcome communication in Order Management first.');
    if(b.operation==='notifyGrid'&&w.grid?.gridApproved&&!w.gridNotice&&b.confirmed==='yes'){
      w.gridNotice={at,actor};(w.finished??={}).grid=at;return 'Admin recorded Grid confirmation email and SMS as sent';
    }
    if(!['gridApplied','gridApproved'].includes(b.operation))throw Error('Choose an available Grid action.');
    const applied=b.operation==='gridApplied';
    if(applied&&!['Standard','Complex'].includes(b.workType))throw Error('Choose the work type.');
    if(applied&&b.workType==='Complex'){
      const missing=complexGridDocuments.filter(label=>!r.documents.some(doc=>doc.label===label));
      if(missing.length)throw Error('Attach the required complex project files: '+missing.join(', '));
    }
    if(applied&&/endeavour/i.test(r.fields['Grid Provider'])&&b.australia!=='yes')throw Error('Confirm lodgement from Australia for Endeavour.');
    attachEvidence(r,w,b.proof,applied?'Grid Application Screenshot':'Grid Approval Letter');
    w.grid=advanceGrid(w.grid||{},{action:b.operation},actor,at,w.evidence.map(d=>d.label));
    if(applied){w.grid.approvalType=b.workType;w.grid.australia=b.australia==='yes';}
    else w.gridNumber=String(b.number||'').trim().slice(0,120);
    return applied?'Grid submission recorded':'Grid approval recorded';
  }
};
