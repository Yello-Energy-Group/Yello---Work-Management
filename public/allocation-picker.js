import {scheduleCutoff} from './project-plan.js';
import {compareJobs,loadLabel,loadOptions} from './schedule-priority.js';
import {formatCrmDate} from './crm-standards.js';

export function mountAllocationPicker(bar,{first,clients,visits,focus,edit}){
  bar.innerHTML='<button type="button" data-search aria-expanded="false">Search</button>'+
    '<input type="search" class="ps-name-search" hidden placeholder="Search client name" aria-label="Search client name">'+
    '<div class="ps-client-pick"><label>Client Name<select name="client" required></select></label></div>'+
    '<label>Date<input type="date" name="date" min="'+scheduleCutoff()+'"></label>'+
    '<label>Work Type<select name="work"></select></label>'+
    '<label>Load Type<select name="load"></select></label>'+
    '<label>Days Allowed<select name="days"></select></label>'+
    '<button type="submit">Edit</button><button type="reset">Clear</button>';
  const search=bar.querySelector('[data-search]'),names=bar.querySelector('[type=search]');
  const {client,date,work,load,days}=bar.elements;
  const jobs=[...first.values()].sort((a,b)=>compareJobs(a.job,b.job)).map(v=>{
    const r=clients.get(v.job.id);
    const planned=visits.filter(x=>x.job.id===r.id);
    const draft=r.scheduleDraft?.submissionId===r.crossover.submission.id?r.scheduleDraft.visits:null;
    return {v,dates:(draft||planned).map(x=>x.date),work:v.job.workType||'—',load:loadLabel(v),
      days:String(r.fields['Days Allowed']||planned.length)};
  });
  for(const field of [work,load,days]){
    field.add(new Option('All',''));
    for(const val of [...new Set([...(field===load?loadOptions:[]),...jobs.map(j=>j[field.name])])].sort((a,b)=>a.localeCompare(b,'en',{numeric:true})))field.add(new Option(val,val));
  }
  function sync(){
    const v=first.get(client.value);
    const submit=bar.querySelector('[type=submit]');
    submit.disabled=!v;
    submit.textContent=v?.job.step==='front-jobs-pick'?'Review & edit':'Edit';
    client.title=client.selectedOptions[0]?.text||'';
  }
  function populate(){
    const previous=client.value;
    const pending=document.createElement('optgroup'),approved=document.createElement('optgroup');
    pending.label='Awaiting schedule approval';approved.label='Approved for allocation';
    client.replaceChildren(new Option('Select client',''));
    for(const j of jobs){
      const {v}=j;
      if(!String(v.job.name||'').toLowerCase().includes(names.value.trim().toLowerCase()))continue;
      if(date.value&&!j.dates.includes(date.value))continue;
      if([work,load,days].some(f=>f.value&&j[f.name]!==f.value))continue;
      const group=v.job.step==='front-jobs-pick'?pending:approved;
      group.append(new Option([v.job.name,v.job.priority,formatCrmDate(date.value||j.dates[0])].join(' · '),v.job.id));
    }
    for(const group of [approved,pending])if(group.children.length)client.append(group);
    if(client.options.length===1)client.options[0].text='No matching clients';
    if(previous&&[...client.options].some(o=>o.value===previous))client.value=previous;
    else if(client.options.length===2)client.selectedIndex=1;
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
  for(const field of [date,work,load,days])field.onchange=populate;
  client.onchange=sync;
  bar.onreset=()=>{names.hidden=true;search.setAttribute('aria-expanded','false');setTimeout(populate,0);};
  bar.onsubmit=e=>{
    e.preventDefault();e.stopPropagation();
    const v=first.get(client.value);
    if(v)edit(v);
  };
  populate();
  if(first.has(focus)){client.value=focus;sync();}
}
