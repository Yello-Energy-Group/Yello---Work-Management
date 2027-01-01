import {nswHoliday} from './nsw-holidays.js';
import {sydneyToday,rosterFor,rosterWorkers,dayPlus,monday,releasedJob,rosterOpen} from './project-plan.js';
import {scheduleState,loadLabel,ofp} from './schedule-priority.js';
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const label=d=>new Date(d+'T12:00Z').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});

const currency=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
// One OFP per order, attributed to its installation or final scheduled visit.
export function periodTotals(visits,clients,month,weeks,person,fullWeeks=false){
  const finish=new Map();
  for(const v of visits){
    const prior=finish.get(v.job.id);
    if(!prior||v.work==='Installation'||prior.work!=='Installation'&&v.date>prior.date)finish.set(v.job.id,v);
  }
  const totals=Array.from({length:weeks.length+1},()=>({jobs:0,cents:0,missing:0}));
  for(const [id,v] of finish){
    const inMonth=v.date.startsWith(month);
    if((!inMonth&&!fullWeeks)||(person&&!v.people.includes(person)))continue;
    const value=clients.get(id).contracts?.at(-1)?.price?.['OFP Balance'];
    const period=month.length===4?Number(v.date.slice(5,7)):weeks.findIndex(start=>v.date>=start&&v.date<dayPlus(start,7))+1;
    // A week can span two months. The month card only counts its own dates.
    const buckets=inMonth?[0]:[];
    if(period)buckets.push(period);
    for(const i of buckets){
      totals[i].jobs++;
      if(Number.isFinite(value))totals[i].cents+=Math.round(value*100);
      else totals[i].missing++;
    }
  }
  return totals;
}
const monthNames=Array.from({length:12},(_,i)=>new Date(Date.UTC(2024,i,1)).toLocaleString('en-AU',{month:'long',timeZone:'UTC'}));
export function workerDay(person,date,exceptions,entries){
  const open=rosterOpen(person,date,exceptions);
  const assigned=entries.find(v=>v.people.includes(person));
  const override=exceptions[date]?.[person]||exceptions[date]?.[rosterFor(person)];
  const note=override?.note||override?.reason||nswHoliday(date)||'Off roster';
  return {person,open,blocked:!open,unallocated:open&&!assigned,
    description:!open?note:assigned?'Allocated · '+assigned.job.name:'Unallocated'};
}

export function periodControls(root,month,dates,onChange){
  const year=root.querySelector('[data-year]'),pick=root.querySelector('[data-month]');
  const today=sydneyToday();
  const last=Math.max(+today.slice(0,4)+5,+month.slice(0,4),...dates.map(d=>Number(d.slice(0,4))||0));
  for(let i=last;i>=2015;i--)year.add(new Option(String(i),String(i)));
  pick.add(new Option('All months',''));
  monthNames.forEach((name,i)=>pick.add(new Option(name,String(i+1).padStart(2,'0'))));
  year.value=month.slice(0,4);pick.value=month.slice(5);
  year.onchange=pick.onchange=()=>onChange(year.value+(pick.value?'-'+pick.value:''));
  root.querySelector('[data-reset-period]').onclick=()=>{
    year.value=today.slice(0,4);pick.value=today.slice(5,7);
    onChange(today.slice(0,7),true);
  };
}

