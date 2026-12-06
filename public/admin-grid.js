import {advanceGrid} from './grid-completion.js';
export function attachEvidence(r,w,id,label){
  const doc=r.documents.find(d=>d.id===id);
  if(!doc)throw Error('Attach the required evidence.');
  (w.evidence??=[]).push({id:doc.id,label});
}
export const gridBoard={
  title:'Grid Management',icon:'grid',description:'Record grid applications, approvals and client confirmations.',sections:['Grid application','Documents','Activity'],
  statuses:['Waiting for welcome','New Order','Grid Applied','Grid Approved','Client notified'],
  columns:['Grid Provider','NMI','Work Type','Grid Applied Date','Approval Number'],
  status(w){return w.gridNotice?'Client notified':w.grid?.gridApproved?'Grid Approved':w.grid?.gridApplied?'Grid Applied':w.welcome?'New Order':'Waiting for welcome';},
  value(r,c){const w=r.adminWork||{};return ({'Work Type':w.grid?.approvalType,'Grid Applied Date':w.grid?.gridApplied?.slice(0,10),'Approval Number':w.gridNumber})[c]??r.fields[c];},
  update(r,w,b,actor,at){
    if(!w.welcome)throw Error('Record the sent welcome communication in Order Management first.');
    if(b.operation==='notifyGrid'&&w.grid?.gridApproved&&!w.gridNotice&&b.confirmed==='yes'){
      w.gridNotice={at,actor};(w.finished??={}).grid=at;return 'Admin recorded Grid confirmation email and SMS as sent';
    }
    if(!['gridApplied','gridApproved'].includes(b.operation))throw Error('Choose an available Grid action.');
    const applied=b.operation==='gridApplied';
    if(applied&&!['Standard','Complex'].includes(b.workType))throw Error('Choose the work type.');
    if(applied&&/endeavour/i.test(r.fields['Grid Provider'])&&b.australia!=='yes')throw Error('Confirm lodgement from Australia for Endeavour.');
    attachEvidence(r,w,b.proof,applied?'Grid Application Screenshot':'Grid Approval Letter');
    w.grid=advanceGrid(w.grid||{},{action:b.operation},actor,at,w.evidence.map(d=>d.label));
    if(applied){w.grid.approvalType=b.workType;w.grid.australia=b.australia==='yes';}
    else w.gridNumber=String(b.number||'').trim().slice(0,120);
    return applied?'Grid submission recorded':'Grid approval recorded';
  }
};
