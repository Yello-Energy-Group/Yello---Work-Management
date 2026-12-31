import {priorities,compareJobs,scheduleState,loadLabel,ofp} from './schedule-priority.js';
import {bindRegisterScroll} from './admin-board.js';
import {soldDate} from './admin-model.js';
import {formatCrmDate} from './crm-standards.js';
import {openClientCard} from './project-client-card.js';
import {releasedJob,makePlan,sydneyToday} from './project-plan.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headings=['Client Name','Status','Priority','Contact Number','Email','Location','Work Type','Sale Date','Job Type','Load Type','Days Allowed','OFP','Allocated Date','Assigned Workers','Creation Log','Last Update'];
const states=['All clients','Proposed','Approved','Locked','Booked'];
const shortDate=value=>value&&Number.isFinite(Date.parse(value))?
  new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',day:'numeric',month:'short',year:'2-digit'}).format(new Date(value)):'Not recorded';
function listRow(r,visits){
  const f=r.fields,job=releasedJob(r),release=r.crossover.submission;
  const lock=r.jobSchedule?.submissionId===release.id?r.jobSchedule:null;
  const original=r.projectPick?.submissionId===release.id&&r.projectPick.proposal||visits;
  const state=scheduleState(r);
  const updated=[release.at,f['Last Update'],f['Last Activity'],...(r.events||[]).map(e=>e.at)]
    .filter(d=>Number.isFinite(Date.parse(d))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
  const values=[f['Client Name']||f['Preferred Name'],f['Contact Number']||f['Contact 1'],f.Email||f['Email 1'],f.Location||f.Suburb,
    f['Work Type']||job.workType,shortDate(soldDate(r)),f['Job Type']||r.contracts?.at(-1)?.systemType||f['System Type'],
    visits.map(loadLabel).join(' / ')||'—',f['Days Allowed']||visits.length||'—',ofp(r),
    visits.map(v=>shortDate(v.date)).join(' / ')||'—',visits.map(v=>v.people.join(', ')).join(' / ')||'—',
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
      (r.schedulePriority==='On Hold'?'':'<a class="ps-list-edit" aria-label="Edit schedule for '+esc(values[0])+'" href="#install-management/job-scheduling/client/'+encodeURIComponent(r.id)+'">Edit</a>')+
      '</td><td><span data-state="'+state+'">'+state+'</span></td>'+
      '<td><select data-priority="'+esc(r.id)+'" aria-label="Priority for '+esc(values[0])+'" data-rank="'+priorities.indexOf(r.schedulePriority||'Normal')+'">'+priorities.map(p=>'<option'+(p===(r.schedulePriority||'Normal')?' selected':'')+'>'+p+'</option>').join('')+'</select></td>'+
      values.slice(1).map(value=>'<td><span>'+esc(value||'Not recorded')+'</span></td>').join('')+'</tr>').join('');
    root.innerHTML='<div class="ps-front-head"><div><h2>List View</h2><p>Choose Edit to set the date and workers in Project Job Schedule.</p></div>'+
      '<a href="#install-management/front-jobs-pick">System Job Schedule →</a></div>'+
      '<section class="adm-kpis" aria-label="Installation schedule">'+states.map(state=>'<button data-filter="'+state+'" aria-pressed="'+(filter===state)+'"><span>'+state+'</span><strong>'+matches.filter(row=>inState(row,state)).length+'</strong></button>').join('')+'</section>'+
      '<form class="ps-tools"><label>Work month<select name="month"><option value="">All months</option>'+months.map(m=>'<option value="'+m+'" '+(month===m?'selected':'')+'>'+new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01'))+'</option>').join('')+'</select></label>'+
      '<label data-name '+(query?'':'hidden')+'>Client Name<input type="search" name="query" value="'+esc(query)+'"></label><button data-search>Search</button><button type="button" data-clear>Clear</button></form>'+
      '<p role="status">'+esc(message)+' '+visible.length+' of '+rows.length+' clients · '+filter+'</p>'+
      '<div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0"><table><thead><tr><th colspan="6">Client details</th><th colspan="8">Installation</th><th colspan="2">Activity</th></tr><tr>'+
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
    for(const b of root.querySelectorAll('[data-client]'))b.onclick=()=>openClientCard(root,rows.find(row=>row.r.id===b.dataset.client).r);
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
  root.textContent='Loading approved clients…';
  try{await load();draw();}catch(error){root.textContent=error.message;}
}
