import {esc,contacts,bindRegisterScroll} from './admin-board.js';
import {bridgeFindings,findingTeams} from './crossover-policy.js';
import {crmYear,crmYears,formatCrmDate} from './crm-standards.js';
import {bridgeApproval,bridgeSummary,bridgeColumns,submitted} from './crossover-policy.js';

const modes=['New','Systems Review','Corrections','Final Rep Voice','Ready to Submit'];
const monthNames=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(Date.UTC(2000,i,1)));
const monthNow=()=>new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',month:'2-digit'}).format(new Date());
const defaults=previous=>({query:'',system:'All',month:previous?'All':monthNow(),year:previous?'All':String(crmYear()),mode:''});
const saved=new Map();
const systemTypes=r=>[r.fields['System Type']].flat().filter(Boolean);
const statusLabel=value=>`<span data-status="${esc(value)}">${esc(value)}</span>`;
function project(r){
  const approval=bridgeApproval(r),summary=bridgeSummary(r);
  const at=approval?.at||r.crossover.submission.at;
  const name=r.fields['Preferred Name']||r.fields['Client Name']||r.fields['Legal Name']||'Not given';
  const updated=[at,r.fields['Last Update'],...(r.events||[]).map(e=>e.at)].filter(t=>Number.isFinite(Date.parse(t))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
  const open=bridgeFindings(r).filter(f=>f.status!=='Verified');
  return {r,name,at,updated,open,...summary};
}
const options=(items,value)=>items.map(([id,label])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`).join('');
const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
export function renderBridgeRegister(panel,records,view,confirmSubmission,api){
  const inbox=view==='inbox',previous=!inbox&&view!=='current',final=view==='final-destination';
  document.querySelector('main').classList.add('admin-register-page');
  const filters=saved.get(view)||defaults(previous||inbox);
  saved.set(view,filters);
  const eligible=r=>bridgeApproval(r)?.at||(final&&submitted(r));
  let jobs=records.filter(eligible).map(project);
  const years=crmYears(jobs.map(j=>day(j.at).slice(0,4))).filter(y=>final?Number(y)<=crmYear():Number(y)<crmYear());
  const groups=[['Client details',1],['Cross Bridge progress',2],['Project checks',bridgeColumns.length],['Activity and submission',3]];
  const headings=['Client Name','Review Status','Progress Bar',...bridgeColumns.map(c=>c[1]),'Creation Log','Last Update Log','Submit to Projects'];
  panel.innerHTML=`<div class="adm"><nav class="adm-register-tabs" aria-label="Cross Bridge registers"><a href="#job-crossover-check" ${previous||inbox?'':'aria-current="page"'}>Current Year</a><a href="#job-crossover-check/inbox" ${inbox?'aria-current="page"':''}>Systems Inbox</a><a href="#job-crossover-check/final-destination" ${final?'aria-current="page"':''}>Final Destination</a><a href="#job-crossover-check/previous-years" ${view==='previous-years'?'aria-current="page"':''}>Previous Years</a></nav>
  <section class="adm-kpis" aria-label="Cross Bridge modes">${modes.map((m,i)=>`<button type="button" data-mode="${i}"><span>${final&&i===4?'Submitted':m}</span><strong>0</strong></button>`).join('')}</section>
  <form class="adm-search"><div class="adm-search-actions"><button>Submit</button><button type="reset">Clear</button></div>
  <label>Client name, address or phone<input type="search" name="query" value="${esc(filters.query)}"></label>
  <label>System Type<select name="system">${options([['All','All systems'],...[...new Set(jobs.flatMap(j=>systemTypes(j.r)))].sort().map(s=>[s,s])],filters.system)}</select></label>
  ${previous?`<label>Year<select name="year">${options([['All',final?'All years':'All previous years'],...years.map(y=>[y,y])],filters.year)}</select></label>`:`<label>Month<select name="month">${options([['All','All months'],...monthNames.map((m,i)=>[String(i+1).padStart(2,'0'),m])],filters.month)}</select></label>`}</form>
  <p role="status"></p><div class="adm-top"><div></div></div><div class="adm-scroll bridge-register" role="region" aria-label="Cross Bridge job register" tabindex="0"><table><thead><tr>${groups.map(([g,n])=>`<th scope="colgroup" colspan="${n}">${g}</th>`).join('')}</tr><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div></div>`;
  const form=panel.querySelector('form'), notice=panel.querySelector('[role=status]');
  if(!final){
    const teams=findingTeams.map(t=>[t,t]);
    form.insertAdjacentHTML('beforeend',`<label>Open findings<select name="team">
      ${options([['','All jobs'],['any','All open'],...teams],filters.team)}
    </select></label>`);
  }
  function draw(){
    const q=filters.query.trim().toLowerCase(),digits=q.replace(/\D/g,'');
    const match=jobs.filter(j=>{
      if(final!==j.sent||inbox&&!j.states.some(v=>['Pending','Resubmitted'].includes(v)))return false;
      if(filters.team&&!j.open.some(f=>filters.team==='any'||f.team===filters.team))return false;
      const start=day(final?j.r.crossover.submission.at:j.at), y=start.slice(0,4),current=String(crmYear());
      const carried=y<current&&(!j.sent||day(j.r.crossover.submission.at).slice(0,4)>=current);
      if(previous?(!final&&y>=current||filters.year!=='All'&&y!==filters.year):(y!==current&&!carried||!carried&&filters.month!=='All'&&start.slice(5,7)!==filters.month))return false;
      if(filters.system!=='All'&&!systemTypes(j.r).includes(filters.system))return false;
      const f=j.r.fields,phones=[f['Contact 1'],f['Contact 2']].filter(Boolean);
      return [j.name,f.Location,f.Suburb,f.Postcode,...phones].some(v=>String(v||'').toLowerCase().includes(q))||digits.length>=3&&phones.some(v=>String(v).replace(/\D/g,'').includes(digits));
    });
    panel.querySelectorAll('[data-mode]').forEach(b=>{b.querySelector('strong').textContent=match.filter(j=>j.mode===Number(b.dataset.mode)).length;b.setAttribute('aria-pressed',String(filters.mode===b.dataset.mode));});
    const visible=match.filter(j=>filters.mode===''||j.mode===Number(filters.mode));
    notice.textContent=visible.length+' matching '+(visible.length===1?'job':'jobs');
    panel.querySelector('tbody').innerHTML=visible.map(j=>{
      const {r}=j,id=esc(r.id),link='#job-crossover-check/'+encodeURIComponent(r.id)+'/order';
      const status=j.status;
      const findingCount=j.open.length?`${j.open.length} open finding${j.open.length===1?'':'s'}`:'';
      const checkCells=j.states.map(state=>`<td>${statusLabel(state)}</td>`).join('');
      return `<tr><td><div><a href="${link}" title="${esc(j.name)}">${esc(j.name)}</a><span>${contacts(r)}</span></div></td><td>${statusLabel(status)}${findingCount?`<small class="bf-open">${findingCount}</small>`:""}</td><td><span class="bridge-progress">${j.percent===null?'Historical':`<progress value="${j.percent}" max="100" aria-label="Checks complete"></progress>${j.percent}%`}</span></td>${checkCells}<td><span>${esc(formatCrmDate(j.at))}</span></td><td><span>${esc(formatCrmDate(j.updated))}</span></td><td>${j.percent===100&&!j.sent&&r.canVerifyFindings?`<button data-submit="${id}">Review submission</button>`:statusLabel(j.sent?'Submitted':'Pending')}</td></tr>`;
    }).join('')||`<tr><td colspan="${headings.length}">No approved orders match these filters.</td></tr>`;
    bindRegisterScroll(panel);
  }
  function replace(record){jobs=jobs.map(j=>j.r.id===record.id?project(record):j);draw();}
  form.onsubmit=e=>{e.preventDefault();Object.assign(filters,Object.fromEntries(new FormData(form)));draw();};
  form.onreset=e=>{e.preventDefault();Object.assign(filters,defaults(previous||inbox));renderBridgeRegister(panel,jobs.map(j=>j.r),view,confirmSubmission,api);};
  panel.querySelector('section').onclick=e=>{const b=e.target.closest('[data-mode]');if(b){filters.mode=filters.mode===b.dataset.mode?'':b.dataset.mode;draw();}};
  panel.querySelector('tbody').onclick=async e=>{
    const b=e.target.closest('button');if(!b)return;
    const j=jobs.find(j=>j.r.id===(b.dataset.submit));if(!j)return;
    b.disabled=true;try{await confirmSubmission(panel,j.r,replace);}catch(error){notice.textContent=error.message;}finally{b.disabled=false;}
  };
  panel._crossoverCleanup?.();
  const mounted=panel.dataset.crossoverMount;
  let refreshing=false;
  async function refresh(){
    if(refreshing||document.hidden||panel.querySelector('dialog')||panel.contains(document.activeElement))return;
    refreshing=true;
    try{
      const {records}=await api('/api/clients');
      if(panel.dataset.crossoverMount!==mounted||!form.isConnected||panel.querySelector('dialog'))return;
      jobs=records.filter(eligible).map(project);
      draw();
    }catch(error){if(form.isConnected)notice.textContent=error.message;}finally{refreshing=false;}
  }
  const timer=setInterval(refresh,30000);
  panel._crossoverCleanup=()=>clearInterval(timer);
  draw();
}

