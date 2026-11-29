import {gridStage,gridStages,gridStageLabels} from './grid-stages.js';
import {formatCrmDate} from './crm-standards.js';

const route='#grid-management';
const monday='https://yelloenergy.monday.com';
const workspaceHref=`${route}/workspace`;
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const emptyFilters=()=>({search:{},statuses:['New Order'],months:[],years:[],page:1});
const pageSize=20;

function plain(value){
  if(Array.isArray(value))return value.map(plain).filter(Boolean).join(', ');
  if(value&&typeof value==='object')return value.name??value.text??value.email??'';
  return value??'';
}

function valueFor(item,column){
  if(column.id==='name')return item.name;
  if(column.id==='status')return gridStage(item);
  if(column.type==='subtasks')return item.subitems??[];
  return item.column_values[column.id];
}

function links(value){
  return [...String(value??'').matchAll(/https:\/\/yelloenergy\.monday\.com\/protected_static\/[^,\s]+/g)].map(([url])=>{
    const filename=new URL(url).pathname.split('/').at(-1);
    let label=filename;
    try{label=decodeURIComponent(filename);}catch{}
    return {url,label};
  });
}

function external(url,label){return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;}

const monthFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit'});
function appliedMonth(item){
  const value=String(plain(item.column_values.date4));
  if(/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)){
    const date=new Date(value);
    return Number.isFinite(date.getTime())?monthFormat.format(date):'';
  }
  return /^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(value)?value.slice(0,7):'';
}
function navigation(completed=false,items){
  const now=new Date(),period=monthFormat.format(now),year=period.slice(0,4);
  const months=items?.map(appliedMonth)??[];
  const monthName=new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'Australia/Sydney'}).format(now);
  return `<nav class="mg-status-filters grid-year-nav" aria-label="Grid registers"><a class="sales-button" href="${route}" ${completed?'':'aria-current="page"'}>Current Year</a><a class="sales-button" href="${route}/completed" ${completed?'aria-current="page"':''}>Completed Orders</a>
    ${items?`<div class="grid-app-totals" title="Totals by Grid Applied Date"><span>Grid applications · ${monthName}<strong>${months.filter(m=>m===period).length}</strong></span><span>Grid applications · ${year}<strong>${months.filter(m=>m.slice(0,4)===year).length}</strong></span></div>`:''}</nav>`;
}
export async function mountMondayGrid(panel,id,token,completed=false){
  panel.innerHTML='<p class="mg-loading" role="status">Loading Grid &amp; Net Approvals…</p>';
  try{
    const response=await fetch('/api/grid-approvals');
    const snapshot=await response.json();
    if(!response.ok)throw Error(snapshot.error);
    if(panel.dataset.gridMount!==token)return;
    if(!id){showRegister(panel,snapshot,completed);return;}
    const item=snapshot.items.find(row=>row.id===id);
    if(!item)throw Error('Grid approval record not found.');
    showRecord(panel,snapshot.board,item,completed);
  }catch(error){
    if(panel.dataset.gridMount===token)panel.innerHTML=`${navigation()}<p class="mg-error" role="alert">${esc(error.message||'Could not load Grid & Net Approvals.')}</p>`;
  }
}

function contactIcons(item,columns){
  const get=titles=>plain(item.column_values[columns.find(c=>titles.includes(c.title))?.id]);
  const phone=get(['Contact 1','Phone','Phone Number']), email=get(['Email 1','Email']),address=get(['Location','Address','Site Address']);
  const icon=(label,symbol,url)=>url
    ?`<a aria-label="${label} ${esc(item.name)}" title="${label}" href="${esc(url)}">${symbol}</a>`
    :`<span aria-label="${label} not given" title="${label} not given">${symbol}</span>`;
  return `<span class="grid-register-icons">${icon('Phone','☎',phone&&'tel:'+encodeURIComponent(phone))}${icon('Email','✉',email&&'mailto:'+encodeURIComponent(email))}${icon('Address','⌖',address&&'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address))}</span>`;
}

const monthChoices=Array.from({length:12},(_,i)=>[
  String(i+1).padStart(2,'0'),
  new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(Date.UTC(2000,i,1))
]);

