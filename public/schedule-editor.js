import {rosterWorkers,rosterOpen,scheduleCutoff} from './project-plan.js';
import {crewError,teamException,teamName} from './schedule-rules.js';
import {jobInformation} from './project-client-card.js';
import {releasedJob,isElectrician,teams,workloadType} from './project-plan.js';
import {changes,ofp,loadLabel,scheduleState} from './schedule-priority.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=visits=>visits.map(v=>[v.date,v.work,v.people.join(', ')].join(' · ')).join(' / ');
export function editAllocation(root,record,visits,exceptions,start){
  const host=root.querySelector('.ps-inline');
  const entries=visits.filter(v=>v.job.id===record.id);
  const job=entries[0]?.job||releasedJob(record);
  const count=changes(record),cutoff=scheduleCutoff();
  const locked=!!record.jobSchedule?.reason;
  const restricted=count>=3&&locked;
  const draft=record.scheduleDraft?.submissionId===record.crossover.submission.id?record.scheduleDraft.visits:null;
  if(locked||record.installBooking)start=null;
  const rows=entries.map((v,i)=>({work:v.work,date:(!i&&start?.date)||draft?.[i]?.date||v.date,people:[...((!i&&start?.people)||draft?.[i]?.people||v.people)]}));
  const readOnly=record.installBooking||record.projectCompletion||record.schedulePriority==='On Hold'||entries.every(v=>v.date<cutoff);
  const editable=!readOnly&&!restricted&&!locked;
  const history=[...(record.scheduleHistory||[])].reverse();
  host.hidden=false;
  host.dataset.id=record.id;
  host.innerHTML='<header><strong>'+esc(job.name)+' · '+esc(job.priority)+'</strong><button type="button" data-actions aria-expanded="false">Actions ▾</button><span>'+count+' changes'+(count>=2?' · '+(restricted?'Manager unlock required':count===2?'One change left':'Manager authorised'):'')+'</span><button type="button" data-close>Close</button></header>'+
    '<div class="ps-facts">'+[['Status',scheduleState(record)],['Location',record.fields.Location||job.suburb],['Job Type',record.fields['System Type']],['Work Type',job.workType],['Load Type',loadLabel(record.projectPick?.proposal?.[0]||entries[0])],['Days Allowed',record.fields['Days Allowed']||entries.length],['OFP',ofp(record)]].map(([label,value])=>'<div>'+label+'<b>'+esc(value||'—')+'</b></div>').join('')+'</div>'+
    jobInformation(record)+
    '<div class="ps-people"><table><thead><tr><th colspan="3">Visit</th><th colspan="3">Electricians</th><th colspan="6">Technicians</th></tr><tr><th>Work</th><th>Date</th><th>Team</th>'+
    rosterWorkers.map(p=>'<th>'+p+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map((v,i)=>'<tr><td>'+esc(v.work)+'</td><td><input type="date" min="'+cutoff+'" aria-label="Work date '+(i+1)+'" value="'+esc(v.date)+'"></td>'+
      '<td>'+(!job.battery&&workloadType(v.work)==='Install'?'<select aria-label="Technician team '+(i+1)+'"><option value="">Individual</option><option value="A">Team A</option><option value="B">Team B</option></select>':'—')+'</td>'+
      rosterWorkers.map(p=>'<td><button type="button" data-person="'+p+'" aria-label="'+esc(v.work+' '+p)+'"></button></td>').join('')+'</tr>').join('')+
    '</tbody></table></div><p class="ps-original">System proposal · '+esc(text(record.projectPick?.proposal||entries))+'</p>'+
    '<p role="status"></p>'+
    (entries.length&&!record.projectCompletion&&entries.some(v=>v.date>=cutoff)?'<details><summary>Scheduling notes</summary><textarea maxlength="1000" aria-label="Schedule notes">'+esc(record.scheduleNotes?.findLast(n=>n.submissionId===record.crossover.submission.id)?.text)+'</textarea><button data-save-note>Save notes</button></details>':'')+
    (editable?'<footer><input aria-label="Reason" placeholder="'+(restricted?'Manager unlock reason':'Reason for locking')+'" maxlength="500"><button type="button" data-lock>'+(restricted?'Manager unlock':locked?'Save & relock':'Lock schedule')+'</button></footer>':'')+
    '<details><summary>Change log · '+history.length+' entries</summary>'+history.map(h=>'<article><b>'+esc(new Date(h.at).toLocaleString('en-AU',{timeZone:'Australia/Sydney'}))+' · '+esc(h.by)+' · '+esc(h.action||'Locked')+'</b><div>'+esc(h.reason)+'</div>'+(h.teamExceptions||[]).map(x=>'<div>Confirmed exception · '+esc(x.date+' · '+x.exception)+'</div>').join('')+(h.previous?'<div>Before · '+esc(text(h.previous))+'</div>':'')+'<div>After · '+esc(h.visits?text(h.visits):h.date?h.date+' · '+h.crew:'—')+'</div></article>').join('')+'</details>';
  const message=host.querySelector('[role=status]'),lock=host.querySelector('[data-lock]');
  const lines=[...host.querySelectorAll('tbody tr')];
  let saving=false,queued=false,error='';
  async function post(body){
    const response=await fetch('/api/job-workspace/'+encodeURIComponent(record.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:record.revision})});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Could not save changes.');
    record.revision=data.job.revision;
  }
  const paused=record.schedulePause?.submissionId===record.crossover.submission.id;
  const blocked=record.projectCompletion||record.partialCompletion||(!paused&&entries.some(v=>v.date<cutoff));
  const commands=blocked?[]:paused?['Resume']:restricted&&!record.scheduleManager?[]:record.installBooking?['Rebook']:locked?['Unlock','Rebook','Hold','Cancel']:['Hold','Cancel'];
  const proposal=record.projectPick?.proposal||entries;
  const controls=document.createElement('div');
  controls.className='ps-commands';
  controls.innerHTML=(editable?'<button data-copy>Copy system schedule</button>':'')+
    '<div class="ps-action-menu" hidden>'+['Lock','Unlock','Rebook','Hold','Cancel',...(paused?['Resume']:[])].map(c=>{
      const allowed=c==='Lock'?editable:commands.includes(c);
      const why=blocked?'Read-only visit':paused?'Resume first':restricted&&!record.scheduleManager?'Manager required':record.installBooking?'Use Rebook':locked?'Already locked':'Lock first';
      return '<button type="button" data-command="'+c+'" '+(allowed?'':'disabled')+'>'+c+(allowed?'':'<small>'+why+'</small>')+'</button>';
    }).join('')+'</div>'+
    '<div class="ps-confirm" hidden><strong></strong><input aria-label="Action reason" placeholder="Reason for this action" maxlength="500"><button data-accept>Confirm</button><button data-back>Back</button></div>';
  host.querySelector('header').after(controls);
  const actions=host.querySelector('[data-actions]'),menu=controls.querySelector('.ps-action-menu');
  actions.onclick=()=>{menu.hidden=!menu.hidden;actions.setAttribute('aria-expanded',String(!menu.hidden));confirm.hidden=true;};
  const confirm=controls.querySelector('.ps-confirm');
  controls.querySelector('[data-back]').onclick=()=>confirm.hidden=true;
  const descriptions={
    Resume:'Return this job to System Job Schedule for a new proposal.',
    Unlock:'Return to editing. The current crew remains reserved.',
    Rebook:'Remove the current confirmation and return to editing. The crew stays reserved until the replacement is locked. Confirm the new date in Job Booking.',
    Hold:'Release the crew and pause scheduling. The client stays in List View.',
    Cancel:'Cancel this allocation and release the crew. The sales order is unchanged.'
  };
  for(const b of controls.querySelectorAll('[data-command]'))b.onclick=()=>{
    if(saving)return;
    const command=b.dataset.command;
    if(command==='Lock'){
      confirm.hidden=true;
      if(lock.disabled){message.scrollIntoView({block:'nearest'});return;}
      host.querySelector('footer input').focus();
      lock.click();return;
    }
    confirm.hidden=false;
    confirm.querySelector('strong').textContent=descriptions[command];
    const reason=confirm.querySelector('input');reason.value='';reason.focus();
    const accept=confirm.querySelector('[data-accept]');
    accept.textContent='Confirm '+command;
    accept.onclick=async()=>{
      if(saving)return;
      if(!reason.value.trim()){reason.focus();message.textContent='Enter a reason for '+command+'.';return;}
      accept.disabled=true;
      try{
        await post({action:command==='Unlock'?'unlock-schedule':'schedule-action',command,reason:reason.value.trim()});
        const target='#install-management/job-scheduling'+(['Rebook','Unlock'].includes(command)?'/client/'+encodeURIComponent(record.id):'');
        if(location.hash===target)location.reload();else location.hash=target;
      }catch(e){message.textContent=e.message;accept.disabled=false;}
    };
  };
  if(editable)controls.querySelector('[data-copy]').onclick=()=>{
    if(saving)return;
    if(proposal.length!==rows.length||proposal.some((v,i)=>v.work!==rows[i].work||v.date<cutoff)){
      message.textContent='The original visits no longer match this job. Review the dates manually.';return;
    }
    rows.forEach((row,i)=>{
      row.date=proposal[i].date;
      row.people=[...proposal[i].people];
      lines[i].querySelector('input').value=row.date;
    });
    save();
  };
  if(paused){
    host.querySelector('.ps-people').hidden=true;
    host.querySelector('.ps-original').textContent=record.schedulePause.status+' · '+record.schedulePause.reason;
  }
  const notes=host.querySelector('[data-save-note]');
  if(notes)notes.onclick=async()=>{
    if(saving)return;
    const text=host.querySelector('textarea').value.trim();
    if(!text){message.textContent='Enter a schedule note first.';return;}
    notes.disabled=true;
    try{
      await post({action:'schedule-note',text});
      (record.scheduleNotes??=[]).push({text,submissionId:record.crossover.submission.id});
      message.textContent='Notes saved.';
    }catch(e){message.textContent=e.message;}
    notes.disabled=false;
  };
  function update(){
    let problem='',warning='';
    lines.forEach((line,i)=>{
      const row=rows[i],base=entries[i],fixed=!editable||base.date<cutoff;
      const input=line.querySelector('input');
      input.disabled=fixed;
      if(!fixed&&(!input.value||row.date<cutoff||i&&row.date<=rows[i-1].date))problem='Choose valid dates in visit order.';
      for(const b of line.querySelectorAll('button')){
        const p=b.dataset.person,on=row.people.includes(p);
        const other=visits.find(v=>v.job.id!==job.id&&v.date===row.date&&v.people.includes(p));
        const capped=p==='Scott'&&new Set(visits.filter(v=>v.job.id!==job.id&&v.date.slice(0,7)===row.date.slice(0,7)&&v.people.includes(p)).map(v=>v.date)).size>=12;
        const sameSite=isElectrician(p)&&visits.some(v=>v.job.id!==job.id&&job.site&&v.job.site===job.site&&v.date===row.date&&v.people.some(isElectrician));
        const why=sameSite?'Electrician already allocated to this site':!rosterOpen(p,row.date,exceptions)?'Off roster':other?'Assigned to '+other.job.name:capped?'Monthly limit':'';
        b.disabled=fixed||!!why&&!on;
        b.title=why||p;
        b.setAttribute('aria-pressed',String(on));
        b.textContent=on?'✓':why?'—':'+';
        b.classList.toggle('conflict',on&&!!why);
        if(!fixed&&on&&why)problem=p+' · '+why;
      }
      const team=line.querySelector('select');
      if(team){
        team.disabled=fixed;
        team.value=teamName(row.people);
        for(const key of Object.keys(teams)){
          const missing=teams[key].filter(p=>line.querySelector('[data-person="'+p+'"]').disabled&&!row.people.includes(p));
          const option=team.querySelector('[value="'+key+'"]');
          option.disabled=!!missing.length;
          option.title=missing.length?'Unavailable · '+missing.join(', '):teams[key].join(', ');
        }
      }
      if(!fixed&&!problem){
        const exception=teamException(job,base,row.people);
        if(exception)warning=exception+' Confirm this exception when locking.';
        else problem=crewError(job,base,row.people);
      }
    });
    if(new Set(rows.flatMap(v=>v.people.filter(isElectrician))).size>1)problem='Choose the same electrician across this job’s visits.';
    if(lock){lock.disabled=saving||!!problem;lock.title=problem;}
    message.classList.toggle('ps-problem',!!error||!!problem||!!warning);
    if(locked&&!restricted&&!readOnly)problem='Unlock to edit, or choose Rebook to change the date.';
    message.textContent=error||(record.installBooking?'Booked · Choose Rebook to change this booking.':readOnly?'Read-only schedule':restricted?'Three changes reached. Only Management or the Projects Manager can unlock.':problem||warning||(saving?'Saving draft…':record.scheduleDraft?'Draft saved · Lock to confirm':'Select individual people to assign this job.'));
  }
  async function save(){
    if(saving){queued=true;return;}
    if(rows.some((v,i)=>!v.date||v.date<cutoff&&v.date!==entries[i].date))return update();
    saving=true;error='';update();
    const snapshot=structuredClone(rows);
    try{
      await post({action:'schedule-draft',visits:snapshot});
      record.scheduleDraft={visits:snapshot,submissionId:record.crossover.submission.id};
      host.querySelector('.ps-facts b').textContent='Draft';
      host.dispatchEvent(new Event('draft-saved'));
    }catch(e){error=e.message;}
    saving=false;
    if(queued){queued=false;return save();}
    update();
  }
  lines.forEach((line,i)=>{
    const team=line.querySelector('select');
    if(team)team.onchange=()=>{
      if(!team.value)return;
      rows[i].people=[...rows[i].people.filter(isElectrician),...teams[team.value]];
      save();
    };
    line.querySelector('input').onchange=e=>{const date=e.target.value;
      if(!date||date<cutoff){e.target.value=rows[i].date;return;}
      rows[i].date=date;
      rows[i].people=rows[i].people.filter(p=>rosterOpen(p,date,exceptions)&&
        !visits.some(v=>v.job.id!==job.id&&v.date===date&&v.people.includes(p)));
      save();};
    for(const b of line.querySelectorAll('button'))b.onclick=()=>{
      const p=b.dataset.person,row=rows[i];
      if(isElectrician(p)&&!row.people.includes(p)){
        for(const other of rows)if(other!==row&&other.people.some(isElectrician)){
          other.people=other.people.map(person=>isElectrician(person)?p:person);
        }
      }
      row.people=row.people.includes(p)?row.people.filter(x=>x!==p):[...row.people.filter(other=>!isElectrician(p)||!isElectrician(other)),p];
      save();
    };
  });
  host.querySelector('[data-close]').onclick=()=>{if(!saving){host.hidden=true;host.dispatchEvent(new Event('close-editor'));}};
  if(lock)lock.onclick=async()=>{
    const reason=host.querySelector('footer input').value.trim();
    if(!reason){message.textContent='Enter your reason below, then select Lock schedule.';host.querySelector('footer input').focus();return;}
    const warnings=rows.map((v,i)=>v.date>=cutoff&&teamException(job,entries[i],v.people)).filter(Boolean);
    if(warnings.length){
      const prompt=document.createElement('dialog');
      prompt.className='grid-dialog ps-team-warning';
      prompt.innerHTML='<h3>Confirm team exception</h3><p>'+esc(job.name)+'</p>'+
        warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+
        '<p>Are you sure you want to lock this crew instead? The exception and reason will be recorded.</p>'+
        '<form method="dialog"><button value="back" autofocus>Go back</button><button value="approve">Confirm and lock</button></form>';
      host.append(prompt);
      const accepted=await new Promise(resolve=>{
        prompt.onclose=()=>{resolve(prompt.returnValue==='approve');prompt.remove();};
        prompt.showModal();
      });
      if(!accepted||!host.isConnected||host.dataset.id!==record.id)return;
    }
    const finish=rows.find(v=>v.work==='Installation')||rows.at(-1);
    lock.disabled=true;
    try{
      await post({action:'schedule',reason,confirmTeamException:!!warnings.length,date:finish.date,crew:finish.people.join(', '),visitDates:rows.map(v=>v.date),visitCrews:rows.map(v=>v.people)});
      const target='#install-management/job-scheduling/client/'+encodeURIComponent(record.id);
      if(location.hash===target)location.reload();else location.hash=target;
    }catch(e){message.textContent=e.message;lock.disabled=false;}
  };
  update();
  if(editable&&(start?.people||start?.date&&start.date!==(draft?.[0]?.date||entries[0].date)))save();
  host.scrollIntoView({block:'nearest'});
}
