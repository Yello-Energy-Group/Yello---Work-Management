import {teams} from './project-plan.js';

// Only substitute like-for-like crews. Keep specialist and additional workers intact.
export function crewOptions(job,visit){
  const current=visit.people;
  if(current.length===1&&current[0]==='Demo installation crew'&&job.id.startsWith('sample-payment-')){
    return crewOptions(job,{...visit,people:job.battery?['Matt']:['Matt',...teams.A]});
  }
  const choices=[{label:current.join(', '),people:current}];
  const alternatives={
    'cable run':[['Anil','Pritom'],['Anil','Noor']],
    'rectification electrician':[['Matt'],['Shane']],
    'rectification team':[['Anil'],['Venus'],['Kush']],
    'warehouse':[['Noor'],['Pritom']]
  }[visit.work.toLowerCase()];
  if(alternatives){
    for(const people of alternatives){
      if(people.length===current.length&&people.join()!==current.join())choices.push({label:people.join(', '),people});
    }
    return choices;
  }
  if(visit.work!=='Installation'&&!visit.work.startsWith('PV installation'))return choices;
  const electrician=current.find(p=>['Matt','Shane','Scott'].includes(p));
  const simple=current.length===(electrician?4:3)&&Object.values(teams).some(group=>group.every(p=>current.includes(p)));
  const technicians=simple&&!job.battery&&job.kw<15&&!/terracotta/i.test(job.roof)?
    Object.entries(teams).map(([key,people])=>({label:'Team '+key,people})):
    [{label:'',people:current.filter(p=>p!==electrician)}];
  for(const crew of technicians){
    for(const e of electrician?(job.battery?['Matt','Shane','Scott']:['Matt','Shane']):['']){
      const people=[e,...crew.people].filter(Boolean);
      const label=[crew.label,e,crew.people.join(', ')].filter(Boolean).join(' · ');
      if(people.join()===current.join())choices[0].label=label;
      else choices.push({label,people});
    }
  }
  return choices;
}
