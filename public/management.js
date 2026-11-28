import {CRM_TIME_ZONE,formatCrmDate,crmYear,crmYears,watchCrmYear} from './crm-standards.js';
import {connectionTypes,newOrderStatus,orderStatus,orderStatusLabel,orderStatuses,salesDashboardTotals,salesDay,salesMonth,salesPeriod,salesSystemTypes,salesYear,signedSaleMeasures} from './sales-management-policy.js';
const pages=['Client Details','Project Details','Grid Details','Documents','Products','Price','Outcome'];
const slugs=['client','project','grid','documents','products','price','outcome'];
const labels=['Electricity Bill','Meter Pic','Site Legend','PV Design','Battery Location','Build Plan','Interval Data','Signed Contract','Single Line Diagram (SLD)','Voltage Rise Calculation (VRC)','Identification','Strata Approval','Landlord Approval','Other'];
const retailerNames=[
  '1st Energy','ActewAGL','AGL','Alinta Energy','Altogether','Amber Electric','Ampol Energy','Blue NRG',
  'CleanPeak Energy Retail','Commander Power & Gas','CovaU','CPE Mascot','Diamond Energy','Discover Energy','Dodo',
  'EnergyAustralia','Energy Locals','Energy Locals Urban','ENGIE','Evergy','Flow Power','Future X Power',
  'GloBird Energy','Locality Planning Energy','Localvolts','Lumo Energy','Macarthur Energy Retail','Microgrid Power',
  'Momentum Energy','Nectr','Next Business Energy','OC Energy','Origin Energy','OVO Energy','Powershop','Powow Power',
  'Real Utilities','Red Energy','Savant Energy','Shell Energy','Sumo','Tango Energy','WINconnect','Other / Not Listed',
];
const registerFilters={year:[],month:[],from:'',to:'',rep:[],system:[],name:'',phone:'',suburb:'',page:1};
const salesRegister={title:'Sales Orders',...registerFilters};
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
  const historical=key==='project';
  const id=historical?value:section==='completed-sales'?(key==='record'?value:''):key==='completed'?'':key;
  const page=historical||section==='completed-sales'?tab:value;
  if(id&&page==='activity'){
    location.replace(`#activity-logs/${encodeURIComponent(decodeURIComponent(id))}`);
    return;
  }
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
      session.role==='management'?api('/api/completed-projects'):{records:[]},
    ]);
    if(panel.dataset.managementMount!==token)return;
    const year=section==='completed-sales'?key:value;
    const state=completed?completedRegister:salesRegister;
    if(completed&&(/^[1-9]\d{3}$/.test(year)||year==='unrecorded'))Object.assign(state,{year:[year],page:1});
    register(panel,[...records,...archive.records],completed,state);
  }catch(error){
    if(panel.dataset.managementMount!==token)return;
    panel.innerHTML=`<div class="mg-error" role="alert">${esc(error.message)} <button id="mg-retry" class="sales-button">Retry</button></div>`;
    panel.querySelector('#mg-retry').addEventListener('click',()=>mountManagement(panel,route));
  }
}

const orderYear=record=>record.archive?.year||salesYear(record);
const recordHref=(record,completed,page='client')=>`${completed?archiveHref:registerHref}${record.archive?'/project':completed?'/record':''}/${encodeURIComponent(record.id)}/${page}`;
const stateLabel=record=>record.archive?record.orderStatus||'—':orderStatusLabel(orderStatus(record));
const searchText=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const phoneDigits=value=>String(value??'').replace(/\D/g,'').replace(/^(?:0061|61)(?=\d{9}$)/,'0');
const repName=r=>r.fields['Rep Name']?.trim()||'';
const currentReps=['Jack','Vick','Nathan','Phillip','Jay','Frank','Sam','Reginald'];
const systemType=r=>r.contracts.at(-1)?.systemType||r.fields['System Type']||'';
const months=Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))]);
const allMonths='all';
const filterDropdowns=[
  ['year','Year','All Years'],['month','Month','All Months'],
  ['rep','Rep Name','All Reps'],['system','System Type','All System Types']
];
const salesMonthLabel=new Intl.DateTimeFormat('en-AU',{timeZone:CRM_TIME_ZONE,month:'long',year:'numeric'});
const capacityFormat=new Intl.NumberFormat('en-AU',{maximumFractionDigits:3});
const capacityText=(value,unit)=>`${capacityFormat.format(value/1000)} ${unit}`;
const countText=value=>capacityFormat.format(value);
const currencyText=value=>money(value/100);
function salesMetricText(source,key,format=countText){
  const value=source[key];
  if(source.missing.includes(key))return value?`${format(value)}*`:'—';
  return format(value);
}

