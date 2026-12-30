import {dayPlus,absenceTypes,rosterWorkers,rosterFor,rosterOpen,sydneyToday,releasedJob,makePlan} from './project-plan.js';
import {formatCrmDate} from './crm-standards.js';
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
    const old=root.querySelector('.adm-scroll');
    const previous=old&&{scrollTop:old.scrollTop,scrollLeft:old.scrollLeft};
    const workers=rosterWorkers.filter(w=>!worker||worker===w);
    const group=w=>rosterFor(w)!==w?rosterFor(w):'Electricians';
    const groups=[...new Set(workers.map(group))];
    const edge=w=>group(w)!==(workers[workers.indexOf(w)+1]&&group(workers[workers.indexOf(w)+1]))?' class="ps-end"':'';
    const visits=makePlan(jobs,today,days);
    const counts={Open:0,Blocked:0,'Confirmed open':0,'Confirmed blocked':0};
    const rows=[];
    const monthLabel=new Intl.DateTimeFormat('en-AU',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01'));
    const last=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
    const options=['Month','Today','Week 1','Week 2','Week 3','Week 4','Week 5'];
    const week=Number(view.slice(-1));
    const range=week?((week-1)*7+1)+'–'+Math.min(week*7,last)+' '+monthLabel:view==='Today'?formatCrmDate(today):monthLabel;
    for(let date=month+'-01';date.startsWith(month);date=dayPlus(date,1)){
      if((view==='Today'&&date!==today)||(week&&Math.ceil(Number(date.slice(-2))/7)!==week))continue;
      const label=new Intl.DateTimeFormat('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date));
      const cells=workers.map(w=>{
        const open=rosterOpen(w,date,days),entry=days[date]?.[w]||days[date]?.[rosterFor(w)];
        const text=open?'Open':'Blocked';
        counts[entry?'Confirmed '+text.toLowerCase():text]++;
        const visit=visits.find(v=>v.date===date&&v.people.includes(w));
        const labels=entry?.types?.length?entry.types.join(', '):text;
        const tip=[w+' · '+label,labels,entry?.note??entry?.reason,visit?.job.name].filter(Boolean).join('\n');
        const detail=worker?'<td class="ps-note">'+esc(entry?.note??entry?.reason??'—')+'</td><td><button data-edit '+(date<today?'disabled ':'')+'aria-label="Edit '+w+' · '+label+'">Edit</button></td>':'';
        return '<td'+edge(w)+' title="'+esc(tip)+'"><button data-worker="'+w+'" data-date="'+date+'" data-open="'+open+'" data-confirmed="'+!!entry+'" '+
          (date<today?'disabled ':'')+'aria-label="'+esc(tip)+'">'+
          (entry?'✓ ':'')+esc(labels)+'</button>'+(visit?'<small>'+esc(visit.job.name)+'</small>' :'')+'</td>'+detail;
      }).join('');
      rows.push('<tr data-date="'+date+'"><td>'+label+'</td>'+cells+'</tr>');
    }
    root.innerHTML='<div class="ps-front-head"><div><h2>Team Availability</h2><p>Select a day to edit availability. Hover over an entry to read the note.</p></div></div>'+
      '<section class="adm-kpis">'+Object.entries(counts).map(([label,n])=>'<div class="adm-total"><span>'+label+'</span><strong>'+n+'</strong></div>').join('')+'</section>'+
      '<div class="ps-tools"><label>Month<input type="month" value="'+month+'"></label><label>Worker<select><option value="">All workers</option>'+
      rosterWorkers.map(w=>'<option '+(worker===w?'selected':'')+'>'+w+'</option>').join('')+'</select></label>'+
      '<div class="ps-periods" role="group" aria-label="Availability view">'+options.map(v=>'<button data-view="'+v+'" aria-pressed="'+(view===v)+'" '+(v==='Week 5'&&last===28?'disabled':'')+'>'+v+'</button>').join('')+'</div></div>'+
      '<p role="status">'+esc(range+' · '+(message||'Totals count worker days in this view. Past dates are read-only.'))+'</p>'+
      '<div class="adm-top"><div></div></div><div class="adm-scroll" tabindex="0"><table><thead><tr><th scope="col">'+monthLabel+'</th>'+
      groups.map(g=>'<th scope="colgroup" colspan="'+workers.filter(w=>group(w)===g).length+'">'+g+'</th>') .join('')+(worker?'<th colspan="2">Availability</th>':'')+'</tr><tr><th scope="col">Date</th>'+
      workers.map(w=>'<th scope="col"'+edge(w)+'>'+w+'</th>').join('')+
      (worker?'<th>Note</th><th>Action</th>':'')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    root.querySelector('input').onchange=e=>{if(e.target.value){month=e.target.value;view='Month';draw();}};
    root.querySelector('select').onchange=e=>{worker=e.target.value;draw();};
    root.querySelector('.ps-periods').onclick=e=>{
      if(!e.target.dataset.view)return;
      view=e.target.dataset.view;
      if(view==='Today')month=today.slice(0,7);
      draw();
    };
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
    const scroller=root.querySelector('.adm-scroll');
    const current=scroller.querySelector('tr[data-date="'+today+'"]');
    if(current)current.setAttribute("aria-current","date");
    if(keep&&previous)scroller.scrollTo(previous.scrollLeft,previous.scrollTop);
    else if(current)scroller.scrollTop=current.offsetTop-scroller.querySelector('tbody').offsetTop;
    scroller.onclick=e=>{
      const button=e.target.closest('[data-edit]')?e.target.closest('tr').querySelector('[data-worker]'):e.target.closest('button[data-worker]');
      if(!button)return;
      const {date,worker:resource}=button.dataset;
      const prior=days[date]?.[resource],entry=prior||days[date]?.[rosterFor(resource)];
      const visit=visits.find(v=>v.date===date&&v.people.includes(resource));
      const dialog=document.createElement('dialog');
      dialog.className='grid-dialog ps-decision-dialog';
      const selected=entry?.types??(button.dataset.open==='true'?[]:['Blocked']);
      dialog.innerHTML='<form><h3>'+resource+' · '+formatCrmDate(date)+'</h3>'+
        (entry?'<p>Last confirmed by '+esc(entry.by)+'</p>':'')+
        (visit?'<p>Scheduled work · '+esc(visit.job.name)+' · '+esc(visit.work)+'</p>':'')+
        '<fieldset><legend>Availability</legend><label><input type="checkbox" name="available" '+(!selected.length?'checked':'')+'>Open</label>'+
        absenceTypes.map(t=>'<label><input type="checkbox" name="type" value="'+t+'" '+(selected.includes(t)?'checked':'')+'>'+t+'</label>').join('')+'</fieldset>'+
        '<p>Select one or more reasons to block this day. Move approved work first.</p>'+
        '<label>Note<textarea maxlength="500" name="reason">'+esc(entry?.note??entry?.reason)+'</textarea></label><p role="alert"></p>'+
        '<footer><button type="button">Cancel</button><button type="submit">Save availability</button></footer></form>';
      const available=dialog.querySelector('[name=available]'),choices=[...dialog.querySelectorAll('[name=type]')],note=dialog.querySelector('textarea');
      function sync(){
        available.checked=!choices.some(c=>c.checked);
        note.required=available.checked;
        note.placeholder=available.checked?'Enter a reason for opening this day':'Optional note';
      }
      available.onchange=()=>{choices.forEach(c=>c.checked=false);sync();};
      choices.forEach(c=>c.onchange=sync);sync();
      root.append(dialog);dialog.showModal();dialog.onclose=()=>dialog.remove();
      dialog.querySelector('button').onclick=()=>dialog.close();
      dialog.querySelector('form').onsubmit=async event=>{
        event.preventDefault();
        const types=new FormData(event.target).getAll('type'),open=!types.length,reason=note.value.trim();
        const submit=dialog.querySelector('[type=submit]');submit.disabled=true;
        try{
          const res=await fetch('/api/roster-exceptions',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({date,resource,open,types,reason,previous:prior?.at||''})});
          if(!res.ok)throw Error((await res.json()).error||'Could not confirm the change.');
          await load();dialog.close();
          draw(resource+' · '+formatCrmDate(date)+' · '+(open?'Open':'Blocked'),true);
        }catch(error){dialog.querySelector('[role=alert]').textContent=error.message;submit.disabled=false;}
      };
    };
  }
  try{await load();draw();}catch(error){root.textContent=error.message;}
}
