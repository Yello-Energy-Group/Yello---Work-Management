import {milestones} from './job-journey.js';
import {formatCrmDate} from './crm-standards.js';

export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function jobStage(job){
  if(job.signOff)return ['Closed','Job Management','Final assessment signed off'];
  const next=job.milestones.find(step=>['Awaiting record','Recheck required'].includes(step.status));
  if(next)return [next.label,next.source,next.status==='Recheck required'?'Reconfirm crossover readiness':'Awaiting '+next.label.toLowerCase()];
  return ['Ready for sign-off','Vick or Nidhi','Complete the final project assessment'];
}
export function completionCount(job){
  const applicable=job.milestones.filter(step=>!['Not required','No partial completion recorded'].includes(step.status));
  return {done:applicable.filter(step=>step.status==='Complete').length,total:applicable.length};
}

const progressLabels=new Map(milestones.map(([,name,,shortLabel])=>[name,shortLabel]));
progressLabels.set('Ready for sign-off','Sign-off');

function filterMenu(name,label,options,all){
  return `<div class="mg-filter-field"><span id="job-${name}">${label}</span><details name="job-register-filter">
    <summary aria-labelledby="job-${name} job-${name}-value"><span id="job-${name}-value" data-all-label="${all}">${all}</span></summary>
    <fieldset><legend class="mg-visually-hidden">${label}</legend><div class="mg-filter-options">
    <label><input type="checkbox" data-all checked>${all}</label>
    ${options.map(value=>`<label><input type="checkbox" name="${name}" value="${esc(value)}">${esc(value)}</label>`).join('')}
    </div></fieldset></details></div>`;
}