function renderSalesDashboard(dashboard,records,filters,selection,year,activeMetric){
  const {totals,payments,ordersByMetric}=salesDashboardTotals(records.filter(salesSearchFilter(filters)),selection);
  const {period}=selection;
  const selectedMonths=selection.months?.length?months.filter(([value])=>selection.months.includes(value)).map(([,name])=>name).join(', '):'All Months';
  const label=period?salesMonthLabel.format(new Date(`${period}-01T00:00:00Z`)):
    `${selectedMonths} · ${year}`;
  const paymentCards=[['bank','Total Bank Sales'],['cash','Total Cash Sales'],['finance','Total Finance Sales Value']].map(([mode,title])=>{
    const payment=payments[mode];
    return [mode,title,salesMetricText(payment,'value',currencyText),`${countText(payment.orders)} ${payment.orders===1?'order':'orders'}`];
  });
  const cards=[
    ['totalValue','Total Value',salesMetricText(totals,'totalValue',currencyText),'STC + OFP'],
    ...paymentCards,
    ['ofp','Total OFP Price',salesMetricText(totals,'ofp',currencyText)],
    ['batteryOnly','Total Battery Only Jobs',salesMetricText(totals,'batteryOnly')],
    ['pv','Total PV Sold',salesMetricText(totals,'pv',value=>capacityText(value,'kW'))],
    ['battery','Total Battery Sold',salesMetricText(totals,'battery',value=>capacityText(value,'kWh'))],
    ['backup','Total Backup Protection Jobs',salesMetricText(totals,'backup')],
    ['pvBattery','Total PV + Battery Jobs',salesMetricText(totals,'pvBattery')],
    ['commercial','Total Commercial Jobs',salesMetricText(totals,'commercial')],
    ['residential','Total Residential Jobs',salesMetricText(totals,'residential')]
  ];
  const notes=['Approved sales by Sales Date. Payment method totals use signed Total Price.'];
  if(totals.mixed)notes.push(`Bank + Cash orders kept separate: ${countText(totals.mixed)}.`);
  if(totals.unknownMode)notes.push(`Orders without a recognised signed payment mode: ${countText(totals.unknownMode)}.`);
  if(totals.missing.length||Object.values(payments).some(payment=>payment.missing.length)){
    notes.push('* Partial total. A dash indicates missing values.');
  }
  dashboard.innerHTML=`<header><h2 id="mg-sales-month-heading">${period?'Sales this month':'Sales for selected period'}</h2><span id="mg-sales-period">${esc(label)}</span></header>
    <ul class="mg-sales-cards" role="list">${cards.map(([key,title,value,detail],index)=>`<li>
      <button type="button" class="mg-sales-card${index<6?' mg-sales-card-primary':''}" data-sales-metric="${key}" aria-pressed="${key===activeMetric}" aria-controls="mg-sales-results">
        <span>${title}</span><strong>${value}</strong>${detail?`<small>${detail}</small>`:''}
      </button>
    </li>`).join('')}</ul>
    <p>${notes.join(' ')}</p>`;
  return ordersByMetric;
}

