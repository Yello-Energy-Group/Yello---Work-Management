import {work} from './admin-model.js';
import {meterDates} from './admin-meter.js';
import {formatCrmDate} from './crm-standards.js';

export const meterRequirements=['Not Required','Required','Special Required'];
export const meterGroups=[
  ['Meter details',['Meter Status','Retailer','Payment Date','Meter Required']],
  ['Submission and approval',['Meter Submission Date','Meter Approved Date','Meter File','Creation Log']]
];
export function meterSummary(record){
  const w=work(record),m=w.meter||{},entry=meterDates(record).paymentDate;
  const existing=m.existingPV??record.fields['Existing PV'];
  let requirement='';
  if(existing==='yes')requirement=m.reasons?.length?'Special Required':'Not Required';
  if(existing==='no'&&(m.dcSystem||m.installConfirmed))requirement=m.dcSystem==='no'?'Not Required':'Required';
  const status=m.meterApplied&&m.closed?'Meter Approved':m.meterApplied?'Meter Submission':'New Project';
  const proof=w.evidence?.findLast(e=>e.label==='Meter Work Proof');
  const actor=m.adminCompletion?.actor;
  return {entry,end:m.adminCompletion?.at||w.finished?.meter,status,
    doc:proof&&record.documents?.find(d=>d.id===proof.id),
    'Meter Status':status,Retailer:record.fields['Retailer Name'],'Payment Date':entry,'Meter Required':requirement,
    'Meter Submission Date':m.meterApplication?.appliedDate,'Meter Approved Date':m.meterApplied&&m.closed||'',
    'Creation Log':entry?'Payment confirmed · '+formatCrmDate(entry)+(actor?' · Completion approved by '+actor:''):''
  };
}
export const meterKpis={
  'New Projects':s=>s.status==='New Project',
  'Awaiting Payment':s=>!s.entry,
  'Meter Submission':s=>s.status==='Meter Submission',
  'Meter Approved':s=>s.status==='Meter Approved'
};
