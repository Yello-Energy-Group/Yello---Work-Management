import {rosterWorkers,dayPlus,monday,releasedJob,rosterOpen} from './project-plan.js';
import {scheduleState,loadLabel,ofp} from './schedule-priority.js';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const label=d=>new Date(d+'T12:00Z').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});

const currency=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
// One OFP per order, attributed to its installation or final scheduled visit.
export function periodTotals(visits,clients,month,weeks,person){
  const finish=new Map();
  for(const v of visits){
    const prior=finish.get(v.job.id);
    if(!prior||v.work==='Installation'||prior.work!=='Installation'&&v.date>prior.date)finish.set(v.job.id,v);
  }
  const totals=Array.from({length:weeks.length+1},()=>({jobs:0,cents:0,missing:0}));
  for(const [id,v] of finish){
    if(!v.date.startsWith(month)||person&&!v.people.includes(person))continue;
    const value=clients.get(id).contracts?.at(-1)?.price?.['OFP Balance'];
    for(const i of [0,weeks.findIndex(start=>v.date>=start&&v.date<dayPlus(start,7))+1]){
      totals[i].jobs++;
      if(Number.isFinite(value))totals[i].cents+=Math.round(value*100);
      else totals[i].missing++;
    }
  }
  return totals;
}
export function scheduleDashboard(root,clients,visits,exceptions,month,prefs,edit,dayReasons){
  const dash=root.querySelector('.ps-dashboard'),sheet=root.querySelector('.ps-month-sheet');
  const weeks=[],first=month+'-01';
  for(let d=monday(first);!weeks.length||d.startsWith(month);d=dayPlus(d,7))weeks.push(d);
  const active=[...clients.values()].filter(r=>!r.projectCompletion);
  const confirmed=visits.filter(v=>['Locked','Booked'].includes(scheduleState(clients.get(v.job.id))));
  const byDay=d=>confirmed.filter(v=>v.date===d);
  const actions=['Approved','Draft','Locked','Booked','Unlock','Rebook','Hold','Cancelled'];
  const matches=(r,a)=>['Rebook','Unlock'].includes(a)?r.scheduleHistory?.at(-1)?.action?.toLowerCase()===a.toLowerCase():scheduleState(r)===a;
  function draw(){
    const start=weeks[prefs.week-1]||first;
    const days=[];
    for(let d=start;prefs.week?d<dayPlus(start,7):d.startsWith(month);d=dayPlus(d,1))if(d.startsWith(month))days.push(d);
    const people=prefs.person?[prefs.person]:rosterWorkers;
    const countFor=(i,p)=>confirmed.filter(v=>v.date.startsWith(month)&&(i?v.date>=weeks[i-1]&&v.date<dayPlus(weeks[i-1],7):v.date.startsWith(month))&&(!p||v.people.includes(p))).length;
    for(const option of root.querySelector('[data-who]').options)option.textContent=(option.value||'All workers')+' · '+countFor(prefs.week,option.value);
    const jobs=active.filter(r=>matches(r,prefs.action));
    dash.innerHTML='<div class="ps-front-head"><strong>Jobs by action · All dates</strong><small>Choose a count to open the job list</small></div>'+
      '<section class="adm-kpis">'+actions.map(a=>'<button data-stage="'+a+'" aria-pressed="'+(a===prefs.action)+'"><span>'+a+'</span><strong>'+active.filter(r=>matches(r,a)).length+'</strong></button>').join('')+'</section>'+
      (prefs.action?'<div class="ps-results">'+(jobs.map(r=>'<button data-open="'+esc(r.id)+'">'+esc(releasedJob(r).name)+'</button>').join('')||'No matching jobs')+'</div>':'');
    const tools=root.querySelector('.ps-tools');
    const totals=periodTotals(confirmed,clients,month,weeks,prefs.person);
    const box=i=>{
      const {jobs,cents,missing}=totals[i];
      const title=i?'Week '+i:'Month total';
      return '<button type="button" data-week="'+i+'" aria-pressed="'+(i===prefs.week)+'"><b>'+title+'</b><span>'+jobs+(jobs===1?' job':' jobs')+'</span><strong>OFP '+currency.format(cents/100)+'</strong>'+(missing?'<small>'+missing+' missing OFP</small>':'')+'</button>';
    };
    tools.querySelector('[data-periods]').innerHTML=weeks.map((_,i)=>box(i+1)).join('')+box(0);
    tools.querySelector('[data-roster]').setAttribute('aria-pressed',String(prefs.roster));
    const rows=days.flatMap(d=>{
      const all=byDay(d);
      const entries=all.filter(v=>!prefs.person||v.people.includes(prefs.person));
      if(prefs.roster)return '<tr><td>'+label(d)+'</td>'+people.map(p=>{
        const assigned=entries.filter(v=>v.people.includes(p));
        return '<td>'+ (assigned.map(v=>esc(v.job.name)+' · '+esc(v.work)).join('<br>')||(rosterOpen(p,d,exceptions)?'—':'Blocked'))+'</td>';
      }).join('')+'</tr>';
      const cells=v=>people.map(p=>'<td>'+(v?.people.includes(p)?'<b class="ps-check" title="'+p+' assigned">✓</b>':rosterOpen(p,d,exceptions)?'':'<b class="ps-absent" title="'+p+' unavailable">—</b>')+'</td>').join('');
      if(!entries.length)return '<tr><td>'+label(d)+'</td><td colspan="9" class="ps-gap">'+(people.every(p=>!rosterOpen(p,d,exceptions))?'Off roster':esc(dayReasons[d]?.reason||'No confirmed work'))+'</td>'+cells()+'</tr>';
      return entries.map(v=>{
        const r=clients.get(v.job.id);
        return '<tr><td>'+label(d)+'</td><td>'+esc(v.job.name)+'</td><td><b class="ps-status" data-state="'+scheduleState(r)+'">'+scheduleState(r)+'</b></td><td>'+esc(v.work)+'</td><td>'+esc(v.job.workType)+'</td><td>'+loadLabel(v)+'</td><td>'+esc(r.fields['Days Allowed']||v.job.saved.length)+'</td><td>'+ofp(r)+'</td><td><button data-client="'+esc(r.id)+'">Details</button></td><td><button data-open="'+esc(r.id)+'">Edit</button></td>'+cells(v)+'</tr>';
      });
    });
    const fields=prefs.roster?['Date']:['Date','Client Name','Status','Work','Work Type','Load Type','Days Allowed','OFP','Details','Edit'];
    const groups=['Electricians','Technicians'].map((g,i)=>{
      const n=people.filter(p=>(rosterWorkers.indexOf(p)<3)===(i===0)).length;
      return n?'<th colspan="'+n+'">'+g+'</th>':'';
    }).join('');
    sheet.innerHTML='<table aria-labelledby="jobpack-heading" style="min-width:'+((prefs.roster?120:990)+people.length*(prefs.roster?130:66))+'px"><thead><tr><th colspan="'+fields.length+'">Confirmed visits</th>'+groups+'</tr><tr>'+[...fields,...people].map(f=>'<th>'+f+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
    root.querySelector('#jobpack-heading').textContent=(prefs.roster?'Who’s working':'Confirmed schedule')+' · '+label(days[0])+' – '+label(days.at(-1))+' · '+confirmed.filter(v=>days.includes(v.date)&&(!prefs.person||v.people.includes(prefs.person))).length+' visits';
    for(const b of root.querySelectorAll('[data-stage]'))b.onclick=()=>{prefs.action=prefs.action===b.dataset.stage?'':b.dataset.stage;draw();};
    for(const b of tools.querySelectorAll('[data-week]'))b.onclick=()=>{prefs.week=Number(b.dataset.week);draw();sheet.scrollTop=0;};
    tools.querySelector('[data-roster]').onclick=()=>{prefs.roster=!prefs.roster;draw();};
    for(const b of root.querySelectorAll('[data-open]'))b.onclick=()=>edit(clients.get(b.dataset.open));
  }
  const person=root.querySelector('[data-who]');
  person.innerHTML='<option value="">All workers</option>'+rosterWorkers.map(p=>'<option>'+p+'</option>').join('');
  person.value=prefs.person;
  person.onchange=()=>{prefs.person=person.value;draw();};
  draw();
}
