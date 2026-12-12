import {confirmable,sydneyToday} from '../public/project-plan.js';
import {collectionPlan} from './payment-collections.mjs';
import {randomUUID} from 'node:crypto';
import {submitted} from '../public/crossover-policy.js';
import {inputDate} from '../public/grid-model.js';

export const PAYMENT_FILES=['CCEW','Owner Manual','Invoice'];
const balanceTypes=['Client','Finance Provider','Split'];
const clean=(value,max=1000)=>typeof value==='string'?value.trim().slice(0,max):'';
const required=(value,label)=>{const text=clean(value);if(!text)throw Error(`${label} is required.`);return text;};
const today=()=>inputDate(new Date().toISOString()).slice(0,10);
function dateOnly(value,label,optional=false){
  if(!value&&optional)return '';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value??'')||new Date(`${value}T00:00:00Z`).toJSON()?.slice(0,10)!==value)throw Error(`Enter a valid ${label}.`);
  return value;
}
function cents(value){
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(String(value??'')))throw Error('Enter a non-negative amount with up to two decimal places.');
  return Math.round(Number(value)*100);
}

export function ensurePayment(record){
  if(record.payment||record.archive||(record.workflowSample&&!record.adminWork?.approval))return false;
  const approval=record.saleSubmissions?.find(s=>s.path==='Approved Submission');
  const legacy=record.submissionHistory?.find(s=>s.path==='Approved Submission');
  if(!approval&&!legacy&&record.fields['Sale Submission Path']!=='Approved Submission')return false;
  const price=record.contracts.at(-1)?.price??approval?.price;
  const signedAmount=key=>Number.isFinite(price?.[key])&&price[key]>=0?Math.round(price[key]*100):null;
  record.payment={createdAt:approval?.at||legacy?.at||record.fields['Sales Date']||new Date().toISOString(),details:{base:signedAmount('OFP Balance'),extra:signedAmount('Extra Balance'),stc:signedAmount('STC Value')},documents:[],receipts:[],history:[],followUps:[],escalations:[]};
  return true;
}

export function bookInstall(record,body,context,event){
  if(!submitted(record)||record.projectCompletion)throw Error('Only a released, incomplete job can be booked.');
  if(record.revision!==body.revision)throw Error('The record changed. Refresh before saving.');
  const date=dateOnly(body.date,'installation date');
  if(!confirmable(date,sydneyToday()))throw Error('Confirm bookings only for today or the remaining dates in the first two scheduling weeks.');
  const at=new Date().toISOString();
  const next=structuredClone(record);
  next.installBooking={date,at,by:context.actor};
  ensurePayment(next);
  event(next,context,'Job Management',`Installation booked for ${date}.`,at);
  return next;
}

export function paymentView(record){
  const p=record.payment;
  if(!p)return null;
  const details=p.details,invoice=p.invoice, amounts=p.sent?{...invoice.amounts,...p.adjustedAmounts}:details;
  const totalInvoice=amounts.base==null||amounts.extra==null?null:amounts.base+amounts.extra;
  const total=totalInvoice==null||amounts.stc==null?null:totalInvoice+amounts.stc;
  const paid=p.receipts.filter(r=>r.kind==='client').reduce((total,r)=>total+r.amount,0);
  const stcPaid=p.receipts.filter(r=>r.kind==='stc').reduce((total,r)=>total+r.amount,0);
  const balance=totalInvoice==null?null:totalInvoice-paid;
  const stcBalance=amounts.stc==null?null:amounts.stc-stcPaid;
  const complete=!!record.projectCompletion?.at, released=submitted(record), now=today();
  const missing=[];
  if(complete){
    if(invoice&&invoice.orderVersion!==record.contracts.at(-1)?.version)missing.push('Invoice needs reconciliation with the current signed order');
    if(totalInvoice==null||totalInvoice<=0)missing.push('Invoice Amount / Extra Amount not confirmed');
    if(amounts.stc==null)missing.push('STC Amount not confirmed');
    if(!details.extrasConfirmed)missing.push('Awaiting Add Ons for Invoice');
    if(amounts.stc>0&&!details.stcSignature)missing.push('STC signature missing');
    if(!details.dueDate||!details.balanceType)missing.push('Payment terms or Balance Type missing');
    for(const label of PAYMENT_FILES)if(!p.documents.some(file=>file.label===label))missing.push(`${label} missing`);
  }
  const overdue=!!(p.sent&&balance>0&&invoice.amounts.dueDate<now);
  const settled=complete&&!!p.sent&&totalInvoice>0&&balance<=0;
  const stuck=!!(!settled&&(overdue||p.objection||p.escalations.length));
  const status=!complete?(record.installBooking?'Install Scheduled':'New Client'):missing.length?'Missing Data':settled?'Client Paid':p.objection||overdue||p.escalations.length?'Payment Objection':p.sent?'Invoice Sent':'Invoice to Send';
  const flags=[...missing];
  if(!released)flags.push('Crossover handover needs review');
  if(complete&&!p.sent)flags.push('Invoice not sent');
  const next=p.followUps.at(-1)?.nextDate;
  if(stuck&&(!next||next<=now))flags.push('Payment follow-up due');
  if(balance<0)flags.push('Client overpayment to reconcile');
  if(stcBalance<0)flags.push('STC overpayment to reconcile');
  const f=record.fields;
  const signed=record.contracts.at(-1);
  const view={id:record.id,revision:record.revision,name:f['Preferred Name'],saleId:f['Sale ID'],phone:f['Contact 1'],email:f['Email 1'],address:[f.Location,f.Suburb].filter(Boolean).join(', '),
    bookedDate:record.installBooking?.date,complete,released,missing,status,stuck,flags,totalInvoice,total,paid,balance,stcPaid,stcBalance,amounts,...p};
  view.paymentMethod=signed?.price?.['OFP Pay Mode'];
  view.clientId=f['Client ID'];
  view.completedDate=record.projectCompletion?.at?.slice(0,10);
  view.financeProvider=signed?.finance?.['Finance Provider'];
  view.signedExtras=(signed?.extras||[]).map(e=>e.name).filter(Boolean).join(', ');
  view.collectionPlan=collectionPlan(record,view);
  return view;
}

