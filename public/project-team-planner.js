import {editAllocation} from './schedule-editor.js';
import {changes} from './schedule-priority.js';
import {mountAllocationPicker} from './allocation-picker.js';
import {focusedInstallId} from './install-steps.js';
import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {monday,rosterWorkers,scheduleCutoff,makePlan,releasedJob,sydneyToday,dayPlus,teams,rosterOpen,rosterColumns,workloadTypes,workloadType} from './project-plan.js';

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
  const workers=[['Electricians',rosterWorkers.slice(0,3)],['Technicians',rosterWorkers.slice(3)]];
  const columns=working?[['Visit',['Date','Client Name','Type of Work','Work Type','Load Type','Days Allowed','OFP','Details','Decision']],...workers,['Support',['Pull Team']]]:groups;
  const cutoff=scheduleCutoff();
  const focus=focusedInstallId();
  let month=(visits.find(v=>v.job.id===focus)?.date||sydneyToday()).slice(0,7);
  let filter='';
  let drafts={};
  try{drafts=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}
  const clients=new Map(records.map(r=>[r.id,r]));
  function unavailable(person,date,jobId){
    if(person==='Scott'&&new Set(visits.filter(v=>v.job.id!==jobId&&v.date.startsWith(date.slice(0,7))&&v.people.includes(person)).map(v=>v.date)).size>=12)return true;
    return !rosterOpen(person,date,exceptions)||visits.some(v=>v.date===date&&v.job.id!==jobId&&
      v.job.saved?.some(saved=>saved.date===date&&saved.people.includes(person)));
  }
  let week=0,showCrew=false;
  const shortDate=date=>new Date(date+'T12:00Z').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
  const latestNote=r=>r.scheduleNotes?.findLast(n=>n.submissionId===r.crossover.submission.id)?.text||'';
  function noteButton(r){
    const note=latestNote(r);
    return '<button type="button" data-note="'+esc(r.id)+'" title="'+esc(note||'Add schedule notes')+'">'+(note?'View notes':'Notes')+'</button>';
  }
  function editNote(r){
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog ps-day-dialog';
    const note=latestNote(r);
    const writable=!r.projectCompletion&&r.projectAllocation?.visits?.some(v=>v.date>=cutoff);
    dialog.innerHTML='<h3>Schedule notes · '+esc(r.fields['Client Name']||r.fields['Preferred Name'])+'</h3>'+
      '<form><textarea aria-label="Schedule notes" rows="5" required maxlength="1000" '+(writable?'':'readonly')+'>'+esc(note)+'</textarea>'+
      '<p role="alert"></p><button type="button">Close</button> '+(writable?'<button type="submit">Save notes</button>':'')+'</form>';
    root.append(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();e.stopPropagation();
      const text=dialog.querySelector('textarea').value.trim();
      if(!writable||text===note)return dialog.close();
      const save=dialog.querySelector('[type=submit]');save.disabled=true;
      try{
        const res=await fetch('/api/job-workspace/'+encodeURIComponent(r.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'schedule-note',revision:r.revision,text})});
        const data=await res.json();
        if(!res.ok)throw Error(data.error||'Could not save notes.');
        r.revision=data.job.revision;
        (r.scheduleNotes??=[]).push({text,submissionId:r.crossover.submission.id});
        for(const b of root.querySelectorAll('[data-note]'))if(b.dataset.note===r.id)b.outerHTML=noteButton(r);
        dialog.close();
      }catch(error){save.disabled=false;dialog.querySelector('[role=alert]').textContent=error.message;}
    };
    dialog.showModal();
  }
  function crewRow(date,entries){
    return '<tr><td>'+shortDate(date)+'</td>'+rosterWorkers.map(p=>{
      const matches=entries.filter(v=>v.people.includes(p));
      return '<td>'+(!rosterOpen(p,date,exceptions)?'Blocked':matches.length?matches.map(v=>{
        const r=clients.get(v.job.id);
        return '<b>'+esc(v.job.name)+'</b><br>'+esc(v.work)+' · '+(r.installBooking?'Booked':r.jobSchedule?.reason?'Locked':'Approved');
      }).join('<br>'):'—')+'</td>';
    }).join('')+'</tr>';
  }
  function vacant(date){
    const off=rosterWorkers.every(p=>!rosterOpen(p,date,exceptions));
    const reason=dayReasons[date]?.reason||(off?'Off roster':'Unallocated · Add a reason');
    return '<tr class="ps-vacant"><td>'+shortDate(date)+'</td><td colspan="8"><button data-explain="'+date+'" title="'+esc(reason)+'">'+esc(reason)+'</button></td>'+
      rosterWorkers.map(p=>!unavailable(p,date)?'<td class="ps-free">'+(date<cutoff?'Available':'<button type="button" data-free="'+date+'" data-person-name="'+p+'" aria-label="Find work for '+p+' on '+date+'" title="Find work for '+p+'">+</button>')+'</td>':'<td class="ps-off" title="'+p+' unavailable">—</td>').join('')+'<td></td></tr>';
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
    const load=(crewSize===3?'3':crewSize>3&&crewSize<=6?'3+'+(crewSize-3):'');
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
    const editable=v.job.priority!=='On Hold'&&working&&v.date>=cutoff&&!r.installBooking&&!r.projectCompletion;
    const status=v.job.priority==='On Hold'?'On Hold':working&&r.scheduleDraft?'Draft':pending?'Review':r.installBooking?'Booked':working&&r.jobSchedule?.reason?'Locked':'Approved';
    const decision='<td><select class="ps-decision" data-job-id="'+esc(r.id)+'" data-state="'+status+'" aria-label="Decision for '+client+'"><option value="" disabled selected>'+status+'</option><option value="review">Review job</option>'+
      (pending&&!working?'<option value="approve">Approved</option>':'')+
      (editable?'<option value="edit">'+(status==='Locked'?'Edit & relock':'Assign workers')+'</option>'+(status==='Locked'?'':'<option value="lock">Lock schedule</option>'):'')+
      (!working&&!pending?'<option value="project">Open in Projects</option>':'')+'</select>'+(working?'<button type="button" data-log="'+esc(r.id)+'">'+changes(r)+' changes</button>':'')+'</td>';

    const count=changes(r);
    const index=v.index??visits.filter(x=>x.job.id===r.id).indexOf(v);
    const individual=working?rosterWorkers.map(person=>{
      const checked=v.people.includes(person);
      const blocked=unavailable(person,v.date,r.id);
      const label=person+' · '+name;
      return '<td><button type="button" data-toggle="'+person+'" data-visit-index="'+index+'" aria-label="'+esc(label)+'" title="'+(blocked?'Unavailable':checked?'Assigned':'Assign '+person)+'" aria-pressed="'+(checked&&!blocked)+'" '+(!editable||count>=3&&r.jobSchedule?.reason||blocked?'disabled':'')+'>'+ (blocked?'—':checked?'✓':'+')+'</button></td>';
    }).join(''):resourceCells(v.date,assigned);
    const main=working?'<tr data-key="'+esc(key)+'"><td>'+shortDate(v.date)+'</td><td>'+client+'</td><td>'+esc(type)+'</td><td>'+esc(v.job.workType||'—')+'</td><td>'+esc(load||'—')+'</td><td>'+esc(days)+'</td><td>'+ofpValue+'</td><td>'+details+noteButton(r)+'</td>'+decision+individual+'<td>'+pull+'</td></tr>':'<tr data-key="'+esc(key)+'">'+decision+'<td>'+esc(type)+'</td><td>'+esc(v.job.workType||'—')+'</td>'+dayCell(v.date)+dateCell+
      '<td>'+esc(load)+'</td><td>'+esc(days)+'</td><td>'+client+'</td><td>'+ofpValue+'</td><td>'+details+'</td>'+individual+'<td>'+pull+'</td></tr>';
    return main+requests.map((request,i)=>'<tr class="ps-team-request" data-key="'+esc(key)+'"><td>'+shortDate(v.date)+'</td><td>'+client+'</td><td colspan="2"><input data-work="'+i+'" '+(v.date<cutoff?'disabled':'')+' aria-label="Requested type of work" placeholder="Type of work" maxlength="120" value="'+esc(request.work)+'"></td><td colspan="5">Team request</td>'+resourceCells(v.date,['','','',...groupNames.map(t=>t===request.team?t:'')])+'<td>'+esc(request.team)+'</td></tr>').join('');
  }
  function resourceCells(date,assignments=[]){
    return (working?rosterWorkers:rosterColumns).map((resource,index)=>{
      const name=working&&index>=3?assignments[teams.A.includes(resource)?3:4]&&resource:assignments[index];
      const tick=name?'<span class="ps-assigned" role="img" aria-label="'+esc(name)+' assigned" title="'+esc(name)+'">&#10003;</span>':'';
      const approval=exceptions[date]?.[resource];
      const available=rosterOpen(resource,date,exceptions);
      if(available&&(approval||!rosterOpen(resource,date)))return '<td class="ps-approved-day" title="'+esc(approval?approval.by+' · '+approval.reason:'Confirmed in Team Availability')+'">'+tick+'Approved day</td>';
      if(available)return '<td>'+tick+'</td>';
      return '<td class="ps-blocked-day">Blocked</td>';
    }).join('');
  }
  function allocationBar(){
    const first=new Map();
    for(const v of visits){
      const r=clients.get(v.job.id);
      if(v.job.priority==='On Hold'||v.date<cutoff||!r||r.installBooking||r.projectCompletion||v.job.step==='front-jobs-pick'||first.has(r.id))continue;
      first.set(r.id,v);
    }
    const proposals=makePlan([...clients.values()].filter(r=>!r.projectCompletion).map(releasedJob),sydneyToday(),exceptions)
      .filter(v=>v.job.step==='front-jobs-pick');
    for(const v of proposals)if(v.date>=cutoff&&!first.has(v.job.id))first.set(v.job.id,v);
    const bar=root.querySelector('.ps-allocation');
    return mountAllocationPicker(bar,{first,clients,visits,unavailable,focus,edit(v,start){
      const pending=v.job.step==='front-jobs-pick';
      decisionDialog(clients.get(v.job.id),pending?'approve':'edit',start,pending?proposals:visits);
    }});
  }
  function decisionDialog(record,action,start,source=visits){
    if(working&&['edit','lock'].includes(action))return editAllocation(root,record,visits,exceptions,start);
    const entries=source.filter(v=>v.job.id===record.id).sort((a,b)=>a.date.localeCompare(b.date));
    const approve=action==='approve',review=!approve;
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog ps-decision-dialog';
    const name=record.fields['Client Name']||record.fields['Preferred Name'];
    const original=record.projectPick?.submissionId===record.crossover.submission.id?record.projectPick.proposal:null;
    const prior=record.jobSchedule?.submissionId===record.crossover.submission.id?record.jobSchedule:null;
    const title=approve?'Approve for Projects':'Review job';
    dialog.innerHTML='<form><h3>'+title+'</h3><h4>'+esc(name)+'</h4>'+
      entries.map(v=>{
        const proposed=original?.find(p=>p.work===v.work);
        return '<div class="ps-visit"><div><b>'+esc(v.work)+'</b><small>'+esc(v.people.join(', '))+'</small>'+
          (working&&proposed&&proposed.date!==v.date?'<small>System date · '+esc(formatCrmDate(proposed.date))+'</small>':'')+'</div>'+
          '<strong>'+esc(formatCrmDate(v.date))+'</strong></div>';
      }).join('')+
      (working&&prior?.reason?'<p>Last locked by '+esc(prior.by)+' · '+esc(prior.reason)+'</p>':'')+
      (approve?'<p>Send all visits to Projects for scheduling. The system dates will stay here.</p>':review?'':'<label>Reason for locking<textarea name="reason" required maxlength="500" placeholder="Explain why these dates were chosen"></textarea></label>')+
      '<p role="alert"></p><footer><button type="button">'+(review?'Close':'Cancel')+'</button>'+
      (review?'':'<button type="submit">'+(approve&&working?'Approve and assign workers':approve?'Approve job':'Lock schedule')+'</button>')+'</footer></form>';
    root.append(dialog);
    dialog.onclose=()=>dialog.remove();

    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();e.stopPropagation();
      if(!approve)return;
      const body={action:'front-jobs-pick',proposal:entries.map(({date,work,people})=>({date,work,people}))};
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
          week=0;month=entries[0].date.slice(0,7);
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
  function save(){
    try{localStorage.setItem(storageKey,JSON.stringify(drafts));}
    catch{root.querySelector('[role=status]').textContent='Browser storage unavailable. Requests are held in this session.';}
  }
  function emptyRow(date){
    const off=rosterWorkers.every(worker=>!rosterOpen(worker,date,exceptions));
    const entry=dayReasons[date];
    const explanation=entry?.reason||(off?'All crews are off roster.':'Reason required · Crew available with no allocated work.');
    const dayButton='<button class="ps-unallocated-button" type="button" data-explain="'+date+'" aria-haspopup="dialog" aria-label="Unallocated day · '+esc(formatCrmDate(date))+'" title="'+esc(explanation)+'">Unallocated day</button>';
    return '<tr class="ps-open-day"><td></td><td>'+dayButton+'</td><td></td>'+dayCell(date)+'<td>'+esc(formatCrmDate(date))+'</td>'+
      '<td></td><td></td><td></td><td></td><td class="ps-day-reason">'+(entry?'Recorded':'')+'</td>'+resourceCells(date)+'<td></td></tr>';
  }
  function editReason(date){
    const off=rosterWorkers.every(worker=>!rosterOpen(worker,date,exceptions));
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
        const button=root.querySelector('[data-explain="'+date+'"]');
        if(button)button.title=button.textContent=result.entry.reason;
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
    const first=month+'-01',weeks=[];
    for(let d=monday(first);d===monday(first)||d.startsWith(month);d=dayPlus(d,7))weeks.push(d);
    const from=weeks[week-1]||first;
    const displayed=working&&!showCrew?visits.map(v=>{
      const r=clients.get(v.job.id),draft=r?.scheduleDraft;
      const index=visits.filter(x=>x.job.id===v.job.id).indexOf(v);
      return draft&&draft.submissionId===r.crossover.submission.id?{...v,...draft.visits[index],index}:v;
    }):visits;
    for(let date=from;week?date<dayPlus(from,7):date.startsWith(month);date=dayPlus(date,1)){
      if(date<'2015-01-01')continue;
      const all=displayed.filter(v=>v.date===date&&clients.has(v.job.id));
      const entries=all.filter(v=>!filter||workloadType(v.work)===filter);
      if(showCrew)body.push(crewRow(date,entries));
      else if(entries.length)body.push(...entries.map(visitRow));
      else if(!all.length&&!filter)body.push(working?vacant(date):emptyRow(date));
    }
    const totals=workloadTypes.map(type=>{
      const count=displayed.filter(v=>v.date.startsWith(month)&&workloadType(v.work)===type).length;
      return '<button data-type="'+type+'" aria-pressed="'+(filter===type)+'"><span>'+type+'</span><strong>'+count+'</strong></button>';
    }).join('');
    const rows=body.join('')||'<tr><td>No matching work this month.</td>'+'<td></td>'.repeat((working?19:columnCount)-1)+'</tr>';
    const title=working?'Project Job Schedule':'System Job Schedule';
    const hint=working?'Select a client to review their proposal or allocate a crew. Click a worker’s column to edit. Dates before '+formatCrmDate(cutoff)+' are read-only.':'Review system proposals and approve jobs for the Project Job Schedule.';
    const heading='<div class="ps-front-head"><div><h2>'+title+'</h2><p>'+hint+'</p></div><button type="button" data-queue>'+(working?'Schedule and calendar':'Job queue')+' <span aria-hidden="true">→</span></button></div>';
    const toolbarEnd=working?'<div class="ps-weeks">'+['Month',...weeks.map((_,i)=>'Week '+(i+1))].map((name,i)=>'<button data-week="'+i+'" aria-pressed="'+(week===i)+'">'+name+'</button>').join('')+'<button data-crew aria-pressed="'+showCrew+'">Who’s working</button></div>':'<div class="ps-key"><span>Assigned</span><span>Blocked</span><span>Approved day</span></div>';
    const sheetTitle=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z')) + (week?' · Week '+week:'')+(showCrew?' · Approved assignments excluding draft edits':' · Team allocations');
    root.innerHTML=heading+'<section class="adm-kpis" aria-label="Monthly workload">'+totals+'</section><div class="ps-tools"><label>Month<input type="month" min="2015-01" value="'+esc(month)+'"></label><label>Type of work<select data-filter><option value="">All work</option>'+workloadTypes.map(t=>'<option'+(t===filter?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+toolbarEnd+'</div>'+(working&&!showCrew?'<form class="ps-allocation"></form><section class="ps-inline" hidden></section>':'')+'<h3 class="ps-sheet-title" id="jobpack-heading">'+sheetTitle+'</h3><div class="adm-top ps-sheet-scrollbar" role="region" aria-label="Scroll schedule columns" tabindex="0"><div></div></div><div class="adm-scroll ps-register ps-month-sheet'+(working?' ps-month-grid':'')+'" tabindex="0"><table aria-labelledby="jobpack-heading">'+tableHead(showCrew?[['Visit',['Date']],...workers]:columns)+'<tbody>'+rows+'</tbody></table></div><p role="status">'+(showCrew?'Availability and saved assignments':working?'Drafts save automatically. Lock to confirm changes.':'System allocations')+'</p>';
    if(working&&!showCrew){
      const pick=allocationBar();
      for(const b of root.querySelectorAll('[data-free]'))b.onclick=()=>pick(b.dataset.free,b.dataset.personName);
    }
    for(const b of root.querySelectorAll('[data-week]'))b.onclick=()=>{week=Number(b.dataset.week);draw();root.querySelector('.ps-month-sheet').scrollTop=0;};
    if(working)root.querySelector('[data-crew]').onclick=()=>{showCrew=!showCrew;draw();};
    root.querySelector('.ps-month-sheet').onclick=e=>{
      const button=e.target.closest('[data-note]');
      if(button)editNote(clients.get(button.dataset.note));
    };
    const host=root.querySelector('.ps-inline');
    if(host)host.addEventListener('close-editor',()=>draw());
    for(const cell of root.querySelectorAll('[data-toggle]'))cell.onclick=()=>{
      const id=cell.closest('tr').querySelector('[data-job-id]').dataset.jobId;
      const host=root.querySelector('.ps-inline');
      if(host.hidden||host.dataset.id!==id)editAllocation(root,clients.get(id),visits,exceptions);
      const button=host.querySelectorAll('tbody tr')[Number(cell.dataset.visitIndex)].querySelector('[data-person="'+cell.dataset.toggle+'"]');
      if(!button.disabled)button.click();
    };
    for(const b of root.querySelectorAll('[data-log]'))b.onclick=()=>{
      editAllocation(root,clients.get(b.dataset.log),visits,exceptions);
      root.querySelector('.ps-inline details').open=true;
    };
    for(const select of root.querySelectorAll('.ps-decision'))select.onchange=()=>{
      const action=select.value;select.selectedIndex=0;
      const job=clients.get(select.dataset.jobId);
      if(action==='project'){location.hash='#install-management/job-scheduling/client/'+encodeURIComponent(job.id);return;}
      decisionDialog(job,action);
    };
    root.querySelector('[type=month]').onchange=e=>{if(e.target.value>='2015-01'){week=0;month=e.target.value;draw();}};
    root.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{filter=filter===b.dataset.type?'':b.dataset.type;draw();});
    root.querySelector('[data-filter]').onchange=e=>{filter=e.target.value;draw();};
    root.querySelector('[data-queue]').onclick=onQueue;
    root.querySelectorAll('[data-explain]').forEach(button=>button.onclick=()=>editReason(button.dataset.explain));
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
    if(working)root.querySelector('.ps-allocation').scrollIntoView({block:'nearest'});
    else selected.scrollIntoView({block:'center',inline:'nearest'});
  }
}
