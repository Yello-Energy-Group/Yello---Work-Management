import {renderJobRegister,jobStage,completionCount,esc} from './job-register.js';
import {interactionTypes, milestones} from './job-journey.js';
import {formatCrmDate} from './crm-standards.js';

const date=value=>formatCrmDate(value,'—');
const kinds=[['all','All activity'],['system','System Logs'],['communication','Communication Logs']];
export const activityLogViews=[
  {id:'all',title:'All Logs'},
  {id:'communication',title:'2-Way Logs'}
];
async function request(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Request failed.');
  return result;
}
function timeline(events,kind,includeClient=false,showLinks=true){
  const visible=kind==='all'?events:events.filter(e=>e.type===kind);
  return `<div class="grid-central-history">${visible.map(e=>`<article>
    <time>${esc([date(e.at),e.person,e.source].filter(Boolean).join(' · '))}</time>
    ${includeClient?`<a href="${esc(e.href)}">${esc([e.client,e.sale].filter(Boolean).join(' · '))}</a>`:''}
    ${e.type==='communication'?`<strong>${esc([e.channel,e.status].filter(Boolean).join(' · '))}</strong>
      <p>${esc(e.recipient||'Recipient not recorded')}</p>`:''}
    <p>${esc(e.action)}</p>${e.body?`<details><summary>View message</summary><p>${esc(e.body)}</p></details>`:''}
    ${showLinks&&!includeClient&&e.href!==location.hash?`<a href="${esc(e.href)}">Open source →</a>`:''}
  </article>`).join('')||'<p>No entries in this view.</p>'}</div>`;
}
export async function mountActivityLogs(panel,parts){
  const [first,second]=parts;
  const filter=first==='system'||activityLogViews.some(view=>view.id===first);
  const kind=filter?first:'all';
  const id=filter?second:first;
  const route=location.hash;
  panel.innerHTML='<p role="status">Loading activity…</p>';
  try{
    const url=id?`/api/activity/${encodeURIComponent(decodeURIComponent(id))}`:'/api/activity';
    const {events,client}=await request(url);
    if(location.hash!==route)return;
    panel.innerHTML=`<nav class="mg-status-filters" aria-label="Activity Logs tabs">${activityLogViews.map(view=>
      `<a class="sales-button" href="#activity-logs/${view.id}${id?'/'+esc(id):''}" ${view.id===kind?'aria-current="page"':''}>${view.title}</a>`).join('')}</nav>
      ${kind==='system'?'<h2>System Logs</h2>':''}
      ${id?`<h2>Activity for ${esc(client||'this client')}</h2><a href="#activity-logs/${kind}">View all activity</a>`:''}
      ${timeline(events,kind,true)}`;
  }catch(error){if(location.hash===route)panel.innerHTML=`<p role="alert">${esc(error.message)}</p>`;}
}

function conversation(items,all){
  return items.map(m=>{
    const replied=all.some(reply=>reply.replyTo===m.id);
    const status=m.requestRep?(replied?'Rep responded':'Awaiting rep response'):m.replyTo?'Response to request':'';
    const parent=m.replyTo&&all.find(entry=>entry.id===m.replyTo);
    return `<article class="job-entry"><small>${esc([m.category,m.by,date(m.at),status].filter(Boolean).join(' · '))}</small>
      ${parent?`<blockquote>${esc(parent.text)}</blockquote>`:''}<p>${esc(m.text)}</p></article>`;
  }).join('');
}
const shortLabels=new Map(milestones.map(([id,,,label])=>[id,label]));