function salesSearchFilter(filters){
  const name=searchText(filters.name),phone=phoneDigits(filters.phone),suburb=searchText(filters.suburb);
  const reps=new Set(filters.rep.map(searchText));
  return record=>{
    const f=record.fields;
    return (!reps.size||reps.has(searchText(repName(record))))&&
      (!filters.system.length||filters.system.includes(systemType(record)))&&
      ['Preferred Name','Legal Name','Lead ID','Client ID','Sale ID','Location'].some(key=>searchText(f[key]).includes(name))&&
      ['Contact 1','Contact 2'].some(key=>phoneDigits(f[key]).includes(phone))&&
      searchText(f.Suburb).includes(suburb);
  };
}

function requestCompletionDate(panel,clientName){
  const dialog=document.createElement('dialog');
  dialog.className='grid-dialog mg-completion-dialog';
  dialog.setAttribute('aria-labelledby','mg-completion-title');
  dialog.innerHTML=`<form method="dialog">
    <header><h2 id="mg-completion-title">Complete Order</h2></header>
    <p>${esc(clientName)}</p>
    <label>Completion Date<input type="date" name="completionDate" required autofocus></label>
    <div class="mg-completion-actions"><button type="submit" value="complete" class="sales-button primary">Mark Completed</button>
      <button type="submit" value="cancel" class="sales-button" formnovalidate>Cancel</button></div>
  </form>`;
  panel.append(dialog);
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const entered=dialog.returnValue==='complete'?dialog.querySelector('[name="completionDate"]').value:'';
      dialog.remove();
      resolve(entered);
    },{once:true});
    dialog.showModal();
  });
}

