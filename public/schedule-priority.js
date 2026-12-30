export const priorities=['Critical','High','Normal','Flexible','On Hold'];
export function locks(record){
  return (record.scheduleHistory||[]).filter(h=>h.action!=='unlock'&&h.submissionId===record.crossover?.submission?.id);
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