function checkboxFilter(name,label,all,choices,selected){
  return `<div class="mg-filter-field"><span id="grid-${name}-label">${label}</span>
    <details name="grid-register-filter"><summary aria-labelledby="grid-${name}-label grid-${name}-summary"><span id="grid-${name}-summary" data-all="${all}"></span></summary>
    <fieldset><legend class="mg-visually-hidden">${label}</legend><div class="mg-filter-options">
    ${name==='statuses'?'<label><input type="checkbox" data-select-all>Select All</label>':''}
    ${choices.map(([value,text])=>`<label><input type="checkbox" name="${name}" value="${esc(value)}" ${selected.includes(value)?'checked':''}>${esc(text)}</label>`).join('')}
    </div></fieldset></details></div>`;
}

function isCompletedOrder(item){
  return item.group?.title==='Completed'||gridStage(item)==='Meter Done'||item.column_values.status==='Completed';
}

function renderKanban(board,rows){
  const lanes=new Map(gridStageLabels.filter(stage=>stage!=='Meter Done').map(stage=>[stage,[]]));
  for(const item of rows){
    const stage=gridStage(item);
    if(!lanes.has(stage))lanes.set(stage,[]);
    lanes.get(stage).push(item);
  }
  board.innerHTML=[...lanes].map(([stage,jobs])=>`<section><h3>${esc(stage)} <span>${jobs.length}</span></h3>
    ${jobs.map(job=>`<a href="${route}/monday/${encodeURIComponent(job.id)}"><strong title="${esc(job.name)}">${esc(job.name)}</strong><small>${esc(plain(job.column_values.dropdown_mkzdf6rq)||'Provider not given')}</small></a>`).join('')||'<small>No jobs</small>'}</section>`).join('');
}

const gridSearchFields=[
  ['client','Client Name or Email'],
  ['dropdown_mkzdf6rq','Grid Provider'],
  ['text_mm99a7ws','NMI'],
  ['text_mkm18srn','Approval Number']
];

