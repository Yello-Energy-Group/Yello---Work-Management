import {esc,contacts,bindRegisterScroll} from './admin-board.js';
import {crmYear,crmYears,formatCrmDate} from './crm-standards.js';
import {bridgeApproval,bridgeCheck,bridgeColumns,submitted} from './crossover-policy.js';

const modes=['New Orders','Review Mode','Mark Mode','Rep Call Mode','Approved Mode'];
const monthNames=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(Date.UTC(2000,i,1)));
const monthNow=()=>new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',month:'2-digit'}).format(new Date());
const defaults=previous=>({query:'',system:'All',month:previous?'All':monthNow(),year:previous?'All':String(crmYear()),mode:''});
const saved=new Map();
const systemTypes=r=>[r.fields['System Type']].flat().filter(Boolean);
function project(r){
  const approval=bridgeApproval(r), states=bridgeColumns.map(([k])=>bridgeCheck(r,k));
  const legacy=r.crossover?.submission&&r.crossover.submission.workflow!=='cross-bridge'&&submitted(r);
  const percent=legacy?null:states.filter(v=>v==='Done').length*10;
  const sent=submitted(r);
  const started=r.documentReview?.rounds?.length||Object.keys(r.crossover?.reviews||{}).length;
  let mode=0;
  if(sent||percent===100)mode=4;
  else if(percent===90&&states[8]==='Pending')mode=3;
  else if(states.includes('Need Help')||r.crossover?.status==='Need Help'||r.documentReview?.rounds?.at(-1)?.finalizedAt)mode=2;
  else if(started||percent>10)mode=1;
  const at=approval?.at||r.crossover.submission.at;
  const name=r.fields['Preferred Name']||r.fields['Client Name']||r.fields['Legal Name']||'Not given';
  const updated=[at,r.fields['Last Update'],...(r.events||[]).map(e=>e.at)].filter(t=>Number.isFinite(Date.parse(t))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
  return {r,name,at,updated,states:legacy?states.map(()=>'Historical'):states,percent,sent,mode};
}
const options=(items,value)=>items.map(([id,label])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`).join('');
const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
export function renderBridgeRegister(panel,records,view,confirmSubmission,api){
  const previous=view!=='current',final=view==='final-destination';
  document.querySelector('main').classList.add('admin-register-page');
  const filters=saved.get(view)||defaults(previous);
  saved.set(view,filters);
  const eligible=r=>bridgeApproval(r)?.at||(final&&submitted(r));
  let jobs=records.filter(eligible).map(project);
  const years=crmYears(jobs.map(j=>day(j.at).slice(0,4))).filter(y=>final?Number(y)<=crmYear():Number(y)<crmYear());
  const groups=[['Client details',1],['Cross Bridge progress',2],['Project checks',10],['Activity and submission',3]];
  const headings=['Client Name','Mid Status','Progress Bar',...bridgeColumns.map(c=>c[1]),'Creation Log','Last Update Log','Submission'];
  panel.innerHTML=`<div class="adm"><nav class="adm-register-tabs" aria-label="Cross Bridge registers"><a href="#job-crossover-check" ${previous?'':'aria-current="page"'}>Current Year</a><a href="#job-crossover-check/final-destination" ${final?'aria-current="page"':''}>Final Destination</a><a href="#job-crossover-check/previous-years" ${view==='previous-years'?'aria-current="page"':''}>Previous Years</a></nav>
  <section class="adm-kpis" aria-label="Cross Bridge modes">${modes.map((m,i)=>`<button type="button" data-mode="${i}"><span>${m}</span><strong>0</strong></button>`).join('')}</section>
  <form class="adm-search"><div class="adm-search-actions"><button>Submit</button><button type="reset">Clear</button></div>
  <label>Client name, address or phone<input type="search" name="query" value="${esc(filters.query)}"></label>
  <label>System Type<select name="system">${options([['All','All systems'],...[...new Set(jobs.flatMap(j=>systemTypes(j.r)))].sort().map(s=>[s,s])],filters.system)}</select></label>
  ${previous?`<label>Year<select name="year">${options([['All',final?'All years':'All previous years'],...years.map(y=>[y,y])],filters.year)}</select></label>`:`<label>Month<select name="month">${options([['All','All months'],...monthNames.map((m,i)=>[String(i+1).padStart(2,'0'),m])],filters.month)}</select></label>`}</form>
  <p role="status"></p><div class="adm-top"><div></div></div><div class="adm-scroll bridge-register" role="region" aria-label="Cross Bridge job register" tabindex="0"><table><thead><tr>${groups.map(([g,n])=>`<th scope="colgroup" colspan="${n}">${g}</th>`).join('')}</tr><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div></div>`;
  const form=panel.querySelector('form'), notice=panel.querySelector('[role=status]');
  function draw(){
    const q=filters.query.trim().toLowerCase(),digits=q.replace(/\D/g,'');
    const match=jobs.filter(j=>{
      if(final!==j.sent)return false;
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
      const status=j.sent?'Submitted':j.percent===100?'Ready to Submit':['New Mode','Review Mode','Mark Mode','Rep Call Mode'][j.mode];
      const checkCells=j.states.map((s,i)=>i===8&&j.mode===3?`<td><button data-call="${id}">Record rep call</button></td>`:`<td><span>${s}</span></td>`).join('');
      return `<tr><td><div><a href="${link}" title="${esc(j.name)}">${esc(j.name)}</a><span>${contacts(r)}</span></div></td><td><span>${status}</span></td><td><span class="bridge-progress">${j.percent===null?'Historical':`<progress value="${j.percent}" max="100" aria-label="Checks complete"></progress>${j.percent}%`}</span></td>${checkCells}<td><span>${esc(formatCrmDate(j.at))}</span></td><td><span>${esc(formatCrmDate(j.updated))}</span></td><td>${j.percent===100&&!j.sent?`<button data-submit="${id}">Review submission</button>`:`<span>${j.sent?'Submitted':'Pending'}</span>`}</td></tr>`;
    }).join('')||`<tr><td colspan="${headings.length}">No approved orders match these filters.</td></tr>`;
    bindRegisterScroll(panel);
  }
  function replace(record){jobs=jobs.map(j=>j.r.id===record.id?project(record):j);draw();}
  form.onsubmit=e=>{e.preventDefault();Object.assign(filters,Object.fromEntries(new FormData(form)));draw();};
  form.onreset=e=>{e.preventDefault();Object.assign(filters,defaults(previous));renderBridgeRegister(panel,jobs.map(j=>j.r),view,confirmSubmission,api);};
  panel.querySelector('section').onclick=e=>{const b=e.target.closest('[data-mode]');if(b){filters.mode=filters.mode===b.dataset.mode?'':b.dataset.mode;draw();}};
  panel.querySelector('tbody').onclick=async e=>{
    const b=e.target.closest('button');if(!b)return;
    const j=jobs.find(j=>j.r.id===(b.dataset.submit||b.dataset.call));if(!j)return;
    if(b.dataset.submit){b.disabled=true;try{await confirmSubmission(panel,j.r,replace);}catch(error){notice.textContent=error.message;}finally{b.disabled=false;}return;}
    const dialog=document.createElement('dialog');dialog.className='adm-confirm';
    dialog.innerHTML='<h3>Final call with sales rep</h3><form><label>Call outcome<textarea name="note" required maxlength="500"></textarea></label><label><input type="checkbox" required> I confirmed all commitments with the rep.</label><p role="alert"></p><button type="button">Cancel</button><button>Save call</button></form>';
    panel.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector('[type=button]').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const btn=ev.submitter;btn.disabled=true;try{const {record}=await api('/api/clients/'+encodeURIComponent(j.r.id),{action:'crossover-rep-call',revision:j.r.revision,confirmed:true,note:dialog.querySelector('textarea').value});dialog.close();replace(record);}catch(error){dialog.querySelector('[role=alert]').textContent=error.message;}finally{btn.disabled=false;}};
    dialog.showModal();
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

