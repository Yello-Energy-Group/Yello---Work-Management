import {scheduleGuide} from './schedule-guide.js';
import {periodControls,scheduleDashboard,periodTotals,periodCard,visitHead,visitCells} from './schedule-dashboard.js';
import {editAllocation} from './schedule-editor.js';

import {mountAllocationPicker} from './allocation-picker.js';
import {focusedInstallId} from './install-steps.js';
import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {rosterWorkers,scheduleCutoff,makePlan,releasedJob,sydneyToday,dayPlus,monday,rosterOpen,workloadTypes,workloadType} from './project-plan.js';

import {formatCrmDate} from './crm-standards.js';

import {loadLabel,loadOptions,ofp,scheduleState} from './schedule-priority.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderTeamPlanner(panel,root,records,visits,onQueue,working=false,exceptions={},replan,dayReasons={}){
  let loadFilter='',dateFilter='';
  const dateOptions=[['','All dates'],['Open','Open'],['Locked','Locked'],['Blocked','Blocked']];
  // Classify the entire date before applying work or load filters.
  const assignedDates=new Set(visits.map(v=>v.date));
  const dateStatus=date=>assignedDates.has(date)?'Locked':
    rosterWorkers.some(person=>rosterOpen(person,date,exceptions))?'Open':'Blocked';
  const matchesDate=date=>!dateFilter||dateStatus(date)===dateFilter;
  const emptyDatesOnly=()=>dateFilter==='Open'||dateFilter==='Blocked';
  const dateBadge=date=>'<b class="ps-status" data-state="'+dateStatus(date)+'">'+dateStatus(date)+'</b>';
  const cutoff=scheduleCutoff();
  const focus=focusedInstallId();
  let month=(visits.find(v=>v.job.id===focus)?.date||sydneyToday()).slice(0,7);
  let filter='';
  const clients=new Map(records.map(r=>[r.id,r]));
  function visitRow(v){
    const r=clients.get(v.job.id), name=r.fields['Client Name']||r.fields['Preferred Name'];
    const info=clientCardFields(r).map(([label,value])=>label+': '+(value||'Not recorded')).join('\n');
    const type=workloadType(v.work);
    const plannedDays=new Set(visits.filter(other=>other.job.id===v.job.id&&workloadType(other.work)===type).map(other=>other.date)).size;
    const days=r.fields['Days Allowed']||plannedDays;
    const details='<button type="button" data-client="'+esc(r.id)+'" title="'+esc(info)+'">Details</button>';
    const pending=v.job.step==='front-jobs-pick';
    const jobStatus=scheduleState(r);
    const decision=pending&&jobStatus==='Proposed'?'<button type="button" class="ps-send" data-job-id="'+esc(r.id)+'" aria-haspopup="dialog">Send to Schedule</button>':'—';
    const client='<div class="ps-visit-client"><strong>'+esc(name)+'</strong></div>';
    const badge=dateBadge(v.date);
    return '<tr data-visit="'+esc(r.id)+'">'+visitCells(v.date,badge,client,ofp(r),details,decision,type,days,v.job.workType||'—',loadLabel(v),prefs.week)+resourceCells(v.date,v.people)+'</tr>';
  }
  function resourceCells(date,assignments=[]){
    return rosterWorkers.map((person,index)=>{
      const open=rosterOpen(person,date,exceptions);
      const approved=open&&!rosterOpen(person,date);
      const content=!open?'<b class="ps-absent" title="Blocked">—</b>':assignments.includes(person)?'<b class="ps-check" title="'+person+' assigned">✓</b>':'';
      return '<td class="'+([0,3].includes(index)?'ps-start ':'')+(approved?'ps-approved-day':'')+'">'+content+'</td>';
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
    const title=approve?'Send to Project Job Schedule?':'Review job';
    dialog.innerHTML='<form><h3>'+title+'</h3><h4>'+esc(name)+'</h4>'+
      entries.map(v=>{
        const proposed=original?.find(p=>p.work===v.work);
        return '<div class="ps-visit"><div><b>'+esc(v.work)+'</b><small>'+esc(v.people.join(', '))+'</small>'+
          (working&&proposed&&proposed.date!==v.date?'<small>System date · '+esc(formatCrmDate(proposed.date))+'</small>':'')+'</div>'+
          '<strong>'+esc(formatCrmDate(v.date))+'</strong></div>';
      }).join('')+
      (working&&prior?.reason?'<p>Last locked by '+esc(prior.by)+' · '+esc(prior.reason)+'</p>':'')+
      (approve?'<p>Send all visits with the proposed dates and crew. You can make changes in Projects before locking. This does not book the client.</p>':review?'':'<label>Reason for locking<textarea name="reason" required maxlength="500" placeholder="Explain why these dates were chosen"></textarea></label>')+
      '<p role="alert"></p><footer><button type="button">'+(review?'Close':'Cancel')+'</button>'+
      (review?'':'<button type="submit">'+(approve&&working?'Approve and assign workers':approve?'Send to Schedule':'Lock schedule')+'</button>')+'</footer></form>';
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
    const note='<button type="button" class="ps-day-note" data-explain="'+date+'" title="'+esc(explanation)+'">'+esc(entry?.reason||'Day note')+'</button>';
    return '<tr class="ps-open-day">'+visitCells(date,dateBadge(date),note,'','','','','','','',prefs.week)+resourceCells(date)+'</tr>';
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
    root.classList.add('ps-project-view');
    root.innerHTML='<div class="ps-front-head"><h2>Project Job Schedule</h2><a href="#install-management/front-jobs-pick">System Job Schedule →</a></div>'+
      '<div class="ps-dashboard"></div><div class="ps-picker-panel"><h3>Choose a client to schedule</h3><form class="ps-allocation"></form></div><section class="ps-inline" hidden></section>'+
      '<div class="ps-tools ps-period-bar"><h3>Schedule filters and weekly totals</h3><div class="ps-day-filters">'+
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
    const today=sydneyToday(),first=month+'-01',weeks=[];
    for(let d=monday(first);!weeks.length||d.startsWith(month);d=dayPlus(d,7))weeks.push(d);
    const matches=v=>matchesDate(v.date)&&(!filter||workloadType(v.work)===filter)&&(!loadFilter||loadLabel(v)===loadFilter);
    const filtered=visits.filter(matches);
    const totals=periodTotals(filtered,clients,month,weeks,'',true);
    const todayJobs=filtered.filter(v=>v.date===today);
    const now=periodTotals(todayJobs,clients,today,[today],'')[0];
    const card=(title,i,total)=>periodCard(title,total,'data-week="'+i+'"',prefs.week===i);
    const periods=card('Today',-1,now)+weeks.map((_,i)=>card('Week '+(i+1),i+1,totals[i+1])).join('')+card('Month total',0,totals[0]);
    const start=prefs.week===-1?today:weeks[prefs.week-1]||first;
    const body=[];
    const end=prefs.week?dayPlus(start,prefs.week===-1?1:7):null;
    for(let date=start;end?date<end:date.startsWith(month);date=dayPlus(date,1)){
      const entries=filtered.filter(v=>v.date===date);
      if(entries.length)body.push(...entries.map(visitRow));
      else if(!assignedDates.has(date)&&(prefs.week>0||(!filter&&!loadFilter&&matchesDate(date))))body.push(emptyRow(date));
      else if(prefs.week>0){
        const people=visits.filter(v=>v.date===date).flatMap(v=>v.people);
        body.push('<tr>'+visitCells(date,dateBadge(date),'Jobs hidden by filters','','','','','','','',prefs.week)+resourceCells(date,people)+'</tr>');
      }
    }
    const totalsHtml=workloadTypes.map(type=>{
      const count=visits.filter(v=>v.date.startsWith(month)&&workloadType(v.work)===type).length;
      return '<button data-type="'+type+'" aria-pressed="'+(filter===type)+'"><span>'+type+'</span><strong>'+count+'</strong></button>';
    }).join('');
    const rows=body.join('')||'<tr><td class="ps-empty" colspan="'+(11+rosterWorkers.length)+'">No dates match your filters.</td></tr>';
    const options=(items,value)=>items.map(t=>'<option'+(t===value?' selected':'')+'>'+esc(t)+'</option>').join('');
    const title=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(first+'T12:00Z'));
    root.innerHTML='<div class="ps-front-head"><div><h2>System Job Schedule</h2><p>Check the job details, then send all visits to Projects to adjust and lock.</p></div>'+
      '<div class="ps-system-actions"><button type="button" data-guide>How to use this page</button><button type="button" data-queue>Job queue →</button></div></div>'+
      '<section class="adm-kpis" aria-label="Monthly workload">'+totalsHtml+'</section>'+
      '<div class="ps-tools ps-period-bar"><div class="ps-day-filters ps-system-filters"><label>Month<input type="month" min="2015-01" value="'+esc(month)+'"></label>'+
      '<label>Date Status<select data-date-status>'+dateOptions.map(([value,label])=>'<option value="'+value+'"'+(dateFilter===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
      '<label>Load Type<select data-load><option value="">All loads</option>'+options([...new Set([...loadOptions,...visits.map(loadLabel)])],loadFilter)+'</select></label>'+
      '<div class="ps-key"><span>Assigned</span><span>Blocked</span><span>Approved day</span></div></div><div class="ps-weeks">'+periods+'</div></div>'+
      '<h3 class="ps-sheet-title" id="jobpack-heading">'+title+' · '+(prefs.week===-1?'Today':prefs.week?'Week '+prefs.week:'Full month')+'</h3>'+
      '<div class="adm-top ps-sheet-scrollbar" role="region" aria-label="Scroll schedule columns" tabindex="0"><div></div></div>'+
      '<div class="adm-scroll ps-register ps-month-sheet ps-month-grid ps-calendar" tabindex="0"><table class="ps-visits" aria-labelledby="jobpack-heading">'+visitHead(rosterWorkers,'Decision')+'<tbody>'+rows+'</tbody></table></div>';
    for(const button of root.querySelectorAll('[data-job-id]'))button.onclick=()=>decisionDialog(clients.get(button.dataset.jobId),'approve');
    for(const button of root.querySelectorAll('[data-week]'))button.onclick=()=>{
      prefs.week=Number(button.dataset.week);
      if(prefs.week>0)filter=loadFilter=dateFilter='';
      if(prefs.week===-1)month=today.slice(0,7);
      draw();
    };
    root.querySelector('[type=month]').onchange=e=>{if(e.target.value>='2015-01'){month=e.target.value;prefs.week=0;draw();}};
    root.querySelector('[data-load]').onchange=e=>{loadFilter=e.target.value;if(loadFilter&&emptyDatesOnly())dateFilter='';draw();};
    root.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{filter=filter===b.dataset.type?'':b.dataset.type;if(filter&&emptyDatesOnly())dateFilter='';draw();});
    root.querySelector('[data-date-status]').onchange=e=>{dateFilter=e.target.value;if(emptyDatesOnly()){filter='';loadFilter='';}draw();};
    root.querySelector('[data-guide]').onclick=()=>scheduleGuide(root);
    root.querySelector('[data-queue]').onclick=onQueue;
    root.querySelectorAll('[data-explain]').forEach(button=>button.onclick=()=>editReason(button.dataset.explain));
    root.querySelectorAll('[data-client]').forEach(b=>b.onclick=()=>openClientCard(root,clients.get(b.dataset.client)));

    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
  if(working)return;
  const selected=[...root.querySelectorAll('[data-visit]')].find(b=>b.dataset.visit===focus);
  if(selected){
    selected.closest('tr').classList.add('ps-focused');
    selected.scrollIntoView({block:'center',inline:'nearest'});
  }
}
