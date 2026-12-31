import {nswHoliday} from './nsw-holidays.js';
import {dayPlus,monday,defaultPay,payTypes,rosterFields,rosterNote,rosterWorkers,rosterFor,rosterOpen,sydneyToday,releasedJob,makePlan} from './project-plan.js';
import {bindRegisterScroll} from './admin-board.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function mountAvailability(panel){
  const root=document.createElement('section');
  root.className='adm project-schedule ps-roster';
  panel.replaceChildren(root);
  root.textContent='Loading team availability…';
  const today=sydneyToday(),firstMonth='2015-01';
  let canOpenDay=false,month=today.slice(0,7),worker='',view='Month',days={},jobs=[];
  async function load(){
    const res=await fetch('/api/job-management',{cache:'no-store'});
    if(!res.ok)throw Error('Cannot load worker availability.');
    const data=await res.json();
    canOpenDay=data.canOpenDay===true;
    days=data.rosterExceptions||{};
    jobs=data.records.filter(r=>!r.projectCompletion).map(releasedJob);
  }
  function draw(message='',keep=false){
    if(!root.isConnected)return;
    const previous=root.querySelector('.adm-scroll')?.scrollTop||0;
    const first=month+'-01',start=monday(first);
    const weeks=[];
    for(let d=start;d===start||d.startsWith(month);d=dayPlus(d,7))weeks.push(d);
    const week=weeks[Number(view.slice(5))-1];
    const from=week&&week<firstMonth+'-01'?firstMonth+'-01':week||(view==='Today'?today:first);
    const until=week?dayPlus(week,7):view==='Today'?dayPlus(today,1):dayPlus(first,new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate());
    const fmt=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
    const label=d=>fmt.format(new Date(d));
    const options=['Month','Today',...weeks.map((_,i)=>'Week '+(i+1))];
    const workers=rosterWorkers.filter(w=>!worker||worker===w);
    const visits=makePlan(jobs,today,days);
    const counts=Object.fromEntries(Object.keys(defaultPay).map(s=>[s,0]));
    const rows=[];
    for(let date=from;date<until;date=dayPlus(date,1)){
      const holiday=nswHoliday(date);
      for(const w of workers){
        const entry=days[date]?.[w]||days[date]?.[rosterFor(w)];
        const open=rosterOpen(w,date,days);
        const {status,pay}=rosterFields(open,entry|| (holiday?{types:['Public Holiday']}:undefined));
        const note=entry?.note??entry?.reason??holiday??rosterNote(status,pay);
        const team=rosterFor(w)===w?'Electricians':rosterFor(w);
        const visit=!open&&visits.find(v=>v.date===date&&v.people.includes(w));
        counts[status]=(counts[status]||0)+1;
        const id=esc(w+' · '+label(date));
        const statuses=Object.keys(defaultPay);
        if(!statuses.includes(status))statuses.push(status);
        rows.push('<tr data-date="'+date+'" data-worker="'+w+'" data-open="'+open+'" '+(date===today?'aria-current="date"':'')+'>'+
          '<td><span>'+label(date)+'</span></td><td><span>Week '+(weeks.indexOf(monday(date))+1)+'</span></td>'+
          '<td><span>'+w+'<small>'+team+'</small></span></td>'+
          '<td><select aria-label="Status · '+id+'">'+statuses.map(s=>'<option'+(status===s?' selected':'')+'>'+esc(s)+'</option>').join('')+'</select></td>'+
          '<td><select aria-label="Pay Type · '+id+'">'+payTypes.map(p=>'<option'+(pay===p?' selected':'')+'>'+p+'</option>').join('')+'</select></td>'+
          '<td><div class="ps-note"><input aria-label="Notes · '+id+'" maxlength="500" title="'+esc(note)+'" value="'+esc(note)+'">'+
          '<button hidden type="button">Save</button></div>'+(visit?'<small>Reassign scheduled work</small>':'')+'</td></tr>');
      }
    }
    root.innerHTML='<div class="ps-front-head"><div><h2>Team Availability</h2><p>Status and Pay Type save automatically. Press Enter or leave Notes to save.</p></div></div>'+
      '<section class="adm-kpis">'+Object.entries(counts).map(([name,n])=>'<div class="adm-total"><span>'+name+'</span><strong>'+n+'</strong></div>').join('')+'</section>'+
      '<div class="ps-tools"><label>Month<input type="month" min="'+firstMonth+'" value="'+month+'"></label><label>Worker<select><option value="">All workers</option>'+
      rosterWorkers.map(w=>'<option '+(worker===w?'selected':'')+'>'+w+'</option>').join('')+'</select></label>'+
      '<div class="ps-periods" role="group" aria-label="Availability view">'+options.map(v=>'<button data-view="'+v+'" aria-pressed="'+(view===v)+'">'+v+'</button>').join('')+'</div></div>'+
      '<p role="status">'+esc(message||label(from)+(from===dayPlus(until,-1)?'':' – '+label(dayPlus(until,-1))))+'</p>'+
      '<div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0"><table><thead><tr><th colspan="6">Availability</th></tr>'+
      '<tr><th>Date</th><th>Week</th><th>Member Name</th><th>Status</th><th>Pay Type</th><th>Notes</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    const tools=root.querySelector('.ps-tools');
    const scroller=root.querySelector('.adm-scroll');
    const info=root.querySelector('[role=status]');
    const pending=()=>scroller.querySelector('button:not([hidden])');
    function guard(){
      if(!pending())return false;
      info.textContent='Save your changes before switching views.';
      pending().focus();return true;
    }
    tools.querySelector('input').onchange=e=>{
      if(!e.target.value||guard()){e.target.value=month;return;}
      month=e.target.value<firstMonth?firstMonth:e.target.value;view='Month';draw();
    };
    tools.querySelector('select').onchange=e=>{
      if(guard()){e.target.value=worker;return;}
      worker=e.target.value;draw();
    };
    tools.querySelector('.ps-periods').onclick=e=>{
      if(!e.target.dataset.view||guard())return;
      view=e.target.dataset.view;
      if(view==='Today')month=today.slice(0,7);
      draw();
    };
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
    const current=scroller.querySelector('[aria-current=date]');
    if(keep)scroller.scrollTop=previous;
    else if(current&&view==='Month')scroller.scrollTop=current.offsetTop-scroller.querySelector('tbody').offsetTop;
    for(const row of scroller.querySelectorAll('tbody tr')){
      const {date,worker:resource}=row.dataset;
      const [select,pay]=row.querySelectorAll('select');
      function updatePermission(){
        const locked=!canOpenDay&&!rosterOpen(resource,date,days);
        [...select.options].find(o=>o.value==='Open').disabled=locked;
        select.title=locked?'Only the Projects Manager can reopen this day.':'';
      }
      updatePermission();
      const input=row.querySelector('input'),save=row.querySelector('button');
      let prior=days[date]?.[resource],saving=false,queued=false;
      const read=()=>({status:select.value,payType:pay.value,reason:input.value.trim()});
      const suggestion=()=>select.value==='Public Holiday'&&nswHoliday(date)||rosterNote(select.value,pay.value);
      let saved=read(),auto=suggestion();
      function dirty(){
        save.hidden=!saving&&JSON.stringify(read())===JSON.stringify(saved);
        input.title=input.value;
        row.dataset.open=select.value==='Open';
      }
      function change(){
        if(this===select)pay.value=defaultPay[select.value]||'Unspecified';
        const next=suggestion();
        if(!input.value.trim()||input.value===auto)input.value=next;
        auto=next;dirty();persist();
      }
      select.onchange=pay.onchange=change;
      input.oninput=dirty;
      input.onchange=()=>persist();
      input.onkeydown=e=>{
        if(e.key==='Escape'){input.value=saved.reason;dirty();}
        if(e.key==='Enter')persist();
      };
      save.onclick=()=>persist();
      async function persist(){
        if(saving){queued=true;return;}
        const draft=read();
        if(JSON.stringify(draft)===JSON.stringify(saved))return;
        const {status,payType,reason}=draft;
        const open=status==='Open',types=open?[]:status.split(', ');
        saving=true;save.disabled=true;save.textContent='Saving…';dirty();
        try{
          const res=await fetch('/api/roster-exceptions',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({date,resource,open,types,payType,reason,previous:prior?.at||''})});
          const data=await res.json();
          if(!res.ok)throw Error(data.error||'Could not save availability.');
          prior=data.rosterExceptions[date][resource];
          (days[date]??={})[resource]=prior;
          updatePermission();
          counts[saved.status]--;counts[status]++;
          root.querySelectorAll('.adm-total strong').forEach((n,i)=>n.textContent=Object.values(counts)[i]);
          saved=draft;row.removeAttribute('data-error');
          info.textContent=resource+' · '+label(date)+' · '+status+' · '+payType+' saved';
          const updated=makePlan(jobs,today,days);
          const assignments=new Set();
          for(const v of updated)for(const p of v.people)assignments.add(v.date+p);
          for(const tr of scroller.querySelectorAll('tbody tr')){
            const cell=tr.lastElementChild,assigned=assignments.has(tr.dataset.date+tr.dataset.worker);
            const tag=cell.querySelector('small');
            if(assigned&&tr.dataset.open==='false')(tag||cell.appendChild(document.createElement('small'))).textContent='Reassign scheduled work';
            else tag?.remove();
          }
        }catch(error){
          info.textContent=resource+' · '+label(date)+' · '+error.message;
          if(!queued){
            select.value=saved.status;pay.value=saved.payType;
            if(input.value.trim()===reason)input.value=saved.reason;
            auto=rosterNote(select.value,pay.value);
            row.setAttribute('data-error','');
          }
        }finally{
          saving=false;save.disabled=false;save.textContent='Save';dirty();
          if(queued){queued=false;persist();}
        }
      }
    }
  }
  try{await load();draw();}catch(error){root.textContent=error.message;}
}