function history(payment,actor,action,at){payment.history.push({at,actor,action});}

export function updatePayment(record,body,context,event){
  if(!record.payment)throw Error('Payment record not found.');
  if(record.revision!==body.revision)throw Error('The record changed. Refresh before saving.');
  const next=structuredClone(record), p=next.payment, view=paymentView(next);
  const at=new Date().toISOString();
  let description;
  switch(body.action){
    case 'step-note':{
      const step=Number(body.step);
      if(!Number.isInteger(step)||step<1||step>7)throw Error('Choose a payment step.');
      (p.stepNotes??=[]).push({step,note:required(body.note,'Note'),at,by:context.actor});
      description='Note saved for payment step '+step;break;
    }
    case 'adjust-payment':{
      if(!context.paymentAuthority)throw Error('Payment authority is required.');
      const key=body.category;
      if(!['base','stc','extra'].includes(key))throw Error('Choose a payment category.');
      const amount=cents(body.amount),before=view.amounts[key],reason=required(body.reason,'Reason');
      if(amount===before)throw Error('Enter a changed amount.');
      if(p.invoice&&!p.sent){
        (p.cancelledInvoices??=[]).push({...p.invoice,cancelledAt:at,cancelledBy:context.actor});
        delete p.invoice;
      }
      if(p.sent)(p.adjustedAmounts??={})[key]=amount;
      p.details[key]=amount;
      const label={base:'OFP',stc:'STC',extra:'Extra'}[key];
      description=label+' amount changed from '+(before==null?'unrecorded':'$'+(before/100).toFixed(2))+' to $'+(amount/100).toFixed(2)+' — '+reason;
      if(paymentView(next).balance>0)delete p.netMeterReadyAt;
      break;
    }
    case 'collection-decision':{
      const kind=body.kind;
      if(!['Conclusion recorded','Extension agreed','Contact on hold'].includes(kind))throw Error('Select a collection outcome.');
      const reason=required(body.reason,'Reason or agreed terms');
      const until=kind==='Extension agreed'?dateOnly(body.until,'extension date'):'';
      if(until && until<today())throw Error('Choose today or a later extension date.');
      p.collectionDecision={kind,reason,until,at,by:context.actor};
      description=kind+' — '+reason+(until?' (through '+until+')':'');
      break;
    }
    case 'stc-paperwork':{
      const state=body.state;
      if(!['Awaiting documents','Rectification required','Paperwork complete'].includes(state))throw Error('Choose a paperwork status.');
      p.stcPaperwork={state,reference:required(body.reference,'Evidence or outstanding issue'),at,by:context.actor};
      description='STC paperwork: '+state+' — '+p.stcPaperwork.reference;
      break;
    }
    case 'save-details':{
      if(p.invoice)throw Error('Invoice details are locked to the prepared package.');
      if(!balanceTypes.includes(body.balanceType))throw Error('Select a Balance Type.');
      p.details={invoiceNo:clean(body.invoiceNo??p.details.invoiceNo,100),addOnDescription:clean(body.addOnDescription??p.details.addOnDescription),base:cents(body.base),extra:cents(body.extra),stc:cents(body.stc),balanceType:body.balanceType,dueDate:dateOnly(body.dueDate,'invoice due date'),extrasConfirmed:body.extrasConfirmed===true,stcSignature:clean(body.stcSignature)};
      description='Invoice details saved';break;
    }
    case 'prepare-invoice':{
      if(!view.released||!view.complete||view.missing.length||p.invoice)throw Error('A current handover, full completion and complete invoice package are required.');
      if(body.confirm!==true)throw Error('Confirm that the invoice package was reviewed.');
      const recipient=required(body.recipient,'Recipient email');
      if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(recipient))throw Error('Enter a valid recipient email.');
      p.invoice={at,by:context.actor,recipient,orderVersion:record.contracts.at(-1)?.version,amounts:{...p.details},files:PAYMENT_FILES.map(label=>p.documents.findLast(file=>file.label===label))};
      description='Invoice package prepared for delivery';break;
    }
    case 'cancel-invoice':{
      if(!p.invoice||p.sent)throw Error('Only an unsent invoice package can be replaced.');
      p.cancelledInvoices??=[];
      p.cancelledInvoices.push({...p.invoice,cancelledAt:at,cancelledBy:context.actor});
      delete p.invoice;description='Unsent invoice package withdrawn';break;
    }
    case 'record-invoice-sent':{
      if(!view.released||!p.invoice||p.sent||view.missing.length||body.confirm!==true)throw Error('Confirm actual delivery of the current prepared invoice package.');
      const sentDate=dateOnly(body.sentDate,'invoice sent date');
      if(sentDate>today()||sentDate>p.invoice.amounts.dueDate)throw Error('Invoice sent date cannot be after today or the due date.');
      p.sent={at,by:context.actor,date:sentDate,reference:required(body.reference,'Delivery reference')};
      description='External invoice delivery recorded';break;
    }
    case 'follow-up':{
      const channel=required(body.channel,'Contact method');
      if(!['Phone','Email','SMS','Other'].includes(channel))throw Error('Choose an approved contact method.');
      p.followUps.push({at,by:context.actor,channel,outcome:required(body.outcome,'Conversation outcome'),promisedDate:dateOnly(body.promisedDate,'promised date',true),nextDate:dateOnly(body.nextDate,'next follow-up date',true)});
      description='Payment conversation recorded';break;
    }
    case 'objection':
      if(!view.complete||view.balance<=0||!p.sent)throw Error('An outstanding issued invoice is required.');
      p.objection=required(body.reason,'Objection reason');description='Payment objection recorded';break;
    case 'resolve-objection':
      if(!p.objection)throw Error('No objection to resolve.');
      description=`Payment objection resolved: ${required(body.reason,'Resolution')}`;delete p.objection;break;
    case 'escalate':{
      if(!view.stuck||!p.sent||view.balance<=0||p.escalations.length>=2)throw Error('No further escalation is available for this case.');
      if(p.escalations.length===1&&context.paymentAuthority!=='senior-management')throw Error('Higher management approval is required for Step 2.');
      const step=p.escalations.length+1;
      const decision=step===2?body.decision:'';
      if(step===2&&!['Higher management follow-up','Debt collection referral authorised'].includes(decision))throw Error('Select the authorised escalation decision.');
      p.escalations.push({step,at,by:context.actor,owner:required(body.owner,'Escalation owner'),reason:required(body.reason,'Reason'),nextDate:dateOnly(body.nextDate,'next action date'),decision});
      description=`Escalation Step ${step} recorded`;break;
    }
    case 'receipt':{
      if(!context.paymentAuthority)throw Error('An accountant or higher management must verify receipts.');
      if(!['client','stc'].includes(body.kind))throw Error('Choose Client or STC receipt.');
      const amount=cents(body.amount), reference=required(body.reference,'Verified payment reference');
      const paidOn=dateOnly(body.paidOn,'payment date');
      if(amount<=0||paidOn>today())throw Error('Use a positive receipt amount and a payment date on or before today.');
      if(p.receipts.some(r=>r.kind===body.kind&&r.reference.toLowerCase()===reference.toLowerCase()))throw Error('This payment reference is already recorded.');
      p.receipts.push({id:randomUUID(),kind:body.kind,amount,reference,paidOn,at,by:context.actor});
      description=body.kind==='client'?'Client receipt verified':'STC receipt verified';break;
    }
    default:throw Error('Unsupported payment action.');
  }
  if(p.objection&&paymentView(next).status==='Client Paid')delete p.objection;
  history(p,context.actor,description,at);
  event(next,context,'Payment Management',description,at);
  if(!p.netMeterReadyAt&&paymentView(next).status==='Client Paid'&&view.released&&next.gridReview?.fields['Meter Applied']!=='Not Required'){
    p.netMeterReadyAt=at;
    history(p,context.actor,'Net-meter handoff recorded in Grid Management',at);
  }
  return next;
}
