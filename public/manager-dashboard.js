import {personalWorkspace} from './personal-workspace.js';
import {overviewHTML} from './manager-overview.js';
import {departments} from './manager-work.js';
import {esc,contacts,bindRegisterScroll,select} from './admin-board.js';
import {formatCrmDate,crmYears,CRM_TIME_ZONE} from './crm-standards.js';
import {sydneyToday,rosterColumns} from './project-plan.js';

const unique=list=>new Set(list.map(t=>t.r.id)).size;
const client=t=>t.r.fields['Preferred Name']||t.r.fields['Client Name']||t.r.fields['Sale ID'];
const money=n=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(n/100);
const views={
  open:['Open work',t=>!t.done],alerts:['Notifications',t=>!t.done&&t.notification],
  today:['Today',t=>t.today&&!t.done],risk:['Exceptions',t=>t.risk&&!t.done],done:['Completed',t=>t.done],
  team:['Team performance',()=>true]
};
async function load(path){
  const res=await fetch('/api/'+path,{cache:'no-store'});
  if(!res.ok)throw Error(res.status===403?'Your account has no assigned dashboard.':'Unable to load the dashboard. Please retry.');
  return res.json();
}
export function assignedDashboard(data,requested,selected){
  const {scope}=data;
  if(scope!=='company'&&!Object.hasOwn(departments,scope))throw Error('Your account has no assigned dashboard.');
  const roles=scope==='company'?['company',...Object.keys(departments)]:scope==='systems'?Object.keys(departments):[scope];
  const choices=roles.map(role=>({role,id:role==='finance'?'accounts':role,title:role==='company'?'Company':departments[role]}));
  const parent=choices.find(v=>v.id===requested||v.role===requested)||choices[0];
  const tabs=parent.role==='company'?choices:parent.role==='systems'?choices.filter(c=>c.role!=='company'):[];
  const active=tabs.find(c=>c.id===selected)||parent;
  const key=active.role;
  const overview=key==='company'||key==='systems';
  return {key,id:parent.id,title:parent.title,selected:active.id,choices,tabs,
    performance:key==='company'?data.performance:null,
    rows:overview?data.rows:data.rows.filter(t=>t.dept===key),
    week:overview||key==='projects'?data.week:[]};
}

