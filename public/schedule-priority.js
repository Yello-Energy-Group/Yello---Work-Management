export const priorities=['Critical','High','Normal','Flexible','On Hold'];
export function locks(record){
  return (record.scheduleHistory||[]).filter(h=>!h.action&&h.submissionId===record.crossover?.submission?.id);
}
export function signature(visits){
  return JSON.stringify(visits.map(v=>[v.date,v.work,[...v.people].sort()]));
}
export function changes(record){
  let previous,count=0;
  for(const entry of locks(record)){
    const key=signature(entry.visits||[{date:entry.date,people:entry.crew.split(', ')}]);
    if(previous&&previous!==key)count++;
    previous=key;
  }
  return count;
}
export function compareJobs(a,b){
  return priorities.indexOf(a.priority||'Normal')-priorities.indexOf(b.priority||'Normal')||
    String(a.promised||'9999').localeCompare(String(b.promised||'9999'))||
    (b.changes||0)-(a.changes||0)||Number(!!b.stock)-Number(!!a.stock)||
    a.entry.localeCompare(b.entry)||Number(b.workType==='Complex')-Number(a.workType==='Complex')||a.id.localeCompare(b.id);
}

export function scheduleState(r){
  const id=r.crossover?.submission?.id;
  if(r.installBooking)return 'Booked';
  if(r.schedulePause?.submissionId===id)return r.schedulePause.status;
  if(r.schedulePriority==='On Hold')return 'Hold';
  if(r.jobSchedule?.submissionId===id&&r.jobSchedule.reason)return 'Locked';
  if(r.scheduleDraft?.submissionId===id)return 'Draft';
  return r.projectPick?.submissionId===id?'Approved':'Proposed';
}
export const loadOptions=Array.from({length:5},(_,i)=>'3+'+i);
export function loadLabel(visit){
  const n=visit?.people?.filter(p=>!['Matt','Scott','Shane'].includes(p)).length||0;
  return n>=3?'3+'+(n-3):String(n||'—');
}
export function ofp(r){
  const value=r.contracts?.at(-1)?.price?.['OFP Balance'];
  return Number.isFinite(value)?new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(value):'—';
}
