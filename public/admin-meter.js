import {advanceGrid,meterRequired} from './grid-completion.js';
import {settledPaymentDate} from './payment-date.js';
import {attachEvidence} from './admin-grid.js';
export const meterDates=r=>({installDate:r.projectCompletion?.installDate,paymentDate:r.payment ? ((r.payment.invoice?.orderVersion==null||r.payment.invoice.orderVersion===r.contracts?.at(-1)?.version)?settledPaymentDate(r.payment):null) : r.adminPaymentDate||r.paymentHandoff?.paymentDate});
export const meterBoard={
 title:'Meter Management',icon:'grid',description:'Confirm installation and payment, then record meter work.',
 sections:['Confirmation','Meter application','Documents','Activity'],statuses:['Waiting for dates','Awaiting confirmation','Ready to apply','Meter Applied','Completed'],
 columns:['Install Date','Payment Date','Meter Apply Date','Meter Install Date','Application Source'],
 status(w,r){const d=meterDates(r),m=w.meter||{};if(m.closed)return m.meterApplied?'Meter Approved':'Not Required';if(m.meterApplied)return 'Meter Applied';if(!d.installDate||!d.paymentDate)return 'Waiting for dates';return m.installConfirmed?'Ready to apply':'Awaiting confirmation';},
 value(r,c){const m=r.adminWork?.meter||{},d=meterDates(r);return ({'Install Date':d.installDate,'Payment Date':d.paymentDate,'Meter Apply Date':m.meterApplication?.appliedDate,'Meter Install Date':m.meterDate||m.meterApplication?.installDate,'Application Source':m.meterApplication?.source})[c];},
 update(r,w,b,actor,at){
   const sourceDates=meterDates(r);
   if(!sourceDates.paymentDate)throw Error('Accounts must confirm full invoice payment first.');
   if(w.meter?.adminCompletion||w.finished?.meter)throw Error('Admin has already approved completion.');
   if(b.operation==='approveMeterCompletion'){
     if(b.confirmed!=='yes')throw Error('Confirm Admin approval before moving this project.');
     (w.meter??={}).adminCompletion={at,actor};
     (w.finished??={}).meter=at;
     return 'Admin approved completion and moved the project to Completed Meters';
   }
   if(!sourceDates.installDate||!sourceDates.paymentDate||!w.grid?.gridApproved)throw Error('Grid approval, installation and payment dates are required.');
   let state={...w.meter,sourceDates,gridApproved:w.grid.gridApproved};
   const step=(action,data={})=>{state=advanceGrid(state,{action,...data},actor,at,w.evidence?.map(d=>d.label)||[]);};
   if(b.operation==='confirmMeter'){
     if(state.installConfirmed||b.confirmed!=='yes')throw Error('Confirm installation and payment first.');
     if(b.existingPV==='no'&&!['yes','no'].includes(b.dcSystem))throw Error('Confirm whether this is a new DC system.');
     state.dcSystem=b.dcSystem;
     step('setup',{existingPV:b.existingPV,reasons:[b.analog,b.phase].filter(Boolean),approvalType:''});step('install');step('payment');
     if(meterRequired(state))step('acknowledgeMeter',{acknowledged:'yes'});
   }else if(b.operation==='applyMeter'){
     attachEvidence(r,w,b.proof,'Meter Work Proof');
     step('meterApplied',{appliedDate:b.appliedDate,applicationSource:b.applicationSource,requestType:b.requestType,meterInstallDate:b.meterInstallDate});
   }else if(b.operation==='finishMeter'){
     step(meterRequired(state)===false?'closeExempt':'close',{source:b.source,meterDate:b.meterDate,note:b.details});
   }else throw Error('Choose an available Meter action.');
   w.meter=state;return state.history.at(-1).message;
 }
};
