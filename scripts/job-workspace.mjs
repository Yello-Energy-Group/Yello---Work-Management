import {randomUUID} from 'node:crypto';
import {submitted} from '../public/crossover-policy.js';

export const jobVisible=record=>Boolean(submitted(record)||record.installBooking||record.projectCompletion||
  record.crossover?.submissions?.length||record.jobSchedule||record.jobConversation?.length||record.jobInstructions?.length);
export const currentSchedule=record=>submitted(record)&&record.jobSchedule?.submissionId===record.crossover.submission.id
  ?record.jobSchedule:null;
const signOffReviewers={vick:'Vick',nidhi:'Nidhi'};
export const signOffReviewer=context=>context.role==='management'&&Object.hasOwn(signOffReviewers,context.userId)
  ?signOffReviewers[context.userId]:null;

export function jobHistory(record,role='management'){
  const id=encodeURIComponent(record.id),client=record.fields['Preferred Name'],sale=record.fields['Sale ID'];
  const jobHref=`#job-management/${id}`;
  const href=record.archive?`#completed-sales/project/${id}/client`:`#sales-management/${id}/client`;
  const workflowLinks={
    'Job Crossover':`#job-crossover-check/${id}/submission`,
    'Job Scheduling':'#install-management/job-scheduling',
    'Job Booking':'#install-management/job-booking',
    'Project Completion':'#project-completion/full-completion',
    'Payment Management':`#payment-management/ofp-payments/${id}`
  };
  const system=[...record.events.filter(e=>role==='management'||e.source!=='Payment Management'),
    ...(record.gridReview?.events??[]).map(e=>({...e,source:'Grid & Meter',href:`#grid-management/${id}/grid`}))];
  const communications=(record.crossover?.interactions??[]).map(e=>({
    at:e.at,person:e.by||'System',source:e.kind==='installation-booked'?'Job Booking':'Job Crossover',
    channel:e.channel,recipient:e.recipient,status:e.status,action:e.subject||e.text,body:e.subject?e.text:undefined,
    href:e.kind==='installation-booked'?workflowLinks['Job Booking']:workflowLinks['Job Crossover']
  }));
  if(role==='management'&&record.payment){
    const {invoice,sent,followUps=[]}=record.payment;
    for(const email of record.payment.collectionEmails||[])communications.push({at:email.at,person:'Debt collection scheduler',source:'Payment Management',
      channel:'Email',recipient:email.recipient,status:email.status,action:email.subject,body:email.text,href:'#payment-management/ofp-payments/'+id});
    if(invoice)communications.push({at:sent?.at||invoice.at,person:sent?.by||invoice.by,source:'Payment Management',
      channel:'Email',recipient:invoice.recipient,status:sent?'Delivery recorded':'Draft',action:'Client invoice',href:`#payment-management/ofp-payments/${id}`});
    for(const entry of followUps)communications.push({at:entry.at,person:entry.by,source:'Payment Management',
      channel:entry.channel,recipient:client,status:'Conversation recorded',action:entry.outcome,href:`#payment-management/ofp-payments/${id}`});
  }
  return [
    ...system.map(event=>({href:workflowLinks[event.source]||(event.source==='Job Management'&&jobVisible(record)?jobHref:href),...event,type:'system',client,sale})),
    ...communications.map(event=>({...event,type:'communication',client,sale}))
  ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
}

export function jobSummary(record){
  const fields=record.fields;
  return {id:record.id,revision:record.revision,client:fields['Preferred Name'],sale:fields['Sale ID'],rep:fields['Rep Name'],
    released:submitted(record),schedule:currentSchedule(record),booking:record.installBooking,
    completedAt:record.projectCompletion?.at,signOff:record.jobSignOff};
}

export function updateJobWorkspace(record,body,context,event){
  if(record.revision!==body.revision)throw Error('This job changed. Refresh before saving.');
  const next=structuredClone(record),at=new Date().toISOString();
  const entry={id:randomUUID(),at,by:context.actor};
  if(body.action==='sign-off'){
    const reviewer=signOffReviewer(context);
    if(!reviewer)throw Error('Only Vick or Nidhi can sign off a job.');
    if(record.jobSignOff)throw Error('This job has already been signed off.');
    if(!record.projectCompletion||!submitted(record))throw Error('Record full project completion and confirm current crossover readiness before sign-off.');
    if(body.confirmed!==true)throw Error('Confirm that the final project assessment is complete.');
    const notes=typeof body.text==='string'?body.text.trim():'';
    if(!notes||notes.length>2000)throw Error('Enter final project notes of up to 2,000 characters.');
    const version=record.contracts.at(-1).version;
    next.jobSignOff={...entry,by:reviewer,reviewerId:context.userId,text:notes,orderVersion:version,completionAt:record.projectCompletion.at};
    event(next,{...context,actor:reviewer},'Job Management',`Final project assessment signed off for order V${version}. Job closed.`,at);
  }else if(body.action==='schedule'){
    if(context.role!=='management'||!submitted(record)||record.projectCompletion)throw Error('Only Management can schedule a released, incomplete job.');
    const {date,crew}=body;
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toJSON()?.slice(0,10)!==date)throw Error('Enter a valid proposed installation date.');
    if(typeof crew!=='string'||!crew.trim()||crew.trim().length>200)throw Error('Enter an installer or crew name of up to 200 characters.');
    next.jobSchedule={...entry,date,crew:crew.trim(),submissionId:record.crossover.submission.id};
    event(next,context,'Job Scheduling',`Proposed ${date} with ${crew.trim()}.`,at);
  }else{
    if(!['message','instruction'].includes(body.action))throw Error('Choose a valid job action.');
    if(body.action==='instruction'&&context.role!=='management')throw Error('Management permission is required to set an instruction.');
    const text=typeof body.text==='string'?body.text.trim():'';
    if(!text||text.length>2000)throw Error('Enter between 1 and 2,000 characters.');
    if(body.action==='instruction'){
      (next.jobInstructions??=[]).push({...entry,text});
      event(next,context,'Job Management','Current job instructions updated.',at);
    }else{
      (next.jobConversation??=[]).push({...entry,text});
      event(next,context,'Job Management','Internal job message added.',at);
    }
  }
  return next;
}

export function queueBookingDrafts(record){
  const booking=record.installBooking;
  const stamp=record.crossover.submission.stamp;
  const interactions=record.crossover.interactions??=[];
  if(interactions.some(draft=>draft.kind==='installation-booked'&&draft.bookingDate===booking.date&&draft.stamp===stamp&&draft.status.startsWith('Draft')))return;
  for(const draft of interactions){
    if(draft.kind==='installation-booked'&&draft.status.startsWith('Draft'))draft.status='Cancelled — booking changed';
  }
  const fields=record.fields;
  for(const [channel,key] of [['Email','Email 1'],['SMS','Contact 1']]){
    interactions.push({id:randomUUID(),kind:'installation-booked',at:booking.at,by:booking.by,stamp,bookingDate:booking.date,
      channel,recipient:fields[key]||'',status:fields[key]?'Draft — delivery not connected':'Draft — recipient missing',
      subject:channel==='Email'?'Installation booking confirmed':'',
      text:`Hi ${fields['Preferred Name']}, your installation is booked for ${booking.date}. — Yello Energy Group`});
  }
}