function register(panel,records,completed,state){
  const headings=['Client Name','Status','Sales Date','Completion Date','Rep Name','System Type','Site Type','PV Sold','Battery Sold','OFP Price'];
  const statuses=completed?orderStatuses:orderStatuses.filter(status=>status!=='In Progress');
  const registerStatus=record=>{
    const status=orderStatus(record);
    return completed||status==='Order Completed'?status:newOrderStatus;
  };
  const availableDropdowns=completed?filterDropdowns:filterDropdowns
    .filter(([name])=>name!=='year')
    .map(([name,label,placeholder])=>[name,label,name==='month'?'Current Month':placeholder]);
  const filterActions='<div class="mg-filter-actions"><button type="submit" class="sales-button primary">Submit</button><button type="button" class="sales-button" id="mg-clear">Clear</button></div>';
  let currentYear=String(crmYear());
  document.querySelector('#page-description').textContent='Find orders and open the client record.';
  panel.innerHTML=`<nav class="mg-status-filters mg-sales-register-nav" aria-label="Sales registers">
      <div class="mg-sales-register-links">
        <a class="sales-button" href="${registerHref}" ${completed?'':'aria-current="page"'}>Sales Orders</a>
        <a class="sales-button" href="${archiveHref}" ${completed?'aria-current="page"':''}>Completed Sales</a>
      </div>
      ${completed?'':'<button type="button" class="sales-button mg-sales-count" data-sales-metric="orders" aria-controls="mg-sales-results" aria-describedby="mg-sales-period"><span>Total No. of Sales</span><strong>0</strong></button>'}
    </nav>
    ${completed?'':'<section class="mg-sales-dashboard" aria-labelledby="mg-sales-month-heading"></section>'}
    ${completed?`<div class="mg-register-heading"><div><h2>${state.title}</h2></div><div id="mg-total"></div></div>`:''}
    <form class="mg-register-tools mg-sales-filters${completed?'':' mg-current-sales-filters'}" aria-label="Sales filters">
      ${completed?'':filterActions}
      ${availableDropdowns.map(([name,label,placeholder])=>`<div class="mg-filter-field"><span id="mg-filter-${name}">${label}</span>
        <details data-filter="${name}" data-placeholder="${placeholder}">
          <summary aria-labelledby="mg-filter-${name} mg-filter-${name}-value"><span id="mg-filter-${name}-value">${placeholder}</span></summary>
          <fieldset><legend class="mg-visually-hidden">${label}</legend><div class="mg-filter-options"></div></fieldset>
        </details></div>`).join('')}
      <label>Client Name<input name="name" type="search" value="${esc(state.name)}"></label>
      <label>Phone<input name="phone" type="search" inputmode="tel" value="${esc(state.phone)}"></label>
      <label>Suburb<input name="suburb" type="search" value="${esc(state.suburb)}"></label>
      ${completed?`<label>From date<input name="from" type="date" value="${esc(state.from)}"></label>
      <label>To date<input name="to" type="date" value="${esc(state.to)}"></label>`:''}
      ${completed?filterActions:''}</form>
    <div class="mg-message" role="status" id="mg-register-message"></div><div class="mg-error" role="alert" id="mg-register-error"></div>
    <div class="mg-sales-drilldown" hidden><span></span><button type="button" class="sales-button">Clear card filter</button></div>
    <div class="mg-register-count" id="mg-result" tabindex="-1" aria-live="polite"></div>
    <div class="mg-sales-scroll-top" role="region" aria-label="Scroll sales columns horizontally" aria-controls="mg-sales-results" tabindex="0" hidden><div></div></div>
    <div id="mg-sales-results" class="mg-table-scroll" tabindex="0" role="region" aria-label="${state.title}"><table class="mg-table mg-sales-register"><thead><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
    <div class="mg-pagination"><span>20 records per page</span><div><button class="sales-button" id="mg-prev">← Previous</button><span id="mg-page"></span><button class="sales-button" id="mg-next">Next →</button></div></div>`;
  const tools=panel.querySelector('.mg-register-tools');
  const dashboard=panel.querySelector('.mg-sales-dashboard');
  const salesCount=panel.querySelector('.mg-sales-count');
  const completedTotal=panel.querySelector('#mg-total');
  const message=panel.querySelector('#mg-register-message');
  const errorMessage=panel.querySelector('#mg-register-error');
  const pending=new Set();
  const registerBody=panel.querySelector('.mg-sales-register tbody');
  const tableScroll=panel.querySelector('#mg-sales-results');
  const topScroll=panel.querySelector('.mg-sales-scroll-top');
  const syncScrollSize=()=>{
    const overflow=tableScroll.scrollWidth-tableScroll.clientWidth;
    topScroll.hidden=overflow<=0;
    if(!topScroll.hidden){
      topScroll.firstElementChild.style.width=`${topScroll.clientWidth+overflow}px`;
      topScroll.scrollLeft=tableScroll.scrollLeft;
    }
  };
  const scrollSizeObserver=new ResizeObserver(syncScrollSize);
  scrollSizeObserver.observe(tableScroll);
  scrollSizeObserver.observe(registerBody.closest('table'));
  topScroll.addEventListener('scroll',()=>{tableScroll.scrollLeft=topScroll.scrollLeft;});
  tableScroll.addEventListener('scroll',()=>{topScroll.scrollLeft=tableScroll.scrollLeft;});
  const result=panel.querySelector('#mg-result');
  const drilldown=panel.querySelector('.mg-sales-drilldown');
  let activeMetric='',ordersByMetric,selection;
  const viewRecords=()=>completed?records.filter(r=>r.archive||orderStatus(r)==='Order Completed'):
    records.filter(record=>orderYear(record)===currentYear);
  const updateDashboard=()=>{
    if(!dashboard)return;
    selection=salesPeriod(state.month.length?{year:[currentYear],month:state.month.includes(allMonths)?[]:state.month}:{});
    ordersByMetric=renderSalesDashboard(dashboard,viewRecords(),state,selection,currentYear,activeMetric);
    salesCount.querySelector('strong').textContent=countText(ordersByMetric.orders.length);
    salesCount.setAttribute('aria-pressed',String(activeMetric==='orders'));
  };
  updateDashboard();
  const dropdowns=[...tools.querySelectorAll('details[data-filter]')];
  const updateSummary=dropdown=>{
    const checked=[...dropdown.querySelectorAll(':checked')];
    dropdown.querySelector('summary span').textContent=checked.length===1?checked[0].labels[0].textContent.trim():
      checked.length?`${checked.length} selected`:dropdown.dataset.placeholder;
  };
  const setOptions=(name,options,selected)=>{
    const dropdown=dropdowns.find(field=>field.dataset.filter===name);
    dropdown.querySelector('.mg-filter-options').innerHTML=options.map(([value,label])=>
      `<label><input type="checkbox" name="${name}" value="${esc(value)}" ${selected.includes(value)?'checked':''}> <span>${esc(label)}</span></label>`).join('');
    updateSummary(dropdown);
  };
  const asOptions=values=>values.map(value=>[value,value]);
  const setYears=()=>{
    const selected=tools.querySelector('[name="year"]')?new FormData(tools).getAll('year'):state.year;
    const years=crmYears([...viewRecords().map(orderYear),...selected]);
    setOptions('year',[...asOptions(years),['unrecorded','Year Not Recorded']],selected);
  };
  if(completed)setYears();
  setOptions('month',completed?months:[[allMonths,'All Months'],...months],state.month);
  setOptions('rep',asOptions(currentReps),state.rep);
  setOptions('system',asOptions(salesSystemTypes),state.system);
  const closeDropdowns=event=>dropdowns.forEach(dropdown=>{
    if(!event||!dropdown.contains(event.target))dropdown.open=false;
  });
  document.addEventListener('click',closeDropdowns);
  tools.addEventListener('change',event=>{
    const input=event.target,dropdown=input.closest('details[data-filter]');
    if(!completed&&input.name==='month'&&input.checked){
      for(const checked of dropdown.querySelectorAll('input:checked')){
        if(checked!==input&&(input.value===allMonths||checked.value===allMonths))checked.checked=false;
      }
    }
    if(dropdown)updateSummary(dropdown);
  });
  tools.addEventListener('keydown',event=>{
    const dropdown=event.target.closest('details[open]');
    if(event.key==='Escape'&&dropdown){
      dropdown.open=false;
      dropdown.querySelector('summary').focus();
    }
  });
  const stopWatchingYear=watchCrmYear(()=>{
    if(completed)setYears();
    else{
      currentYear=String(crmYear());
      updateDashboard();
      rows();
    }
  });
  panel._salesCleanup=()=>{stopWatchingYear();scrollSizeObserver.disconnect();document.removeEventListener('click',closeDropdowns);};
  function rows(){
    const registerRecords=viewRecords();
    const searchMatches=salesSearchFilter(state);
    const filtered=activeMetric?ordersByMetric[activeMetric]:registerRecords.filter(r=>{
      const day=salesDay(r);
      const dateMatches=state.from||state.to
        ?day&&(!state.from||day>=state.from)&&(!state.to||day<=state.to)
        :(!state.year.length||state.year.includes(orderYear(r)||'unrecorded'))&&
          (!state.month.length||state.month.includes(allMonths)||state.month.includes(salesMonth(r).slice(5)));
      return dateMatches&&(!selection?.period||day.startsWith(selection.period))&&searchMatches(r);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/20));state.page=Math.min(state.page,pages);
    const visible=filtered.slice((state.page-1)*20,state.page*20);
    registerBody.innerHTML=visible.map(r=>{
      const f=r.fields,status=registerStatus(r),clientHref=recordHref(r,completed),sold=signedSaleMeasures(r);
      const statusCell=context.role==='management'&&!r.archive
        ?`<select class="mg-order-status" data-order-id="${esc(r.id)}" aria-label="Order status for ${esc(f['Preferred Name'])}" ${pending.has(r.id)?'disabled':''}>${statuses.includes(status)?'':'<option value="" selected disabled>—</option>'}${statuses.map(option=>`<option value="${option}" ${option===status?'selected':''}>${orderStatusLabel(option)}</option>`).join('')}</select>`
        :`<span class="mg-register-value">${esc(completed?stateLabel(r):orderStatusLabel(status))}</span>`;
      const values=[
        date(f['Sales Date'],'—'),date(r.completedAt,'—'),repName(r),systemType(r),f['Site Type'],
        sold.missing.includes('pv')?'—':capacityText(sold.pv,'kW'),
        sold.missing.includes('battery')?'—':capacityText(sold.battery,'kWh'),
        sold.missing.includes('ofp')?'—':money(sold.ofp/100)
      ];
      return `<tr><td><div class="mg-client-cell"><a href="${clientHref}" title="${esc(f['Preferred Name'])}">${esc(f['Preferred Name'])}</a>${contacts(r,{showClientId:true})}</div>${f['Lead ID']?`<small>${esc(f['Lead ID'])}</small>`:''}</td><td>${statusCell}</td>
        ${values.map(value=>`<td><span class="mg-register-value">${esc(value||'—')}</span></td>`).join('')}</tr>`;
    }).join('')||`<tr><td colspan="${headings.length}">No orders match these filters.</td></tr>`;
    if(completedTotal)completedTotal.textContent=registerRecords.length;
    result.textContent=`${filtered.length} ${filtered.length===1?'order':'orders'} · Showing ${filtered.length?(state.page-1)*20+1:0}–${Math.min(state.page*20,filtered.length)}`;
    panel.querySelector('#mg-page').textContent=`${state.page} / ${pages}`;panel.querySelector('#mg-prev').disabled=state.page===1;panel.querySelector('#mg-next').disabled=state.page===pages;
    bindContacts(panel,visible);
  }
  rows();
  function selectMetric(key){
    activeMetric=activeMetric===key?'':key;
    state.page=1;
    drilldown.hidden=!activeMetric;
    for(const button of panel.querySelectorAll('[data-sales-metric]')){
      const pressed=button.dataset.salesMetric===activeMetric;
      button.setAttribute('aria-pressed',String(pressed));
      if(pressed)drilldown.querySelector('span').textContent=button.querySelector('span').textContent;
    }
    rows();
    result.focus({preventScroll:true});
    result.scrollIntoView({block:'center'});
  }
  if(dashboard){
    dashboard.addEventListener('click',event=>{
      const card=event.target.closest('[data-sales-metric]');
      if(card)selectMetric(card.dataset.salesMetric);
    });
    salesCount.addEventListener('click',()=>selectMetric('orders'));
    drilldown.querySelector('button').addEventListener('click',()=>selectMetric(''));
  }
  registerBody.addEventListener('change',async event=>{
    const control=event.target.closest('[data-order-id]');
    if(!control)return;
    const index=records.findIndex(record=>!record.archive&&record.id===control.dataset.orderId);
    const record=records[index],status=control.value;
    if(pending.has(record.id)||status===orderStatus(record))return;
    let completionDate;
    if(status==='Order Completed'){
      const previous=registerStatus(record);
      control.value=statuses.includes(previous)?previous:'';
      completionDate=await requestCompletionDate(panel,record.fields['Preferred Name']);
      if(!completionDate||!control.isConnected)return;
    }
    pending.add(record.id);control.disabled=true;message.replaceChildren();errorMessage.textContent='';
    try{
      const result=await api(`/api/clients/${encodeURIComponent(record.id)}`,{action:'save-order-status',revision:record.revision,status,completionDate});
      records[index]=result.record;
      if(message.isConnected&&status!=='Order Completed'&&!completed){
        message.textContent=`${result.record.fields['Preferred Name']} status updated to ${orderStatusLabel(status)}.`;
      }else if(message.isConnected){
        const destination=document.createElement('a');
        const completedYear=orderYear(result.record);
        destination.href=completed?registerHref:`${archiveHref}/${completedYear||'unrecorded'}`;
        destination.textContent=completed?'Sales Orders':completedYear?`${completedYear} Completed Sales`:'Completed Sales with no sales year';
        message.append(`${result.record.fields['Preferred Name']} status updated to ${orderStatusLabel(status)}. View in `,destination,'.');
      }
    }catch(error){if(errorMessage.isConnected)errorMessage.textContent=error.message;}
    finally{pending.delete(record.id);if(message.isConnected){updateDashboard();rows();}}
  });
  tools.addEventListener('submit',event=>{
    event.preventDefault();
    const form=new FormData(tools);
    const filters=Object.fromEntries(form);
    for(const [name] of filterDropdowns)filters[name]=form.getAll(name);
    if(filters.from&&filters.to&&filters.from>filters.to){errorMessage.textContent='To date must be on or after From date.';return;}
    errorMessage.textContent='';
    Object.assign(state,filters,{page:1});
    closeDropdowns();
    updateDashboard();
    rows();
  });
  panel.querySelector('#mg-prev').addEventListener('click',()=>{state.page--;rows();});panel.querySelector('#mg-next').addEventListener('click',()=>{state.page++;rows();});
  panel.querySelector('#mg-clear').addEventListener('click',()=>{
    Object.assign(state,registerFilters);
    activeMetric='';
    drilldown.hidden=true;
    tools.querySelectorAll('input:not([type="checkbox"])').forEach(control=>{control.value='';});
    tools.querySelectorAll('input[type="checkbox"]').forEach(control=>{control.checked=false;});
    dropdowns.forEach(updateSummary);
    closeDropdowns();
    errorMessage.textContent='';updateDashboard();rows();
  });
}
function recordPage(panel,r,page,completed,notice=''){
  const openedRoute=location.hash;
  const f=r.fields,active=r.contracts.at(-1),i=slugs.indexOf(page);
  const returnHref=completed?archiveHref:registerHref;
  const endpoint=`${r.archive?'/api/completed-projects':'/api/clients'}/${encodeURIComponent(r.id)}`;
  const ids=[f['Lead ID'],f['Client ID'],active&&f['Sale ID']].filter(Boolean).join(' · ');
  document.querySelector('#page-description').textContent='Management View · The client record and its controlled sales history.';
  panel.innerHTML=`<div class="grid-detail-back"><a href="${returnHref}" class="sales-button">← Back to Order Register</a><span class="grid-badge">${esc(stateLabel(r))}</span></div><div class="grid-detail-hero"><div><span>${esc(ids)}</span><h2>${esc(f['Preferred Name'])}</h2><p>${esc([f.Location,f.Suburb].filter(Boolean).join(' · '))}</p></div>${contacts(r)}</div><nav class="mg-record-nav" aria-label="Management record pages">${pages.map((name,n)=>`<a href="${recordHref(r,completed,slugs[n])}" ${n===i?'aria-current="page"':''}><span>${String(n+1).padStart(2,'0')}</span>${name}</a>`).join('')}</nav><div class="mg-message" role="status">${esc(notice)}</div><section class="mg-record-section"><div class="mg-page-heading"><span>${String(i+1).padStart(2,'0')}</span><h2>${pages[i]}</h2></div><div id="mg-page-body"></div></section><div class="mg-record-footer">${i>0?`<a href="${recordHref(r,completed,slugs[i-1])}">← ${pages[i-1]}</a>`:'<span></span>'}${i<pages.length-1?`<a href="${recordHref(r,completed,slugs[i+1])}">${pages[i+1]} →</a>`:''}</div>`;
  bindContacts(panel,[r]);const body=panel.querySelector('#mg-page-body');
  const saveForm=(html,name=pages[i])=>{body.innerHTML=`<form id="mg-profile-form"><div class="mg-form-grid">${html}</div><div class="mg-error" id="mg-error" role="alert"></div><button class="sales-button primary" type="submit">Save ${name}</button></form>`;};
  if(page==='client'){
    saveForm(`${select('Site Type',f['Site Type'],['Residential','Commercial'])}${field('Preferred Name',f['Preferred Name'])}${field('Legal Name',f['Legal Name'])}<div class="mg-inline-help">Use Preferred Name to find and file the client. Use verified Legal Name for the contract.</div><div class="mg-commercial">${['Company Name','Business Name','Industry','Position','ABN'].map(k=>field(k,f[k])).join('')}</div>${['Contact 1','Contact 2','Email 1','Email 2','Location','Suburb','Postcode'].map(k=>field(k,f[k],k.startsWith('Email')?'email':'text')).join('')}${field('Bill Amount',f['Bill Amount'],'number')}`);
    if(active)body.querySelector('[name="Legal Name"]').readOnly=true;
    const site=body.querySelector('[name="Site Type"]'),commercial=body.querySelector('.mg-commercial');const toggle=()=>commercial.hidden=site.value!=='Commercial';toggle();site.addEventListener('change',toggle);
  }else if(page==='project'){
    const options=f['Site Type']!=='Commercial'?['Torrens Title','Townhouse','Duplex - Strata','Villa Strata']:[...new Set([...(f['Building Type']||[]),'Warehouse','Office Suite','Other'])];
    saveForm(`${select('System Type',f['System Type'],salesSystemTypes)}${connectionField(f['Connection Type'])}<fieldset class="mg-building"><legend>Building Type</legend>${options.map(o=>`<label><input type="checkbox" name="Building Type" value="${esc(o)}" ${(f['Building Type']||[]).includes(o)?'checked':''}> ${esc(o)}</label>`).join('')}</fieldset>${select('Strata Managed',f['Strata Managed'],['Not applicable','No','Yes'])}${select('Phase Type',f['Phase Type'],['One - Phase','Two - Phase','Three - Phase','Unsure'])}${select('Roof Type',f['Roof Type'],['Tile','Tile - Terracotta','Tile - Spanish','Metal','Metal - Klip Lock','Metal Flat','Metal - Tilt','Metal Unsure','Concrete'])}${select('Height',f.Height,['Single','Double','Tripple','Other'])}${select('Site Visit',f['Site Visit'],['Visit Done','Visit Post Contract','Visit Pre Contract','Scheduled Visit','Request Inspection','Visit not Required'])}<fieldset class="mg-building"><legend>Remote Site Visit</legend>${['Pictures Given','Video Given','Video Call','Google View','Request Inspection'].map(o=>`<label><input type="checkbox" name="Remote Site Visit" value="${o}" ${(f['Remote Site Visit']||[]).includes(o)?'checked':''}> ${o}</label>`).join('')}</fieldset>`);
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
      body.innerHTML=`<div class="mg-signed-note"><strong>Controlled Version ${active.version}</strong><span>Signed original preserved · Direct editing is locked</span></div>${page==='products'?productCards(active):priceCards(active)}${active.version>1?`<details class="mg-original"><summary>View Signed Original · Version 1</summary>${page==='products'?productCards(r.contracts[0]):priceCards(r.contracts[0])}</details>`:''}<a class="sales-button" href="#job-crossover-check/${encodeURIComponent(r.id)}/order">Open Job Crossover for Contract Revisions →</a>`;
    }
  }else if(page==='outcome')body.innerHTML=`<div class="mg-form-grid">${['Rep Name','Outcome','Status','Status Update Date','Signed Contract Status','Sale Submission Path'].map(k=>readonly(k,k.includes('Date')?date(f[k]):f[k])).join('')}</div><h3 class="mg-price-title">Submission History</h3>${r.submissionHistory.map(h=>`<article class="preview-event"><time>${date(h.at)} · ${esc(h.person)}</time><p>${esc(h.path)}</p></article>`).join('')||'<p>No sale submission recorded.</p>'}<div class="mg-inline-help">The Sale Submission checklist and final checks belong in Sale Submission. This client record shows the confirmed outcome and history.</div>`;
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
}
