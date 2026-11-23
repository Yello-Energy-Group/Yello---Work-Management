import {formatCrmDate} from './crm-standards.js';

const route='#grid-management';
const monday='https://yelloenergy.monday.com';
const workspaceHref=`${route}/workspace`;
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const filters={query:'',year:'',group:'',page:1};
const pageSize=20;

function plain(value){
  if(Array.isArray(value))return value.map(plain).filter(Boolean).join(', ');
  if(value&&typeof value==='object')return value.name??value.text??value.email??'';
  return value??'';
}

function valueFor(item,column){
  if(column.id==='name')return item.name;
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

function navigation(){
  return `<nav class="mg-status-filters" aria-label="Grid registers"><a class="sales-button" href="${route}" aria-current="page">Grid &amp; Net Approvals</a><a class="sales-button" href="${workspaceHref}">Local workflow</a></nav>`;
}

export async function mountMondayGrid(panel,id,token){
  panel.innerHTML='<p class="mg-loading" role="status">Loading Grid &amp; Net Approvals…</p>';
  try{
    const response=await fetch('/api/grid-approvals');
    const snapshot=await response.json();
    if(!response.ok)throw Error(snapshot.error);
    if(panel.dataset.gridMount!==token)return;
    if(!id){showRegister(panel,snapshot);return;}
    const item=snapshot.items.find(row=>row.id===id);
    if(!item)throw Error('Grid approval record not found.');
    showRecord(panel,snapshot.board,item);
  }catch(error){
    if(panel.dataset.gridMount===token)panel.innerHTML=`${navigation()}<p class="mg-error" role="alert">${esc(error.message||'Could not load Grid & Net Approvals.')}</p>`;
  }
}

function showRegister(panel,{board,items}){
  const years=[...new Set(items.map(item=>plain(item.column_values.status_1_mkmcbsks)).filter(Boolean))].sort().reverse();
  const groups=board.groups??[];
  const populated=items.filter(item=>plain(item.column_values.text_mm99a7ws)).length;
  document.querySelector('#page-description').textContent=board.name;
  panel.innerHTML=`${navigation()}
    <div class="grid-list-heading"><h2>Grid &amp; Net Approvals</h2><span id="monday-grid-result" aria-live="polite"></span></div>
    <p class="grid-demo">${items.length} imported records · ${populated} verified NMIs · ${items.length-populated} blank NMIs. ${external(`${monday}/boards/${board.id}`,'Open board in Monday')}</p>
    <div class="mg-register-tools monday-grid-filters">
      <label>Search<input type="search" name="query" placeholder="Client Name, NMI, Email 1 or Approval Number" value="${esc(filters.query)}"></label>
      <label>Year<select name="year"><option value="">All Years</option>${years.map(year=>`<option value="${esc(year)}">${esc(year)}</option>`).join('')}</select></label>
      <label>Group<select name="group"><option value="">All Groups</option>${groups.map(group=>`<option value="${esc(group.id)}">${esc(group.title)}</option>`).join('')}</select></label>
      <button type="button" class="sales-button" id="monday-grid-clear">Clear Filters</button>
    </div>
    <div class="grid-register-scroll" tabindex="0" role="region" aria-label="Grid and net approvals register">
      <table class="grid-register monday-grid-table"><thead><tr>${board.columns.map(column=>`<th scope="col">${esc(column.title)}</th>`).join('')}</tr></thead><tbody></tbody></table>
    </div>
    <div class="mg-pagination"><span>20 records per page</span><div><button class="sales-button" id="monday-grid-prev">← Previous</button><span id="monday-grid-page"></span><button class="sales-button" id="monday-grid-next">Next →</button></div></div>`;
  const toolbar=panel.querySelector('.monday-grid-filters');
  for(const select of toolbar.querySelectorAll('select'))select.value=filters[select.name];
  function renderRows(){
    const query=filters.query.trim().toLowerCase();
    const rows=items.filter(item=>(!filters.year||plain(item.column_values.status_1_mkmcbsks)===filters.year)
      &&(!filters.group||item.group?.id===filters.group)
      &&[item.name,item.column_values.text_mm99a7ws,item.column_values.email4,item.column_values.text_mkm18srn]
        .some(value=>String(plain(value)).toLowerCase().includes(query)));
    const pages=Math.max(1,Math.ceil(rows.length/pageSize));
    filters.page=Math.min(filters.page,pages);
    const start=(filters.page-1)*pageSize;
    panel.querySelector('tbody').innerHTML=rows.slice(start,start+pageSize).map(item=>{
      const href=`${route}/monday/${encodeURIComponent(item.id)}`;
      return `<tr>${board.columns.map(column=>{
        const value=valueFor(item,column);
        if(column.id==='name')return `<td><a href="${href}">${esc(value)}</a></td>`;
        if(column.type==='file'){const count=links(value).length;return `<td>${count?`<a href="${href}">${count} ${count===1?'file':'files'}</a>`:''}</td>`;}
        if(column.type==='subtasks')return `<td>${value.length||''}</td>`;
        const display=plain(value);
        return `<td title="${esc(display)}">${esc(display)}</td>`;
      }).join('')}</tr>`;
    }).join('')||`<tr><td colspan="${board.columns.length}">No records match these filters.</td></tr>`;
    panel.querySelector('#monday-grid-result').textContent=`${rows.length} of ${items.length} records`;
    panel.querySelector('#monday-grid-page').textContent=`${filters.page} / ${pages}`;
    panel.querySelector('#monday-grid-prev').disabled=filters.page===1;
    panel.querySelector('#monday-grid-next').disabled=filters.page===pages;
  }
  renderRows();
  toolbar.addEventListener('input',event=>{
    if(!event.target.name)return;
    filters[event.target.name]=event.target.value;filters.page=1;renderRows();
  });
  panel.querySelector('#monday-grid-prev').addEventListener('click',()=>{filters.page--;renderRows();});
  panel.querySelector('#monday-grid-next').addEventListener('click',()=>{filters.page++;renderRows();});
  panel.querySelector('#monday-grid-clear').addEventListener('click',()=>{
    Object.assign(filters,{query:'',year:'',group:'',page:1});
    toolbar.querySelectorAll('input,select').forEach(control=>{control.value='';});renderRows();
  });
}

function showRecord(panel,board,item){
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
    <div class="monday-grid-record-nav"><a class="monday-grid-back" href="${route}">← Grid &amp; Net Approvals</a><a class="sales-button" href="${monday}/boards/${board.id}/pulses/${item.id}" target="_blank" rel="noopener noreferrer">Open in Monday ↗</a></div>
    <div class="monday-grid-overview">
      <div class="monday-grid-identity"><dl><div><dt>${esc(columns.get('name')?.title||'Client Name')}</dt><dd><h2>${esc(item.name)}</h2></dd></div></dl>${item.group?.title?`<span class="monday-grid-group">${esc(item.group.title)}</span>`:''}</div>
      <dl class="monday-grid-summary">${fields(summary)}</dl>
    </div>
    <div class="monday-grid-detail-layout">
      ${section('Grid approval',approval)}
      ${section('Net meter',meter)}
      ${section('Linked records and files',related,true)}
      ${other.length?section('Other details',other,true):''}
    </div>
  </div>`;
}
