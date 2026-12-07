import {work} from './admin-model.js';
import {CRM_TIME_ZONE,formatCrmDate} from './crm-standards.js';

export const stcRegisterGroups=[
  ['STC application',['STC Status','System Type','STC Creation Date','Electrician Locked']],
  ['Submission and approval',['STC Submission Date','STC Approved Date','STC File','Creation Log']]
];
export function stcSummary(record){
  const w=work(record),s=w.stc||{};
  const submitted=s['STC Submission Date'],approved=s['STC Approved Date'];
  const locked=s.lockedElectrician||'';
  let status='New Project';
  if(s.reference||s.createdAt)status='STC Created';
  if(s.electricianName)status='Electrician Proposed';
  if(locked)status='Electrician Locked';
  if(submitted)status='STC Submitted';
  if(approved||w.finished?.stc)status='STC Approved';
  const doc=record.documents?.find(d=>d.id===s.proof);
  return {
    entry:w.grid?.gridApplied,end:approved||w.finished?.stc,status,locked,doc,
    'STC Status':status,'System Type':record.fields['System Type'],'STC Creation Date':s.createdAt,
    'Electrician Locked':locked,'STC Submission Date':submitted,'STC Approved Date':approved,
    'Creation Log':s.createdAt?[formatCrmDate(s.createdAt),s.createdBy,s.reference].filter(Boolean).join(' · '):''
  };
}
export function stcPeriod(date){
  if(!date)return '';
  if(/^\d{4}-\d{2}-\d{2}$/.test(date))return date.slice(0,7);
  return new Intl.DateTimeFormat('en-CA',{timeZone:CRM_TIME_ZONE,year:'numeric',month:'2-digit'}).format(new Date(date));
}
export const stcKpis={
  'New Projects':s=>s.status==='New Project',
  'Matt STCs':s=>['Matthew','Matt'].includes(s.locked),
  'Shane STCs':s=>s.locked==='Shane',
  'Scott STCs':s=>s.locked==='Scott'
};