export function renderJobRegister(panel,jobs,closed){
  const scoped=jobs.filter(job=>Boolean(job.signOff)===closed);
  const route='#job-management';
  const href=closed?route+'/completed':route;
  const stageNames=closed?['Closed']:[...milestones.map(([,name])=>name),'Ready for sign-off'];
  const rows=scoped.map(job=>({job,stage:jobStage(job)[0],link:href+'/'+encodeURIComponent(job.id)}));
  const repName=job=>job.rep||'Rep not recorded';
  const reps=[...new Set(scoped.map(repName))].sort((a,b)=>a.localeCompare(b));
  const headers=['Client Name','Sale ID','Sales Rep','Current Stage','Confirmed Install','Rep Response'];
  panel.innerHTML=`<div class="job-board">
    <nav class="mg-status-filters grid-year-nav" aria-label="Job registers"><a class="sales-button" href="${route}" ${closed?'':'aria-current="page"'}>Current Jobs</a>
      <a class="sales-button" href="${route}/completed" ${closed?'aria-current="page"':''}>Closed Jobs</a>
      <div class="grid-app-totals"><span>Awaiting rep response<strong>${scoped.filter(j=>j.attention).length}</strong></span></div></nav>
    ${closed?'':`<section class="grid-kpis"><h2>Job progress</h2><div class="grid-kpi-layout"><aside><strong>Current Jobs</strong><span>Open jobs</span><strong>${rows.length}</strong></aside><div class="grid-stage-cards"></div></div></section>`}
    <form class="mg-register-tools monday-grid-filters job-register-filters" aria-label="Job register search">
      <div class="grid-search-actions"><button class="sales-button primary" type="submit">Submit</button><button class="sales-button" type="reset">Clear</button></div>
      <label>Client Name or Sale ID<input type="search" name="client"></label>
      ${closed?'':filterMenu('stages','Current Stage',stageNames,'All Stages')}${filterMenu('reps','Sales Rep',reps,'All Reps')}
      <label>Rep Response<select name="attention"><option value="">All Jobs</option><option value="waiting">Awaiting response</option></select></label></form>
    ${closed?'':`<div class="grid-view-switch" role="group" aria-label="Job view"><button class="sales-button" data-view="register" aria-pressed="true">Register</button><button class="sales-button" data-view="kanban" aria-pressed="false">Kanban</button><button class="sales-button" data-view="journey" aria-pressed="false">Client Journey</button></div><div class="grid-kanban" role="region" aria-label="Job Kanban" hidden></div>`}
    <p data-results aria-live="polite"></p>
    <div class="grid-register-scroll" tabindex="0" role="region" aria-label="Job register"><table class="grid-register monday-grid-table current-grid-table job-table">
      <thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
    <div class="mg-pagination"><span>20 jobs per page</span><div><button class="sales-button" data-page="-1">← Previous</button>
    <span data-page-label></span><button class="sales-button" data-page="1">Next →</button></div></div></div>`;
  const form=panel.querySelector('form');
  const menus=[...form.querySelectorAll('details')];
  function syncMenu(menu){
    const choices=[...menu.querySelectorAll('input[name]')];
    const checked=choices.filter(input=>input.checked);
    const summary=menu.querySelector('[data-all-label]');
    menu.querySelector('[data-all]').checked=checked.length===0;
    summary.textContent=checked.map(input=>input.value).join(', ')||summary.dataset.allLabel;
  }
  function readFilters(){
    const data=new FormData(form);
    return {query:data.get('client').trim().toLowerCase(),stages:data.getAll('stages'),reps:data.getAll('reps'),attention:data.get('attention')};
  }
  let filters=readFilters(),page=1,view='register';
  function draw(){
    const base=rows.filter(({job})=>(!filters.query||[job.client,job.sale].some(value=>String(value??'').toLowerCase().includes(filters.query)))&&
      (!filters.reps.length||filters.reps.includes(repName(job)))&&(!filters.attention||job.attention>0));
    const filtered=base.filter(row=>!filters.stages.length||filters.stages.includes(row.stage));
    const pages=Math.max(1,Math.ceil(filtered.length/20));
    page=Math.min(page,pages);
    const board=panel.querySelector('.grid-kanban');
    if(board){
      panel.querySelector('.grid-stage-cards').innerHTML=stageNames.map(stage=>{
        const count=base.filter(row=>row.stage===stage).length;
        return `<button type="button" data-stage="${esc(stage)}" title="${esc(stage)}" aria-pressed="${filters.stages.includes(stage)}"><span>${esc(progressLabels.get(stage)??stage)}</span><strong>${count}</strong></button>`;
      }).join('');
      board.hidden=view==='register';
      board.setAttribute('aria-label',view==='journey'?'Client Journey':'Job Kanban');
      if(view==='kanban')board.innerHTML=stageNames.filter(stage=>!filters.stages.length||filters.stages.includes(stage)).map(stage=>{
        const lane=filtered.filter(row=>row.stage===stage);
        return `<section><h3>${esc(stage)} <span>${lane.length}</span></h3>${lane.map(({job,link})=>`<a href="${link}"><strong>${esc(job.client)}</strong><small>${esc([job.sale,job.rep].filter(Boolean).join(' · '))}</small></a>`).join('')||'<small>No jobs</small>'}</section>`;
      }).join('');
    }
    if(view==='journey'){
      board.innerHTML=filtered.map(({job,stage,link})=>{
        const progress=completionCount(job);
        const steps=job.milestones.map(step=>`<li data-status="${esc(step.status)}"><strong>${esc(step.label)}</strong><small>${esc(step.status)}${step.at?' · '+esc(formatCrmDate(step.at)):''}</small></li>`).join('');
        return `<section><h3><a href="${link}">${esc(job.client)}</a></h3><p>${esc(stage)} · ${progress.done}/${progress.total} complete</p><ol class="job-journey-list">${steps}</ol></section>`;
      }).join('')||'<p>No matching jobs.</p>';
    }
    panel.querySelector('[data-results]').textContent=filtered.length+' matching job'+(filtered.length===1?'':'s');
    panel.querySelector('.grid-register-scroll').hidden=view!=='register';
    panel.querySelector('.mg-pagination').hidden=view!=='register';
    panel.querySelector('tbody').innerHTML=filtered.slice((page-1)*20,page*20).map(({job,stage,link})=>{
      return `<tr><td><div class="grid-register-name"><a href="${link}">${esc(job.client)}</a></div></td>
        ${[job.sale,job.rep,stage,formatCrmDate(job.booking?.date,'—'),job.attention?'Awaiting response':'—'].map(value=>`<td><span class="grid-register-chip">${esc(value||'—')}</span></td>`).join('')}</tr>`;
    }).join('')||`<tr><td colspan="${headers.length}">No matching jobs.</td></tr>`;
    panel.querySelector('[data-page-label]').textContent=`Page ${page} of ${pages}`;
    panel.querySelector('[data-page="-1"]').disabled=page===1;
    panel.querySelector('[data-page="1"]').disabled=page>=pages;
  }
  form.onchange=({target})=>{
    const menu=target.closest('details');
    if(!menu)return;
    if(target.hasAttribute('data-all'))menu.querySelectorAll('input[name]').forEach(input=>input.checked=false);
    else if(!menu.querySelector('input[name]:not(:checked)'))menu.querySelectorAll('input[name]').forEach(input=>input.checked=false);
    syncMenu(menu);
  };
  function apply(){
    filters=readFilters();page=1;menus.forEach(menu=>{menu.open=false;syncMenu(menu);});draw();
  }
  form.onsubmit=e=>{e.preventDefault();apply();};
  form.onreset=()=>queueMicrotask(apply);
  panel.querySelector('.job-board').onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    if(button.dataset.stage){
      const stage=button.dataset.stage;
      filters.stages=filters.stages.length===1&&filters.stages[0]===stage?[]:[stage];
      form.querySelectorAll('[name="stages"]').forEach(input=>input.checked=filters.stages.includes(input.value));
      menus.forEach(syncMenu);page=1;
    }else if(button.dataset.view){
      view=button.dataset.view;
      panel.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    }else if(button.dataset.page)page+=Number(button.dataset.page);
    else return;
    draw();
  };
  draw();
}