function showRegister(panel,{board,items},completed){
  const year=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',year:'numeric'}).format(new Date());
  const filters=emptyFilters();
  const current=completed?items.filter(isCompletedOrder):items.filter(item=>String(plain(item.column_values.status_1_mkmcbsks))===year);
  const ids=['name','status','dropdown_mkzdf6rq','text_mm99a7ws','approvalType','date4','installDate','date8','date0'];
  const columns=new Map(board.columns.map(c=>[c.id,c]));
  columns.set('approvalType',{id:'approvalType',title:'Work Type'});
  columns.set('installDate',{id:'installDate',title:'Install Date'});

  document.querySelector('#page-description').textContent='Grid and net meter applications';
  const yearChoices=completed?[...new Set(current.map(item=>appliedMonth(item).slice(0,4)).filter(Boolean))].sort().reverse().map(y=>[y,y]):[];
  panel.innerHTML=`${navigation(completed,completed?undefined:items)}${completed?'':`<section class="grid-kpis"><h2>Grid status · ${year}</h2><div class="grid-kpi-layout"><aside><strong>Admin Work</strong><span>Total Outstanding Applications</span><strong>${current.filter(item=>!isCompletedOrder(item)).length}</strong></aside><div class="grid-stage-cards"></div></div></section>`}
    <form class="mg-register-tools monday-grid-filters" aria-label="Grid application search"><div class="grid-search-actions"><button class="sales-button primary" type="submit">Submit</button><button class="sales-button" type="button" id="monday-grid-clear">Clear</button></div>
      ${completed?checkboxFilter('years','Year','All Years',yearChoices,filters.years):''}
      ${checkboxFilter('months','Month','All Months',monthChoices,filters.months)}
      ${checkboxFilter('statuses','Grid Status','All Statuses',gridStageLabels.map(stage=>[stage,stage]),filters.statuses)}
      ${gridSearchFields.map(([key,label])=>`<label>${label}<input type="search" name="${key}"></label>`).join('')}</form>
    ${completed?'':`<div class="grid-view-switch" role="group" aria-label="Grid application view"><button class="sales-button" data-view="register" aria-pressed="true">Register</button><button class="sales-button" data-view="kanban" aria-pressed="false">Kanban</button></div><div class="grid-kanban" aria-label="Grid application Kanban" role="region" hidden></div>`}
    <p id="monday-grid-result" aria-live="polite"></p>
    <div class="grid-register-scroll" tabindex="0" role="region" aria-label="Grid and net approvals register"><table class="grid-register monday-grid-table current-grid-table"><thead><tr>${ids.map(id=>`<th scope="col">${esc(columns.get(id).title)}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
    <div class="mg-pagination"><span>20 records per page</span><div><button class="sales-button" id="monday-grid-prev">← Previous</button><span id="monday-grid-page"></span><button class="sales-button" id="monday-grid-next">Next →</button></div></div>
    <a class="sales-button" href="${workspaceHref}">Local workflow</a>`;
  const toolbar=panel.querySelector('.monday-grid-filters');
  const kanban=panel.querySelector('.grid-kanban');
  let view='register';
  const viewStatuses={register:filters.statuses,kanban:[...gridStageLabels]};
  if(kanban)panel.querySelector('.grid-view-switch').onclick=e=>{
    const button=e.target.closest('[data-view]');
    if(!button||button.dataset.view===view)return;
    viewStatuses[view]=filters.statuses;
    view=button.dataset.view;
    filters.statuses=viewStatuses[view];
    filters.page=1;
    for(const toggle of button.parentElement.children)toggle.setAttribute('aria-pressed',String(toggle===button));
    kanban.hidden=view!=='kanban';
    panel.querySelector('.grid-register-scroll').hidden=!kanban.hidden;
    panel.querySelector('.mg-pagination').hidden=!kanban.hidden;
    syncStatuses();
    renderRows();
  };
  function refreshSummaries(){
    for(const menu of toolbar.querySelectorAll('details')){
      const summary=menu.querySelector('[data-all]');
      const checked=[...menu.querySelectorAll('input[name]:checked')];
      summary.textContent=checked.map(input=>input.parentElement.textContent.trim()).join(', ')||summary.dataset.all;
      const all=menu.querySelector('[data-select-all]');
      if(all){
        all.checked=checked.length===gridStageLabels.length;
        all.indeterminate=checked.length>0&&!all.checked;
        if(all.checked)summary.textContent=summary.dataset.all;
        if(!checked.length)summary.textContent='Choose statuses';
      }
      summary.title=summary.textContent;
    }
  }
  function closeMenus(){toolbar.querySelectorAll('details[open]').forEach(menu=>menu.open=false);}
  function syncStatuses(){
    for(const input of toolbar.querySelectorAll('[name=statuses]')){
      input.checked=filters.statuses.includes(input.value);
    }
    refreshSummaries();
  }
  toolbar.onchange=e=>{
    if(e.target.matches('[data-select-all]')){
      for(const input of toolbar.querySelectorAll('[name=statuses]'))input.checked=e.target.checked;
    }
    refreshSummaries();
  };
  toolbar.onfocusout=e=>{if(!toolbar.contains(e.relatedTarget))closeMenus();};
  toolbar.onkeydown=e=>{
    const menu=e.target.closest('details[open]');
    if(menu&&e.key==='Escape'){menu.open=false;menu.querySelector('summary').focus();}
  };
  refreshSummaries();
  function renderRows(){
    const terms=Object.entries(filters.search);
    const candidates=view==='kanban'?current.filter(item=>!isCompletedOrder(item)):current;
    const matches=candidates.filter(item=>(!filters.years.length||filters.years.includes(appliedMonth(item).slice(0,4)))&&(!filters.months.length||filters.months.includes(appliedMonth(item).slice(5)))&&
      terms.every(([key,term])=>{const value=key==='client'?[item.name,plain(item.column_values.email4)].join(' '):plain(item.column_values[key]);return String(value).toLowerCase().includes(term);}));
    if(!completed){
      const counts=new Map();
      for(const item of matches)counts.set(gridStage(item),(counts.get(gridStage(item))||0)+1);
      const cards=gridStageLabels.map(stage=>[stage,counts.get(stage)||0]);
      panel.querySelector('.grid-stage-cards').innerHTML=cards.map(([key,count])=>`<button type="button" data-grid-status="${esc(key)}" aria-pressed="${filters.statuses.length===1&&filters.statuses[0]===key}"><span>${esc(key)}</span><strong>${count}</strong></button>`).join('');
    }
    const rows=filters.statuses.length===gridStageLabels.length?matches:matches.filter(item=>filters.statuses.includes(gridStage(item)));
    if(view==='kanban')renderKanban(kanban,rows);
    const pages=Math.max(1,Math.ceil(rows.length/pageSize));
    filters.page=Math.min(filters.page,pages);
    const start=(filters.page-1)*pageSize;
    panel.querySelector('tbody').innerHTML=rows.slice(start,start+pageSize).map(item=>{
      const href=`${route}/${completed?'completed':'monday'}/${encodeURIComponent(item.id)}`;
      return `<tr>${ids.map(id=>{
        const c=columns.get(id);
        if(id==='name')return `<td><div class="grid-register-name"><a href="${href}" title="${esc(item.name)}">${esc(item.name)}</a>${contactIcons(item,board.columns)}</div></td>`;
        let value=item.workflow?.[id]??valueFor(item,c);
        if(c.type==='file')return `<td><a class="grid-register-chip" href="${href}">${links(value).length} files</a></td>`;
        if(c.type==='subtasks')value=value.length;
        if(id==='installDate'&&value)value=formatCrmDate(value,value);
        return `<td><span class="grid-register-chip">${esc(plain(value)||'Not given')}</span></td>`;
      }).join('')}</tr>`;
    }).join('')||`<tr><td colspan="${ids.length}">No matching jobs.</td></tr>`;
    panel.querySelector('#monday-grid-result').textContent=`${rows.length} jobs`;
    const legacy=matches.filter(item=>!gridStageLabels.includes(gridStage(item))).length;
    if(legacy&&filters.statuses.length===gridStageLabels.length)panel.querySelector('#monday-grid-result').textContent+=` · ${legacy} with a legacy status outside the current workflow`;
    panel.querySelector('#monday-grid-page').textContent=`${filters.page} / ${pages}`;
    panel.querySelector('#monday-grid-prev').disabled=filters.page===1;
    panel.querySelector('#monday-grid-next').disabled=filters.page===pages;
  }
  if(!completed)panel.querySelector('.grid-kpis').onclick=e=>{const b=e.target.closest('[data-grid-status]');if(b){filters.statuses=[b.dataset.gridStatus];syncStatuses();filters.page=1;renderRows();}};
  toolbar.onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(toolbar);
    Object.assign(filters,{search:Object.fromEntries(gridSearchFields.map(([key])=>[key,data.get(key).trim().toLowerCase()]).filter(([,term])=>term)),years:data.getAll('years'),months:data.getAll('months'),statuses:data.has('statuses')?data.getAll('statuses'):['New Order'],page:1});
    syncStatuses();
    closeMenus();
    renderRows();
  };
  toolbar.querySelector('#monday-grid-clear').onclick=()=>{
    Object.assign(filters,emptyFilters());
    toolbar.querySelectorAll('input[type=search]').forEach(input=>input.value='');
    toolbar.querySelectorAll('input[type=checkbox]').forEach(input=>input.checked=false);
    syncStatuses();
    closeMenus();
    renderRows();
  };
  panel.querySelector('#monday-grid-prev').onclick=()=>{filters.page--;renderRows();};
  panel.querySelector('#monday-grid-next').onclick=()=>{filters.page++;renderRows();};
  renderRows();
}

function showRecord(panel,board,item,completed){
  document.querySelector('#page-description').textContent=board.name;
  const columns=new Map(board.columns.map(column=>[column.id,column]));
  const empty='<span class="monday-grid-empty" aria-label="Not recorded">—</span>';
  const referenceList=entries=>entries.length?`<ul class="monday-grid-references">${entries.map(entry=>`<li>${entry}</li>`).join('')}</ul>`:'';
  const renderValue=(column,value)=>{
    if(column.type==='file')return referenceList(links(value).map(({url,label})=>external(url,label)))||esc(plain(value));
    if(column.type==='board_relation'&&Array.isArray(value))return referenceList(value.map(link=>{
      const source=link.board;
      const title=plain(link);
      if(!/^\d+$/.test(source?.id??'')||!/^\d+$/.test(link.id??''))return esc(title);
      return `${external(`${monday}/boards/${source.id}/pulses/${link.id}`,title)}<small>${esc(source.name||`Monday item ${link.id}`)}</small>`;
    }).filter(Boolean));
    if(column.type==='subtasks')return referenceList(value.map(child=>esc(child.name)).filter(Boolean));
    const display=plain(value);
    if(display==='')return '';
    if(column.type==='date'&&/^\d{4}-\d{2}-\d{2}(?:$|T.*(?:Z|[+-]\d{2}:\d{2})$)/.test(display))return esc(formatCrmDate(display,display));
    if(column.type==='status'&&(column.id==='status'||column.id==='color_mkzcwk3t')){
      const kind=/^completed$|^grid approved/i.test(display)?' good':/cancelled|stuck|urgent/i.test(display)?' late':'';
      return `<span class="grid-badge${kind}">${esc(display)}</span>`;
    }
    return esc(display);
  };
  const summary=['dropdown_mkzdf6rq','text_mm99a7ws','status_1_mkmcbsks','email4'];
  const approval=['status','text_mkm18srn','date4','date'];
  const meter=['color_mkzcwk3t','date8','date0'];
  const related=['connect_boards_mkm196vf','files','subitems'];
  const assigned=new Set(['name',...summary,...approval,...meter,...related]);
  const other=board.columns.map(column=>column.id).filter(id=>!assigned.has(id));
  const field=(column)=>{
    const value=renderValue(column,valueFor(item,column));
    return `<div class="monday-grid-field"><dt>${esc(column.title)}</dt><dd>${value||empty}</dd></div>`;
  };
  const fields=ids=>ids.map(id=>columns.get(id)).filter(Boolean).map(field).join('');
  const section=(title,ids,wide=false)=>`<section class="monday-grid-card${wide?' monday-grid-card-wide':''}"><h3>${title}</h3><dl>${fields(ids)}</dl></section>`;
  panel.innerHTML=`<div class="monday-grid-record">
    <div class="monday-grid-record-nav"><a class="monday-grid-back" href="${completed?route+'/completed':route}">← ${completed?'Completed Orders':'Current Year'}</a><a class="sales-button" href="${monday}/boards/${board.id}/pulses/${item.id}" target="_blank" rel="noopener noreferrer">Open in Monday ↗</a></div>
    <div class="monday-grid-overview">
      <div class="monday-grid-identity"><dl><div><dt>${esc(columns.get('name')?.title||'Client Name')}</dt><dd><h2>${esc(item.name)}</h2></dd></div></dl>${item.group?.title?`<span class="monday-grid-group">${esc(item.group.title)}</span>`:''}</div>
      <dl class="monday-grid-summary">${fields(summary)}</dl>
    </div>
    <div class="monday-grid-detail-layout">
      ${section('Grid approval',approval)}
      <section class="monday-grid-card"><h3>Installation and approval</h3>
        <form class="grid-extra-form"><label>Grid Status<select name="stage"><option value="">Use source status (${esc(gridStage({...item,workflow:{}}))})</option>${gridStageLabels.map((stage,i)=>`<option value="${gridStages[i]}" ${item.workflow?.stage&&stage===gridStage(item)?'selected':''}>${stage}</option>`).join('')}</select></label><label>Work Type<select name="approvalType"><option value="">Not given</option>${['Standard','Complex'].map(type=>`<option ${type===item.workflow?.approvalType?'selected':''}>${type}</option>`).join('')}</select></label>
        <small>Complex work requires additional information. Urgent applications must be handled in Australia.</small>
        <label>Install Date<input type="date" name="installDate" value="${esc(item.workflow?.installDate)}"></label>
        <button class="sales-button" type="submit">Save</button><span role="status"></span></form></section>
      ${item.workflow?.installDate?section('Net meter',meter):'<section class="monday-grid-card"><h3>Net meter</h3><p>Enter the install date to open this section.</p></section>'}
      ${section('Linked records and files',related,true)}
      ${other.length?section('Other details',other,true):''}
    </div>
  </div>`;
  const form=panel.querySelector('.grid-extra-form');
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    button.disabled=true;
    try{
      const data=Object.fromEntries(new FormData(form));
      const result=await fetch('/api/grid-approvals/'+item.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,previous:item.workflow??{}})});
      const saved=await result.json();
      if(!result.ok)throw Error(saved.error);
      item.workflow=saved;
      if(form.isConnected){showRecord(panel,board,item,completed);panel.querySelector('.grid-extra-form [role=status]').textContent='Saved';}
    }catch(error){form.querySelector('[role=status]').textContent=error.message;button.disabled=false;}
  };
}