export function visitHead(people,action){
  const groups=[
    ['Visit details',['Client Name','Status',action,'OFP','Date','Week','Details']],
    ['Work requirements',['Type of Work','Work Type','Load Type','Days Allowed']],
    ['Electricians',people.filter(p=>rosterWorkers.indexOf(p)<3)],
    ['Technicians',people.filter(p=>rosterWorkers.indexOf(p)>=3)]
  ].filter(([,fields])=>fields.length);
  return groups.map(([,fields])=>'<colgroup>'+fields.map(f=>'<col data-field="'+f+'">').join('')+'</colgroup>').join('')+
    '<thead><tr>'+groups.map(([name,fields])=>'<th scope="colgroup" colspan="'+fields.length+'">'+name+'</th>').join('')+
    '</tr><tr>'+groups.flatMap(([,fields])=>fields.map((f,i)=>'<th scope="col" class="'+(i?'':'ps-start')+'">'+f+'</th>')).join('')+'</tr></thead>';
}
export function visitCells(date,status,client,amount,details,action,work,days,type,load,selectedWeek=0){
  const d=new Date(date+'T12:00Z');
  const first=new Date(date.slice(0,7)+'-01T12:00Z');
  const week=selectedWeek>0?selectedWeek:1+Math.floor((d.getUTCDate()-1+(first.getUTCDay()+6)%7)/7);
  const shortDate=d.toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
  return '<td class="ps-start">'+client+'</td><td>'+status+'</td><td>'+action+'</td><td>'+amount+'</td><td>'+shortDate+'</td><td>Week '+week+'</td>'+
    '<td>'+details+'</td><td class="ps-start">'+esc(work)+'</td><td>'+esc(type)+'</td><td>'+esc(load)+'</td><td>'+esc(days)+'</td>';
}
export function periodCard(title,data,attrs,selected){
  const {jobs,cents,missing}=data;
  return '<button type="button" '+attrs+' aria-pressed="'+selected+'"><b>'+title+'</b><span>'+jobs+(jobs===1?' job':' jobs')+'</span><strong>OFP '+currency.format(cents/100)+'</strong>'+(missing?'<small>'+missing+' missing OFP</small>':'')+'</button>';
}

