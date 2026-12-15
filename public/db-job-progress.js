import {formatCrmDate} from './crm-standards.js';

const recordedMilestones=[
  ['release','Release evidence recorded'],
  ['schedule','Scheduling evidence recorded'],
  ['booking','Booking evidence recorded'],
  ['completion','Completion evidence recorded'],
  ['signoff','Sign-off evidence recorded'],
];

export function recordedScheduling({releaseCurrent,jobStatus,sourceVersion,orderVersion,jobFacts}){
  if(!releaseCurrent)return 'Unavailable';
  if(jobStatus==='Ready to Schedule')return jobStatus;
  if(jobStatus==='Scheduled'&&jobFacts.some(f=>f.kind==='schedule'&&
    f.sourceVersion===sourceVersion&&f.orderVersion===orderVersion))return jobStatus;
  return 'Unavailable';
}

export function recordedJobProgress({sourceVersion,orderVersion,jobFacts}){
  // The scoped reader returns visible verified facts in descending recorded_at order.
  const sameVersion=jobFacts.filter(fact=>fact.sourceVersion===sourceVersion && fact.orderVersion===orderVersion);
  const progress=[];
  for(const [kind,label] of recordedMilestones){
    const fact=sameVersion.find(fact=>fact.kind===kind);
    if(fact)progress.push([label,formatCrmDate(fact.at)]);
  }
  return progress;
}
