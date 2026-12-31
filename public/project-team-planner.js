import {scheduleGuide} from './schedule-guide.js';
import {periodControls,scheduleDashboard} from './schedule-dashboard.js';
import {editAllocation} from './schedule-editor.js';

import {mountAllocationPicker} from './allocation-picker.js';
import {focusedInstallId} from './install-steps.js';
import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {rosterWorkers,scheduleCutoff,makePlan,releasedJob,sydneyToday,dayPlus,teams,rosterOpen,rosterColumns,workloadTypes,workloadType} from './project-plan.js';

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
export function renderTeamPlanner(panel,root,records,visits,onQueue,working=false,exceptions={},replan,dayReasons={}){
  const columns=groups;
  const cutoff=scheduleCutoff();
  const focus=focusedInstallId();
  let month=(visits.find(v=>v.job.id===focus)?.date||sydneyToday()).slice(0,7);
  let filter='';
  const clients=new Map(records.map(r=>[r.id,r]));
  function visitRow(v){
    const r=clients.get(v.job.id), name=r.fields['Client Name']||r.fields['Preferred Name'];
    const key=JSON.stringify([r.id,v.date,v.work]);
    const info=clientCardFields(r).map(([label,value])=>label+': '+(value||'Not recorded')).join('\n');
    const assigned=['Matt','Shane','Scott'].map(p=>v.people.includes(p)?p:'');
    for(const members of Object.values(teams))assigned.push(v.people.filter(p=>members.includes(p)).join(', '));
    const technicians=new Set(Object.values(teams).flat());
    const crewSize=v.people.filter(person=>technicians.has(person)).length;
    const load=(crewSize===3?'3':crewSize>3&&crewSize<=6?'3+'+(crewSize-3):'');
    const client=esc(name);
    const dateCell='<td>'+esc(formatCrmDate(v.date))+'</td>';
    const type=workloadType(v.work);
    const plannedDays=new Set(visits.filter(other=>other.job.id===v.job.id&&workloadType(other.work)===type).map(other=>other.date)).size;
    const days=r.fields['Days Allowed']||plannedDays;
    const ofpBalance=r.contracts?.at(-1)?.price?.['OFP Balance'];
    const ofpValue=Number.isFinite(ofpBalance)?aud.format(ofpBalance):'—';
    const details='<button type="button" data-client="'+esc(r.id)+'" title="'+esc(info)+'">Details</button>';
    const pull='<select aria-label="Pull Team in Project Job Schedule" disabled><option>—</option></select>';
    const pending=v.job.step==='front-jobs-pick';
    const status=v.job.priority==='On Hold'?'On Hold':pending?'Review':r.installBooking?'Booked':r.jobSchedule?.reason?'Locked':'Approved';
    const decision='<td><select class="ps-decision" data-job-id="'+esc(r.id)+'" data-state="'+status+'" aria-label="Decision for '+client+'"><option value="" disabled selected>'+status+'</option><option value="review">Review job</option>'+
      (pending&&!working?'<option value="approve">Approved</option>':'')+
      (!working&&!pending?'<option value="project">Open in Projects</option>':'')+'</select>'+'</td>';
    const individual=resourceCells(v.date,assigned);
    return '<tr data-key="'+esc(key)+'">'+decision+'<td>'+esc(type)+'</td><td>'+esc(v.job.workType||'—')+'</td>'+dayCell(v.date)+dateCell+
      '<td>'+esc(load)+'</td><td>'+esc(days)+'</td><td>'+client+'</td><td>'+ofpValue+'</td><td>'+details+'</td>'+individual+'<td>'+pull+'</td></tr>';
  }
  function resourceCells(date,assignments=[]){
    return rosterColumns.map((resource,index)=>{
      const name=assignments[index];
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
      if(v.job.priority==='On Hold'||v.date<cutoff||!r||r.projectCompletion||v.job.step==='front-jobs-pick'||first.has(r.id))continue;
      first.set(r.id,v);
    }
    const proposals=makePlan([...clients.values()].filter(r=>!r.projectCompletion).map(releasedJob),sydneyToday(),exceptions)
      .filter(v=>v.job.step==='front-jobs-pick');
    for(const v of proposals)if(v.date>=cutoff&&!first.has(v.job.id))first.set(v.job.id,v);
    const bar=root.querySelector('.ps-allocation');
    return mountAllocationPicker(bar,{first,clients,visits:[...visits,...proposals],focus,edit(v,start){
      const pending=v.job.step==='front-jobs-pick';
      decisionDialog(clients.get(v.job.id),pending?'approve':'edit',start,pending?proposals:visits);
    }});
  }
  function decisionDialog(record,action,start,source=visits){
    if(working&&['edit','lock'].includes(action))return editAllocation(root,record,visits,exceptions,start,clients);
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
          prefs.week=0;month=entries[0].date.slice(0,7);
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
    const heading='<h3>Day note · '+esc(formatCrmDate(date))+'</h3><p>This note applies to the whole date. Use Scheduling notes in Edit for a client request.</p>';
    dialog.innerHTML=heading+(off||!working||date<cutoff
      ?'<p>'+esc(dayReasons[date]?.reason||(off?'All crews are off roster.':'Awaiting a reason in Project Job Schedule.'))+'</p><form method="dialog"><button autofocus>Close</button></form>'
      :'<form><label>Why was no work allocated on this date?<textarea required maxlength="500" name="reason">'+esc(dayReasons[date]?.reason)+'</textarea></label><p role="status"></p><button type="button">Cancel</button> <button type="submit">Save reason</button></form>');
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
        root.querySelector('[data-who]')?.dispatchEvent(new Event('change'));
        dialog.close();
        root.querySelector('[data-explain="'+date+'"]')?.focus({preventScroll:true});
      }catch(error){submit.disabled=false;form.querySelector('[role=status]').textContent=error.message;}
    };
    dialog.showModal();
  }
  const prefs={week:0,person:'',action:'',day:''};
  let initial=true;
  function projectView(){
    root.innerHTML='<div class="ps-front-head"><h2>Project Job Schedule</h2><a href="#install-management/front-jobs-pick">System Job Schedule →</a></div>'+
      '<div class="ps-dashboard"></div><form class="ps-allocation"></form><section class="ps-inline" hidden></section>'+
      '<div class="ps-tools ps-period-bar"><div class="ps-day-filters">'+
      '<label>Year<select data-year></select></label><label>Month<select data-month></select></label>'+
      '<label>Person<select data-who></select></label><label>Day status<select data-days>'+
      [['','Confirmed visits'],['open','Open days'],['blocked','Blocked days'],['unallocated','Unallocated days']].map(([key,title])=>'<option value="'+key+'" data-label="'+title+'">'+title+'</option>').join('')+
      '</select></label><button type="button" data-reset-period>Reset</button></div><div class="ps-weeks" data-periods></div></div>'+
      '<h3 class="ps-sheet-title" id="jobpack-heading"></h3><div class="adm-top ps-sheet-scrollbar"><div></div></div><div class="adm-scroll ps-register ps-month-sheet ps-month-grid" tabindex="0"></div>';
    const open=r=>{
      if(!r)return;
      if(r.schedulePause?.submissionId===r.crossover.submission.id){
        return editAllocation(root,r,[],exceptions);
      }
      if(r.schedulePriority==='On Hold'){
        const host=root.querySelector('.ps-inline');
        host.hidden=false;host.innerHTML='<p>Change the priority in <a href="#install-management/list-view">List View</a> to resume this job.</p>';return;
      }
      if(visits.some(v=>v.job.id===r.id))decisionDialog(r,'edit');
      else {
        const picker=root.querySelector('.ps-allocation');
        if(picker.elements.client.value===r.id)picker.requestSubmit();
      }
    };
    allocationBar();
    const heading=root.querySelector('.ps-front-head');
    heading.insertAdjacentHTML('beforeend','<button type="button" data-notes>Day notes</button><button type="button" data-guide>How to use this page</button>');
    const showNotes=()=>{
      prefs.week=0;prefs.person='';prefs.day='unallocated';
      dashboard();
      root.querySelector('.ps-month-sheet').scrollTo(0,0);
      root.querySelector('.ps-period-bar').scrollIntoView({block:'start'});
    };
    heading.querySelector('[data-notes]').onclick=showNotes;
    heading.querySelector('[data-guide]').onclick=()=>scheduleGuide(root,showNotes);
    root.querySelector('.ps-dashboard').onclick=e=>{
      const button=e.target.closest('[data-client]');
      if(button)openClientCard(root,clients.get(button.dataset.client));
    };
    const dashboard=()=>scheduleDashboard(root,clients,visits,exceptions,month,prefs,open,dayReasons,()=>{
      bindRegisterScroll(root);panel._adminResize=root._adminResize;
    });
    const dates=[...visits.map(v=>v.date),...Object.keys(exceptions),...Object.keys(dayReasons),
      ...[...clients.values()].flatMap(r=>[r.installBooking?.date,r.jobSchedule?.date]).filter(Boolean)];
    periodControls(root,month,dates,(value,reset)=>{
      month=value;prefs.week=0;
      if(reset){prefs.person='';prefs.day='';}
      dashboard();root.querySelector('.ps-month-sheet').scrollTo(0,0);
    });
    dashboard();
    root.querySelector('.ps-month-sheet').onclick=e=>{
      const explain=e.target.closest('[data-explain]');
      if(explain)return editReason(explain.dataset.explain);
      const button=e.target.closest('[data-client]');
      if(button)openClientCard(root,clients.get(button.dataset.client));
    };
    root.querySelector('.ps-inline').addEventListener('draft-saved',dashboard);
    root.querySelector('.ps-inline').addEventListener('close-editor',()=>{dashboard();allocationBar();});
    if(initial&&focus&&clients.has(focus)){initial=false;open(clients.get(focus));}
  }
  function draw(){
    if(working)return projectView();
    const previousSheet=root.querySelector('.ps-month-sheet');
    const {scrollLeft=0,scrollTop=0}=previousSheet??{};
    const body=[];
    for(let date=month+'-01';date.startsWith(month);date=dayPlus(date,1)){
      const all=visits.filter(v=>v.date===date&&clients.has(v.job.id));
      const entries=all.filter(v=>!filter||workloadType(v.work)===filter);
      if(entries.length)body.push(...entries.map(visitRow));
      else if(!all.length&&!filter)body.push(emptyRow(date));
    }
    const totals=workloadTypes.map(type=>{
      const count=visits.filter(v=>v.date.startsWith(month)&&workloadType(v.work)===type).length;
      return '<button data-type="'+type+'" aria-pressed="'+(filter===type)+'"><span>'+type+'</span><strong>'+count+'</strong></button>';
    }).join('');
    const rows=body.join('')||'<tr><td>No matching work this month.</td>'+'<td></td>'.repeat(columnCount-1)+'</tr>';
    const title=working?'Project Job Schedule':'System Job Schedule';
    const hint=working?'Select a client to review their proposal or allocate a crew. Click a worker’s column to edit. Dates before '+formatCrmDate(cutoff)+' are read-only.':'Review system proposals and approve jobs for the Project Job Schedule.';
    const heading='<div class="ps-front-head"><div><h2>'+title+'</h2><p>'+hint+'</p></div><button type="button" data-queue>'+(working?'Schedule and calendar':'Job queue')+' <span aria-hidden="true">→</span></button></div>';
    const toolbarEnd='<div class="ps-key"><span>Assigned</span><span>Blocked</span><span>Approved day</span></div>';
    const sheetTitle=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'))+' · Team allocations';
    root.innerHTML=heading+'<section class="adm-kpis" aria-label="Monthly workload">'+totals+'</section><div class="ps-tools"><label>Month<input type="month" min="2015-01" value="'+esc(month)+'"></label><label>Type of work<select data-filter><option value="">All work</option>'+workloadTypes.map(t=>'<option'+(t===filter?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+toolbarEnd+'</div>'+'<h3 class="ps-sheet-title" id="jobpack-heading">'+sheetTitle+'</h3><div class="adm-top ps-sheet-scrollbar" role="region" aria-label="Scroll schedule columns" tabindex="0"><div></div></div><div class="adm-scroll ps-register ps-month-sheet'+(working?' ps-month-grid':'')+'" tabindex="0"><table aria-labelledby="jobpack-heading">'+tableHead(columns)+'<tbody>'+rows+'</tbody></table></div><p role="status">'+'System allocations</p>';
    for(const select of root.querySelectorAll('.ps-decision'))select.onchange=()=>{
      const action=select.value;select.selectedIndex=0;
      const job=clients.get(select.dataset.jobId);
      if(action==='project'){location.hash='#install-management/job-scheduling/client/'+encodeURIComponent(job.id);return;}
      decisionDialog(job,action);
    };
    root.querySelector('[type=month]').onchange=e=>{if(e.target.value>='2015-01'){month=e.target.value;draw();}};
    root.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{filter=filter===b.dataset.type?'':b.dataset.type;draw();});
    root.querySelector('[data-filter]').onchange=e=>{filter=e.target.value;draw();};
    root.querySelector('[data-queue]').onclick=onQueue;
    root.querySelectorAll('[data-explain]').forEach(button=>button.onclick=()=>editReason(button.dataset.explain));
    root.querySelectorAll('[data-client]').forEach(b=>b.onclick=()=>openClientCard(root,clients.get(b.dataset.client)));
    root.querySelector('.ps-month-sheet').scrollTo(scrollLeft,scrollTop);
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
  if(working)return;
  const selected=[...root.querySelectorAll('.ps-decision')].find(b=>b.dataset.jobId===focus);
  if(selected){
    selected.closest('tr').classList.add('ps-focused');
    selected.scrollIntoView({block:'center',inline:'nearest'});
  }
}
