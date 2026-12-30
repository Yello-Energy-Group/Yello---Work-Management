import {dayPlus,monday,dayNotes,rosterWorkers,rosterFor,rosterOpen,sydneyToday,releasedJob,makePlan} from './project-plan.js';
import {bindRegisterScroll} from './admin-board.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function mountAvailability(panel){
  const root=document.createElement('section');
  root.className='adm project-schedule ps-roster';
  panel.replaceChildren(root);
  root.textContent='Loading team availability…';
  const today=sydneyToday();
  let month=today.slice(0,7),worker='',view='Month',days={},jobs=[];
  async function load(){
    const res=await fetch('/api/job-management',{cache:'no-store'});
    if(!res.ok)throw Error('Cannot load worker availability.');
    const data=await res.json();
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
    const from=week||(view==='Today'?today:first);
    const until=week?dayPlus(week,7):view==='Today'?dayPlus(today,1):dayPlus(first,new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate());
    const fmt=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
    const label=d=>fmt.format(new Date(d));
    const options=['Month','Today',...weeks.map((_,i)=>'Week '+(i+1))];
    const workers=rosterWorkers.filter(w=>!worker||worker===w);
    const visits=makePlan(jobs,today,days);
    const counts={Open:0,Blocked:0,'RDO – Leave':0,'RDO – Sick':0,'Weather Paid':0,'Weather Unpaid':0,'Public Holiday':0,'Day Off – No Pay':0};
    const rows=[];
    for(let date=from;date<until;date=dayPlus(date,1)){
      for(const w of workers){
        const entry=days[date]?.[w]||days[date]?.[rosterFor(w)];
        const open=rosterOpen(w,date,days);
        const status=open?'Open':entry?.types?.join(', ')||'Blocked';
        const note=entry?.note??entry?.reason??dayNotes[status]??'';
        const team=rosterFor(w)===w?'Electricians':rosterFor(w);
        const visit=visits.find(v=>v.date===date&&v.people.includes(w));
        const key=status==='Sick Day'?'RDO – Sick':status;
        counts[Object.hasOwn(counts,key)?key:'Blocked']++;
        const disabled=date<today?' disabled':'';
        const id=esc(w+' · '+label(date));
        const statuses=Object.keys(dayNotes);
        if(!statuses.includes(status))statuses.push(status);
        rows.push('<tr data-date="'+date+'" data-worker="'+w+'" data-open="'+open+'" '+(date===today?'aria-current="date"':'')+'>'+
          '<td><span>'+label(date)+'</span></td><td><span>Week '+(weeks.indexOf(monday(date))+1)+'</span></td>'+
          '<td><span>'+w+'<small>'+team+'</small></span></td>'+
          '<td><select aria-label="Status · '+id+'"'+disabled+'>'+statuses.map(s=>'<option'+(status===s?' selected':'')+'>'+esc(s)+'</option>').join('')+'</select></td>'+
          '<td><div class="ps-note"><input aria-label="Notes · '+id+'" maxlength="500" title="'+esc(note)+'" value="'+esc(note)+'"'+disabled+'>'+
          '<button hidden type="button">Save</button></div>'+(visit?'<small>'+esc(visit.job.name)+'</small>':'')+'</td></tr>');
      }
    }
    root.innerHTML='<div class="ps-front-head"><div><h2>Team Availability</h2><p>Change a status or note, then save the row. Past dates are read-only.</p></div></div>'+
      '<section class="adm-kpis">'+Object.entries(counts).map(([name,n])=>'<div class="adm-total"><span>'+name+'</span><strong>'+n+'</strong></div>').join('')+'</section>'+
      '<div class="ps-tools"><label>Month<input type="month" value="'+month+'"></label><label>Worker<select><option value="">All workers</option>'+
      rosterWorkers.map(w=>'<option '+(worker===w?'selected':'')+'>'+w+'</option>').join('')+'</select></label>'+
      '<div class="ps-periods" role="group" aria-label="Availability view">'+options.map(v=>'<button data-view="'+v+'" aria-pressed="'+(view===v)+'">'+v+'</button>').join('')+'</div></div>'+
      '<p role="status">'+esc(message||label(from)+(from===dayPlus(until,-1)?'':' – '+label(dayPlus(until,-1))))+'</p>'+
      '<div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0"><table><thead><tr><th colspan="5">Availability</th></tr>'+
      '<tr><th>Date</th><th>Week</th><th>Member Name</th><th>Status</th><th>Notes</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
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
      month=e.target.value;view='Month';draw();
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
      const select=row.querySelector('select'),input=row.querySelector('input'),save=row.querySelector('button');
      if(select.disabled)continue;
      let prior=days[date]?.[resource];
      let original=select.value;
      function dirty(){
        save.hidden=select.value===original&&input.value===input.defaultValue;
        input.title=input.value;
        row.dataset.open=select.value==='Open';
      }
      select.onchange=()=>{
        if(select.value===original)input.value=input.defaultValue;
        else input.value=dayNotes[select.value]||'';
        dirty();
      };
      input.oninput=dirty;
      input.onkeydown=e=>{if(e.key==='Escape'){input.value=input.defaultValue;select.value=original;dirty();}if(e.key==='Enter'&&!save.hidden)save.click();};
      save.onclick=async()=>{
        const open=select.value==='Open';
        const types=open?[]:select.value.split(', ');
        const reason=input.value.trim()||dayNotes[select.value]||'';
        if(open&&!reason){info.textContent='Enter a reason to open this day.';input.focus();return;}
        select.disabled=input.disabled=save.disabled=true;
        try{
          const res=await fetch('/api/roster-exceptions',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({date,resource,open,types,reason,previous:prior?.at||''})});
          const data=await res.json();
          if(!res.ok)throw Error(data.error||'Could not save availability.');
          days=data.rosterExceptions;
          const message=resource+' · '+label(date)+' · '+select.value+' saved';
          save.hidden=true;
          if(!pending())draw(message,true);
          else {info.textContent=message;prior=days[date][resource];original=select.value;input.defaultValue=input.value;select.disabled=input.disabled=save.disabled=false;}
        }catch(error){info.textContent=error.message;select.disabled=input.disabled=save.disabled=false;}
      };
    }
  }
  try{await load();draw();}catch(error){root.textContent=error.message;}
}