function milestoneList(job,currentId){
  return job.milestones.map((step,index)=>{
    const updates=job.conversation.filter(message=>message.milestone===step.id);
    const complete=step.status==='Complete',current=step.id===currentId;
    const skipped=['Not required','No partial completion recorded'].includes(step.status);
    const status=step.status==='Awaiting record'?(current?'Current step':''):step.status;
    return `<li class="job-stop" data-complete="${complete}">
      <button type="button" data-milestone="${esc(step.id)}" aria-controls="job-milestone-detail" ${current?'aria-current="step"':''} title="${esc(step.label)}">
        <span class="job-step-marker" aria-hidden="true">${complete?'✓':skipped?'–':index+1}</span>
        <span class="job-step-copy"><strong class="step-short">${esc(shortLabels.get(step.id)||step.label)}</strong><strong class="step-full">${esc(step.label)}</strong>
          ${status?`<small>${esc(status)}</small>`:''}
          ${step.at?`<time datetime="${esc(step.at)}">${esc(date(step.at))}</time>`:''}
          ${updates.length?`<small>${updates.length} update${updates.length===1?'':'s'}</small>`:''}
        </span>
      </button></li>`;
  }).join('');
}
const entries=items=>items.map(entry=>`<article class="job-entry"><small>${esc(entry.by)} · ${esc(date(entry.at))}</small><p>${esc(entry.text)}</p></article>`).join('');

function closeJob(job){
  let content;
  if(job.signOff){
    content=`<p><strong>Signed off by ${esc(job.signOff.by)}</strong> · ${esc(date(job.signOff.at))} · Order V${esc(job.signOff.orderVersion)}</p>
      <h3>Final project notes</h3><p class="job-sign-off-notes">${esc(job.signOff.text)}</p>`;
  }else if(!job.completedAt||!job.released){
    content='<p>Full Project Completion and current Job Crossover readiness are required for sign-off.</p>';
  }else if(!job.signOffReviewer){
    content='<p>Awaiting sign-off from Vick or Nidhi.</p>';
  }else{
    content=`<form data-job-action="sign-off">
      <label>Final project notes<textarea name="text" required maxlength="2000" placeholder="What went well? Anything to recognise, repeat, or use for training?"></textarea></label>
      <label class="job-sign-off-confirm"><input type="checkbox" name="confirmed" required> I’ve completed the final assessment and approve closing this job.</label>
      <button class="sales-button primary">Sign off as ${esc(job.signOffReviewer)}</button><p role="status"></p>
    </form>`;
  }
  return `<div class="job-close-panel" id="job-close-panel">${content}</div>`;
}

