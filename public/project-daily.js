import {openClientCard} from './project-client-card.js';
import {installStep,installSteps} from './install-steps.js';
import {formatCrmDate} from './crm-standards.js';
import {dayPlus,monday} from './project-plan.js';
import {bindRegisterScroll} from './admin-board.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const buckets={all:'All active',risk:'Dates at risk',pick:'Ready to pick',calls:'Client calls due',partial:'Partial returns',handover:'Awaiting handover',backlog:'Beyond four weeks'};
export function dailyRows(records,visits,today){
  const first=monday(today),end=dayPlus(first,28),callEnd=dayPlus(first,14);
  return records.filter(r=>installStep(r)!=='handed-over').map(r=>{
    const step=installStep(r),visit=visits.find(v=>v.job.id===r.id),partial=!!r.partialCompletion&&!r.projectCompletion;
    const date=r.installBooking?.date||visit?.date||r.projectCompletion?.installDate||'';
    const tags=['all'];
    let next='Review proposed schedule';
    if(step==='front-jobs-pick'){tags.push('pick');next='Review proposed allocation';}
    if(step==='job-booking'){
      if(date<callEnd){tags.push('calls');next=date<today?'Contact client and revise date':'Call to confirm booking';}
      else next='Await confirmation window';
    }
    if(step==='installation')next='Record installation outcome';
    if(partial){tags.push('partial');next='Review unfinished work';}
    if(step==='handover-install'){tags.push('handover');next='Complete handover';}
    if(date>=end&&!r.projectCompletion)tags.push('backlog');
    if(partial||(!r.projectCompletion&&date&&(date<today||(date===today&&step!=='installation'))))tags.push('risk');
    return {r,step,date,tags,next,type:step==='handover-install'?'Handover':visit?.work||'Installation',workType:r.fields['Work Type']||visit?.job.workType||'Review scope',crew:(r.installTeam?.bookingAt===r.installBooking?.at?r.installTeam?.crew:null)||(r.jobSchedule?.submissionId===r.crossover.submission.id?r.jobSchedule.crew:null)||visit?.people.join(', '),status:partial?'Partially installed':installSteps.find(([id])=>id===step)?.[1]};
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type)||a.workType.localeCompare(b.workType)||a.r.id.localeCompare(b.r.id));
}

export function renderDaily(panel,root,rows,onPlanner){
  let active='all',query='';
  function draw(){
    const matches=rows.filter(({r})=>[r.fields['Client Name'],r.fields['Preferred Name'],r.fields['Sale ID'],r.fields.Suburb].some(v=>String(v||'').toLowerCase().includes(query)));
    const visible=matches.filter(row=>row.tags.includes(active));
    const buttons=Object.entries(buckets).map(([key,label])=>'<button data-bucket="'+key+'" aria-pressed="'+(active===key)+'"><span>'+label+'</span><strong>'+matches.filter(v=>v.tags.includes(key)).length+'</strong></button>').join('');
    const body=visible.map(({r,step,status,date,next,crew,tags,type,workType})=>{
      const f=r.fields,id=encodeURIComponent(r.id);
      const target=step;
      const action='<a href="#install-management/'+target+'/client/'+id+'">'+esc(next)+'</a>';
      return '<tr><td>'+esc(formatCrmDate(date))+'</td><td>'+esc(type)+'</td><td>'+esc(workType)+'</td><td><button class="ps-name" data-card="'+esc(r.id)+'">'+esc(f['Client Name']||f['Preferred Name'])+'</button>'+(f['Contact 1']?' <a aria-label="Phone client" href="tel:'+esc(String(f['Contact 1']).replace(/[^+0-9]/g,''))+'">☎</a>':'')+(f['Email 1']?' <a aria-label="Email client" href="mailto:'+esc(encodeURIComponent(f['Email 1']))+'">✉</a>':'')+'</td><td>'+esc(status)+(tags.includes('risk')?' <strong>· Review</strong>':'')+'</td><td>'+action+'</td><td>'+esc(crew||'Pending')+'</td><td>'+esc(f.Suburb||'—')+'</td><td>'+esc(f['Sale ID'])+'</td></tr>';
    }).join('');
    root.innerHTML='<h2>System Job Schedule</h2><button type="button" data-planner>Monthly team planner</button><section class="adm-kpis" aria-label="Daily queues">'+buttons+'</section><form class="ps-tools" data-search><label>Client, sale ID or suburb<input name="query" type="search" value="'+esc(query)+'"></label><button>Search</button><button type="button" data-clear>Clear</button></form><p role="status">'+visible.length+' of '+rows.length+' active jobs · '+buckets[active]+'</p><div class="adm-top"><div></div></div><div class="adm-scroll ps-register" tabindex="0"><table><thead><tr>'+['Work Date','Type of Work','Work Type','Client Name','Status','Next Action','Crew','Suburb','Sale ID'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
    root.querySelector('[data-planner]').onclick=onPlanner;
    root.querySelector('[data-search]').onsubmit=e=>{e.preventDefault();e.stopPropagation();query=new FormData(e.target).get('query').trim().toLowerCase();draw();};
    root.querySelector('[data-clear]').onclick=()=>{query='';active='all';draw();};
    root.querySelectorAll('[data-bucket]').forEach(b=>b.onclick=()=>{active=b.dataset.bucket===active?'all':b.dataset.bucket;draw();});
    root.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>openClientCard(root,rows.find(row=>row.r.id===b.dataset.card).r));
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
}
