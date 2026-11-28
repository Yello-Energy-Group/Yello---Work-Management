import {formatCrmDate} from './crm-standards.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=value=>formatCrmDate(value,'—');
const kinds=[['all','All activity'],['system','System Logs'],['communication','Communication Logs']];
async function request(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Request failed.');
  return result;
}
function timeline(events,kind,includeClient=false){
  const visible=kind==='all'?events:events.filter(e=>e.type===kind);
  return `<div class="grid-central-history">${visible.map(e=>`<article>
    <time>${esc([date(e.at),e.person,e.source].filter(Boolean).join(' · '))}</time>
    ${includeClient?`<a href="${esc(e.href)}">${esc([e.client,e.sale].filter(Boolean).join(' · '))}</a>`:''}
    ${e.type==='communication'?`<strong>${esc([e.channel,e.status].filter(Boolean).join(' · '))}</strong>
      <p>${esc(e.recipient||'Recipient not recorded')}</p>`:''}
    <p>${esc(e.action)}</p>${e.body?`<details><summary>View message</summary><p>${esc(e.body)}</p></details>`:''}
    ${!includeClient&&e.href!==location.hash?`<a href="${esc(e.href)}">Open source →</a>`:''}
  </article>`).join('')||'<p>No entries in this view.</p>'}</div>`;
}
export async function mountActivityLogs(panel,parts){
  const [first,second]=parts;
  const kind=first==='communication'?'communication':'system';
  const id=first==='communication'||first==='system'?second:first;
  const url=id?`/api/activity/${encodeURIComponent(id)}`:'/api/activity';
  const route=location.hash;
  panel.innerHTML='<p role="status">Loading activity…</p>';
  try{
    const {events,client}=await request(url);
    if(location.hash!==route)return;
    panel.innerHTML=`<nav class="mg-status-filters" aria-label="Activity Logs tabs">${kinds.slice(1).map(([key,label])=>
      `<a class="sales-button" href="#activity-logs/${key}${id?'/'+encodeURIComponent(id):''}" ${key===kind?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
      ${id?`<h2>Activity for ${esc(client||'this client')}</h2><a href="#activity-logs/${kind}">View all activity</a>`:''}
      ${timeline(events,kind,true)}`;
  }catch(error){if(location.hash===route)panel.innerHTML=`<p role="alert">${esc(error.message)}</p>`;}
}

function progress(job){
  if(job.completedAt)return ['Project Complete','Project Completion','Review project handover'];
  if(!job.released)return ['Readiness review required','Admin Management','Reconfirm Job Crossover'];
  if(job.booking)return ['Install Booked','Install Management','Deliver the confirmed installation'];
  if(job.schedule)return ['Scheduled','Job Booking','Confirm the appointment with the client'];
  return ['Ready to Schedule','Job Scheduling','Assign a crew and propose a date'];
}
const entries=items=>items.map(entry=>`<article class="job-entry"><small>${esc(entry.by)} · ${esc(date(entry.at))}</small><p>${esc(entry.text)}</p></article>`).join('');

export async function mountJobWorkspace(panel,id){
  const route=location.hash,url=id?`/api/job-workspace/${encodeURIComponent(id)}`:'/api/job-workspace';
  panel.innerHTML='<p role="status">Loading jobs…</p>';
  try{
    const data=await request(url);
    if(location.hash!==route)return;
    if(!id){
      panel.innerHTML=`<h2>Job Register</h2><div class="job-register">${data.jobs.map(job=>`<a href="#job-management/${encodeURIComponent(job.id)}">
        <strong>${esc(job.client)}</strong><span>${esc(job.sale)} · ${esc(job.rep||'Rep not recorded')}</span><span>${esc(progress(job)[0])}</span>
      </a>`).join('')||'<p>Jobs appear here after confirmed Job Crossover submission.</p>'}</div>`;
      return;
    }
    let kind='all';
    const draw=job=>{
      const [stage,owner,next]=progress(job);
      const current=job.instructions.at(-1);
      panel.innerHTML=`<a href="#job-management" class="sales-button">← Job Register</a>
        <section class="job-summary"><h2>${esc(job.client)}</h2><p>${esc(job.sale)}</p>
          <dl>${[['Current stage',stage],['Next action',next],['Owner',owner],['Rep',job.rep||'Not recorded'],['Confirmed install',date(job.booking?.date)]].map(([label,value])=>
            `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
          <a href="#job-crossover-check/${encodeURIComponent(job.id)}/submission">Job Crossover</a> · <a href="#install-management/job-scheduling">Install Management</a>
        </section>
        <div class="job-workspace-columns">
          <section><h2>Team Conversation</h2>${entries(job.conversation)||'<p>No team messages yet.</p>'}
            <form data-job-action="message"><label>Internal message<textarea name="text" required maxlength="2000"></textarea></label><button class="sales-button primary">Post message</button><p role="status"></p></form>
          </section>
          <section><h2>Current Instructions</h2>${current?entries([current]):'<p>No current instructions recorded.</p>'}
            ${job.instructions.length>1?`<details><summary>Previous instructions</summary>${entries(job.instructions.slice(0,-1).reverse())}</details>`:''}
            ${job.role==='management'?'<form data-job-action="instruction"><label>Set current instructions<textarea name="text" required maxlength="2000"></textarea></label><button class="sales-button">Save instructions</button><p role="status"></p></form>':''}
          </section>
        </div>
        <section><h2>Job Timeline</h2><nav class="mg-status-filters" aria-label="Job timeline filters">${kinds.map(([key,label])=>
          `<button type="button" data-timeline="${key}" aria-pressed="${key===kind}">${label}</button>`).join('')}</nav><div class="job-timeline">${timeline(job.timeline,kind)}</div>
        </section>`;
      panel.querySelectorAll('[data-timeline]').forEach(button=>button.addEventListener('click',()=>{
        kind=button.dataset.timeline;
        panel.querySelectorAll('[data-timeline]').forEach(control=>control.setAttribute('aria-pressed',String(control===button)));
        panel.querySelector('.job-timeline').innerHTML=timeline(job.timeline,kind);
      }));
      panel.querySelectorAll('[data-job-action]').forEach(form=>form.addEventListener('submit',async event=>{
        event.preventDefault();
        const button=form.querySelector('button');button.disabled=true;
        try{
          const result=await request(url,{revision:job.revision,action:form.dataset.jobAction,text:new FormData(form).get('text')});
          if(location.hash===route)draw(result.job);
        }catch(error){form.querySelector('[role="status"]').textContent=error.message;}
        finally{button.disabled=false;}
      }));
    };
    draw(data.job);
  }catch(error){if(location.hash===route)panel.innerHTML=`<p role="alert">${esc(error.message)}</p>`;}
}
