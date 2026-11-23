import {CRM_TIME_ZONE,formatCrmDate,crmYears,watchCrmYear} from './crm-standards.js';
import {connectionTypes,monthlyRepSales,orderStatus,orderStatusLabel,orderStatuses,salesMonth,salesYear} from './sales-management-policy.js';
const pages=['Client Details','Project Details','Grid Details','Documents','Products','Price','Outcome','Activity Log'];
const slugs=['client','project','grid','documents','products','price','outcome','activity'];
const labels=['Electricity Bill','Meter Pic','Site Legend','PV Design','Battery Location','Build Plan','Interval Data','Signed Contract','Single Line Diagram (SLD)','Voltage Rise Calculation (VRC)','Identification','Strata Approval','Landlord Approval','Other'];
const retailerNames=[
  '1st Energy','ActewAGL','AGL','Alinta Energy','Altogether','Amber Electric','Ampol Energy','Blue NRG',
  'CleanPeak Energy Retail','Commander Power & Gas','CovaU','CPE Mascot','Diamond Energy','Discover Energy','Dodo',
  'EnergyAustralia','Energy Locals','Energy Locals Urban','ENGIE','Evergy','Flow Power','Future X Power',
  'GloBird Energy','Locality Planning Energy','Localvolts','Lumo Energy','Macarthur Energy Retail','Microgrid Power',
  'Momentum Energy','Nectr','Next Business Energy','OC Energy','Origin Energy','OVO Energy','Powershop','Powow Power',
  'Real Utilities','Red Energy','Savant Energy','Shell Energy','Sumo','Tango Energy','WINconnect','Other / Not Listed',
];
const registerFilters={year:'',month:'',rep:'',system:'',name:'',phone:'',suburb:'',page:1};
const progressRegister={title:'In Progress Orders',...registerFilters};
const completedRegister={title:'Completed Sales',...registerFilters};
const registerHref='#sales-management';
const archiveHref='#completed-sales';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=(value,missing)=>formatCrmDate(value,missing);
const money=value=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(value||0);
let context;
async function api(path,body){const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const value=await response.json();if(!response.ok)throw Error(value.error||'Request failed.');return value;}
function field(name,value,type='text',list=''){return `<label>${esc(name)}<input aria-label="${esc(name)}" name="${esc(name)}" type="${type}" ${type==='number'?'min="0" step="0.01"':''} ${list?`list="${esc(list)}"`:''} value="${esc(value||'')}" maxlength="4000"></label>`;}
function select(name,value,options){
  const choices=options.includes(value)||options.includes('')?options:['',...options];
  return `<label>${esc(name)}<select name="${esc(name)}" aria-label="${esc(name)}">${choices.map(v=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(v||'Select…')}</option>`).join('')}</select></label>`;
}
function connectionField(value){
  const legacy=connectionTypes.includes(value)?'':`<option value="${esc(value)}" selected disabled>${value?`${esc(value)} (legacy)`:'Select a connection type'}</option>`;
  return `<label>Connection Type<select name="Connection Type">${legacy}${connectionTypes.map(type=>`<option ${type===value?'selected':''}>${type}</option>`).join('')}</select></label>`;
}
function readonly(name,value){return `<div class="mg-readonly"><span>${esc(name)}</span><strong>${esc(Array.isArray(value)?value.join(', '):value??'—')}</strong></div>`;}
function area(name,value){return `<label>${esc(name)}<textarea aria-label="${esc(name)}" name="${esc(name)}" maxlength="4000">${esc(value||'')}</textarea></label>`;}
function contacts(record,{showClientId=false}={}){
  const clientId=record.fields['Client ID'];
  const shortcuts=[['Call','☎'],['SMS','▣'],['Email','✉'],['WhatsApp','W'],['Address','⌖']];
  return `<span class="mg-contacts">${shortcuts.map(([name,icon])=>`<button type="button" data-contact="${esc(record.id)}" data-channel="${name}" aria-label="${name} ${esc(record.fields['Preferred Name'])}" title="${name}">${icon}</button>`).join('')}${showClientId&&clientId?`<span class="mg-client-id" title="Client ID ${esc(clientId)}"><span class="mg-visually-hidden">Client ID </span>${esc(clientId)}</span>`:''}</span>`;
}
function modal(panel,title,html){panel.querySelector('dialog')?.remove();const d=document.createElement('dialog');d.className='grid-dialog';d.innerHTML=`<form method="dialog"><header><h2>${esc(title)}</h2><button class="sales-button" aria-label="Close dialog">Close</button></header></form>${html}`;d.addEventListener('close',()=>d.remove());panel.append(d);d.showModal();}
function bindNotePreviews(panel){
  const scroll=panel.querySelector('.mg-table-scroll');
  const popover=panel.querySelector('.mg-note-preview');
  const hide=()=>{if(popover.matches(':popover-open'))popover.hidePopover();};
  const show=note=>{
    if(!note)return;
    popover.textContent=note.textContent;
    if(!popover.matches(':popover-open'))popover.showPopover();
    const rect=note.getBoundingClientRect();
    const left=Math.max(8,Math.min(rect.left,document.documentElement.clientWidth-popover.offsetWidth-8));
    const top=rect.bottom+popover.offsetHeight<=window.innerHeight-8?rect.bottom:Math.max(8,rect.top-popover.offsetHeight);
    popover.style.left=`${left}px`;
    popover.style.top=`${top}px`;
  };
  scroll.addEventListener('pointerover',event=>{
    if(event.pointerType==='mouse')show(event.target.closest('button.mg-note'));
  });
  scroll.addEventListener('pointerout',event=>{
    if(!event.target.closest('button.mg-note')||popover.contains(event.relatedTarget))return;
    hide();
  });
  popover.addEventListener('pointerleave',hide);
  scroll.addEventListener('focusin',event=>show(event.target.closest('button.mg-note')));
  scroll.addEventListener('focusout',hide);
  scroll.addEventListener('scroll',hide);
  scroll.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
  scroll.addEventListener('click',event=>{
    const note=event.target.closest('button.mg-note');
    if(!note)return;
    hide();
    modal(panel,'Last Note',`<p class="mg-note-full">${esc(note.textContent)}</p>`);
  });
  return hide;
}
function bindContacts(panel,records){panel.querySelectorAll('[data-contact]').forEach(b=>b.addEventListener('click',()=>{const r=records.find(r=>r.id===b.dataset.contact);modal(panel,b.dataset.channel,`<p>${esc(r.fields['Preferred Name'])} · ${esc(r.fields['Lead ID'])}</p><dl><dt>Contact 1</dt><dd>${esc(r.fields['Contact 1'])}</dd><dt>Email 1</dt><dd>${esc(r.fields['Email 1'])}</dd><dt>Location</dt><dd>${esc(r.fields.Location)}</dd></dl><p class="grid-muted">${r.archive?'Contact details from the historical record.':'Fictional contact details.'}</p>`);}));}
export async function mountManagement(panel,route){
  document.querySelector('main').classList.add('management-page');
  document.querySelector('.journey').hidden=true;
  document.querySelector('#next-section').hidden=true;
  const token=crypto.randomUUID();panel.dataset.managementMount=token;
  panel.innerHTML='<div class="mg-loading" role="status">Loading shared client records…</div>';
  const [section,key,value,tab]=route.split('/');
  if(section==='completed-sales'&&key==='install'){
    location.replace(archiveHref);
    return;
  }
  const completed=section==='completed-sales'||key==='completed';
  const historical=section==='completed-sales'&&key==='project';
  const id=section==='completed-sales'?(['project','record'].includes(key)?value:''):key==='completed'?'':key;
  const page=section==='completed-sales'?tab:value;
  try{
    const session=await api('/api/session');
    if(panel.dataset.managementMount!==token)return;
    context=session;
    if(id){
      const {record}=await api(`${historical?'/api/completed-projects':'/api/clients'}/${encodeURIComponent(decodeURIComponent(id))}`);
      if(panel.dataset.managementMount===token)recordPage(panel,record,slugs.includes(page)?page:'client',completed);
      return;
    }
    const [{records},archive]=await Promise.all([
      api('/api/clients'),
      completed&&session.role==='management'?api('/api/completed-projects'):{records:[],available:false},
    ]);
    if(panel.dataset.managementMount!==token)return;
    const year=section==='completed-sales'?key:value;
    const state=completed?completedRegister:progressRegister;
    if(/^[1-9]\d{3}$/.test(year)||year==='unrecorded')Object.assign(state,{year,page:1});
    register(panel,[...records,...archive.records],completed,state);
  }catch(error){
    if(panel.dataset.managementMount!==token)return;
    panel.innerHTML=`<div class="mg-error" role="alert">${esc(error.message)} <button id="mg-retry" class="sales-button">Retry</button></div>`;
    panel.querySelector('#mg-retry').addEventListener('click',()=>mountManagement(panel,route));
  }
}

const orderYear=record=>record.archive?.year||salesYear(record);
const recordHref=(record,completed,page='client')=>`${completed?`${archiveHref}/${record.archive?'project':'record'}`:registerHref}/${encodeURIComponent(record.id)}/${page}`;
const stateLabel=record=>record.archive?record.orderStatus||'—':orderStatusLabel(orderStatus(record));
const searchText=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const phoneDigits=value=>String(value??'').replace(/\D/g,'').replace(/^(?:0061|61)(?=\d{9}$)/,'0');
const repName=r=>r.fields['Rep Name']?.trim()||'';
const systemType=r=>r.contracts.at(-1)?.systemType||r.fields['System Type']||'';
const months=Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))]);
const salesMonthLabel=new Intl.DateTimeFormat('en-AU',{timeZone:CRM_TIME_ZONE,month:'long',year:'numeric'});

function renderSalesDashboard(dashboard,records){
  const now=new Date();
  const {rows,totals}=monthlyRepSales(records,now);
  const cards=[...rows,{...totals,rep:'All reps',isTotal:true}];
  dashboard.innerHTML=`<header><h2 id="mg-sales-month-heading">Sales this month</h2><span>${salesMonthLabel.format(now)}</span></header>
    <ul class="mg-sales-cards" role="list">${cards.map(card=>`<li class="mg-sales-card${card.isTotal?' mg-sales-card-total':''}">
      <h3>${esc(card.rep)}</h3>
      <dl><div><dt>Total Sales</dt><dd>${card.count}</dd></div><div><dt>Total OFP</dt><dd>${money(card.ofp/100)}</dd></div></dl>
    </li>`).join('')}</ul>
    <p>Approved sales by Sales Date · Signed OFP Balance</p>`;
}

function register(panel,records,completed,state){
  const headings=['Client Name','Status','Sales Date','Completion Date','Rep Name','System Type','Site Type','Last Notes'];
  document.querySelector('#page-description').textContent='Find orders and open the client record.';
  panel.innerHTML=`<nav class="mg-status-filters" aria-label="Sales registers"><a class="sales-button" href="${registerHref}" ${completed?'':'aria-current="page"'}>In Progress</a><a class="sales-button" href="${archiveHref}" ${completed?'aria-current="page"':''}>Completed Sales</a></nav>
    ${completed?'':'<section class="mg-sales-dashboard" aria-labelledby="mg-sales-month-heading"></section>'}
    <div class="mg-register-heading"><div><h2>${state.title}</h2></div><div id="mg-total"></div></div>
    <form class="mg-register-tools mg-sales-filters" aria-label="Sales filters"><label>Year<select name="year"></select></label>
      <label>Month<select name="month"><option value="">All Months</option>${months.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>
      <label>Rep Name<select name="rep"></select></label>
      <label>System Type<select name="system"></select></label>
      <label>Client Name<input name="name" type="search" value="${esc(state.name)}"></label>
      <label>Phone<input name="phone" type="search" inputmode="tel" value="${esc(state.phone)}"></label>
      <label>Suburb<input name="suburb" type="search" value="${esc(state.suburb)}"></label>
      <div class="mg-filter-actions"><button type="submit" class="sales-button primary">Submit</button><button type="button" class="sales-button" id="mg-clear">Clear</button></div></form>
    <div class="mg-message" role="status" id="mg-register-message"></div><div class="mg-error" role="alert" id="mg-register-error"></div>
    <div class="mg-register-count" id="mg-result" aria-live="polite"></div>
    <div class="mg-table-scroll" tabindex="0" role="region" aria-label="${state.title}"><table class="mg-table mg-sales-register"><thead><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
    <div class="mg-note-preview" popover="manual" aria-hidden="true"></div>
    <div class="mg-pagination"><span>20 records per page</span><div><button class="sales-button" id="mg-prev">← Previous</button><span id="mg-page"></span><button class="sales-button" id="mg-next">Next →</button></div></div>`;
  const tools=panel.querySelector('.mg-register-tools');
  const yearField=tools.querySelector('[name="year"]');
  const dashboard=panel.querySelector('.mg-sales-dashboard');
  if(dashboard)renderSalesDashboard(dashboard,records);
  const message=panel.querySelector('#mg-register-message');
  const errorMessage=panel.querySelector('#mg-register-error');
  const pending=new Set();
  const hideNotePreview=bindNotePreviews(panel);
  const registerBody=panel.querySelector('.mg-sales-register tbody');
  const viewRecords=()=>records.filter(r=>r.archive?completed:(orderStatus(r)==='Order Completed')===completed);
  const setYears=()=>{
    const years=crmYears([...viewRecords().map(orderYear),state.year]);
    yearField.innerHTML=`<option value="">All Years</option>${years.map(y=>`<option>${y}</option>`).join('')}<option value="unrecorded">Year Not Recorded</option>`;
    yearField.value=state.year;
  };
  setYears();
  tools.querySelector('[name="month"]').value=state.month;
  for(const [name,label,getValue] of [['rep','All Reps',repName],['system','All System Types',systemType]]){
    const choices=[...new Set([...viewRecords().map(getValue),state[name]].filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    const control=tools.querySelector(`[name="${name}"]`);
    control.replaceChildren(new Option(label,''),...choices.map(value=>new Option(value,value)));
    control.value=state[name];
  }
  panel._salesCleanup=watchCrmYear(setYears);
  function rows(){
    hideNotePreview();
    const registerRecords=viewRecords();
    const name=searchText(state.name),phone=phoneDigits(state.phone),suburb=searchText(state.suburb);
    const filtered=registerRecords.filter(r=>{
      const f=r.fields;
      return (!state.year||(orderYear(r)||'unrecorded')===state.year)
        &&(!state.month||salesMonth(r).endsWith(`-${state.month}`))
        &&(!state.rep||repName(r)===state.rep)
        &&(!state.system||systemType(r)===state.system)
        &&['Preferred Name','Legal Name','Lead ID','Client ID','Sale ID','Location'].some(key=>searchText(f[key]).includes(name))
        &&['Contact 1','Contact 2'].some(key=>phoneDigits(f[key]).includes(phone))
        &&searchText(f.Suburb).includes(suburb);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/20));state.page=Math.min(state.page,pages);
    const visible=filtered.slice((state.page-1)*20,state.page*20);
    registerBody.innerHTML=visible.map(r=>{
      const f=r.fields,note=r.events.at(-1)?.action||f['Last Notes'],status=stateLabel(r),clientHref=recordHref(r,completed);
      const statusCell=context.role==='management'&&!r.archive
        ?`<select class="mg-order-status" data-order-id="${esc(r.id)}" aria-label="Order status for ${esc(f['Preferred Name'])}" ${pending.has(r.id)?'disabled':''}>${orderStatuses.map(option=>`<option value="${option}" ${option===orderStatus(r)?'selected':''}>${orderStatusLabel(option)}</option>`).join('')}</select>`
        :`<span class="grid-badge">${esc(status)}</span>`;
      return `<tr><td><div class="mg-client-cell"><a href="${clientHref}" title="${esc(f['Preferred Name'])}">${esc(f['Preferred Name'])}</a>${contacts(r,{showClientId:true})}</div>${f['Lead ID']?`<small>${esc(f['Lead ID'])}</small>`:''}</td><td>${statusCell}</td><td>${date(f['Sales Date'],'—')}</td><td>${date(r.completedAt,'—')}</td><td>${esc(repName(r)||'—')}</td><td>${esc(systemType(r)||'—')}</td><td>${esc(f['Site Type']||'—')}</td><td>${note?`<button type="button" class="mg-note" aria-haspopup="dialog">${esc(note)}</button>`:'No notes'}</td></tr>`;
    }).join('')||`<tr><td colspan="${headings.length}">No orders match these filters.</td></tr>`;
    panel.querySelector('#mg-total').textContent=registerRecords.length;
    panel.querySelector('#mg-result').textContent=`${filtered.length} ${filtered.length===1?'order':'orders'} · Showing ${filtered.length?(state.page-1)*20+1:0}–${Math.min(state.page*20,filtered.length)}`;
    panel.querySelector('#mg-page').textContent=`${state.page} / ${pages}`;panel.querySelector('#mg-prev').disabled=state.page===1;panel.querySelector('#mg-next').disabled=state.page===pages;
    bindContacts(panel,visible);
  }
  rows();
  registerBody.addEventListener('change',async event=>{
    const control=event.target.closest('[data-order-id]');
    if(!control)return;
    const index=records.findIndex(record=>!record.archive&&record.id===control.dataset.orderId);
    const record=records[index],status=control.value;
    if(pending.has(record.id)||status===orderStatus(record))return;
    pending.add(record.id);control.disabled=true;message.replaceChildren();errorMessage.textContent='';
    try{
      const result=await api(`/api/clients/${encodeURIComponent(record.id)}`,{action:'save-order-status',revision:record.revision,status});
      records[index]=result.record;
      if(message.isConnected&&status!=='Order Completed'&&!completed){
        message.textContent=`${result.record.fields['Preferred Name']} status updated to ${orderStatusLabel(status)}.`;
      }else if(message.isConnected){
        const destination=document.createElement('a');
        const completedYear=orderYear(result.record);
        destination.href=completed?registerHref:`${archiveHref}/${completedYear||'unrecorded'}`;
        destination.textContent=completed?'the active sales register':completedYear?`${completedYear} Completed Sales`:'Completed Sales with no sales year';
        message.append(`${result.record.fields['Preferred Name']} moved to `,destination,'.');
      }
    }catch(error){if(errorMessage.isConnected)errorMessage.textContent=error.message;}
    finally{pending.delete(record.id);if(message.isConnected)rows();}
  });
  tools.addEventListener('submit',event=>{
    event.preventDefault();
    Object.assign(state,Object.fromEntries(new FormData(tools)),{page:1});
    rows();
  });
  panel.querySelector('#mg-prev').addEventListener('click',()=>{state.page--;rows();});panel.querySelector('#mg-next').addEventListener('click',()=>{state.page++;rows();});
  panel.querySelector('#mg-clear').addEventListener('click',()=>{
    Object.assign(state,registerFilters);
    tools.querySelectorAll('input,select').forEach(control=>{control.value='';});rows();
  });
}
function recordPage(panel,r,page,completed,notice=''){
  const openedRoute=location.hash;
  const f=r.fields,active=r.contracts.at(-1),i=slugs.indexOf(page);
  const returnHref=completed?archiveHref:orderStatus(r)==='Order Completed'?`${archiveHref}/${salesYear(r)||'unrecorded'}`:registerHref;
  const endpoint=`${r.archive?'/api/completed-projects':'/api/clients'}/${encodeURIComponent(r.id)}`;
  const ids=[f['Lead ID'],f['Client ID'],active&&f['Sale ID']].filter(Boolean).join(' · ');
  document.querySelector('#page-description').textContent='Management View · The client record and its controlled sales history.';
  panel.innerHTML=`<div class="grid-detail-back"><a href="${returnHref}" class="sales-button">← Back to Order Register</a><span class="grid-badge">${esc(stateLabel(r))}</span></div><div class="grid-detail-hero"><div><span>${esc(ids)}</span><h2>${esc(f['Preferred Name'])}</h2><p>${esc([f.Location,f.Suburb].filter(Boolean).join(' · '))}</p></div>${contacts(r)}</div><nav class="mg-record-nav" aria-label="Management record pages">${pages.map((name,n)=>`<a href="${recordHref(r,completed,slugs[n])}" ${n===i?'aria-current="page"':''}><span>${String(n+1).padStart(2,'0')}</span>${name}</a>`).join('')}</nav><div class="mg-message" role="status">${esc(notice)}</div><section class="mg-record-section"><div class="mg-page-heading"><span>${String(i+1).padStart(2,'0')}</span><h2>${pages[i]}</h2></div><div id="mg-page-body"></div></section><div class="mg-record-footer">${i>0?`<a href="${recordHref(r,completed,slugs[i-1])}">← ${pages[i-1]}</a>`:'<span></span>'}${i<7?`<a href="${recordHref(r,completed,slugs[i+1])}">${pages[i+1]} →</a>`:''}</div>`;
  bindContacts(panel,[r]);const body=panel.querySelector('#mg-page-body');
  const saveForm=(html,name=pages[i])=>{body.innerHTML=`<form id="mg-profile-form"><div class="mg-form-grid">${html}</div><div class="mg-error" id="mg-error" role="alert"></div><button class="sales-button primary" type="submit">Save ${name}</button></form>`;};
  if(page==='client'){
    saveForm(`${select('Site Type',f['Site Type'],['Residential','Commercial'])}${field('Preferred Name',f['Preferred Name'])}${field('Legal Name',f['Legal Name'])}<div class="mg-inline-help">Use Preferred Name to find and file the client. Use verified Legal Name for the contract.</div><div class="mg-commercial">${['Company Name','Business Name','Industry','Position','ABN'].map(k=>field(k,f[k])).join('')}</div>${['Contact 1','Contact 2','Email 1','Email 2','Location','Suburb','Postcode'].map(k=>field(k,f[k],k.startsWith('Email')?'email':'text')).join('')}${field('Bill Amount',f['Bill Amount'],'number')}`);
    if(active)body.querySelector('[name="Legal Name"]').readOnly=true;
    const site=body.querySelector('[name="Site Type"]'),commercial=body.querySelector('.mg-commercial');const toggle=()=>commercial.hidden=site.value!=='Commercial';toggle();site.addEventListener('change',toggle);
  }else if(page==='project'){
    const options=f['Site Type']!=='Commercial'?['Torrens Title','Townhouse','Duplex - Strata','Villa Strata']:[...new Set([...(f['Building Type']||[]),'Warehouse','Office Suite','Other'])];
    saveForm(`${select('System Type',f['System Type'],['PV Only','Battery Only','Cabinet Only','EV Only','PV + Battery','PV + EV','Battery + EV','Cabinet + PV','Cabinet + EV','PV + Battery + EV','Cabinet + PV + EV'])}${connectionField(f['Connection Type'])}<fieldset class="mg-building"><legend>Building Type</legend>${options.map(o=>`<label><input type="checkbox" name="Building Type" value="${esc(o)}" ${(f['Building Type']||[]).includes(o)?'checked':''}> ${esc(o)}</label>`).join('')}</fieldset>${select('Strata Managed',f['Strata Managed'],['Not applicable','No','Yes'])}${select('Phase Type',f['Phase Type'],['One - Phase','Two - Phase','Three - Phase','Unsure'])}${select('Roof Type',f['Roof Type'],['Tile','Tile - Terracotta','Tile - Spanish','Metal','Metal - Klip Lock','Metal Flat','Metal - Tilt','Metal Unsure','Concrete'])}${select('Height',f.Height,['Single','Double','Tripple','Other'])}${select('Site Visit',f['Site Visit'],['Visit Done','Visit Post Contract','Visit Pre Contract','Scheduled Visit','Request Inspection','Visit not Required'])}<fieldset class="mg-building"><legend>Remote Site Visit</legend>${['Pictures Given','Video Given','Video Call','Google View','Request Inspection'].map(o=>`<label><input type="checkbox" name="Remote Site Visit" value="${o}" ${(f['Remote Site Visit']||[]).includes(o)?'checked':''}> ${o}</label>`).join('')}</fieldset>`);
    body.querySelector('.mg-form-grid').insertAdjacentHTML('beforeend',area('Site Visit Notes',f['Site Visit Notes'])+area('Remote Visit Notes',f['Remote Visit Notes']));
    if(active){body.querySelector('[name="System Type"]').disabled=true;body.querySelector('[name="System Type"]').title='Locked to the signed contract.';}
    const updateStrata=()=>{const torrens=[...body.querySelectorAll('[name="Building Type"]:checked')].some(el=>el.value==='Torrens Title'),strata=body.querySelector('[name="Strata Managed"]');strata.disabled=torrens;if(torrens)strata.value='Not applicable';};updateStrata();body.querySelectorAll('[name="Building Type"]').forEach(el=>el.addEventListener('change',updateStrata));
  }else if(page==='grid'){
    saveForm(`${field('NMI',f.NMI)}<div class="mg-inline-help">Optional at this profile stage. If supplied: at least 9 digits, no repeated-number value. Recognised prefixes prefill the Grid Provider using the Sales CRM rule.</div>${field('Retailer Name',f['Retailer Name'],'text','nsw-electricity-retailers')}<datalist id="nsw-electricity-retailers">${retailerNames.map(name=>`<option value="${esc(name)}"></option>`).join('')}</datalist>${select('Grid Provider',f['Grid Provider'],['','Endeavour','Ausgrid','Essential','Other'])}${['Meter Number','Pole Number','Lot/DP Number'].map(k=>field(k,f[k])).join('')}`);
    body.querySelector('[name="NMI"]').addEventListener('input',e=>{const v=e.target.value,p=v.startsWith('431')?'Endeavour':v.startsWith('410')?'Ausgrid':/^(400|420)/.test(v)?'Essential':null;if(p)body.querySelector('[name="Grid Provider"]').value=p;});
  }else if(page==='documents'){
    body.innerHTML=`<div class="mg-document-statuses">${labels.map((label,n)=>{const exists=r.documents.some(d=>d.label===label);return `<div class="${exists?'uploaded':''}"><span>${exists?'✓':'○'}</span><strong>${label}</strong><small>${exists?'Uploaded':'Awaiting upload'}</small></div>`;}).join('')}</div><form id="mg-upload"><div class="mg-form-grid">${select('Document Label',labels[0],labels)}<label>Attach File<input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg,.txt"><small>PDF, PNG, JPG or TXT · Up to 8 MB.</small></label></div><button class="sales-button primary">Upload Document</button></form><div class="mg-document-list">${r.documents.map(d=>`<a href="${endpoint}/documents/${encodeURIComponent(d.id)}" target="_blank" rel="noopener">▤ ${esc(d.label)} · ${esc(d.name)} <small>View File →</small></a>`).join('')}</div><form id="mg-profile-form"><div class="mg-form-grid">${area('Site Instructions / Rep Advice',f['Site Instructions / Rep Advice'])}</div><button class="sales-button primary">Save Instructions</button></form>${!active&&!r.archive?'<section class="mg-signing"><h3>Record the Signed Contract</h3><p>Attach the signed contract before recording it. This review records the sample proposal snapshot and then locks its product and price values.</p><button class="sales-button" id="mg-record-signed">Record Sample Signed Contract</button></section>':''}<div class="mg-error" id="mg-error" role="alert"></div>`;
    body.querySelector('#mg-upload').addEventListener('submit',async e=>{e.preventDefault();try{const data=new FormData(e.currentTarget),file=data.get('file');if(!file?.size)throw Error('Attach a file first.');if(file.size>8*1024*1024)throw Error('File must be 8 MB or smaller.');const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});const result=await api(`${endpoint}/documents`,{revision:r.revision,label:data.get('Document Label'),name:file.name,content});if(location.hash===openedRoute)recordPage(panel,result.record,page,completed,'File attached. Uploaded status now reflects the saved file.');}catch(error){body.querySelector('#mg-error').textContent=error.message;}});
    if(r.archive?.documents?.length){
      body.querySelector('.mg-document-list').insertAdjacentHTML('beforeend',r.archive.documents.map(file=>`<a href="${esc(file.url)}" target="_blank" rel="noopener noreferrer">${esc(file.filename)} <small>${esc(file.column)} · Open in Monday ↗</small></a>`).join(''));
    }
    body.querySelector('#mg-record-signed')?.addEventListener('click',()=>{
      if(!f['Legal Name']?.trim()){body.querySelector('#mg-error').textContent='Enter Legal Name in Client Details first.';return;}
      if(window.confirm(`Confirm the attached signed contract shows the legal name: ${f['Legal Name']}`))action({action:'record-signed',legalNameConfirmed:true});
    });
  }else if(page==='products'||page==='price'){
    if(!active)body.innerHTML=`<div class="mg-locked"><span>🔒</span><h3>Signed Contract Required</h3><p>${page==='products'?'Products':'Price'} stays locked until the signed contract is attached and recorded.</p><a href="${recordHref(r,completed,'documents')}" class="sales-button">Open Documents</a></div>`;
    else{
      const productCards=contract=>contract.products.map(p=>`<section class="mg-product"><h3>${esc(p.group)}</h3><div class="mg-form-grid">${Object.entries(p.fields).map(([k,v])=>readonly(k,v)).join('')}</div></section>`).join('');
      const priceCards=contract=>`<div class="mg-form-grid">${['Total Price','STC Value','Discount Applied','Deposit','OFP Balance'].map(k=>readonly(k,money(contract.price[k]))).join('')}</div><h3 class="mg-price-title">Extras</h3>${contract.extras.map(e=>`<div class="mg-extra"><span>${esc(e.name)} × ${e.quantity}</span><strong>${money(e.amount)}</strong></div>`).join('')}<div class="mg-balance">${readonly('OFP Balance',money(contract.price['OFP Balance']))}<span>+</span>${readonly('Extra Balance',money(contract.price['Extra Balance']))}<span>=</span>${readonly('Final OFP Balance',money((Math.round(contract.price['OFP Balance']*100)+Math.round(contract.price['Extra Balance']*100))/100))}</div><div class="mg-form-grid">${readonly('OFP Pay Mode',contract.price['OFP Pay Mode'])}${readonly('Payment Notes',contract.price['Payment Notes'])}${contract.finance?Object.entries(contract.finance).map(([k,v])=>readonly(k,v)).join(''):''}</div>`;
      body.innerHTML=`<div class="mg-signed-note"><strong>Controlled Version ${active.version}</strong><span>Signed original preserved · Direct editing is locked</span></div>${page==='products'?productCards(active):priceCards(active)}${active.version>1?`<details class="mg-original"><summary>View Signed Original · Version 1</summary>${page==='products'?productCards(r.contracts[0]):priceCards(r.contracts[0])}</details>`:''}<section class="mg-change-request"><h3>Request ${page==='products'?'Product':'Price'} Change</h3><form id="mg-change"><div class="mg-form-grid">${page==='products'?`<label>Product<select aria-label="Product" name="index">${active.products.map((p,index)=>`<option value="${index}">${p.group}</option>`).join('')}</select></label>`:''}<label>Field<select name="field" aria-label="Field"></select></label>${field('Proposed Value','')}${area('Reason','')}</div><button class="sales-button">Submit Change Request</button></form></section><section class="mg-approval-history"><h3>Change Approval Records</h3>${r.changes.map(c=>`<article id="approval-${c.id}"><strong>${esc(c.field)} · ${esc(c.status)}</strong><p>${esc(c.old)} → ${esc(c.value)}</p><p>${esc(c.reason)}</p><small>Requested by ${esc(c.requestedBy)} · ${date(c.requestedAt)}</small>${c.decidedBy?`<small>${esc(c.status)} by ${esc(c.decidedBy)} · ${date(c.decidedAt)}</small>`:''}${c.status==='Pending'?`<div><button class="sales-button" data-decision="Approved" data-change="${c.id}">Approve Change</button><button class="sales-button" data-decision="Rejected" data-change="${c.id}">Reject Change</button></div>`:''}<a href="${recordHref(r,completed,page)}">Approval record · ${esc(c.id.slice(0,8))}</a></article>`).join('')||'<p>No product or price changes requested.</p>'}</section><div id="mg-error" class="mg-error" role="alert"></div>`;
      const updateFields=()=>{const fields=page==='products'?active.products[Number(body.querySelector('[name="index"]').value)].fields:active.price;body.querySelector('[name="field"]').innerHTML=Object.keys(fields).map(k=>`<option>${esc(k)}</option>`).join('');};updateFields();body.querySelector('[name="index"]')?.addEventListener('change',updateFields);
      body.querySelector('#mg-change').addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.currentTarget);action({action:'request-change',target:page==='products'?'product':'price',index:Number(data.get('index')),field:data.get('field'),value:data.get('Proposed Value'),reason:data.get('Reason')});});
      body.querySelectorAll('[data-decision]').forEach(b=>b.addEventListener('click',()=>action({action:'decide-change',changeId:b.dataset.change,decision:b.dataset.decision})));
    }
  }else if(page==='outcome')body.innerHTML=`<div class="mg-form-grid">${['Rep Name','Outcome','Status','Status Update Date','Signed Contract Status','Sale Submission Path'].map(k=>readonly(k,k.includes('Date')?date(f[k]):f[k])).join('')}</div><h3 class="mg-price-title">Submission History</h3>${r.submissionHistory.map(h=>`<article class="preview-event"><time>${date(h.at)} · ${esc(h.person)}</time><p>${esc(h.path)}</p></article>`).join('')||'<p>No sale submission recorded.</p>'}<div class="mg-inline-help">The Sale Submission checklist and final checks belong in Sale Submission. This client record shows the confirmed outcome and history.</div>`;
  else if(page==='activity')body.innerHTML=`<p class="grid-muted">Read-only client history · Newest first. Corrections are new entries; existing entries cannot be edited.</p><form id="mg-note">${area('What Happened','')}<button class="sales-button primary">Add Note</button></form><div id="mg-error" class="mg-error" role="alert"></div><div class="mg-activity">${[...r.events].reverse().map(e=>`<article><time>${date(e.at)}</time><strong>${esc(e.person)} · ${esc(e.source)}</strong><p>${esc(e.action)}</p></article>`).join('')}</div>`;
  if(page==='outcome'&&r.archive){
    const sourceValue=value=>value==null?'—':Array.isArray(value)?value.map(entry=>entry?.name??entry?.id??String(entry)).join(', ')
      :typeof value==='object'?value.text??JSON.stringify(value):value;
    body.insertAdjacentHTML('beforeend',`<details class="mg-original"><summary>Original Completed Projects record</summary>
      <p><a href="${esc(r.archive.url)}" target="_blank" rel="noopener noreferrer">Open in Monday ↗</a></p>
      <dl class="mg-form-grid"><div class="mg-readonly"><dt>Source Group</dt><dd>${esc(r.archive.sourceGroup)}</dd></div>
      ${r.archive.sourceFields.map(({label,value})=>`<div class="mg-readonly"><dt>${esc(label)}</dt><dd>${esc(sourceValue(value))}</dd></div>`).join('')}</dl></details>`);
  }
  async function action(payload){try{const result=await api(endpoint,{...payload,revision:r.revision});if(location.hash===openedRoute)recordPage(panel,result.record,page,completed,'Saved to the shared review record. Activity history updated.');}catch(error){if(location.hash===openedRoute)(body.querySelector('#mg-error')||panel.querySelector('.mg-message')).textContent=error.message;}}
  body.querySelector('#mg-profile-form')?.addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.currentTarget),fields={};for(const[k,v]of data)fields[k]=v;for(const k of ['Building Type','Remote Site Visit'])if(page==='project')fields[k]=data.getAll(k);if(page==='project'&&!data.has('Strata Managed'))fields['Strata Managed']='Not applicable';action({action:'save-profile',page:pages[i],fields});});
  body.querySelector('#mg-note')?.addEventListener('submit',e=>{e.preventDefault();action({action:'add-note',note:new FormData(e.currentTarget).get('What Happened')});});
}
