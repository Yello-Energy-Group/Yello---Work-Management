import {crewOptions} from './installation-crews.js';
import {focusedInstallId} from './install-steps.js';
import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {scheduleCutoff,makePlan,releasedJob,sydneyToday,dayPlus,teams,rosterOpen,rosterColumns,workloadTypes,workloadType} from './project-plan.js';

import {formatCrmDate} from './crm-standards.js';

const groups=[
  ['Workflow',['Decision','Type of Work','Work Type','Open Day','Date','Load Type','Days Allowed','Client Name','OFP Value','Details']],
  ['Electrician',['Matthew','Shane','Scott']],
  ['Technician',['Team A','Team B','Pull Team']]
];
const columnCount=groups.reduce((count,[,fields])=>count+fields.length,0);
function tableHead(visibleGroups){
  const columns=visibleGroups.map(([,fields])=>'<colgroup>'+fields.map(field=>'<col data-field="'+field+'">').join('')+'</colgroup>').join('');
  const categories=visibleGroups.map(([label,fields])=>'<th scope="colgroup" colspan="'+fields.length+'">'+label+'</th>').join('');
  const headings=visibleGroups.flatMap(([,fields])=>fields.map(field=>'<th scope="col">'+field+'</th>')).join('');
  return columns+'<thead><tr>'+categories+'</tr><tr>'+headings+'</tr></thead>';
}
const weekday=new Intl.DateTimeFormat('en-AU',{weekday:'long',timeZone:'UTC'});
const aud=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
const dayCell=date=>'<td>'+weekday.format(new Date(date+'T12:00:00Z'))+'</td>';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='front-jobs-pick:team-drafts:v1';
function select(label,values,current){
  return '<select aria-label="'+label+'" data-choice="'+label+'"><option value="">Choose</option>'+values.map(v=>'<option'+(v===current?' selected':'')+'>'+v+'</option>').join('')+'</select>';
}
export function renderTeamPlanner(panel,root,records,visits,onQueue,working=false,exceptions={},replan,dayReasons={}){
  const cutoff=scheduleCutoff();
  const focus=focusedInstallId();
  let month=(visits.find(v=>v.job.id===focus)?.date||sydneyToday()).slice(0,7);
  let filter='';
  let drafts={};
  try{drafts=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}
  const clients=new Map(records.map(r=>[r.id,r]));
  function unavailable(person,date,jobId){
    return !rosterOpen(person,date,exceptions)||visits.some(v=>v.date===date&&v.job.id!==jobId&&
      v.job.saved?.some(saved=>saved.date===date&&saved.people.includes(person)));
  }
  function visitRow(v){
    const r=clients.get(v.job.id), name=r.fields['Client Name']||r.fields['Preferred Name'];
    const key=JSON.stringify([r.id,v.date,v.work]),draft=drafts[key]||{};
    const info=clientCardFields(r).map(([label,value])=>label+': '+(value||'Not recorded')).join('\n');
    const groupNames=['Team A','Team B'];
    const assigned=['Matt','Shane','Scott'].map(p=>v.people.includes(p)?p:'');
    for(const members of Object.values(teams))assigned.push(v.people.filter(p=>members.includes(p)).join(', '));
    const technicians=new Set(Object.values(teams).flat());
    const crewSize=v.people.filter(person=>technicians.has(person)).length;
    const load=(working&&draft['Load Type'])||(crewSize===3?'3':crewSize>3&&crewSize<=6?'3+'+(crewSize-3):'');
    const requests=working&&!r.installBooking&&!r.jobSchedule?.reason?(draft.requests|| (groupNames.includes(draft['Pull Team'])?[{team:draft['Pull Team'],work:''}]:[])):[];
    const client=esc(name);
    const dateCell='<td>'+esc(formatCrmDate(v.date))+'</td>';
    const type=workloadType(v.work);
    const plannedDays=new Set(visits.filter(other=>other.job.id===v.job.id&&workloadType(other.work)===type).map(other=>other.date)).size;
    const days=r.fields['Days Allowed']||plannedDays;
    const ofpBalance=r.contracts?.at(-1)?.price?.['OFP Balance'];
    const ofpValue=Number.isFinite(ofpBalance)?aud.format(ofpBalance):'—';
    const details='<button type="button" data-client="'+esc(r.id)+'" title="'+esc(info)+'">Details</button>';
    const pull=working&&v.date>=cutoff&&!r.installBooking&&!r.jobSchedule?.reason?select('Pull Team',groupNames.filter(team=>teams[team.slice(-1)].every(p=>!unavailable(p,v.date))),''):'<select aria-label="Pull Team in Project Job Schedule" disabled><option>—</option></select>';
    const pending=v.job.step==='front-jobs-pick';
    const editable=working&&v.date>=cutoff&&!r.installBooking&&!r.projectCompletion;
    const status=pending?'Review':r.installBooking?'Booked':working&&r.jobSchedule?.reason?'Locked':'Approved';
    const decision='<td><select class="ps-decision" data-job-id="'+esc(r.id)+'" data-state="'+status+'" aria-label="Decision for '+client+'"><option value="" disabled selected>'+status+'</option><option value="review">Review job</option>'+
      (pending&&!working?'<option value="approve">Approved</option>':'')+
      (editable?'<option value="edit">'+(status==='Locked'?'Edit & relock':'Allocate team')+'</option>'+(status==='Locked'?'':'<option value="lock">Lock schedule</option>'):'')+
      (!working&&!pending?'<option value="project">Open in Projects</option>':'')+'</select></td>';
    const editButton=editable?'<button type="button" data-edit-job="'+esc(r.id)+'">Edit</button>':'';
    const main='<tr data-key="'+esc(key)+'">'+decision+'<td>'+esc(type)+'</td><td>'+esc(v.job.workType||'—')+'</td>'+dayCell(v.date)+dateCell+
      '<td>'+esc(load)+'</td><td>'+esc(days)+'</td><td>'+client+'</td><td>'+ofpValue+'</td><td>'+details+editButton+'</td>'+resourceCells(v.date,assigned)+'<td>'+pull+'</td></tr>';
    return main+requests.map((request,i)=>'<tr class="ps-team-request" data-key="'+esc(key)+'"><td></td><td><input data-work="'+i+'" '+(v.date<cutoff?'disabled':'')+' aria-label="Requested type of work" placeholder="Type of work" maxlength="120" value="'+esc(request.work)+'"></td><td>Team request</td>'+
      dayCell(v.date)+dateCell+'<td></td><td>1</td><td>'+esc(name)+'</td><td></td><td>'+details+'</td>'+resourceCells(v.date,['','','',...groupNames.map(t=>t===request.team?t:'')])+'<td>'+esc(request.team)+'</td></tr>').join('');
  }
  function resourceCells(date,assignments=[]){
    return rosterColumns.map((resource,index)=>{
      const name=assignments[index];
      const tick=name?'<span class="ps-assigned" role="img" aria-label="'+esc(name)+' assigned" title="'+esc(name)+'">&#10003;</span>':'';
      const approval=exceptions[date]?.[resource];
      const available=rosterOpen(resource,date,exceptions);
      if(available&&(approval||!rosterOpen(resource,date)))return '<td class="ps-approved-day" title="'+esc(approval?approval.by+' · '+approval.reason:'Confirmed in Team Availability')+'">'+tick+'Approved day</td>';
      if(available)return '<td>'+tick+'</td>';
      const open=working&&date>=sydneyToday()?'<button type="button" data-open-day="'+date+'" data-worker="'+resource+'" aria-label="Open '+resource+' on '+date+'">Open day</button>':'';
      return '<td class="ps-blocked-day">'+tick+'Blocked'+open+'</td>';
    }).join('');
  }
  function availableCrews(v,date){
    if(!date)return [];
    const scottDays=new Set(visits.filter(other=>other.job.id!==v.job.id&&other.date.startsWith(date.slice(0,7))&&other.people.includes('Scott')).map(other=>other.date));
    return crewOptions(v.job,v).filter(c=>c.people.length&&c.people.every(person=>
      !unavailable(person,date,v.job.id)&&(person!=='Scott'||scottDays.size<12)));
  }
  function allocationBar(){
    const first=new Map();
    for(const v of visits){
      const r=clients.get(v.job.id);
      if(v.date<cutoff||!r||r.installBooking||r.projectCompletion||v.job.step==='front-jobs-pick'||first.has(r.id))continue;
      first.set(r.id,v);
    }
    const proposals=makePlan([...clients.values()].filter(r=>!r.projectCompletion).map(releasedJob),sydneyToday(),exceptions)
      .filter(v=>v.job.step==='front-jobs-pick');
    for(const v of proposals)if(v.date>=cutoff&&!first.has(v.job.id))first.set(v.job.id,v);
    const bar=root.querySelector('.ps-allocation');
    bar.innerHTML='<label>First work date<input type="date" min="'+cutoff+'"></label>'+
      '<label>Client<select required></select></label><button type="submit">Allocate team</button>';
    const date=bar.querySelector('input'),client=bar.querySelector('select'),button=bar.querySelector('button');
    function syncAction(){
      button.textContent=first.get(client.value)?.job.step==='front-jobs-pick'?'Review proposal':'Allocate team';
    }
    function populate(){
      const previous=client.value;
      client.replaceChildren(new Option(date.value?'Select a client for this date':'Select a client · All months',''));
      const approved=document.createElement('optgroup'),pending=document.createElement('optgroup');
      approved.label='Approved for allocation';pending.label='Awaiting schedule approval';
      for(const [id,v] of first){
        if(date.value&&!availableCrews(v,date.value).length)continue;
        const locked=clients.get(id).jobSchedule?.reason;
        const group=v.job.step==='front-jobs-pick'?pending:approved;
        group.append(new Option([v.job.name,v.work,formatCrmDate(v.date),locked?'Locked':''].filter(Boolean).join(' · '),id));
      }
      for(const group of [approved,pending])if(group.children.length)client.append(group);
      if(client.options.length===1)client.options[0].text=date.value?'No eligible clients on this date':'No clients waiting for allocation';
      if([...client.options].some(o=>o.value===previous))client.value=previous;
      syncAction();
    }
    date.oninput=date.onchange=populate;
    client.onchange=syncAction;
    bar.onsubmit=e=>{
      e.preventDefault();e.stopPropagation();
      if(!client.value)return;
      const pending=first.get(client.value).job.step==='front-jobs-pick';
      decisionDialog(clients.get(client.value),pending?'approve':'edit',date.value,pending?proposals:visits);
    };
    populate();
    if(proposals.length)bar.insertAdjacentHTML('beforeend','<small>'+new Set(proposals.map(v=>v.job.id)).size+' awaiting schedule approval</small>');
  }
  function allocationFields(dialog,entries,start){
    const submit=dialog.querySelector('[type=submit]');
    const alert=dialog.querySelector('[role=alert]');
    const dates=[...dialog.querySelectorAll('[name=visit]')];
    const crews=[...dialog.querySelectorAll('[name=crew]')];
    function validate(){
      const order=dates.some((d,i)=>i&&d.value<=dates[i-1].value);
      const missing=crews.some(s=>!s.value);
      alert.textContent=order?'Keep visits in date order on separate days.':missing?'Select an available crew for each visit.':'';
      submit.disabled=order||missing;
    }
    dates.forEach((input,i)=>{
      const v=entries[i],select=crews[i];
      if(v.date<cutoff){
        input.readOnly=true;
        select.add(new Option(v.people.join(', '),JSON.stringify(v.people)));
        validate();return;
      }
      input.min=cutoff;
      if(!i&&start)input.value=start;
      function refresh(){
        const current=select.value||JSON.stringify(v.people);
        const options=input.value<cutoff?[]:availableCrews(v,input.value);
        select.replaceChildren(new Option(options.length?'Choose an available crew':'No crew available · Change date',''));
        for(const choice of options)select.add(new Option(choice.label,JSON.stringify(choice.people)));
        if([...select.options].some(o=>o.value===current))select.value=current;
        select.disabled=!options.length;
        validate();
      }
      input.oninput=input.onchange=refresh;
      select.onchange=validate;
      refresh();
    });
  }
  function decisionDialog(record,action,start,source=visits){
    const entries=source.filter(v=>v.job.id===record.id).sort((a,b)=>a.date.localeCompare(b.date));
    const approve=action==='approve',edit=action==='edit',review=action==='review';
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog ps-decision-dialog';
    const name=record.fields['Client Name']||record.fields['Preferred Name'];
    const original=record.projectPick?.submissionId===record.crossover.submission.id?record.projectPick.proposal:null;
    const prior=record.jobSchedule?.submissionId===record.crossover.submission.id?record.jobSchedule:null;
    const title=approve?'Approve for Projects':review?'Review job':edit?'Allocate team':'Lock project schedule';
    dialog.innerHTML='<form><h3>'+title+'</h3><h4>'+esc(name)+'</h4>'+
      entries.map(v=>{
        const proposed=original?.find(p=>p.work===v.work);
        if(edit){
          const source=proposed||v;
          return '<fieldset class="ps-crew-visit"><legend>'+esc(v.work)+'</legend>'+
            '<small>System proposal · '+esc(formatCrmDate(source.date))+' · '+esc(source.people.join(', '))+'</small>'+
            '<label>Work date<input type="date" required name="visit" value="'+esc(v.date)+'"></label>'+
            '<label>Available crew<select required name="crew"></select></label></fieldset>';
        }
        return '<div class="ps-visit"><div><b>'+esc(v.work)+'</b><small>'+esc(v.people.join(', '))+'</small>'+
          (working&&proposed&&proposed.date!==v.date?'<small>System date · '+esc(formatCrmDate(proposed.date))+'</small>':'')+'</div>'+
          '<strong>'+esc(formatCrmDate(v.date))+'</strong></div>';
      }).join('')+
      (working&&prior?.reason?'<p>Last locked by '+esc(prior.by)+' · '+esc(prior.reason)+'</p>':'')+
      (approve?'<p>Send all visits to Projects for scheduling. The system dates will stay here.</p>':review?'':'<label>Reason for locking<textarea name="reason" required maxlength="500" placeholder="Explain why these dates were chosen"></textarea></label>')+
      '<p role="alert"></p><footer><button type="button">'+(review?'Close':'Cancel')+'</button>'+
      (review?'':'<button type="submit">'+(approve&&working?'Approve and choose team':approve?'Approve job':'Lock schedule')+'</button>')+'</footer></form>';
    root.append(dialog);
    dialog.onclose=()=>dialog.remove();
    if(edit)allocationFields(dialog,entries,start);
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();e.stopPropagation();
      const fields=new FormData(e.currentTarget);
      const finish=entries.find(v=>v.work==='Installation')||entries.at(-1);
      const dates=edit?fields.getAll('visit'):entries.map(v=>v.date);
      const visitCrews=edit?fields.getAll('crew').map(value=>JSON.parse(value)):entries.map(v=>v.people);
      const body=approve?{action:'front-jobs-pick',proposal:entries.map(({date,work,people})=>({date,work,people}))}:
        {action:'schedule',date:dates[entries.indexOf(finish)],crew:visitCrews[entries.indexOf(finish)].join(', '),visitDates:dates,...(edit?{visitCrews}:{}),reason:fields.get('reason')};
      const submit=dialog.querySelector('[type=submit]');submit.disabled=true;
      try{
        const res=await fetch('/api/job-workspace/'+encodeURIComponent(record.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:record.revision})});
        const result=await res.json();
        if(!res.ok)throw Error(result.error||'Unable to save the schedule.');
        if(!root.isConnected)return;
        if(approve&&working){
          const response=await fetch('/api/job-management',{cache:'no-store'});
          if(!response.ok)throw Error('Approval saved. Refresh the schedule to choose a team.');
          const data=await response.json();
          if(!root.isConnected)return;
          clients.clear();
          for(const r of data.records)clients.set(r.id,r);
          exceptions=data.rosterExceptions||{};
          const jobs=data.records.filter(r=>!r.projectCompletion).map(releasedJob).filter(j=>j.step!=='front-jobs-pick');
          replan=updated=>makePlan(jobs,sydneyToday(),updated);
          visits=replan(exceptions);
          month=entries[0].date.slice(0,7);
          dialog.close();draw();
          const approved=clients.get(record.id);
          if(approved&&!approved.installBooking&&visits.some(v=>v.job.id===record.id))decisionDialog(approved,'edit',start);
          return;
        }
        dialog.close();
        const target='#install-management/job-scheduling/client/'+encodeURIComponent(record.id);
        if(location.hash===target)location.reload();else location.hash=target;
      }catch(error){dialog.querySelector('[role=alert]').textContent=error.message;submit.disabled=false;}
    };
    dialog.showModal();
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
        dialog.close();draw();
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
    const dayButton='<button class="ps-unallocated-button" type="button" data-explain="'+date+'" aria-haspopup="dialog" aria-label="Unallocated day · '+esc(formatCrmDate(date))+'" title="'+esc(explanation)+'">Unallocated day</button>';
    return '<tr class="ps-open-day"><td></td><td>'+dayButton+'</td><td></td>'+dayCell(date)+'<td>'+esc(formatCrmDate(date))+'</td>'+
      '<td></td><td></td><td></td><td></td><td class="ps-day-reason">'+(entry?'Recorded':'')+'</td>'+resourceCells(date)+'<td></td></tr>';
  }
  function editReason(date){
    const off=rosterColumns.every(worker=>!rosterOpen(worker,date,exceptions));
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog ps-day-dialog';
    dialog.setAttribute('aria-label','Unallocated day');
    const heading='<h3>Unallocated day · '+esc(formatCrmDate(date))+'</h3>';
    dialog.innerHTML=heading+(off||!working||date<cutoff
      ?'<p>'+esc(dayReasons[date]?.reason||(off?'All crews are off roster.':'Awaiting a reason in Project Job Schedule.'))+'</p><form method="dialog"><button autofocus>Close</button></form>'
      :'<form><label>Why is this day unallocated?<textarea required maxlength="500" name="reason">'+esc(dayReasons[date]?.reason)+'</textarea></label><p role="status"></p><button type="button">Cancel</button> <button type="submit">Save reason</button></form>');
    root.append(dialog);
    dialog.onclose=()=>dialog.remove();
    if(off||!working||date<cutoff){dialog.showModal();return;}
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
        dialog.close();
        root.querySelector('[data-explain="'+date+'"]')?.focus({preventScroll:true});
      }catch(error){submit.disabled=false;form.querySelector('[role=status]').textContent=error.message;}
    };
    dialog.showModal();
  }
  function draw(){
    const previousSheet=root.querySelector('.ps-month-sheet');
    const {scrollLeft=0,scrollTop=0}=previousSheet??{};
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
    const rows=body.join('')||'<tr><td>No matching work this month.</td>'+'<td></td>'.repeat(columnCount-1)+'</tr>';
    const title=working?'Project Job Schedule':'System Job Schedule';
    const hint=working?'Select a client to review their proposal or allocate a crew. Dates before '+formatCrmDate(cutoff)+' are read-only.':'Review system proposals and approve jobs for the Project Job Schedule.';
    const heading='<div class="ps-front-head"><div><h2>'+title+'</h2><p>'+hint+'</p></div><button type="button" data-queue>'+(working?'Schedule and calendar':'Job queue')+' <span aria-hidden="true">→</span></button></div>';
    const toolbarEnd='<div class="ps-key"><span>Assigned</span><span>Blocked</span><span>Approved day</span></div>';
    const sheetTitle=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'))+' · Team allocations';
    root.innerHTML=heading+'<section class="adm-kpis" aria-label="Monthly workload">'+totals+'</section><div class="ps-tools"><label>Month<input type="month" value="'+esc(month)+'"></label><label>Type of work<select data-filter><option value="">All work</option>'+workloadTypes.map(t=>'<option'+(t===filter?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+toolbarEnd+'</div>'+(working?'<form class="ps-allocation"></form>':'')+'<h3 class="ps-sheet-title" id="jobpack-heading">'+sheetTitle+'</h3><div class="adm-top ps-sheet-scrollbar" role="region" aria-label="Scroll schedule columns" tabindex="0"><div></div></div><div class="adm-scroll ps-register ps-month-sheet" tabindex="0"><table aria-labelledby="jobpack-heading">'+tableHead(groups)+'<tbody>'+rows+'</tbody></table></div><p role="status">'+(working?'Pull Team requests are drafts saved in this browser.':'System allocations')+'</p>';
    if(working)allocationBar();
    for(const b of root.querySelectorAll('[data-edit-job]'))b.onclick=()=>decisionDialog(clients.get(b.dataset.editJob),'edit');
    for(const select of root.querySelectorAll('.ps-decision'))select.onchange=()=>{
      const action=select.value;select.selectedIndex=0;
      const job=clients.get(select.dataset.jobId);
      if(action==='project'){location.hash='#install-management/job-scheduling/client/'+encodeURIComponent(job.id);return;}
      decisionDialog(job,action);
    };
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
      const requests=requestsFor(key);
      requests.push({team:s.value,work:''});
      draw();
      const updated=root.querySelector('.adm-scroll');
      [...updated.querySelectorAll('[data-work]')].find(input=>input.closest('tr').dataset.key===key&&Number(input.dataset.work)===requests.length-1)?.focus();
      save();
    });
    root.querySelectorAll('[data-work]').forEach(input=>input.oninput=()=>{
      requestsFor(input.closest('tr').dataset.key)[Number(input.dataset.work)].work=input.value;
      save();
    });
    root.querySelector('.ps-month-sheet').scrollTo(scrollLeft,scrollTop);
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
  const selected=[...root.querySelectorAll('.ps-decision')].find(b=>b.dataset.jobId===focus);
  if(selected){
    selected.closest('tr').classList.add('ps-focused');
    selected.scrollIntoView({block:'center',inline:'nearest'});
  }
}
