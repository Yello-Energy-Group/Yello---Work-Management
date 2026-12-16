import {managerWork,departments} from './manager-work.js';
import {esc,contacts,bindRegisterScroll,select} from './admin-board.js';
import {formatCrmDate,crmYears,CRM_TIME_ZONE} from './crm-standards.js';
import {sydneyToday,rosterColumns} from './project-plan.js';

const saved=new Map();
const unique=list=>new Set(list.map(t=>t.r.id)).size;
const client=t=>t.r.fields['Preferred Name']||t.r.fields['Client Name']||t.r.fields['Sale ID'];
const money=n=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(n/100);
const groups={
  systems:['Cross Bridge','Correction','Training'],
  admin:['Order','Grid','STC','Meter','Correction'],
  projects:['Installation','Correction'],
  finance:['Price & Extras','Inventory','Payments','Correction']
};
const screens={
  systems:'Systems oversight',admin:'Admin',projects:'Projects',finance:'Accounts','company-view':'Company overview'
};
const views={
  open:['Open work',t=>!t.done],alerts:['Notifications',t=>!t.done&&t.notification],
  today:['Today',t=>t.today&&!t.done],risk:['Exceptions',t=>t.risk&&!t.done],done:['Completed',t=>t.done],
  team:['Team performance',()=>true]
};
async function load(path){
  const res=await fetch('/api/'+path,{cache:'no-store'});
  if(!res.ok)throw Error('Unable to load '+path+'. Check your access and try again.');
  return res.json();
}
export function mountManagers(panel,key){
  document.querySelector('main').classList.add('admin-register-page');
  const systems=key==='systems',company=key==='company-view',overview=systems||company;
  let today=sydneyToday();
  const initial=()=>({dept:overview?'All':key,mode:systems?'alerts':'open',query:'',area:'All',year:today.slice(0,4),month:today.slice(5,7),person:''});
  const state=saved.get(key)||initial();
  saved.set(key,state);
  panel.innerHTML='<div class="adm manager" data-dept="'+key+'"><header><h2>'+screens[key]+'</h2><small role="status">Loading work…</small><button data-refresh>Refresh</button></header><div class="mgr-body"></div></div>';
  const root=panel.firstElementChild,body=root.querySelector('.mgr-body'),status=root.querySelector('[role=status]');
  let rows=[],week=[],loading=false;
  function setup(){
    const areas=overview?[...new Set(Object.values(groups).flat())]:groups[key];
    body.innerHTML='<section class="adm-kpis" aria-label="Work totals"></section>'+
      (overview?'<section class="mgr-teams" aria-label="Departments"></section>':'<div class="mgr-report">Reports to Systems Manager</div>')+
      (key==='projects'||overview?'<details class="mgr-week"><summary>Project roster · next seven days</summary><div></div></details>':'')+
      '<form class="adm-search"><label>Year'+select('year',['All',...crmYears(rows.map(t=>t.date.slice(0,4)))],state.year)+'</label>'+
      '<label>Month'+select('month',['All',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))],state.month)+'</label>'+
      '<label>Work area'+select('area',['All',...areas],state.area)+'</label>'+
      '<label>Client, sale ID or employee<input type="search" name="query" value="'+esc(state.query)+'"></label><button type="reset">Clear</button></form>'+
      '<nav class="mgr-tabs" aria-label="Queues"></nav><p class="mgr-caption"></p><div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0" aria-label="Manager register"><table></table></div>';
    const form=body.querySelector('form');
    form.oninput=()=>{Object.assign(state,Object.fromEntries(new FormData(form)),{person:''});draw();};
    form.onsubmit=e=>e.preventDefault();
    form.onreset=e=>{e.preventDefault();Object.assign(state,initial());setup();draw();};
    body.onclick=e=>{
      const b=e.target.closest('button');if(!b||b.type==='reset')return;
      if(b.dataset.mode){state.mode=b.dataset.mode;state.person='';}
      if(b.dataset.dept){state.dept=state.dept===b.dataset.dept?'All':b.dataset.dept;state.mode='open';state.person='';}
      if(b.dataset.person){state.person=b.dataset.person;state.mode='open';}
      draw();
    };
  }
  function draw(){
    const roster=body.querySelector('.mgr-week div');
    if(roster)roster.innerHTML='<table><thead><tr><th>Work date</th>'+rosterColumns.map(name=>'<th>'+name+'</th>').join('')+'</tr></thead><tbody>'+
      week.map(d=>'<tr><td>'+formatCrmDate(d.date)+'</td>'+d.resources.map(v=>'<td data-slot="'+v+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
      '<small>Includes proposed allocations. A team is marked in use when any member is allocated.</small> <a href="#install-management/front-jobs-pick">Open Front Jobpack</a>';
    const q=state.query.trim().toLowerCase(),period=state.year+'-'+state.month;
    const base=rows.filter(t=>{
      if(!overview&&t.dept!==key||state.area!=='All'&&state.area!==t.area)return false;
      const carry=!t.done&&(!t.date||state.year===today.slice(0,4)&&state.month===today.slice(5,7)&&t.date.slice(0,7)<period);
      if(!carry&&(state.year!=='All'&&t.date.slice(0,4)!==state.year||state.month!=='All'&&t.date.slice(5,7)!==state.month))return false;
      return [client(t),t.r.fields['Sale ID'],t.owner,t.next,t.area].some(v=>String(v||'').toLowerCase().includes(q));
    });
    const scope=base.filter(t=>state.dept==='All'||state.dept===t.dept);
    const alerts=t=>views.alerts[1](t)&&(!systems||state.dept!=='All'||t.dept==='systems');
    const filter=k=>scope.filter(k==='alerts'?alerts:views[k][1]);
    const cards=['open','alerts','today','risk','done'];
    body.querySelector('.adm-kpis').innerHTML=cards.map(k=>{
      const list=filter(k);
      const title=company?({open:'Active clients',alerts:'Clients with alerts',today:'Clients today',risk:'Clients at risk',done:'Clients with milestones'})[k]:k==='alerts'&&systems&&state.dept==='All'?'Systems notifications':k==='done'?'Completed milestones':views[k][0];
      return '<button data-mode="'+k+'" aria-pressed="'+(k===state.mode)+'"><span>'+title+'</span><strong>'+(company?unique(list):list.length)+'</strong></button>';
    }).join('');
    if(overview)body.querySelector('.mgr-teams').innerHTML=Object.entries(departments).map(([id,label])=>{
      const open=base.filter(t=>t.dept===id&&!t.done);
      return '<button data-dept="'+id+'" aria-pressed="'+(id===state.dept)+'"><b>'+label+(id==='systems'?' · Manager':'')+'</b><span>'+unique(open)+' clients · '+open.filter(t=>t.risk).length+' exceptions</span></button>';
    }).join('');
    body.querySelector('.mgr-tabs').innerHTML=Object.entries(views).map(([id,[title]])=>'<button data-mode="'+id+'" aria-pressed="'+(id===state.mode)+'">'+title+'</button>').join('');
    const list=filter(state.mode).filter(t=>!state.person||(t.owner||'Unassigned')===state.person);
    list.sort((a,b)=>Number(b.risk)-Number(a.risk)||Number(b.status==='Resubmitted')-Number(a.status==='Resubmitted')||a.date.localeCompare(b.date));
    const caption=body.querySelector('.mgr-caption'),table=body.querySelector('.adm-scroll table');
    const total=list.reduce((sum,t)=>sum+Math.max(0,t.amount||0),0);
    caption.textContent=(departments[state.dept]||'All departments')+(state.person?' · '+state.person:'')+' · '+unique(list)+' clients · '+list.length+' items'+(total?' · '+money(total)+' outstanding':'')+(period===today.slice(0,7)&&state.mode!=='done'?' · Includes earlier open work':'');
    if(state.mode==='team'){
      const people=new Map();
      for(const t of list){
        const name=t.owner||'Unassigned';
        if(!people.has(name))people.set(name,[]);
        people.get(name).push(t);
      }
      table.innerHTML='<thead><tr><th>Employee or crew</th><th>Department</th><th>Open work</th><th>Exceptions</th><th>Completed</th></tr></thead><tbody>'+
        [...people].map(([name,jobs])=>'<tr><td><button data-person="'+esc(name)+'">'+esc(name)+'</button></td><td>'+[...new Set(jobs.map(t=>departments[t.dept]))].join(', ')+'</td><td>'+jobs.filter(t=>!t.done).length+'</td><td>'+jobs.filter(t=>t.risk).length+'</td><td>'+jobs.filter(t=>t.done).length+'</td></tr>').join('')+'</tbody>';
    }else{
      table.innerHTML='<thead><tr><th colspan="1">Client details</th><th colspan="4">Work and responsibility</th><th colspan="2">Activity</th></tr><tr>'+
        ['Client Name','Status','Department','Board','Next action / outcome','Work date','Assigned / recorded by'].map(label=>'<th>'+label+'</th>').join('')+'</tr></thead><tbody>'+
        list.map(t=>'<tr><td><div><a title="'+esc(client(t))+'" href="'+esc(t.url)+'">'+esc(client(t))+'</a><span>'+contacts(t.r)+'</span></div></td>'+
          '<td><span class="'+(t.done?'good':t.risk||t.status==='Pending'?'urgent':'')+'">'+esc(t.status)+'</span></td><td>'+departments[t.dept]+'</td><td>'+esc(t.area)+'</td><td title="'+esc(t.detail||t.next)+'">'+esc(t.next)+(t.amount>0?' · '+money(t.amount):'')+'</td><td>'+esc(formatCrmDate(t.date,'Unscheduled'))+'</td><td>'+esc(t.owner||'Unassigned')+'</td></tr>').join('')+'</tbody>';
    }
    if(!list.length)table.querySelector('tbody').innerHTML='<tr><td colspan="7">No matching work in this view.</td></tr>';
    bindRegisterScroll(root);
  }
  async function refresh(){
    if(loading||!root.isConnected)return;
    loading=true;
    try{
      const session=await load('session');
      if(session.role!=='management'||overview&&!session.systemsReview)throw Error('This dashboard requires '+(overview?'Systems or owner':'management')+' access.');
      const [clients,payments,projects]=await Promise.all([load('clients'),overview||key==='finance'?load('payments'):{records:[]},overview||key==='projects'?load('job-management'):{}]);
      if(!root.isConnected)return;
      ({rows,week}=managerWork(clients.records,payments.records,projects.rosterExceptions));
      if(sydneyToday()!==today){
        const follow=state.year+'-'+state.month===today.slice(0,7);
        today=sydneyToday();
        if(follow)Object.assign(state,{year:today.slice(0,4),month:today.slice(5,7)});
        setup();
      }
      if(!body.firstChild)setup();
      draw();
      status.textContent='Updated '+new Date().toLocaleTimeString('en-AU',{timeZone:CRM_TIME_ZONE,hour:'numeric',minute:'2-digit'})+' Sydney';
    }catch(error){body.replaceChildren();status.textContent=error.message;}
    finally{loading=false;}
  }
  root.querySelector('[data-refresh]').onclick=refresh;
  refresh();
  const timer=setInterval(()=>{if(!document.hidden&&!root.querySelector('form')?.contains(document.activeElement))refresh();},30000);
  panel._crossoverCleanup=()=>clearInterval(timer);
}
