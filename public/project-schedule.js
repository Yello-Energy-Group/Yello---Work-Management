import {renderTeamPlanner} from './project-team-planner.js';
import {clientCardFields,cardMarkup} from './project-client-card.js';
import {focusedInstallId} from './install-steps.js';
import {makePlan,rosterColumns,rosterOpen,dayPlus,monday,sydneyToday,confirmable,releasedJob} from './project-plan.js';
import {workflowNames} from './workflow-sample-names.js';
import {bindRegisterScroll} from './admin-board.js';
import {formatCrmDate} from './crm-standards.js';


const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=d=>d?new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z')):'—';
const money=n=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:0}).format(n);
function sampleJobs(today){
  const start=monday(today);
  return workflowNames.map((name,i)=>({
    name,id:'sample-payment-'+(i+1),sale:'DEMO-SALE-'+(i+1),entry:dayPlus(start,-12+i),earliest:dayPlus(start,[0,1,2,3,5,7,10,14,17,21][i]),
    suburb:['Parramatta','Blacktown','Penrith','Liverpool','Castle Hill'][i%5],stock:true,urgent:i===0,
    work:i===3?['Cable run','Installation']:i===2?['Partial return']:['Installation'],battery:[1,6,8].includes(i),kw:i===4?20:6.6,
    value:9500+i*1100,email:'payment'+(i+1)+'@example.invalid',phone:'',saved:[],sample:true
  }));
}
export async function mountProjectSchedule(panel){
  const root=document.createElement('div');root.className='adm project-schedule';panel.replaceChildren(root);
  root.textContent='Loading job schedule…';
  const today=sydneyToday(),first=monday(today);
  let view=location.hash.endsWith('/calendar')?'Calendar':'Register',week=first,query='',resource='All teams',source='Released jobs',selected=null;
  let records=[],sourceRecords=new Map(),exceptions={},dayReasons={};
  try{
    const response=await fetch('/api/job-management'),data=await response.json();
    if(!response.ok)throw Error(data.error||'Unable to load released jobs.');
    exceptions=data.rosterExceptions||{};dayReasons=data.dayReasons||{};
    sourceRecords=new Map(data.records.map(r=>[r.id,r]));
    records=data.records.filter(r=>!r.projectCompletion).map(releasedJob);
    if(view==='Calendar'&&data.records.length&&data.records.every(r=>r.workflowSample||String(r.id).startsWith('sample-payment-')))source='10 sample clients';
  }catch(e){root.textContent=e.message;return;}
  if(!root.isConnected)return;
  if(records.some(j=>j.id===focusedInstallId()))selected=focusedInstallId()+'/Installation';
  const sample=sampleJobs(today);
  const initial=makePlan(sample,today);
  for(const v of initial){
    // Freeze the review schedule so confirming one visit cannot move another.
    const {job,...visit}=v;
    if(job===sample[0])visit.status='Booked';
    job.saved.push(visit);
  }
  const key='project-schedule-review:'+first;
  let changes={};
  try{changes=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
  function draw(){
    panel._adminResize?.disconnect();
    const demo=source==='10 sample clients';
    const visits=makePlan(demo?sample:records,today,demo?{}:exceptions);
    const visitKey=v=>v.job.id+'/'+v.work;
    if(demo)for(const v of visits)if(changes[visitKey(v)])v.status='Booked';
    const matches=v=>(!focusedInstallId()||v.job.id===focusedInstallId())&&(resource==='All teams'||(resource==='Team A'?v.people.includes('Anil'):resource==='Team B'?v.people.includes('Venus'):v.people.includes(resource)))&&
      [v.job.name,v.job.sale,v.job.suburb].join(' ').toLowerCase().includes(query.toLowerCase());
    const filtered=visits.filter(matches),periodEnd=dayPlus(week,27);
    const latest=arr=>arr.at(-1)?.date;
    const month=today.slice(0,7);
    const scott=new Set(visits.filter(v=>v.people.includes('Scott')&&v.date.startsWith(month)).map(v=>v.date)).size;
    const installValues=visits.filter(v=>v.work==='Installation');
    const sum=rows=>rows.every(v=>Number.isFinite(Number(v.job.value))&&v.job.value!=null)?money(rows.reduce((n,v)=>n+Number(v.job.value),0)):'Value pending';
    const card=(name,value)=>'<div class="adm-total"><span>'+name+'</span><strong>'+esc(value)+'</strong></div>';
    const btn=(action,label,active=false)=>'<button type="button" data-action="'+action+'" aria-pressed="'+active+'">'+label+'</button>';
    const choice=(label,values,active)=>'<label>'+label+'<select name="'+label+'">'+values.map(v=>'<option '+(v===active?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
    const open=v=>'<button type="button" class="ps-name" data-visit="'+esc(visitKey(v))+'">'+esc(v.job.name)+'</button>';
    root.innerHTML='<header class="ps-head"><h2>Job Schedule</h2>'+choice('Register',['Released jobs','10 sample clients'],source)+'</header>'+
      '<section class="adm-kpis" aria-label="Scheduling totals">'+card('Allocated through',short(latest(visits)))+card('Confirmed through',short(latest(visits.filter(v=>v.status==='Booked'))))+card('Scott · days used this month',scott+' / 12')+card('This week · $80k target',sum(installValues.filter(v=>v.date>=first&&v.date<dayPlus(first,7))))+card('This month · $320k target',sum(installValues.filter(v=>v.date.startsWith(month))))+'</section>'+
      '<form class="ps-tools">'+choice('Resource',['All teams','Team A','Team B','Matt','Scott','Shane'],resource)+'<label>Client, suburb or sale ID<input name="query" value="'+esc(query)+'"></label><button>Search</button>'+btn('clear','Clear')+'</form>'+
      '<nav class="ps-nav">'+btn('Register','Register',view==='Register')+btn('Calendar','Calendar',view==='Calendar')+
      ''+'</nav>';
    if(view==='Calendar'){
      let html='<div class="ps-range">'+btn('prev','← Previous week')+'<strong>'+short(week)+' – '+formatCrmDate(periodEnd)+'</strong>'+btn('next','Next week →')+btn('today','This week')+'</div><div class="ps-calendar" tabindex="0" aria-label="Four-week crew calendar"><div class="ps-grid">';
      for(const d of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'])html+='<b>'+d+'</b>';
      for(let i=0;i<28;i++){
        if(i%7===0){const start=dayPlus(week,i);const window=start<first?'Past schedule':start<dayPlus(first,14)?'Client confirmation window':'Tentative allocations';html+='<h3 class="ps-week">'+short(start)+' – '+short(dayPlus(start,6))+' · '+window+'</h3>';}
        const date=dayPlus(week,i),rows=filtered.filter(v=>v.date===date);
        const empty=rows.length?'':visits.some(v=>v.date===date)?'No visits match these filters.':
          (!demo&&dayReasons[date]?.reason)||(rosterColumns.every(p=>!rosterOpen(p,date,demo?{}:exceptions))?'All crews are off roster.':'Reason required · No work allocated.');
        html+='<section class="'+(date===today?'ps-today':'')+'"><header>'+short(date)+'</header>'+esc(empty)+rows.map(v=>'<article class="'+(v.status==='Booked'?'booked':'')+'">'+open(v)+'<small>'+esc(v.work)+' · '+esc(v.status)+'</small><small>'+esc(v.people.join(', ')||'Crew pending')+'</small></article>').join('')+'</section>';
      }
      root.insertAdjacentHTML('beforeend',html+'</div></div>');
    }else{
      root.insertAdjacentHTML('beforeend','<p>'+new Set(filtered.map(v=>v.job.id)).size+' jobs · '+filtered.length+' visits</p><div class="adm-top"><div></div></div><div class="adm-scroll ps-register" tabindex="0"><table><thead><tr><th>Client Name</th><th>Status</th><th>Allocated Date</th><th>Visit</th><th>Suburb</th><th>Allocated crew</th><th>Sale ID</th></tr></thead><tbody>'+filtered.map(v=>'<tr><td>'+esc(v.job.name)+' <button type="button" data-visit="'+esc(visitKey(v))+'">Details</button>'+(v.job.phone?'<a aria-label="Phone" href="tel:'+esc(String(v.job.phone).replace(/[^+0-9]/g,''))+'">☎</a>':'')+(v.job.email?'<a aria-label="Email" href="mailto:'+esc(encodeURIComponent(v.job.email))+'">✉</a>':'')+'</td>'+[v.status,formatCrmDate(v.date),v.work,v.job.suburb,v.people.join(', '),v.job.sale].map(x=>'<td><span class="ps-cell">'+esc(x||'—')+'</span></td>').join('')+'</tr>').join('')+'</tbody></table></div>');
      bindRegisterScroll(root); panel._adminResize=root._adminResize;
    }
    if(selected){
      const v=visits.find(v=>visitKey(v)===selected);
      if(v){
        const dialog=document.createElement('dialog');dialog.className='grid-dialog ps-client-card';dialog.setAttribute('aria-label','Client job details');
        dialog.innerHTML='<h2>'+esc(v.job.name)+'</h2><p>'+esc(v.job.sale)+' · '+esc(v.job.suburb)+'</p><p>'+esc(v.work)+' · '+formatCrmDate(v.date)+' · '+esc(v.status)+'</p><p>'+esc(v.people.join(', '))+'</p>'+
          cardMarkup(clientCardFields((!demo&&sourceRecords.get(v.job.id))||{fields:{'Client Name':v.job.name,'System Type':v.job.battery?'Battery Only':'PV','System Size':v.job.battery?'Not applicable':v.job.kw+' kW'}}))+
          (demo&&v.status!=='Booked'?(confirmable(v.date,today)?btn('confirm','Confirm agreed client booking'):'<p>Client confirmation opens in the first two weeks.</p>'):'')+
          (!demo&&v.work==='Installation'&&['front-jobs-pick','job-scheduling'].includes(v.job.step)?'<form data-align><label>Allocated date<input required type="date" name="date" value="'+esc(v.date)+'"></label><label>Assigned crew<input required name="crew" value="'+esc(v.people.join(', '))+'"></label><button>Review allocation</button><p role="status"></p></form>':'')+
          (!demo?'<a class="sales-button" href="#job-management/'+encodeURIComponent(v.job.id)+'">Open job</a>':'')+btn('close','Close');
        root.append(dialog);dialog.showModal();dialog.oncancel=()=>{selected=null;};
      }
    }
  }
  root.onsubmit=async e=>{
    if(e.target.method==='dialog')return;
    e.preventDefault();
    if(e.target.hasAttribute('data-align')){
      const form=e.target,notice=form.querySelector('[role=status]');
      const job=records.find(j=>selected===j.id+'/Installation'),d=new FormData(form);
      const date=d.get('date'),crew=d.get('crew').trim();
      if(!crew)return;
      if(!window.confirm('Save '+job.name+' on '+formatCrmDate(date)+' with '+crew+'?'))return;
      form.querySelector('button').disabled=true;
      try{
        const response=await fetch('/api/job-workspace/'+encodeURIComponent(job.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'schedule',approvePick:job.step==='front-jobs-pick',date,crew,revision:job.revision})});
        const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to save allocation.');
        if(root.isConnected)await mountProjectSchedule(panel);
      }catch(error){notice.textContent=error.message;form.querySelector('button').disabled=false;}
      return;
    }
    const form=new FormData(e.target);resource=form.get('Resource');query=form.get('query').trim();draw();};
  root.onchange=e=>{if(e.target.name==='Register'){source=e.target.value;selected=null;draw();}};
  root.onclick=e=>{
    const visit=e.target.closest('[data-visit]'),a=e.target.closest('[data-action]')?.dataset.action;
    if(visit)selected=visit.dataset.visit;
    else if(a==='close')selected=null;
    else if(a==='confirm'){changes[selected]=true;localStorage.setItem(key,JSON.stringify(changes));selected=null;}
    else if(a==='prev'||a==='next')week=dayPlus(week,a==='next'?7:-7);
    else if(a==='today')week=first;
    else if(a==='Register'||a==='Calendar')view=a;
    else if(a==='clear'){resource='All teams';query='';}

    else return;
    draw();
  };
  if(!focusedInstallId()&&view==='Register'){
    renderTeamPlanner(panel,root,[...sourceRecords.values()],makePlan(records,today,exceptions),draw,true,exceptions,updated=>makePlan(records,today,exceptions=updated),dayReasons);
  }else draw();
}
