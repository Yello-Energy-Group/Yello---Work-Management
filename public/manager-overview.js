import {installSteps} from './install-steps.js';
import {esc} from './admin-board.js';
import {departments} from './manager-work.js';
import {formatCrmDate} from './crm-standards.js';
import {dayPlus} from './project-plan.js';

const clients=rows=>new Set(rows.map(t=>t.r.id)).size;
const name=t=>t.r.fields['Preferred Name']||t.r.fields['Client Name']||t.r.id;
const shortDate=d=>new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const link=(t,subtitle)=>'<a class="mo-event" href="'+esc(t.url)+'"><i class="'+(t.risk?'late':'')+'"></i><span><b>'+esc(name(t))+'</b><small>'+esc(subtitle)+'</small></span><time>'+(t.date?shortDate(t.date):'—')+'</time><b>›</b></a>';
function ring(slices){
  let start=0;
  const total=slices.reduce((n,x)=>n+x.length,0);
  const arcs=slices.map((s,i)=>{
    const n=total?100*s.length/total:0;
    const arc='<circle class="seg'+i+'" cx="60" cy="60" r="49" pathLength="100" stroke-dasharray="'+Math.max(0,n-.8)+' 100" stroke-dashoffset="'+(-start)+'"/>';
    start+=n;
    return arc;
  });
  return '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="49"/>'+arcs.join('')+'</svg>';
}
function performancePanel(p){
  if(!p)return '';
  const month=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(p.month+'-01T12:00Z'));
  const metrics=[['Jobs reviewed',p.reviewed],['Checks verified',p.checks],['Corrections verified',p.corrections],['Jobs released to Projects',p.releases]];
  return '<section class="manager-performance"><h3>Systems Manager performance · '+month+'</h3><dl>'+
    metrics.map(([label,count])=>'<div><dt>'+label+'</dt><dd>'+count+'</dd></div>').join('')+
    '</dl><small>Month to date · Each check counts once per job. Withdrawn releases are excluded.'+(p.releases&& !p.reviewed?' No individual checks were recorded this month.':'')+'</small></section>';
}
export function overviewHTML(key,rows,today,performance){
  const all=key==='systems',open=rows.filter(t=>!t.done),risk=open.filter(t=>t.risk);
  const alerts=open.filter(t=>t.notification&&t.dept===key).sort((a,b)=>Number(b.status==='Resubmitted')-Number(a.status==='Resubmitted')||a.date.localeCompare(b.date));
  const due=open.filter(t=>t.today),done=rows.filter(t=>t.done);
  const slices=[risk,due.filter(t=>!t.risk),open.filter(t=>!t.risk&&!t.today)];
  const group=t=>all?t.dept:key==='projects'?t.status:t.area;
  const sequence={
    admin:['Order','Grid','STC','Meter'],
    projects:installSteps.map(([,name])=>name),
    finance:['Price & Extras','Inventory','Payments']
  };
  const areas=all?Object.entries(departments):[...new Set([...sequence[key],...open.map(group)])].map(a=>[a,a]);
  const totals=areas.map(([id,label])=>({id,label,list:open.filter(t=>group(t)===id)}));
  const max=Math.max(1,...totals.map(t=>t.list.length));
  const recent=[...done].sort((a,b)=>b.date.localeCompare(a.date));
  const days=Array.from({length:7},(_,i)=>{
    const date=dayPlus(today,i-6);
    return {date,n:done.filter(t=>t.date===date).length};
  });
  const peak=Math.max(1,...days.map(d=>d.n));
  const cards=[['open','Active clients',clients(open)],['alerts',all?'Systems notifications':'Notifications',alerts.length],['today','Today’s work',due.length],['risk','Exceptions',risk.length],['done','Completed milestones',done.length]];
  return '<section class="adm-kpis">'+cards.map(([mode,label,n])=>'<button data-mode="'+mode+'"><span>'+label+'</span><strong>'+n+'</strong></button>').join('')+'</section>'+
    performancePanel(performance)+'<div class="mo-grid"><section><h3>Open workload</h3><div class="mo-mix"><button class="mo-ring" data-mode="open">'+ring(slices)+'<span><strong>'+open.length+'</strong>items</span></button><div>'+
    ['Exceptions','Today · on track','Other open work'].map((label,i)=>'<button class="mo-legend" data-slice="'+i+'"><i class="seg'+i+'"></i>'+label+'<b>'+slices[i].length+'</b></button>').join('')+'</div></div></section>'+
    '<section><h3>'+(all?'Department workload':key==='projects'?'Installation stages':key==='finance'?'Accounts workload':'Admin workload')+'</h3><div class="mo-bars">'+(totals.map(({id,label,list})=>
      '<button data-group="'+esc(id)+'"><span>'+esc(label)+'</span><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="mo-track" width="100" height="10"/><rect class="mo-value" width="'+100*list.length/max+'" height="10"/><rect class="mo-exception" width="'+100*list.filter(t=>t.risk).length/max+'" height="10"/></svg><b>'+list.length+'</b></button>').join('')||'<p>No open work</p>')+
      '<small>Open items · exceptions in red</small></div></section>'+
    '<section><h3>'+(all?'Systems notifications':'Notifications')+'</h3><div class="mo-feed">'+(alerts.slice(0,4).map(t=>link(t,t.status+' · '+t.next)).join('')||'<p>You’re up to date.</p>')+'</div><button data-mode="alerts">View all notifications →</button></section>'+
    '<section><h3>Needs attention</h3><div class="mo-feed">'+(risk.sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4).map(t=>link(t,departments[t.dept]+' · '+t.next)).join('')||'<p>No outstanding exceptions.</p>')+'</div><button data-mode="risk">Review exceptions →</button></section>'+
    '<section><h3>Completed in the last seven days</h3><div class="mo-days">'+days.map(({date,n})=>'<button data-day="'+date+'"><b>'+n+'</b><svg viewBox="0 0 36 80" aria-hidden="true"><rect class="mo-track" x="2" width="32" height="80" rx="4"/><rect class="mo-value" x="2" y="'+(80-80*n/peak)+'" width="32" height="'+80*n/peak+'" rx="4"/></svg>'+shortDate(date)+'</button>').join('')+'</div><button data-mode="team">Team performance →</button></section>'+
    '<section><h3>Recent milestones</h3><div class="mo-feed">'+(recent.slice(0,4).map(t=>link(t,departments[t.dept]+' · '+t.next)).join('')||'<p>No completed milestones.</p>')+'</div><button data-mode="done">See all milestones →</button></section></div>';
}
