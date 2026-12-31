import {priorities} from '../public/schedule-priority.js';
import {installSteps,installStep} from '../public/install-steps.js';
import {randomUUID} from 'node:crypto';
import {settledPaymentDate} from '../public/payment-date.js';
import {submitted} from '../public/crossover-policy.js';

import {interactionTypes, milestones} from '../public/job-journey.js';

const latestSale=record=>record.saleSubmissions?.at(-1) ?? record.submissionHistory?.at(-1);
export const jobVisible=record=>Boolean(latestSale(record)||submitted(record)||record.installBooking||record.projectCompletion||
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

export function jobMilestones(record){
  const sale=latestSale(record), grid=record.gridReview?.fields ?? {};
  const schedule=currentSchedule(record), booking=record.installBooking;
  const meter=grid['Meter Applied'], payment=record.payment;
  const paymentDate=settledPaymentDate(payment);
  const evidence={
    sales: sale?.path==='Approved Submission' && [sale.at, sale.person],
    grid: grid['Grid Status']==='Grid Approved' && grid['Approval Number'] && [grid['Approval Date']],
    crossover: record.crossover?.submission && submitted(record) && [record.crossover.submission.at, record.crossover.submission.by],
    scheduled: schedule && [schedule.at, schedule.date],
    booked: booking && [booking.at, booking.date],
    partial: record.partialCompletion && [record.partialCompletion.at, record.partialCompletion.by],
    installed: record.projectCompletion && [record.projectCompletion.at, record.projectCompletion.by],
    invoice: payment?.sent && [payment.sent.date || payment.sent.at],
    paid: paymentDate && [paymentDate],
    meter: ['Applied','Completed'].includes(meter) && [grid['Meter Date + Time']],
    confirmed: meter==='Completed' && [grid['Meter Ins Date']]
  };
  return milestones.map(([id,label,source])=>{
    const [at,detail]=evidence[id] || [];
    let status=at?'Complete':'Awaiting record';
    if(!at && ['meter','confirmed'].includes(id) && meter==='Not Required')status='Not required';
    if(id==='crossover' && !at && record.crossover?.submissions?.length)status='Recheck required';
    if(id==='partial' && !at && record.projectCompletion)status='No partial completion recorded';
    return {id,label,source,status,at:at||null,detail:detail||null};
  });
}

export function jobSummary(record){
  const fields=record.fields;
  return {id:record.id,revision:record.revision,client:fields['Preferred Name'],sale:fields['Sale ID'],rep:fields['Rep Name'],
    milestones:jobMilestones(record),attention:(record.jobConversation??[]).filter(m=>m.requestRep && !record.jobConversation.some(reply=>reply.replyTo===m.id)).length,
    released:submitted(record),schedule:currentSchedule(record),booking:record.installBooking,
    completedAt:record.projectCompletion?.at,signOff:record.jobSignOff};
}

export function updateJobWorkspace(record,body,context,event){
  if(record.revision!==body.revision)throw Error('This job changed. Refresh before saving.');
  const next=structuredClone(record),at=new Date().toISOString();
  const entry={id:randomUUID(),at,by:context.actor};
  if(body.action==='schedule-action'){
    const submissionId=record.crossover.submission.id;
    const reason=typeof body.reason==='string'?body.reason.trim():'';
    const command=body.command;
    if(context.role!=='management'||!submitted(record)||!reason||reason.length>500)throw Error('Give a reason for the schedule change.');
    const paused=record.schedulePause?.submissionId===submissionId;
    if(command==='Resume'&&paused){
      delete next.schedulePause;
    }else{
      if(paused||!['Hold','Cancel','Rebook'].includes(command)||record.projectPick?.submissionId!==submissionId)throw Error('Select an approved schedule.');
      if(command==='Rebook'&&!record.installBooking&&!currentSchedule(record))throw Error('Lock the job before rebooking.');
      if(record.installBooking&&command!=='Rebook')throw Error('Use Rebook for a confirmed client booking.');
      delete next.jobSchedule;
      delete next.scheduleDraft;
      if(command==='Rebook'){
        delete next.installBooking;
        delete next.installTeam;
      }else{
        next.schedulePause={...entry,submissionId,status:command==='Hold'?'Hold':'Cancelled',reason};
        delete next.projectPick;
        delete next.projectAllocation;
      }
    }
    (next.scheduleHistory??=[]).push({...entry,submissionId,reason,action:command,previous:record.projectAllocation?.visits,booking:record.installBooking,proposal:record.projectPick?.proposal});
    event(next,context,'Job Scheduling',command+' · '+reason,at);
  }else if(body.action==='schedule-note'){
    const text=typeof body.text==='string'?body.text.trim():'';
    if(context.role!=='management'||!text||text.length>1000)throw Error('Enter a schedule note of up to 1,000 characters.');
    (next.scheduleNotes??=[]).push({...entry,text,submissionId:record.crossover.submission.id});
    event(next,context,'Job Scheduling','Schedule note updated',at);
  }else if(body.action==='schedule-priority'){
    if(context.role!=='management'||!priorities.includes(body.priority)||record.projectCompletion)throw Error('Choose a valid priority for an active job.');
    next.schedulePriority=body.priority;
    event(next,context,'Job Scheduling','Priority changed from '+(record.schedulePriority||'Normal')+' to '+body.priority,at);
  }else if(body.action==='sign-off'){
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
  }else if(['front-jobs-pick','handover-install'].includes(body.action)){
    if(context.role!=='management'||!submitted(record)||installStep(record)!==body.action)throw Error('This job is not ready for this step.');
    const submissionId=record.crossover.submission.id;
    if(body.action==='front-jobs-pick')next.projectPick={...entry,submissionId};
    if(body.action==='handover-install'){
      const note=typeof body.note==='string'?body.note.trim():'';
      if(!note||note.length>1000)throw Error('Enter the handover notes.');
      next.installHandover={...entry,submissionId,completionAt:record.projectCompletion.at,note};
    }
    event(next,context,'Install Management',installSteps.find(([id])=>id===body.action)[1]+' confirmed.',at);
  }else if(body.action==='unlock-schedule'){
    const schedule=currentSchedule(record);
    if(context.role!=='management'||!schedule?.reason||record.installBooking||record.projectCompletion)
      throw Error('Only a locked, unbooked project can be unlocked.');
    const reason=typeof body.reason==='string'?body.reason.trim():'';
    if(!reason||reason.length>500)throw Error('Enter the reason for unlocking.');
    (next.scheduleHistory??=[]).push({...entry,action:'unlock',submissionId:schedule.submissionId,reason,date:schedule.date,crew:schedule.crew});
    delete next.jobSchedule;
    event(next,context,'Job Scheduling','Unlocked '+schedule.date+'. Reason: '+reason,at);
  }else if(body.action==='schedule'){
    if(!['job-scheduling','job-booking'].includes(installStep(next)))throw Error('Pick the released job before scheduling.');
    if(context.role!=='management'||!submitted(record)||record.projectCompletion)throw Error('Only Management can schedule a released, incomplete job.');
    const {date,crew}=body;
    const reason=typeof body.reason==='string'?body.reason.trim():'';
    if(!reason||reason.length>500)throw Error('Enter a reason for locking the schedule (up to 500 characters).');
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toJSON()?.slice(0,10)!==date)throw Error('Enter a valid proposed installation date.');
    if(typeof crew!=='string'||!crew.trim()||crew.trim().length>200)throw Error('Enter an installer or crew name of up to 200 characters.');
    next.jobSchedule={...entry,date,reason,crew:crew.trim(),submissionId:record.crossover.submission.id};
    event(next,context,'Job Scheduling',`Locked ${date} with ${crew.trim()}. Reason: ${reason}`,at);
  }else{
    if(!['message','instruction'].includes(body.action))throw Error('Choose a valid job action.');
    if(body.action==='instruction'&&context.role!=='management')throw Error('Management permission is required to set an instruction.');
    const text=typeof body.text==='string'?body.text.trim():'';
    if(!text||text.length>2000)throw Error('Enter between 1 and 2,000 characters.');
    if(body.action==='instruction'){
      (next.jobInstructions??=[]).push({...entry,text});
      event(next,context,'Job Management','Current job instructions updated.',at);
    }else{
      const category=body.category ?? 'Job Interaction';
      if(!interactionTypes.includes(category))throw Error('Choose a valid interaction type.');
      const milestone=body.milestone || null;
      if(milestone && !milestones.some(([id])=>id===milestone))throw Error('Choose a valid milestone.');
      const messages=next.jobConversation??=[];
      const replyTo=body.replyTo || null;
      const requestRep=body.requestRep===true;
      if(requestRep && (context.role!=='management' || replyTo))throw Error('Only management can request a rep response.');
      const request=replyTo && messages.find(m=>m.id===replyTo && m.requestRep);
      if(replyTo && (context.role!=='rep' || !request || messages.some(m=>m.replyTo===replyTo)))throw Error('Select an open request for your response.');
      const message={...entry,text,category:request?.category||category,milestone:request?.milestone||milestone,requestRep,replyTo};
      messages.push(message);
      event(next,context,'Job Management',message.category+' — '+(requestRep?'Rep response requested':replyTo?'Rep responded':'Internal message added'),at);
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