export function scheduleDashboard(root,clients,visits,exceptions,month,prefs,edit,dayReasons,resize){
  const dash=root.querySelector('.ps-dashboard'),sheet=root.querySelector('.ps-month-sheet');
  const annual=month.length===4,first=month+(annual?'-01-01':'-01');
  const weeks=annual?monthNames.map((_,i)=>month+'-'+String(i+1).padStart(2,'0')+'-01'):[];
  if(!annual)for(let d=monday(first);!weeks.length||d.startsWith(month);d=dayPlus(d,7))weeks.push(d);
  const active=[...clients.values()].filter(r=>!r.projectCompletion);
  const history=[...clients.values()].filter(r=>r.projectCompletion).flatMap(r=>{
    const job=releasedJob(r);
    return job.saved.map(v=>({...v,job}));
  });
  const allVisits=[...visits,...history];
  const confirmed=allVisits.filter(v=>['Locked','Booked'].includes(scheduleState(clients.get(v.job.id))));
  const byDay=d=>confirmed.filter(v=>v.date===d);
  function clientInfo(v){
    const f=clients.get(v.job.id).fields;
    const contact=[f['Contact Number']||f['Contact 1'],f.Email||f['Email 1'],f.Location||f.Address||f.Suburb].filter(Boolean);
    return '<div class="ps-visit-client"><strong>'+esc(v.job.name)+'</strong>'+contact.map(value=>'<small>'+esc(value)+'</small>').join('')+'</div>';
  }
  const actions=['Approved','Draft','Locked','Booked','Unlock','Rebook','Hold','Cancelled'];
  const matches=(r,a)=>['Rebook','Unlock'].includes(a)?r.scheduleHistory?.at(-1)?.action?.toLowerCase()===a.toLowerCase():scheduleState(r)===a;
  function draw(){
    const start=weeks[prefs.week-1]||first;
    const days=[];
    for(let d=start;prefs.week?(annual?d.startsWith(start.slice(0,7)):d<dayPlus(start,7)):d.startsWith(month);d=dayPlus(d,1))if(d.startsWith(month))days.push(d);
    const people=prefs.person?[prefs.person]:rosterWorkers;
    const jobs=active.filter(r=>matches(r,prefs.action));
    const today=sydneyToday(),todayVisits=byDay(today);
    const todayLabel='Today’s Jobs';
    const todayCount=new Set(todayVisits.map(v=>v.job.id)).size;
    const selectedToday=prefs.action===todayLabel;
    const results=selectedToday?
      '<div class="ps-today-list"><strong>'+label(today)+' · Sydney</strong>'+
      (todayVisits.map(v=>'<div>'+clientInfo(v)+'<span>'+esc(v.work)+' · '+esc(v.people.join(', '))+'</span><button data-client="'+esc(v.job.id)+'">Details</button></div>').join('')||'<p>No locked or booked jobs today.</p>')+'</div>':
      prefs.action?'<div class="ps-results">'+(jobs.map(r=>'<button data-open="'+esc(r.id)+'">'+esc(releasedJob(r).name)+'</button>').join('')||'No matching jobs')+'</div>':'';
    dash.innerHTML='<div class="ps-front-head"><strong>Jobs by action</strong><small>Today in Sydney · Other counts cover all dates</small></div>'+
      '<section class="adm-kpis">'+[todayLabel,...actions].map(a=>'<button data-stage="'+a+'" aria-pressed="'+(a===prefs.action)+'"><span>'+a+'</span><strong>'+(a===todayLabel?todayCount:active.filter(r=>matches(r,a)).length)+'</strong></button>').join('')+'</section>'+results;
    const tools=root.querySelector('.ps-tools');
    const totals=periodTotals(confirmed,clients,month,weeks,prefs.person);
    const box=i=>{
      const title=i?(annual?monthNames[i-1]:'Week '+i):(annual?'Year total':'Month total');
      return periodCard(title,totals[i],'data-week="'+i+'"',i===prefs.week);
    };
    tools.querySelector('[data-periods]').classList.toggle('ps-annual',annual);
    tools.querySelector('[data-periods]').innerHTML=weeks.map((_,i)=>box(i+1)).join('')+box(0);
    const filter=prefs.day;
    const availability=days.map(d=>{
      const allocated=allVisits.filter(v=>v.date===d);
      const workers=people.map(p=>workerDay(p,d,exceptions,allocated));
      return {d,workers,allocated};
    });
    for(const option of tools.querySelector('[data-days]').options){
      const key=option.value;
      const count=key?availability.filter(row=>row.workers.some(w=>w[key])).length:confirmed.filter(v=>days.includes(v.date)&&(!prefs.person||v.people.includes(prefs.person))).length;
      option.textContent=option.dataset.label+' · '+count;
    }
    const matchesDay=availability.filter(row=>!filter||row.workers.some(w=>w[filter]));
    const note=d=>'<button type="button" class="ps-day-note" data-explain="'+d+'">'+esc(dayReasons[d]?.reason||'Add day note')+'</button>';
    const rows=matchesDay.flatMap(({d,workers,allocated})=>{
      const entries=byDay(d).filter(v=>!prefs.person||v.people.includes(prefs.person));
      if(filter){
        const matching=workers.filter(w=>w[filter]);
        const details=filter==='blocked'?[...new Set(matching.map(w=>w.description))].map(esc).join(' · '):
          filter==='unallocated'&&!allocated.length?note(d):matching.filter(w=>!w.unallocated).length+' assigned · '+matching.filter(w=>w.unallocated).length+' free';
        return '<tr><td>'+label(d)+'</td><td>'+matching.length+' / '+workers.length+'</td><td class="ps-day-detail">'+details+'</td>'+
          workers.map(w=>'<td>'+(w[filter]?'<b class="ps-match" data-match="'+filter+'" title="'+esc(w.description)+'">'+(w.blocked?'Blocked':w.unallocated?'Free':'Assigned')+'</b>':'')+'</td>').join('')+'</tr>';
      }
      const cells=v=>workers.map(w=>(w.person===people[0]||w.person===rosterWorkers[3]?'<td class="ps-start">':'<td>')+(v?.people.includes(w.person)?'<b class="ps-check" title="'+w.person+' assigned">✓</b>':w.blocked?'<b class="ps-absent" title="'+esc(w.description)+'">—</b>':!w.unallocated?'<small title="'+esc(w.description)+'">Busy</small>':'')+'</td>').join('');
      return entries.map(v=>{
        const r=clients.get(v.job.id);
        const status='<b class="ps-status" data-state="'+scheduleState(r)+'">'+scheduleState(r)+'</b>';
        const details='<button data-client="'+esc(r.id)+'">Details</button>';
        const action=r.projectCompletion?'Done':'<button data-open="'+esc(r.id)+'">Edit</button>';
        return '<tr>'+visitCells(d,status,clientInfo(v),ofp(r),details,action,v.work,r.fields['Days Allowed']||v.job.saved.length,v.job.workType,loadLabel(v))+cells(v)+'</tr>';
      });
    });
    const fields=['Date','Matching','Day notes'];
    const groups=['Electricians','Technicians'].map((g,i)=>{
      const n=people.filter(p=>(rosterWorkers.indexOf(p)<3)===(i===0)).length;
      return n?'<th colspan="'+n+'">'+g+'</th>':'';
    }).join('');
    sheet.classList.add('ps-calendar');
    const columns=fields.map(field=>'<col data-field="'+field+'">').join('');
    sheet.classList.toggle('ps-availability-grid',!!filter);
    sheet.classList.toggle('ps-single-person',!!prefs.person);
    const empty=filter?'No days match these filters.':'No locked or booked visits for this selection. Choose an approved job or draft above to schedule it.';
    const head=filter?'<colgroup>'+columns+'<col span="'+people.length+'"></colgroup><thead><tr><th colspan="3">Team availability</th>'+groups+'</tr><tr>'+[...fields,...people].map(f=>'<th>'+f+'</th>').join('')+'</tr></thead>':visitHead(people,'Edit');
    sheet.innerHTML='<table class="'+(filter?'':'ps-visits')+'" aria-labelledby="jobpack-heading">'+head+'<tbody>'+(rows.join('')||'<tr><td colspan="'+((filter?3:11)+people.length)+'" class="ps-empty"><div>'+empty+'</div></td></tr>')+'</tbody></table>';
    let help=root.querySelector('.ps-note-help');
    if(!help){
      help=document.createElement('p');help.className='ps-note-help';
      root.querySelector('.ps-period-bar').after(help);
      help.textContent='Day notes explain why a date has no allocated work. Choose Add day note on an empty date. For a client request, open Edit and use Scheduling notes.';
    }
    help.hidden=filter!=='unallocated';
    resize();
    const caption=filter?tools.querySelector('[data-days]').selectedOptions[0].dataset.label+' · '+matchesDay.length+' matching days':'Confirmed schedule · '+confirmed.filter(v=>days.includes(v.date)&&(!prefs.person||v.people.includes(prefs.person))).length+' visits';
    root.querySelector('#jobpack-heading').textContent=caption+' · '+label(days[0])+' – '+label(days.at(-1))+' '+month.slice(0,4);
    for(const b of root.querySelectorAll('[data-stage]'))b.onclick=()=>{prefs.action=prefs.action===b.dataset.stage?'':b.dataset.stage;draw();};
    for(const b of tools.querySelectorAll('[data-week]'))b.onclick=()=>{prefs.week=Number(b.dataset.week);draw();sheet.scrollTop=0;};
    for(const b of root.querySelectorAll('[data-open]'))b.onclick=()=>edit(clients.get(b.dataset.open));
  }
  const person=root.querySelector('[data-who]');
  person.innerHTML='<option value="">All workers</option>'+rosterWorkers.map(p=>'<option>'+p+'</option>').join('');
  const status=root.querySelector('[data-days]');
  status.value=prefs.day;
  status.onchange=()=>{prefs.day=status.value;draw();sheet.scrollTo(0,0);};
  person.value=prefs.person;
  person.onchange=()=>{prefs.person=person.value;draw();sheet.scrollTo(0,0);};
  draw();
}
