import {teams,rosterWorkers,scheduleCutoff} from './project-plan.js';
import {compareJobs} from './schedule-priority.js';
import {crewError} from './schedule-rules.js';
import {formatCrmDate} from './crm-standards.js';

export function mountAllocationPicker(bar,{first,clients,visits,unavailable,focus,edit}){
  const electricians=rosterWorkers.slice(0,3),techs=rosterWorkers.slice(3);
  const options=values=>values.map(p=>'<option>'+p+'</option>').join('');
  bar.innerHTML='<button type="button" data-search aria-expanded="false">Search</button>'+
    '<div class="ps-client-pick"><label>Client Name<select name="client" required></select></label></div>'+
    '<label>Date<input type="date" min="'+scheduleCutoff()+'"></label>'+
    '<label>Electrician<select name="electrician"><option value="">Any</option>'+options(electricians)+'</select></label>'+
    '<label>Team<select name="team"><option value="">Individual</option><option value="A">Team A</option><option value="B">Team B</option></select></label>'+
    [1,2,3].map(n=>'<label>Worker '+n+'<select name="worker"><option value="">Any</option>'+options(techs)+'</select></label>').join('')+
    '<button type="submit">Edit</button><button type="reset">Clear</button>';
  const search=bar.querySelector('[data-search]'),date=bar.querySelector('input');
  const {client,electrician,team}=bar.elements;
  const workers=[...bar.querySelectorAll('[name=worker]')];
  const names=document.createElement('input');
  names.className='ps-name-search';
  names.type='search';names.placeholder='Search client name';names.setAttribute('aria-label','Search client name');
  names.hidden=true;
  search.after(names);
  const sorted=[...first].sort((a,b)=>compareJobs(a[1].job,b[1].job));
  const cache=new Map();
  function choices(v,d){
    const key=JSON.stringify([v.job.id,d]);
    if(cache.has(key))return cache.get(key);
    const days=new Set(visits.filter(other=>other.job.id!==v.job.id&&other.date.startsWith(d.slice(0,7))&&other.people.includes('Scott')).map(other=>other.date));
    const free=rosterWorkers.filter(p=>!unavailable(p,d,v.job.id)&&(p!=='Scott'||days.size<12));
    const valid=[];
    for(let mask=1;mask<2**free.length;mask++){
      const people=free.filter((p,i)=>mask&(1<<i));
      if(!crewError(v.job,v,people))valid.push(people);
    }
    cache.set(key,valid);
    return valid;
  }
  const selected=()=>[electrician,...workers].map(s=>s.value).filter(Boolean);
  const planned=v=>clients.get(v.job.id).scheduleDraft?.visits?.[0]||v;
  const day=v=>date.value||planned(v).date;
  function sync(){
    const v=first.get(client.value);
    const possible=v?choices(v,day(v)):null;
    for(const field of [electrician,...workers]){
      for(const option of field.options){
        if(!option.value)continue;
        option.disabled=(!v&&date.value&&unavailable(option.value,date.value))||workers.some(w=>w!==field&&w.value===option.value)||
          !!possible&&!possible.some(p=>p.includes(option.value));
      }
    }
    for(const opt of team.options)if(opt.value)opt.disabled=(!v&&date.value&&teams[opt.value].some(p=>unavailable(p,date.value)))||!!possible&&!possible.some(p=>teams[opt.value].every(w=>p.includes(w)));
    bar.querySelector('[type=submit]').textContent=v?.job.step==='front-jobs-pick'?'Review & edit':'Edit';
    client.title=client.selectedOptions[0]?.text||'';
  }
  function populate(){
    const previous=client.value,needed=selected();
    const pending=document.createElement('optgroup'),approved=document.createElement('optgroup');
    pending.label='Awaiting schedule approval';approved.label='Approved for allocation';
    client.replaceChildren(new Option('Select client',''));
    for(const [id,v] of sorted){
      if(!String(v.job.name||'').toLowerCase().includes(names.value.trim().toLowerCase()))continue;
      if((date.value||needed.length)&&!choices(v,day(v)).some(p=>needed.every(w=>p.includes(w))))continue;
      const group=v.job.step==='front-jobs-pick'?pending:approved;
      group.append(new Option([v.job.name,v.job.priority,v.work,formatCrmDate(v.date)].join(' · '),id));
    }
    for(const group of [approved,pending])if(group.children.length)client.append(group);
    if(client.options.length===1)client.options[0].text='No matching clients';
    if(previous&&[...client.options].some(o=>o.value===previous))client.value=previous;
    else if(names.value&&client.options.length===2)client.selectedIndex=1;
    sync();
  }
  search.onclick=()=>{
    names.hidden=!names.hidden;search.setAttribute('aria-expanded',String(!names.hidden));
    if(!names.hidden)names.focus();
    else {names.value='';populate();}
  };
  names.oninput=populate;
  names.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();search.click();}
    if(e.key==='Enter'){e.preventDefault();client.focus();}
  };
  team.onchange=()=>{workers.forEach((s,i)=>s.value=teams[team.value]?.[i]||'');populate();};
  for(const w of workers)w.onchange=()=>{team.value='';populate();};
  date.onchange=electrician.onchange=populate;
  client.onchange=()=>{if(!names.hidden&&client.value)search.click();else sync();};
  bar.onreset=()=>{names.hidden=true;search.setAttribute('aria-expanded','false');setTimeout(populate,0);};
  bar.onsubmit=e=>{
    e.preventDefault();e.stopPropagation();
    const v=first.get(client.value);
    if(!v)return;
    const needed=selected(),original=planned(v).people;
    const score=p=>p.filter(w=>original.includes(w)).length;
    const people=needed.length?choices(v,day(v)).filter(p=>needed.every(w=>p.includes(w))).sort((a,b)=>score(b)-score(a))[0]:null;
    if(needed.length&&!people){populate();return;}
    edit(v,{date:date.value,people});
  };
  populate();
  if(first.has(focus)){client.value=focus;sync();}
  return (workDate,person)=>{
    if(!names.hidden)search.click();
    date.value=workDate;
    team.value=client.value='';
    electrician.value=electricians.includes(person)?person:'';
    workers.forEach((field,i)=>field.value=!i&&techs.includes(person)?person:'');
    populate();
    client.focus();
    bar.scrollIntoView({block:'nearest'});
  };
}
