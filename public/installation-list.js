import {priorities,compareJobs,changes} from './schedule-priority.js';
import {bindRegisterScroll} from './admin-board.js';
import {soldDate} from './admin-model.js';
import {formatCrmDate} from './crm-standards.js';
import {crewOptions} from './installation-crews.js';
import {scheduleCutoff,rosterOpen,releasedJob,makePlan,sydneyToday} from './project-plan.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headings=['Client Name','Status','Priority','Contact Number','Email','Location','Work Type','Sale Date','Job Type','Creation Log','Last Update'];
const states=['All clients','Proposed','Approved','Locked','Booked'];
const shortDate=value=>value&&Number.isFinite(Date.parse(value))?
  new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',day:'numeric',month:'short',year:'2-digit'}).format(new Date(value)):'Not recorded';
function listRow(r,visits){
  const f=r.fields,job=releasedJob(r),release=r.crossover.submission;
  const lock=r.jobSchedule?.submissionId===release.id?r.jobSchedule:null;
  const original=r.projectPick?.submissionId===release.id&&r.projectPick.proposal||visits;
  const state=r.installBooking?'Booked':lock?.reason?'Locked':job.step==='front-jobs-pick'?'Proposed':'Approved';
  const updated=[release.at,f['Last Update'],f['Last Activity'],...(r.events||[]).map(e=>e.at)]
    .filter(d=>Number.isFinite(Date.parse(d))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
  const values=[f['Client Name']||f['Preferred Name'],f['Contact Number']||f['Contact 1'],f.Email||f['Email 1'],f.Location||f.Suburb,
    f['Work Type']||job.workType,shortDate(soldDate(r)),f['Job Type']||r.contracts?.at(-1)?.systemType||f['System Type'],
    (f['Creation Log']&&!Number.isFinite(Date.parse(f['Creation Log']))?f['Creation Log']:shortDate(f['Creation Log']||f['Creation Date']||release.at)),shortDate(updated)];
  return {r,job,state,lock,visits,original,values};
}

export async function mountInstallationList(panel){
  const root=document.createElement('section');
  root.className='adm project-schedule ps-list';
  panel.replaceChildren(root);
  let exceptions={},rows=[],filter='All clients',query='',month='';
  async function load(){
    const response=await fetch('/api/job-management',{cache:'no-store'});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not load the installation list.');
    exceptions=data.rosterExceptions||{};
    const active=data.records.filter(r=>!r.projectCompletion);
    const visits=makePlan(active.map(releasedJob),sydneyToday(),data.rosterExceptions);
    rows=active.map(r=>listRow(r,visits.filter(v=>v.job.id===r.id)))
      .sort((a,b)=>compareJobs(a.job,b.job)||String(a.visits[0]?.date||'').localeCompare(String(b.visits[0]?.date||'')));
  }
  function draw(message=''){
    if(!root.isConnected)return;
    const months=[...new Set(rows.flatMap(row=>row.visits.map(v=>v.date.slice(0,7))).concat(month||[]))].sort();
    const matches=rows.filter(row=>(!month||row.visits.some(v=>v.date.startsWith(month)))&&
      String(row.values[0]||'').toLowerCase().includes(query.toLowerCase()));
    const inState=(row,state)=>state==='All clients'||row.state===state;
    const visible=matches.filter(row=>inState(row,filter));
    const body=visible.map(({r,state,values})=>'<tr><td><button class="ps-name" data-client="'+esc(r.id)+'">'+esc(values[0])+'</button>'+
      (state==='Booked'||r.schedulePriority==='On Hold'?'':'<a class="ps-list-edit" aria-label="Edit schedule for '+esc(values[0])+'" href="#install-management/job-scheduling/client/'+encodeURIComponent(r.id)+'">Edit</a>')+
      '</td><td><span data-state="'+state+'">'+state+'</span></td>'+
      '<td><select data-priority="'+esc(r.id)+'" aria-label="Priority for '+esc(values[0])+'" data-rank="'+priorities.indexOf(r.schedulePriority||'Normal')+'">'+priorities.map(p=>'<option'+(p===(r.schedulePriority||'Normal')?' selected':'')+'>'+p+'</option>').join('')+'</select></td>'+
      values.slice(1).map(value=>'<td><span>'+esc(value||'Not recorded')+'</span></td>').join('')+'</tr>').join('');
    root.innerHTML='<div class="ps-front-head"><div><h2>List View</h2><p>Choose Edit to set the date and workers in Project Job Schedule.</p></div>'+
      '<a href="#install-management/front-jobs-pick">System Job Schedule →</a></div>'+
      '<section class="adm-kpis" aria-label="Installation schedule">'+states.map(state=>'<button data-filter="'+state+'" aria-pressed="'+(filter===state)+'"><span>'+state+'</span><strong>'+matches.filter(row=>inState(row,state)).length+'</strong></button>').join('')+'</section>'+
      '<form class="ps-tools"><label>Work month<select name="month"><option value="">All months</option>'+months.map(m=>'<option value="'+m+'" '+(month===m?'selected':'')+'>'+new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01'))+'</option>').join('')+'</select></label>'+
      '<label data-name '+(query?'':'hidden')+'>Client Name<input type="search" name="query" value="'+esc(query)+'"></label><button data-search>Search</button><button type="button" data-clear>Clear</button></form>'+
      '<p role="status">'+esc(message)+' '+visible.length+' of '+rows.length+' clients · '+filter+'</p>'+
      '<div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0"><table><thead><tr><th colspan="6">Client details</th><th colspan="3">Installation</th><th colspan="2">Activity</th></tr><tr>'+
      headings.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
    root.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      const label=root.querySelector('[data-name]');
      if(label.hidden){label.hidden=false;label.querySelector('input').focus();return;}
      const form=new FormData(e.target);
      query=form.get('query').trim();month=form.get('month');draw();
    };
    root.querySelector('[name=month]').onchange=e=>{month=e.target.value;draw();};
    root.querySelector('[data-clear]').onclick=()=>{filter=states[0];month=query='';draw();};
    for(const b of root.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=filter===b.dataset.filter?states[0]:b.dataset.filter;draw();};
    for(const b of root.querySelectorAll('[data-client]'))b.onclick=()=>open(rows.find(row=>row.r.id===b.dataset.client));
    for(const field of root.querySelectorAll('[data-priority]'))field.onchange=async()=>{
      const row=rows.find(item=>item.r.id===field.dataset.priority);
      field.disabled=true;
      try{
        const response=await fetch('/api/job-workspace/'+encodeURIComponent(row.r.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'schedule-priority',priority:field.value,revision:row.r.revision})});
        if(!response.ok)throw Error((await response.json()).error);
        await load();draw('Priority saved');
      }catch(e){field.value=row.job.priority;field.disabled=false;root.querySelector('[role=status]').textContent=e.message;}
    };
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  function open({r,job,state,original,visits,values,lock}){
    if(job.priority==='On Hold'||changes(r)>=3||r.scheduleDraft){
      if(job.priority==='On Hold'){root.querySelector('[role=status]').textContent='Change the priority to resume scheduling.';return;}
      location.hash='#install-management/job-scheduling/client/'+encodeURIComponent(r.id);return;
    }
    const pending=job.step==='front-jobs-pick',locked=state==='Locked',booked=state==='Booked';
    const cutoff=scheduleCutoff();
    const archived=!pending&&visits.every(v=>v.date<cutoff);
    const edit=!archived&&!pending&&!locked&&!booked;
    const choices=visits.map(v=>crewOptions(job,v));
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog ps-decision-dialog';
    dialog.setAttribute('aria-label','Schedule '+values[0]);
    dialog.innerHTML='<form><h3>'+esc(values[0])+'</h3><p>'+esc(values[3])+' · '+esc(values[6])+'</p>'+
      '<b>System Job Schedule</b>'+original.map(v=>'<div class="ps-visit"><div>'+esc(v.work)+'<small>'+esc(v.people.join(', '))+'</small></div><strong>'+formatCrmDate(v.date)+'</strong></div>').join('')+
      (pending?'<p>Approve this proposal to choose the project team and dates.</p>':'<b>Project Job Schedule · '+state+'</b>'+
      visits.map((v,i)=>edit?'<fieldset><legend>'+esc(v.work)+'</legend><label>Team<select name="crew" required>'+choices[i].map((c,k)=>'<option value="'+k+'">'+esc(c.label)+'</option>').join('')+'</select></label>'+
        '<label>Work date<input type="date" name="date" required value="'+esc(v.date)+'"></label></fieldset>':
        '<div class="ps-visit"><div>'+esc(v.work)+'<small>'+esc(v.people.join(', '))+'</small></div><strong>'+formatCrmDate(v.date)+'</strong></div>').join(''))+
      (!pending?'<a href="#install-management/job-scheduling/client/'+encodeURIComponent(r.id)+'">View in Project Job Schedule →</a>':'')+
      (lock?.reason?'<p>Locked by '+esc(lock.by)+' · '+esc(lock.reason)+'</p>':'')+
      (archived?'<p>Schedules older than two months are read-only.</p>':booked?'<p>Client booking confirmed.</p>':pending?'':'<label>Reason for '+(locked?'unlocking':'locking')+'<textarea name="reason" maxlength="500" required></textarea></label>')+
      '<p role="alert"></p><footer><button type="button">Close</button>'+(booked||archived?'':'<button type="submit">'+(pending?'Approve for Projects':locked?'Unlock schedule':'Lock schedule')+'</button>')+'</footer></form>';
    root.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
    if(edit){
      const busy=new Map();
      for(const other of rows)if(other.r.id!==r.id)for(const v of other.job.saved){
        if(!busy.has(v.date))busy.set(v.date,new Set());
        for(const person of v.people)busy.get(v.date).add(person);
      }
      dialog.querySelectorAll('fieldset').forEach((field,i)=>{
        const date=field.querySelector('input'),team=field.querySelector('select');
        if(visits[i].date<cutoff){
          date.readOnly=true;
          team.replaceChildren(new Option(visits[i].people.join(', '),'0'));
          return;
        }
        date.min=cutoff;
        const hint=document.createElement('small');
        field.append(hint);
        function refresh(){
          const before=team.value;
          const options=choices[i].map((choice,k)=>({choice,k})).filter(({choice})=>
            date.value&&choice.people.every(p=>rosterOpen(p,date.value,exceptions)&&!busy.get(date.value)?.has(p)));
          const keep=options.some(({k})=>String(k)===before);
          team.replaceChildren();
          if(!keep)team.add(new Option(options.length?'Choose an available team':'No available team',''));
          for(const {choice,k} of options)team.add(new Option(choice.label,String(k)));
          team.value=keep?before:'';
          hint.textContent=options.length?'':'Choose another date or check Team Availability.';
        }
        date.oninput=refresh;date.onchange=refresh;refresh();
      });
    }
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();
      const form=new FormData(e.target),submit=e.target.querySelector('[type=submit]');
      const body={revision:r.revision,reason:form.get('reason'),action:pending?'front-jobs-pick':locked?'unlock-schedule':'schedule'};
      if(pending)body.proposal=visits.map(({date,work,people})=>({date,work,people}));
      if(edit){
        body.visitDates=form.getAll('date');
        body.visitCrews=form.getAll('crew').map((k,i)=>choices[i][k].people);
        const finish=visits.find(v=>v.work==='Installation')||visits.at(-1);
        const index=visits.indexOf(finish);
        body.date=body.visitDates[index];body.crew=body.visitCrews[index].join(', ');
      }
      submit.disabled=true;
      try{
        const response=await fetch('/api/job-workspace/'+encodeURIComponent(r.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        if(!response.ok)throw Error((await response.json()).error||'Could not save the schedule.');
        await load();
        if(!root.isConnected)return;
        dialog.close();
        draw(values[0]+' · '+(pending?'Approved':locked?'Unlocked':'Schedule locked')+'.');
        if(pending||locked)open(rows.find(row=>row.r.id===r.id));
      }catch(error){dialog.querySelector('[role=alert]').textContent=error.message;submit.disabled=false;}
    };
  }
  root.textContent='Loading approved clients…';
  try{await load();draw();}catch(error){root.textContent=error.message;}
}