export async function mountJobWorkspace(panel,parts=[]){
  panel._jobStepperCleanup?.();
  const closed=parts[0]==='completed';
  const id=closed?parts[1]:parts[0];
  const route=location.hash,url=id?`/api/job-workspace/${encodeURIComponent(id)}`:'/api/job-workspace';
  panel.innerHTML='<p role="status">Loading jobs…</p>';
  try{
    const data=await request(url);
    if(location.hash!==route)return;
    if(!id){
      renderJobRegister(panel,data.jobs,closed);
      return;
    }
    let kind='all',section='progress',selectedId;
    const draw=job=>{
      panel._jobStepperCleanup?.();
      const [stage,owner,next]=jobStage(job);
      const currentId=job.milestones.find(step=>step.label===stage)?.id;
      const current=job.instructions.at(-1);
      const requests=job.conversation.filter(m=>m.requestRep&&!job.conversation.some(reply=>reply.replyTo===m.id));
      const {done,total}=completionCount(job);
      const sections=[['progress','Job Progress'],['conversation','Team Conversation'],['instructions','Current Instructions'],['journey','Client Journey'],['close','Close Job']];
      const back=closed||job.signOff?'#job-management/completed':'#job-management';
      panel.innerHTML=`<div class="monday-grid-record job-record">
        <div class="monday-grid-record-nav"><a class="monday-grid-back" href="${back}">← ${closed||job.signOff?'Closed Jobs':'Current Jobs'}</a></div>
        <div class="monday-grid-overview"><div class="monday-grid-identity"><dl><div><dt>Client Name</dt><dd><h2>${esc(job.client)}</h2></dd></div></dl><span class="monday-grid-group">${esc(job.sale)}</span></div></div>
        <label class="job-progress-count"><strong>Job progress</strong><span>${done} of ${total} milestones complete</span>
          <progress value="${done}" max="${Math.max(1,total)}" aria-valuetext="${done} of ${total} applicable milestones complete"></progress></label>
        <div class="job-detail-layout"><div class="job-status-strip"><strong>Current stage · ${esc(stage)}</strong><span>${esc(next)}</span></div>
        <aside class="job-detail-sidebar"><nav aria-label="Job sections">${sections.map(([key,label],i)=>`<button type="button" data-section="${key}" aria-controls="job-panel-${key}"><span>${i+1}</span>${label}</button>`).join('')}</nav>
          <section class="monday-grid-card"><h3>Job Details</h3><dl>${[['Sales Rep',job.rep||'Not recorded'],['Stage owner',owner],['Confirmed install',date(job.booking?.date)]].map(([label,value])=>
            `<div class="monday-grid-field"><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
            ${job.role==='management'?`<a href="#job-crossover-check/${encodeURIComponent(job.id)}/submission">Job Crossover</a><a href="#install-management/job-scheduling">Install Management</a>`:''}</section></aside>
        <div class="job-detail-body"><section class="monday-grid-card" id="job-panel-progress"><h3>Job Progress</h3>
        <ol class="job-stepper" aria-label="Job milestones">${milestoneList(job,currentId)}</ol>
        <div id="job-milestone-detail" class="job-step-detail"></div>
        <button type="button" class="sales-button" data-close-job aria-controls="job-close-panel">${job.signOff?'Closed ✓':'Close Job'}</button>
        </section>
          <section class="monday-grid-card" id="job-panel-conversation"><h3>Team Conversation</h3>${conversation(job.conversation,job.conversation)||'<p>No team messages yet.</p>'}
            <form data-job-action="message">
              <label>Interaction type<select name="category">${interactionTypes.map(type=>`<option ${type==='Job Interaction'?'selected':''}>${esc(type)}</option>`).join('')}</select></label>
              <label>Milestone<select name="milestone"><option value="">General job update</option>${milestones.map(([id,label])=>`<option value="${id}">${esc(label)}</option>`).join('')}</select></label>
              ${job.role==='management'?'<label><span><input type="checkbox" name="requestRep"> Request a response from the assigned rep</span></label>':
                requests.length?`<label>Reply to request<select name="replyTo"><option value="">New message</option>${requests.map(m=>`<option value="${esc(m.id)}">${esc(m.text)}</option>`).join('')}</select></label>`:''}
              <label>Internal message<textarea name="text" required maxlength="2000"></textarea></label><button class="sales-button primary">Post message</button><p role="status"></p></form>
          </section>
          <section class="monday-grid-card" id="job-panel-instructions"><h3>Current Instructions</h3>${current?entries([current]):'<p>No current instructions recorded.</p>'}
            ${job.instructions.length>1?`<details><summary>Previous instructions</summary>${entries(job.instructions.slice(0,-1).reverse())}</details>`:''}
            ${job.role==='management'?'<form data-job-action="instruction"><label>Set current instructions<textarea name="text" required maxlength="2000"></textarea></label><button class="sales-button">Save instructions</button><p role="status"></p></form>':''}
          </section>
        <section class="monday-grid-card" id="job-panel-journey"><h3>Client Journey</h3><nav class="mg-status-filters" aria-label="Job timeline filters">${kinds.map(([key,label])=>
          `<button type="button" data-timeline="${key}" aria-pressed="${key===kind}">${label}</button>`).join('')}</nav><div class="job-timeline">${timeline(job.timeline,kind,false,job.role==='management')}</div>
        </section><section class="monday-grid-card" id="job-panel-close"><h3>Close Job</h3>${closeJob(job)}</section></div></div></div>`;
      const navButtons=panel.querySelectorAll('.job-detail-sidebar [data-section]');
      function show(key){
        section=key;
        navButtons.forEach(button=>{
          const selected=button.dataset.section===section;
          button.setAttribute('aria-pressed',String(selected));
          panel.querySelector('#'+button.getAttribute('aria-controls')).hidden=!selected;
        });
      }
      navButtons.forEach(button=>button.addEventListener('click',()=>show(button.dataset.section)));
      show(section);
      const track=panel.querySelector('.job-stepper'),detail=panel.querySelector('#job-milestone-detail');
      const mobile=window.matchMedia('(max-width: 760px)');
      function selectMilestone(id){
        const step=job.milestones.find(s=>s.id===id);
        if(!step)return;
        selectedId=id;
        const updates=job.conversation.filter(m=>m.milestone===id);
        detail.innerHTML=`<h4>${esc(step.label)}</h4><p>${esc([step.source,step.at&&date(step.at),step.detail].filter(Boolean).join(' · '))}</p>
          ${conversation(updates,job.conversation)}<button class="sales-button" type="button" data-update-stage="${esc(id)}">Add update</button>`;
        track.querySelectorAll('[data-milestone]').forEach(button=>{
          const selected=button.dataset.milestone===id;
          button.setAttribute('aria-expanded',String(selected));
          if(!selected)return;
          if(mobile.matches)button.after(detail);
          else{
            const bounds=button.getBoundingClientRect(),viewport=track.getBoundingClientRect();
            if(bounds.left<viewport.left || bounds.right>viewport.right){
              track.scrollLeft+=bounds.left-viewport.left-(track.clientWidth-bounds.width)/2;
            }
          }
        });
        if(!mobile.matches)track.after(detail);
      }
      track.onclick=event=>{
        const button=event.target.closest('[data-milestone]');
        if(button)selectMilestone(button.dataset.milestone);
      };
      selectMilestone(selectedId??currentId??job.milestones.at(-1)?.id);
      const reposition=()=>selectMilestone(selectedId);
      mobile.addEventListener('change',reposition);
      panel._jobStepperCleanup=()=>{mobile.removeEventListener('change',reposition);delete panel._jobStepperCleanup;};
      detail.onclick=event=>{
        const button=event.target.closest('[data-update-stage]');
        if(!button)return;
        show('conversation');
        const form=panel.querySelector('[data-job-action="message"]');
        form.elements.milestone.value=button.dataset.updateStage;
        if(form.elements.replyTo)form.elements.replyTo.value='';
        form.elements.text.focus();
      };
      panel.querySelector('[data-close-job]').addEventListener('click',()=>{
        show('close');
        panel.querySelector('[data-section="close"]').focus();
      });
      panel.querySelectorAll('[data-timeline]').forEach(button=>button.addEventListener('click',()=>{
        kind=button.dataset.timeline;
        panel.querySelectorAll('[data-timeline]').forEach(control=>control.setAttribute('aria-pressed',String(control===button)));
        panel.querySelector('.job-timeline').innerHTML=timeline(job.timeline,kind,false,job.role==='management');
      }));
      panel.querySelectorAll('[data-job-action]').forEach(form=>form.addEventListener('submit',async event=>{
        event.preventDefault();
        const button=form.querySelector('button');button.disabled=true;
        try{
          const data=new FormData(form);
          const result=await request(url,{revision:job.revision,action:form.dataset.jobAction,text:data.get('text'),category:data.get('category'),milestone:data.get('milestone'),replyTo:data.get('replyTo'),requestRep:data.has('requestRep'),confirmed:data.has('confirmed')});
          if(location.hash===route)draw(result.job);
        }catch(error){form.querySelector('[role="status"]').textContent=error.message;}
        finally{button.disabled=false;}
      }));
    };
    draw(data.job);
  }catch(error){if(location.hash===route)panel.innerHTML=`<p role="alert">${esc(error.message)}</p>`;}
}
