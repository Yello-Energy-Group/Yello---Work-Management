import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {sydneyToday,dayPlus,teams,rosterOpen,rosterColumns,workloadTypes,workloadType} from './project-plan.js';

import {formatCrmDate} from './crm-standards.js';

const groups=[
  ['Workflow',['Type of Work','Work Type','Open Day','Date','Load Type','Days Allowed','Client Name','Details']],
  ['Electrician',['Matthew','Shane','Scott']],
  ['Technician',['Team A','Team B','Pull Team']]
];
const tableHead='<colgroup span="8"></colgroup><colgroup span="3" class="ps-workers"></colgroup><colgroup span="3" class="ps-workers"></colgroup><thead><tr>'+
  groups.map(([label,fields])=>'<th scope="colgroup" colspan="'+fields.length+'">'+label+'</th>').join('')+'</tr><tr>'+
  groups.flatMap(([,fields])=>fields.map(field=>'<th scope="col">'+field+'</th>')).join('')+'</tr></thead>';
const weekday=new Intl.DateTimeFormat('en-AU',{weekday:'long',timeZone:'UTC'});
const dayCell=date=>'<td>'+weekday.format(new Date(date+'T12:00:00Z'))+'</td>';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='front-jobs-pick:team-drafts:v1';
function select(label,values,current){
  return '<select aria-label="'+label+'" data-choice="'+label+'"><option value="">Choose</option>'+values.map(v=>'<option'+(v===current?' selected':'')+'>'+v+'</option>').join('')+'</select>';
}
export function renderTeamPlanner(panel,root,records,visits,onQueue,working=false,exceptions={},replan,dayReasons={}){
  let month=sydneyToday().slice(0,7);
  let filter='';
  let drafts={};
  try{drafts=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}
  const clients=new Map(records.map(r=>[r.id,r]));
  function visitRow(v){
    const r=clients.get(v.job.id), name=r.fields['Client Name']||r.fields['Preferred Name'];
    const key=JSON.stringify([r.id,v.date,v.work]),draft=drafts[key]||{};
    const info=clientCardFields(r).map(([label,value])=>label+': '+(value||'Not recorded')).join('\n');
    const groupNames=['Team A','Team B'];
    const assigned=['Matt','Shane','Scott'].map(p=>v.people.includes(p)?p:'');
    for(const members of Object.values(teams))assigned.push(v.people.filter(p=>members.includes(p)).join(', '));
    const technicians=new Set([...Object.values(teams).flat(),'Pritom']);
    const crewSize=v.people.filter(person=>technicians.has(person)).length;
    const load=(working&&draft['Load Type'])||(crewSize===3?'3':crewSize>3&&crewSize<=6?'3+'+(crewSize-3):'');
    const requests=working?(draft.requests|| (groupNames.includes(draft['Pull Team'])?[{team:draft['Pull Team'],work:''}]:[])):[];
    const client=esc(name);
    const dateCell='<td>'+esc(formatCrmDate(v.date))+'</td>';
    const type=workloadType(v.work);
    const plannedDays=new Set(visits.filter(other=>other.job.id===v.job.id&&workloadType(other.work)===type).map(other=>other.date)).size;
    const days=r.fields['Days Allowed']||plannedDays;
    const details='<button type="button" data-client="'+esc(r.id)+'" title="'+esc(info)+'">Details</button>';
    const pull=working?select('Pull Team',groupNames.filter(team=>rosterOpen(team,v.date,exceptions)),''):'<select aria-label="Pull Team in Job Schedule" disabled><option>—</option></select>';
    const main='<tr data-key="'+esc(key)+'"><td>'+esc(type)+'</td><td>'+esc(v.job.workType||'—')+'</td>'+dayCell(v.date)+dateCell+
      '<td>'+esc(load)+'</td><td>'+esc(days)+'</td><td>'+client+'</td><td>'+details+'</td>'+resourceCells(v.date,assigned)+'<td>'+pull+'</td></tr>';
    return main+requests.map((request,i)=>'<tr class="ps-team-request" data-key="'+esc(key)+'"><td><input data-work="'+i+'" aria-label="Requested type of work" placeholder="Type of work" maxlength="120" value="'+esc(request.work)+'"></td><td>Team request</td>'+
      dayCell(v.date)+dateCell+'<td></td><td>1</td><td>'+esc(name)+'</td><td>'+details+'</td>'+resourceCells(v.date,['','','',...groupNames.map(t=>t===request.team?t:'')])+'<td>'+esc(request.team)+'</td></tr>').join('');
  }
  function resourceCells(date,assignments=[]){
    return rosterColumns.map((resource,index)=>{
      const name=assignments[index];
      const tick=name?'<span class="ps-assigned" role="img" aria-label="'+esc(name)+' assigned" title="'+esc(name)+'">&#10003;</span>':'';
      const approval=exceptions[date]?.[resource];
      if(approval)return '<td class="ps-approved-day" title="'+esc(approval.by+' · '+approval.reason)+'">'+tick+'Approved day</td>';
      if(rosterOpen(resource,date))return '<td>'+tick+'</td>';
      const open=working?'<button type="button" data-open-day="'+date+'" data-worker="'+resource+'" aria-label="Open '+resource+' on '+date+'">Open day</button>':'';
      return '<td class="ps-blocked-day">'+tick+'Blocked'+open+'</td>';
    }).join('');
  }
  function openDay(button){
    const resource=button.dataset.worker,date=button.dataset.openDay;
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog';
    dialog.setAttribute('aria-label','Approve worker day');
    dialog.innerHTML='<h3>Open '+esc(resource)+' · '+esc(formatCrmDate(date))+'</h3><form><label>Reason<textarea required maxlength="500" name="reason"></textarea></label><p role="status"></p><button type="button">Cancel</button> <button type="submit">Approve day</button></form>';
    root.append(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.querySelector('[type=button]').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async event=>{
      event.preventDefault();event.stopPropagation();
      const form=event.currentTarget,reason=form.elements.reason.value.trim(),status=form.querySelector('[role=status]');
      if(!reason){status.textContent='Enter a reason for opening this day.';return;}
      const submit=form.querySelector('[type=submit]');
      submit.disabled=true;
      try{
        const response=await fetch('/api/roster-exceptions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date,resource,reason})});
        const result=await response.json();
        if(!response.ok)throw Error(result.error||'Could not open the day.');
        exceptions=result.rosterExceptions;
        visits=replan(exceptions);
        const scroll=root.querySelector('.adm-scroll'),{scrollLeft,scrollTop}=scroll;
        dialog.close();draw();root.querySelector('.adm-scroll').scrollTo(scrollLeft,scrollTop);
      }catch(error){status.textContent=error.message;submit.disabled=false;}
    };
    dialog.showModal();
  }
  function save(){
    try{localStorage.setItem(storageKey,JSON.stringify(drafts));}
    catch{root.querySelector('[role=status]').textContent='Browser storage unavailable. Requests are held in this session.';}
  }
  function emptyRow(date){
    const off=rosterColumns.every(worker=>!rosterOpen(worker,date,exceptions));
    const entry=dayReasons[date];
    const explanation=entry?.reason||(off?'All crews are off roster.':'Reason required · Crew available with no allocated work.');
    const edit=working&&!off?'<button type="button" data-explain="'+date+'">'+(entry?'Edit reason':'Add reason')+'</button>':'';
    return '<tr class="ps-open-day"><td>Unallocated</td><td></td>'+dayCell(date)+'<td>'+esc(formatCrmDate(date))+'</td><td colspan="4" class="ps-day-reason">'+esc(explanation)+' '+edit+'</td>'+resourceCells(date)+'<td></td></tr>';
  }
  function editReason(date){
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog';
    dialog.setAttribute('aria-label','Unallocated day');
    dialog.innerHTML='<h3>'+esc(formatCrmDate(date))+' · Unallocated</h3><form><label>Why is this day unallocated?<textarea required maxlength="500" name="reason">'+esc(dayReasons[date]?.reason)+'</textarea></label><p role="status"></p><button type="button">Cancel</button> <button type="submit">Save reason</button></form>';
    root.append(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.querySelector('[type=button]').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async event=>{
      event.preventDefault();event.stopPropagation();
      const form=event.currentTarget,reason=form.elements.reason.value.trim();
      if(!reason){form.querySelector('[role=status]').textContent='Enter a reason.';return;}
      const submit=form.querySelector('[type=submit]');submit.disabled=true;
      try{
        const response=await fetch('/api/jobpack-day-reasons',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date,reason,previous:dayReasons[date]?.at||''})});
        const result=await response.json();
        if(!response.ok)throw Error(result.error||'Could not save the reason.');
        dayReasons[date]=result.entry;
        const scroll=root.querySelector('.adm-scroll'),{scrollLeft,scrollTop}=scroll;
        dialog.close();draw();root.querySelector('.adm-scroll').scrollTo(scrollLeft,scrollTop);
      }catch(error){submit.disabled=false;form.querySelector('[role=status]').textContent=error.message;}
    };
    dialog.showModal();
  }
  function draw(){
    const body=[];
    for(let date=month+'-01';date.startsWith(month);date=dayPlus(date,1)){
      const entries=visits.filter(v=>v.date===date&&clients.has(v.job.id)&&(!filter||workloadType(v.work)===filter));
      if(entries.length)body.push(...entries.map(visitRow));
      else if(!visits.some(v=>v.date===date&&clients.has(v.job.id)))body.push(emptyRow(date));
    }
    const totals=workloadTypes.map(type=>{
      const count=visits.filter(v=>v.date.startsWith(month)&&workloadType(v.work)===type).length;
      return '<button data-type="'+type+'" aria-pressed="'+(filter===type)+'"><span>'+type+'</span><strong>'+count+'</strong></button>';
    }).join('');
    root.innerHTML='<h2>'+(working?'Job Schedule':'Front Jobpack')+'</h2><section class="adm-kpis" aria-label="Monthly workload">'+totals+'</section><div class="ps-tools"><label>Month<input type="month" value="'+esc(month)+'"></label><label>Type of work<select data-filter><option value="">All work</option>'+workloadTypes.map(t=>'<option'+(t===filter?' selected':'')+'>'+t+'</option>').join('')+'</select></label><button type="button" data-queue>'+(working?'Schedule and calendar':'Job queue')+'</button></div><h3 class="ps-sheet-title" id="jobpack-heading">'+(working?'Project Jobpack':'Front Jobpack')+'</h3><div class="adm-top"><div></div></div><div class="adm-scroll ps-register ps-month-sheet" tabindex="0"><table aria-labelledby="jobpack-heading">'+tableHead+'<tbody>'+(body.join('')||'<tr><td colspan="14">No matching work this month.</td></tr>')+'</tbody></table></div><p role="status">'+(working?'Pull Team requests are drafts saved in this browser.':'System allocations')+'</p>';
    root.querySelector('[type=month]').onchange=e=>{if(e.target.value){month=e.target.value;draw();}};
    root.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{filter=filter===b.dataset.type?'':b.dataset.type;draw();});
    root.querySelector('[data-filter]').onchange=e=>{filter=e.target.value;draw();};
    root.querySelector('[data-queue]').onclick=onQueue;
    root.querySelectorAll('[data-explain]').forEach(button=>button.onclick=()=>editReason(button.dataset.explain));
    root.querySelectorAll('[data-open-day]').forEach(button=>button.onclick=()=>openDay(button));
    root.querySelectorAll('[data-client]').forEach(b=>b.onclick=()=>openClientCard(root,clients.get(b.dataset.client)));
    function requestsFor(key){
      const draft=drafts[key]??={};
      return draft.requests??=draft['Pull Team']?[{team:draft['Pull Team'],work:''}]:[];
    }
    root.querySelectorAll('[data-choice]').forEach(s=>s.onchange=()=>{
      if(!s.value)return;
      const key=s.closest('tr').dataset.key;
      const scroll=root.querySelector('.adm-scroll');
      const {scrollTop,scrollLeft}=scroll;
      const requests=requestsFor(key);
      requests.push({team:s.value,work:''});
      draw();
      const updated=root.querySelector('.adm-scroll');
      updated.scrollTo(scrollLeft,scrollTop);
      [...updated.querySelectorAll('[data-work]')].find(input=>input.closest('tr').dataset.key===key&&Number(input.dataset.work)===requests.length-1)?.focus();
      save();
    });
    root.querySelectorAll('[data-work]').forEach(input=>input.oninput=()=>{
      requestsFor(input.closest('tr').dataset.key)[Number(input.dataset.work)].work=input.value;
      save();
    });
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
}