let departure;
function boardKey(hash){
  const path=hash?.split('?')[0]||'';
  if(/^#(?:(?:order|grid|meter|stc|inventory)-management|job-crossover-check|training|install-management\/(?:front-jobs-pick|job-scheduling)|payment-management\/client-ready)$/.test(path))return path;
  return path.match(/^#(?:(?:order|grid|stc|meter|inventory)-management\/job|payment-management\/[^/]+|install-management\/[^/]+\/client|job-crossover-check|training|job-management|sales-management|activity-logs)\/([^/]+)/)?.[1];
}

export function showDashboardReturn(panel,previousHash){
  const old=document.getElementById('dashboard-return');
  old?.remove();
  const key=boardKey(location.hash);
  const direct=departure?.target===location.hash&&departure.origin===previousHash;
  const view=history.state?.dashboardView||(direct?departure:old?.view);
  departure=old?.view.origin===location.hash?old.view:null;
  if(!key||!view)return;
  const originKey=boardKey(view.target);
  if(originKey!==key&&!(originKey?.startsWith('#')&&location.hash.startsWith(originKey+'/')))return;
  history.replaceState({...history.state,dashboardView:view},'');
  const back=document.createElement('a');
  back.id='dashboard-return';
  back.className='sales-button';
  back.href=view.origin;
  back.textContent='← Back to '+view.title+' Dashboard';
  back.view=view;
  panel.before(back);
}

export function mountManagers(panel,navigate){
  document.querySelector('main').classList.add('admin-register-page');
  let parentTitle,key,overview,performance,today=sydneyToday(),rows=[],week=[],loading=false,state;
  panel.innerHTML='<div class="adm manager"><header><h2>Dashboard</h2><small role="status">Loading…</small><button data-refresh>Refresh</button></header><div class="mgr-layout"><div class="mgr-body"></div><aside class="personal" hidden></aside></div></div>';
  const root=panel.firstElementChild,body=root.querySelector('.mgr-body'),status=root.querySelector('[role=status]');
  const layout=root.querySelector('.mgr-layout');
  const tabs=document.createElement('nav');
  tabs.className='workspace-tabs';
  tabs.setAttribute('aria-label','Dashboard workspace');
  tabs.innerHTML=['Overview','Tasks','Notes','Notifications','Activity Logs'].map(label=>
    '<button data-pane="'+label.split(' ')[0].toLowerCase()+'">'+label+'</button>').join('');
  const cards=document.createElement('div'),logs=document.createElement('section');
  cards.className='workspace-kpis';
  logs.className='workspace-log';
  logs.hidden=true;
  layout.before(tabs,cards,logs);
  const personal=personalWorkspace(root,selectPane);
  let logRequest=0;
  async function activity(){
    const ticket=++logRequest;
    logs.textContent='Loading activity…';
    try{
      const {events}=await load('dashboard-activity?view='+key);
      if(ticket!==logRequest||!root.isConnected)return;
      const stamp=new Intl.DateTimeFormat('en-AU',{timeZone:CRM_TIME_ZONE,dateStyle:'medium',timeStyle:'short'});
      logs.innerHTML='<h3>Activity Logs · '+(key==='company'?'Company':departments[key])+'</h3><div class="workspace-events">'+
        (events.map(e=>'<article><b>'+esc(e.client||'System')+'</b><span>'+esc(e.action)+'</span><small>'+
          esc([e.source,e.person,e.at?.length===10?formatCrmDate(e.at):Number.isFinite(Date.parse(e.at))?stamp.format(new Date(e.at)):''].filter(Boolean).join(' · '))+
          '</small></article>').join('')||'<p>No activity recorded for this dashboard.</p>')+'</div>';
    }catch{if(ticket===logRequest)logs.textContent='Activity unavailable. Select Activity Logs to retry.';}
  }
  function setPane(name){
    root.dataset.pane=name;
    tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pane===name)));
    logs.hidden=name!=='activity';
    if(name==='activity')activity();
  }
  function selectPane(name){
    if(name==='notifications')return drill({dataset:{mode:'alerts'}});
    if(state)home();
    setPane(name);
  }
  tabs.onclick=e=>{
    const name=e.target.dataset.pane;
    if(!name||!key)return;
    if(name==='tasks')personal.mine();
    selectPane(name);
  };
  cards.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.pane)tabs.querySelector('[data-pane="'+b.dataset.pane+'"]').click();
    else drill(b);
  };
  const saved=history.state?.dashboardView||departure;
  departure=null;
  root.addEventListener('click',event=>{
    const link=event.target.closest('a[href^="#"]');
    if(!link||!boardKey(link.hash)||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const scroll=body.querySelector('.adm-scroll');
    departure={origin:location.hash,target:link.hash,scope:root.dataset.scope,key,
      title:parentTitle,filters:state&&{...state},
      personal:personal.selection(),expanded:body.querySelector('details')?.open,y:window.scrollY,left:scroll?.scrollLeft,top:scroll?.scrollTop};
    history.replaceState({...history.state,dashboardView:departure},'');
  });
  function home(){
    state=null;
    body.innerHTML=overviewHTML(overview?'systems':key,rows,today,performance)+((key==='projects'||overview)?'<details class="mgr-week"><summary>Project roster · next seven days</summary><div></div></details>':'');
    updateCards(body.querySelector('.adm-kpis'));
    setPane('overview');
    renderRoster();
  }
  function updateCards(kpis){
    kpis.insertAdjacentHTML('beforeend',['Tasks','Notes'].map(label=>
      '<button data-pane="'+label.toLowerCase()+'"><span>'+label+'</span><strong data-personal-count="'+label.toLowerCase()+'">…</strong></button>').join(''));
    cards.replaceChildren(kpis);
    personal.counts();
  }
  function drill(b,filters){
    const {mode,group,slice,day}=b.dataset;
    setPane((filters?.mode||mode)==='alerts'?'notifications':'overview');
    state={mode:mode|| (day?'done':'open'),dept:group&&overview?group:'All',area:group&&!overview?group:'All',slice,day,person:'',query:'',month:'All',year:'All'};
    body.innerHTML='<nav class="mgr-tabs"><button data-home>← Overview</button><b></b></nav><form class="adm-search"><label>Year'+select('year',['All',...crmYears(rows.map(t=>t.date.slice(0,4)))],'All')+'</label><label>Month'+select('month',['All',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))],'All')+'</label><label>Client, sale ID or employee<input type="search" name="query"></label><button type="reset">Clear</button></form><p class="mgr-caption"></p><div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0" aria-label="Manager register"><table></table></div>';
    const form=body.querySelector('form');
    if(filters){
      Object.assign(state,filters);
      for(const field of ['year','month','query'])form.elements[field].value=state[field];
    }
    form.oninput=()=>{Object.assign(state,Object.fromEntries(new FormData(form)));draw();};
    form.onsubmit=e=>e.preventDefault();
    form.onreset=()=>{Object.assign(state,{year:'All',month:'All',query:'',person:''});draw();};
    draw();
    root.scrollIntoView({block:'start'});
  }
  body.onclick=e=>{
    const b=e.target.closest('button');if(!b||b.type==='reset')return;
    if(b.hasAttribute('data-home'))return home();
    if(b.dataset.person){state.person=b.dataset.person;state.mode='open';draw();return;}
    drill(b);
  };
  function renderRoster(){
    const roster=body.querySelector('.mgr-week div');
    if(roster)roster.innerHTML='<table><thead><tr><th>Work date</th>'+rosterColumns.map(name=>'<th>'+name+'</th>').join('')+'</tr></thead><tbody>'+
      week.map(d=>'<tr><td>'+formatCrmDate(d.date)+'</td>'+d.resources.map(v=>'<td data-slot="'+v+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
      '<small>Includes proposed allocations. A team is marked in use when any member is allocated.</small> <a href="#install-management/front-jobs-pick">Open Front Jobpack</a>';
  }
  function draw(){
    const q=state.query.trim().toLowerCase();
    const base=rows.filter(t=>{
      if(state.day&&state.day!==t.date)return false;
      if(state.slice!==undefined&&String(t.risk?0:t.today?1:2)!==state.slice)return false;
      if(state.area!=='All'&&state.area!==t.area)return false;
      if(state.year!=='All'&&t.date.slice(0,4)!==state.year||state.month!=='All'&&t.date.slice(5,7)!==state.month)return false;
      return [client(t),t.r.fields['Sale ID'],t.owner,t.next,t.area].some(v=>String(v||'').toLowerCase().includes(q));
    });
    const scope=base.filter(t=>state.dept==='All'||state.dept===t.dept);
    const title=state.day?formatCrmDate(state.day):state.slice!==undefined?['Exceptions','Today · on track','Other open work'][state.slice]:state.area!=='All'?state.area:views[state.mode][0];
    body.querySelector('.mgr-tabs b').textContent=title;
    const list=scope.filter(views[state.mode][1]).filter(t=>state.mode!=='alerts'||t.dept===(overview?'systems':key)).filter(t=>!state.person||(t.owner||'Unassigned')===state.person);
    list.sort((a,b)=>Number(b.risk)-Number(a.risk)||Number(b.status==='Resubmitted')-Number(a.status==='Resubmitted')||a.date.localeCompare(b.date));
    const caption=body.querySelector('.mgr-caption'),table=body.querySelector('.adm-scroll table');
    const total=list.reduce((sum,t)=>sum+Math.max(0,t.amount||0),0);
    caption.textContent=(departments[state.dept]||(overview?'All departments':departments[key]))+(state.person?' · '+state.person:'')+' · '+unique(list)+' clients · '+list.length+' items'+(total?' · '+money(total)+' outstanding':'');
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
      const data=await load('manager-dashboard');
      if(!root.isConnected)return;
      const [,parent,selected]=location.hash.split('/');
      const view=assignedDashboard(data,parent,selected);
      parentTitle=view.title;
      const restore=!key&&saved?.key===view.key&&saved.scope===data.scope?saved:null;
      const changed=key!==view.key||root.dataset.scope!==data.scope;
      root.dataset.scope=data.scope;
      key=view.key;overview=key==='systems'||key==='company';performance=view.performance;rows=view.rows;week=view.week;today=sydneyToday();
      if(changed){personal.hide();navigate(view);}
      personal.refresh(data,view,restore?.personal);
      root.dataset.dept=key;
      root.querySelector('h2').textContent=({systems:'Systems overview',company:'Company overview',admin:'Applications and approvals',projects:'Scheduling and installation',finance:'Payments and inventory'})[key];
      document.querySelector('#page-title').textContent=view.title+' Dashboard';
      document.querySelector('#page-description').textContent=['company','systems'].includes(view.id)?'Admin, Projects and Accounts report to the Systems Manager.':'Reports to the Systems Manager';
      const priorPane=restore?.personal?.pane||(!changed&&root.dataset.pane);
      if(restore?.filters){home();drill({dataset:{}},restore.filters);}
      else if(changed||!state||!body.firstChild){
        const expanded=body.querySelector('details')?.open;
        home();
        if(priorPane&&priorPane!=='overview')selectPane(priorPane);
        if((restore?.expanded??(expanded||key==='projects'))&&body.querySelector('details'))body.querySelector('details').open=true;
      }else{
        const summary=document.createElement('div');
        summary.innerHTML=overviewHTML(overview?'systems':key,rows,today,performance);
        updateCards(summary.querySelector('.adm-kpis'));
        draw();
      }
      if(restore)requestAnimationFrame(()=>{
        if(!root.isConnected)return;
        body.querySelector('.adm-scroll')?.scrollTo(restore.left,restore.top);
        window.scrollTo(0,restore.y);
      });
      status.textContent='Updated '+new Date().toLocaleTimeString('en-AU',{timeZone:CRM_TIME_ZONE,hour:'numeric',minute:'2-digit'})+' Sydney';
    }catch(error){personal.hide();cards.replaceChildren();logs.hidden=true;logs.replaceChildren();body.replaceChildren();status.textContent=error.message;}
    finally{loading=false;}
  }
  root.querySelector('[data-refresh]').onclick=refresh;
  refresh();
  const timer=setInterval(()=>{if(!document.hidden&&!root.querySelector('form')?.contains(document.activeElement))refresh();},30000);
  panel._switchDashboard=refresh;
  panel._crossoverCleanup=()=>{delete panel._switchDashboard;clearInterval(timer);personal.close();};
}
