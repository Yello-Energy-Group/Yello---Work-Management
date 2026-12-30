export const installSteps=[
  ['front-jobs-pick','System Job Schedule'],
  ['job-scheduling','Project Job Schedule'],
  ['job-booking','Job Booking'],
  ['installation','Partial Install / Install'],
  ['handover-install','Handover Install']
];

export function installStep(r){
  const release=r.crossover?.submission?.id;
  if(r.projectCompletion)return r.installHandover?.completionAt===r.projectCompletion.at?'handed-over':'handover-install';
  if(r.partialCompletion)return 'installation';
  if(r.installBooking)return 'installation';
  if(r.jobSchedule&&r.jobSchedule.submissionId===release)return 'job-booking';
  return r.projectPick?.submissionId===release?'job-scheduling':'front-jobs-pick';
}

export function focusedInstallId(){
  const parts=location.hash.split('/');
  return parts[2]==='client'?decodeURIComponent(parts[3]||''):'';
}
