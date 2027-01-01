import {pvProfile,teams,isElectrician,rosterWorkers,workloadType} from './project-plan.js';
export function crewError(job,v,people,allowTeam=false){
  if(!Array.isArray(people)||!people.length||new Set(people).size!==people.length||people.some(p=>!rosterWorkers.includes(p)))return 'Select individual workers.';
  const electric=p=>['Matt','Shane','Scott'].includes(p);
  const tech=people.filter(p=>!electric(p)),e=people.filter(electric);
  const leads=tech.filter(p=>['Anil','Venus','Kush'].includes(p));
  const type=workloadType(v.work);
  if(type==='Cable Run')return !e.length&&tech.length===2&&tech.includes('Anil')&&tech.some(p=>['Noor','Pritom'].includes(p))?'':'Cable runs need Anil and Noor or Pritom.';
  if(type==='Warehouse')return people.every(p=>['Noor','Pritom'].includes(p))?'':'Choose Noor or Pritom for warehouse work.';
  if(type==='Rectification Team')return !e.length&&leads.length?'':'Include Anil, Venus or Kush for technician rectification.';
  if(type==='Rectification Electrician')return people.length===1&&['Matt','Shane'].includes(people[0])?'':'Choose Matt or Shane for electrical rectification.';
  if(job.battery)return people.length===1&&e.length?'':'Battery only needs one electrician.';
  const needsElectrician=v.work==='Installation'||!!job.extendedElectrical;
  if(e.length!==Number(needsElectrician)||e.includes('Scott'))return needsElectrician?'Choose Matt or Shane.':'This PV visit needs technicians only.';
  if(allowTeam&&teamName(people))return '';
  const {complex,size,smallTile}=pvProfile(job);
  if(smallTile)return teamName(people)==='B'?'':'Choose Team B for small terracotta installations.';
  if(tech.length!==size||leads.length<(complex?3:1))return 'Choose '+size+' technicians including '+(complex?'Anil, Venus and Kush.':'an experienced technician.');
  return '';
}

export function teamName(people){
  const tech=people.filter(p=>!isElectrician(p));
  return Object.keys(teams).find(key=>teams[key].length===tech.length&&teams[key].every(p=>tech.includes(p)))||'';
}
export function teamException(job,visit,people){
  if(!Array.isArray(people))return '';
  const team=teamName(people);
  if(!team||job.battery||workloadType(visit.work)!=='Install')return '';
  const problem=crewError(job,visit,people);
  return problem&&!crewError(job,visit,people,true)?'Team '+team+' has '+teams[team].length+' technicians. The usual requirement is '+problem.replace(/^Choose /,''):'';
}
