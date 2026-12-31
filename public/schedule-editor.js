import {rosterWorkers,rosterOpen,scheduleCutoff} from './project-plan.js';
import {crewError} from './schedule-rules.js';
import {changes} from './schedule-priority.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=visits=>visits.map(v=>[v.date,v.work,v.people.join(', ')].join(' · ')).join(' / ');
export function editAllocation(root,record,visits,exceptions,start){
  const host=root.querySelector('.ps-inline');
  const entries=visits.filter(v=>v.job.id===record.id);
  const job=entries[0].job;
  const count=changes(record),cutoff=scheduleCutoff();
  const locked=!!record.jobSchedule?.reason;
  const restricted=count>=3&&locked;
  const draft=record.scheduleDraft?.submissionId===record.crossover.submission.id?record.scheduleDraft.visits:null;
  const rows=entries.map((v,i)=>({work:v.work,date:(!i&&start?.date)||draft?.[i]?.date||v.date,people:[...((!i&&start?.people)||draft?.[i]?.people||v.people)]}));
  const readOnly=record.installBooking||record.projectCompletion||record.schedulePriority==='On Hold'||entries.every(v=>v.date<cutoff);
  const editable=!readOnly&&!restricted;
  const history=[...(record.scheduleHistory||[])].reverse();
  host.hidden=false;
  host.dataset.id=record.id;
  host.innerHTML='<header><strong>'+esc(job.name)+' · '+esc(job.priority)+'</strong><span>'+count+' changes'+(count>=2?' · '+(restricted?'Manager unlock required':count===2?'One change left':'Manager authorised'):'')+'</span><button type="button" data-close>Close</button></header>'+
    '<div class="ps-people"><table><thead><tr><th colspan="2">Visit</th><th colspan="3">Electricians</th><th colspan="6">Technicians</th></tr><tr><th>Work</th><th>Date</th>'+
    rosterWorkers.map(p=>'<th>'+p+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map((v,i)=>'<tr><td>'+esc(v.work)+'</td><td><input type="date" min="'+cutoff+'" aria-label="Work date '+(i+1)+'" value="'+esc(v.date)+'"></td>'+
      rosterWorkers.map(p=>'<td><button type="button" data-person="'+p+'" aria-label="'+esc(v.work+' '+p)+'"></button></td>').join('')+'</tr>').join('')+
    '</tbody></table></div><p class="ps-original">System proposal · '+esc(text(record.projectPick?.proposal||entries))+'</p>'+
    '<p role="status"></p>'+
    (!readOnly&&(editable||record.scheduleManager)?'<footer><input aria-label="Reason" placeholder="'+(restricted?'Manager unlock reason':'Reason for locking')+'" maxlength="500"><button type="button" data-lock>'+(restricted?'Manager unlock':locked?'Save & relock':'Lock schedule')+'</button></footer>':'')+
    '<details><summary>Change log · '+history.length+' entries</summary>'+history.map(h=>'<article><b>'+esc(new Date(h.at).toLocaleString('en-AU',{timeZone:'Australia/Sydney'}))+' · '+esc(h.by)+' · '+(h.action==='unlock'?'Unlocked':'Locked')+'</b><div>'+esc(h.reason)+'</div>'+(h.previous?'<div>Before · '+esc(text(h.previous))+'</div>':'')+'<div>After · '+esc(h.visits?text(h.visits):h.date+' · '+h.crew)+'</div></article>').join('')+'</details>';
  const message=host.querySelector('[role=status]'),lock=host.querySelector('[data-lock]');
  const lines=[...host.querySelectorAll('tbody tr')];
  let saving=false,queued=false,error='';
  async function post(body){
    const response=await fetch('/api/job-workspace/'+encodeURIComponent(record.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:record.revision})});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not save changes.');
    record.revision=data.job.revision;
  }
  function update(){
    let problem='';
    lines.forEach((line,i)=>{
      const row=rows[i],base=entries[i],fixed=!editable||base.date<cutoff;
      const input=line.querySelector('input');
      input.disabled=fixed;
      if(!fixed&&(!input.value||row.date<cutoff||i&&row.date<=rows[i-1].date))problem='Choose valid dates in visit order.';
      for(const b of line.querySelectorAll('button')){
        const p=b.dataset.person,on=row.people.includes(p);
        const other=visits.find(v=>v.job.id!==job.id&&v.date===row.date&&v.people.includes(p));
        const capped=p==='Scott'&&new Set(visits.filter(v=>v.job.id!==job.id&&v.date.slice(0,7)===row.date.slice(0,7)&&v.people.includes(p)).map(v=>v.date)).size>=12;
        const why=!rosterOpen(p,row.date,exceptions)?'Off roster':other?'Assigned to '+other.job.name:capped?'Monthly limit':'';
        b.disabled=fixed||!!why&&!on;
        b.title=why||p;
        b.setAttribute('aria-pressed',String(on));
        const cell=[...root.querySelectorAll('[data-job-id]')].find(x=>x.dataset.jobId===record.id&&x.closest('tr').querySelector('[data-visit-index="'+i+'"]'))?.closest('tr').querySelector('[data-toggle="'+p+'"]');
        if(cell&&row.date===base.date){
          cell.setAttribute('aria-pressed',String(on&&!why));
          cell.textContent=why?'—':on?'✓':'+';
        }
        b.textContent=on?'✓':why?'—':'+';
        b.classList.toggle('conflict',on&&!!why);
        if(!fixed&&on&&why)problem=p+' · '+why;
      }
      if(!fixed&&!problem)problem=crewError(job,base,row.people);
    });
    if(lock)lock.disabled=saving||!!problem;
    message.textContent=error||(readOnly?'Read-only schedule':restricted?'Three changes reached. Only Management or the Projects Manager can unlock.':problem||(saving?'Saving draft…':record.scheduleDraft?'Draft saved · Lock to confirm':'Select individual people to assign this job.'));
  }
  async function save(){
    if(saving){queued=true;return;}
    if(rows.some((v,i)=>!v.date||v.date<cutoff&&v.date!==entries[i].date))return update();
    saving=true;error='';update();
    const snapshot=structuredClone(rows);
    try{
      await post({action:'schedule-draft',visits:snapshot});
      for(const decision of root.querySelectorAll('[data-job-id]')){
        if(decision.dataset.jobId===record.id){
          decision.options[0].text='Draft';
          decision.dataset.state='Draft';
        }
      }
      record.scheduleDraft={visits:snapshot,submissionId:record.crossover.submission.id};
    }catch(e){error=e.message;}
    saving=false;
    if(queued){queued=false;return save();}
    update();
  }
  lines.forEach((line,i)=>{
    line.querySelector('input').onchange=e=>{const date=e.target.value;
      if(!date||date<cutoff){e.target.value=rows[i].date;return;}
      rows[i].date=date;
      rows[i].people=rows[i].people.filter(p=>rosterOpen(p,date,exceptions)&&
        !visits.some(v=>v.job.id!==job.id&&v.date===date&&v.people.includes(p)));
      save();};
    for(const b of line.querySelectorAll('button'))b.onclick=()=>{
      const p=b.dataset.person,row=rows[i];
      row.people=row.people.includes(p)?row.people.filter(x=>x!==p):[...row.people,p];
      save();
    };
  });
  host.querySelector('[data-close]').onclick=()=>{if(!saving){host.hidden=true;host.dispatchEvent(new Event('close-editor'));}};
  if(lock)lock.onclick=async()=>{
    const reason=host.querySelector('footer input').value.trim();
    if(!reason){message.textContent='Enter a reason first.';return;}
    const finish=rows.find(v=>v.work==='Installation')||rows.at(-1);
    lock.disabled=true;
    try{
      await post(restricted?{action:'unlock-schedule',reason}:{action:'schedule',reason,date:finish.date,crew:finish.people.join(', '),visitDates:rows.map(v=>v.date),visitCrews:rows.map(v=>v.people)});
      const target='#install-management/job-scheduling/client/'+encodeURIComponent(record.id);
      if(location.hash===target)location.reload();else location.hash=target;
    }catch(e){message.textContent=e.message;lock.disabled=false;}
  };
  update();
  if(editable&&(start?.people||start?.date&&start.date!==(draft?.[0]?.date||entries[0].date)))save();
  host.scrollIntoView({block:'nearest'});
}
