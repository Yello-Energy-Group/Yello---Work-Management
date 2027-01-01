import {CRM_TIME_ZONE,formatCrmDate,crmYear,crmYears,watchCrmYear} from './crm-standards.js';
import {newOrderStatus,orderStatus,orderStatusLabel,orderStatuses,salesDashboardTotals,salesDay,salesMonth,salesPeriod,salesSystemTypes,salesYear,signedSaleMeasures} from './sales-management-policy.js';
import {commercialSubmissionFields,submissionFields,supplied} from './sale-submission-policy.js';
const pages=['Client Details','Project Details','Grid Details','Documents','Products','Price','Outcome'];
const slugs=['client','project','grid','documents','products','price','outcome'];
const registerFilters={year:[],month:[],rep:[],system:[],name:'',suburb:'',page:1};
const salesRegister={title:'Sales Orders',...registerFilters};
const completedRegister={title:'Completed Sales',...registerFilters};
const registerHref='#sales-management';
const archiveHref='#completed-sales';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=(value,missing)=>formatCrmDate(value,missing);
const money=value=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(value||0);
let context;
async function api(path,body){const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const value=await response.json();if(!response.ok)throw Error(value.error||'Request failed.');return value;}
const shortcuts=[
  ['Phone','Contact 1','M7 3H4a2 2 0 0 0-2 2c0 9.4 7.6 17 17 17a2 2 0 0 0 2-2v-3l-5-2-2 2a15 15 0 0 1-7-7l2-2z'],
  ['Email','Email 1','M2 5h20v14H2z M2 6l10 8L22 6'],
  ['Location','Location','M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0z M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  ['CID','Client ID','M2 4h20v16H2z M10 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M5 16q3-4 6 0 M14 10h5 M14 14h4']
];
function contacts(record){
  return `<span class="mg-contacts">${shortcuts.map(([name,,path])=>`<button type="button" data-contact="${esc(record.id)}" data-channel="${name}" aria-label="${name} for ${esc(record.fields['Preferred Name'])}" title="${name}">
    <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg></button>`).join('')}</span>`;
}
function bindContacts(panel,records){
  for(const button of panel.querySelectorAll('[data-contact]')){
    button.addEventListener('click',()=>{
      const record=records.find(r=>r.id===button.dataset.contact);
      const [name,field]=shortcuts.find(([key])=>key===button.dataset.channel);
      const raw=record.fields[field];
      const value=supplied(raw)?String(raw).trim():'';
      panel.querySelector('dialog')?.remove();
      const dialog=document.createElement('dialog');
      dialog.className='grid-dialog mg-contact-dialog';
      dialog.setAttribute('aria-labelledby','mg-contact-heading');
      dialog.innerHTML=`<form method="dialog"><header><h2 id="mg-contact-heading">${name} · ${esc(record.fields['Preferred Name'])}</h2><button class="sales-button">Close</button></header></form>
        <div class="mg-contact-value"><span>${esc(value||'Not recorded')}</span>
        ${value?'<button type="button" class="sales-button primary">Copy</button>':''}</div>
        <div role="status"></div>`;
      dialog.querySelector('.mg-contact-value button')?.addEventListener('click',async()=>{
        const status=dialog.querySelector('[role="status"]');
        try{
          await navigator.clipboard.writeText(value);
          status.textContent=name+' copied.';
        }catch{
          const selection=window.getSelection();
          selection.selectAllChildren(dialog.querySelector('.mg-contact-value span'));
          status.textContent='Copy the selected text using Ctrl+C or Command+C.';
        }
      });
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      panel.append(dialog);
      dialog.showModal();
    });
  }
}
export async function mountManagement(panel,route){
  document.querySelector('main').classList.add('management-page');
  document.querySelector('.journey').hidden=true;
  document.querySelector('#next-section').hidden=true;
  const token=crypto.randomUUID();panel.dataset.managementMount=token;
  panel.innerHTML='<div class="mg-loading" role="status">Loading shared client records…</div>';
  const [routePath,query]=route.split('?');
  const [section,key,value,tab]=routePath.split('/');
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
      if(panel.dataset.managementMount===token)recordPage(panel,record,slugs.includes(page)?page:'client',completed,new URLSearchParams(query).get('version'));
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
  const name=searchText(filters.name),suburb=searchText(filters.suburb);
  const phone=/^[+\d().\sx-]+$/.test(name)?phoneDigits(name):"";
  const reps=new Set(filters.rep.map(searchText));
  return record=>{
    const f=record.fields;
    return (!reps.size||reps.has(searchText(repName(record))))&&
      (!filters.system.length||filters.system.includes(systemType(record)))&&
      (!name||['Preferred Name','Legal Name','Client ID','Sale ID','Location'].some(key=>searchText(f[key]).includes(name))||
        (phone&&['Contact 1','Contact 2'].some(key=>phoneDigits(f[key]).includes(phone))))&&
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
  const availableStatuses=[...orderStatuses,'Order Approved'];
  const statuses=completed?availableStatuses:availableStatuses.filter(status=>status!=='In Progress');
  const registerStatus=record=>{
    const status=orderStatus(record);
    return completed||status==='Order Completed'||status==='Order Approved'?status:newOrderStatus;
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
      ${completed?'<div class="mg-sales-count"><span>Completed Sales</span><strong id="mg-total">0</strong></div>':'<button type="button" class="sales-button mg-sales-count" data-sales-metric="orders" aria-controls="mg-sales-results" aria-describedby="mg-sales-period"><span>Total No. of Sales</span><strong>0</strong></button>'}
    </nav>
    ${completed?'':'<section class="mg-sales-dashboard" aria-labelledby="mg-sales-month-heading"></section>'}
    <form class="mg-register-tools mg-sales-filters ${completed?'mg-completed-sales-filters':'mg-current-sales-filters'}" aria-label="Sales filters">
      ${filterActions}
      ${availableDropdowns.map(([name,label,placeholder])=>`<div class="mg-filter-field"><span id="mg-filter-${name}">${label}</span>
        <details data-filter="${name}" data-placeholder="${placeholder}">
          <summary aria-labelledby="mg-filter-${name} mg-filter-${name}-value"><span id="mg-filter-${name}-value">${placeholder}</span></summary>
          <fieldset><legend class="mg-visually-hidden">${label}</legend><div class="mg-filter-options"></div></fieldset>
        </details></div>`).join('')}
      <label>Client Name or Phone<input name="name" type="search" value="${esc(state.name)}"></label>
      <label>Suburb<input name="suburb" type="search" value="${esc(state.suburb)}"></label>
    </form>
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
  setOptions('month',[[allMonths,'All Months'],...months],state.month);
  setOptions('rep',asOptions(currentReps),state.rep);
  setOptions('system',asOptions(salesSystemTypes),state.system);
  const closeDropdowns=event=>dropdowns.forEach(dropdown=>{
    if(!event||!dropdown.contains(event.target))dropdown.open=false;
  });
  document.addEventListener('click',closeDropdowns);
  tools.addEventListener('change',event=>{
    const input=event.target,dropdown=input.closest('details[data-filter]');
    if(input.name==='month'&&input.checked){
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
      const dateMatches=(!state.year.length||state.year.includes(orderYear(r)||'unrecorded'))&&
        (!state.month.length||state.month.includes(allMonths)||state.month.includes(salesMonth(r).slice(5)));
      return dateMatches&&(!selection?.period||day.startsWith(selection.period))&&searchMatches(r);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/20));state.page=Math.min(state.page,pages);
    const visible=filtered.slice((state.page-1)*20,state.page*20);
    registerBody.innerHTML=visible.map(r=>{
      const f=r.fields,status=registerStatus(r),clientHref=recordHref(r,completed),sold=signedSaleMeasures(r);
      const statusCell=context.role==='management'&&!r.archive
        ?`<select class="mg-order-status" data-order-id="${esc(r.id)}" aria-label="Order status for ${esc(f['Preferred Name'])}" ${pending.has(r.id)?'disabled':''}>${statuses.includes(status)?'':'<option value="" selected disabled>—</option>'}${statuses.filter(option=>option!=='Order Approved'||status===option).map(option=>`<option value="${option}" ${option===status?'selected':''}>${orderStatusLabel(option)}</option>`).join('')}</select>`
        :`<span class="mg-register-value">${esc(completed?stateLabel(r):orderStatusLabel(status))}</span>`;
      const values=[
        date(f['Sales Date'],'—'),date(r.completedAt,'—'),repName(r),systemType(r),f['Site Type'],
        sold.missing.includes('pv')?'—':capacityText(sold.pv,'kW'),
        sold.missing.includes('battery')?'—':capacityText(sold.battery,'kWh'),
        sold.missing.includes('ofp')?'—':money(sold.ofp/100)
      ];
      return `<tr><td><div class="mg-client-cell"><a href="${clientHref}" title="${esc(f['Preferred Name'])}">${esc(f['Preferred Name'])}</a>${contacts(r)}</div></td><td>${statusCell}</td>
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

function submittedValue(value) {
  return Array.isArray(value)?value.filter(supplied).join(', '):typeof value==='boolean'?(value?'Yes':'No'):value;
}

function submissionRows(values,labels=Object.keys(values),format=(_,value)=>submittedValue(value)) {
  return labels.filter(label=>supplied(values[label])).map(label=>`<div class="mg-readonly"><dt>${esc(label)}</dt><dd>${esc(format(label,values[label]))}</dd></div>`).join('');
}

function submissionGrid(rows) {
  return rows?`<dl class="mg-form-grid">${rows}</dl>`:'';
}

function safeDocumentUrl(value) {
  try{return new URL(value).protocol==='https:'?value:'';}catch{return '';}
}

function originalProject(record,endpoint) {
  const sourceValue=value=>value==null?'—':Array.isArray(value)?value.map(entry=>entry?.name??entry?.id??String(entry)).join(', ')
    :typeof value==='object'?value.text??JSON.stringify(value):value;
  const sourceLink=safeDocumentUrl(record.archive.url);
  const links=[...record.documents.map(file=>`<a target="_blank" rel="noopener noreferrer" href="${endpoint}/documents/${encodeURIComponent(file.id)}">${esc(file.name)} <small>${esc(file.label)}</small></a>`),
    ...(record.archive.documents??[]).flatMap(file=>{const link=safeDocumentUrl(file.url);return link?[`<a target="_blank" rel="noopener noreferrer" href="${esc(link)}">${esc(file.filename)} <small>${esc(file.column)}</small></a>`]:[];})];
  return `<details class="mg-original"><summary>Original Completed Projects record</summary>
    ${sourceLink?`<p><a href="${esc(sourceLink)}" target="_blank" rel="noopener noreferrer">Open in Monday ↗</a></p>`:''}
    <dl class="mg-form-grid"><div class="mg-readonly"><dt>Source Group</dt><dd>${esc(record.archive.sourceGroup)}</dd></div>
    ${(record.archive.sourceFields??[]).map(({label,value})=>`<div class="mg-readonly"><dt>${esc(label)}</dt><dd>${esc(sourceValue(value))}</dd></div>`).join('')}</dl>
    ${links.length?`<div class="mg-document-list">${links.join('')}</div>`:''}</details>`;
}

function submissionContent(record,page,snapshot,endpoint) {
  const currency=(label,value)=>typeof value==='number'&&!['OFP Pay Mode','Payment Notes','Quantity'].includes(label)?money(value):submittedValue(value);
  if(page==='client'){
    const {client}=snapshot;
    const names=submissionFields.client.filter(key=>client['Site Type']==='Commercial'||!commercialSubmissionFields.includes(key));
    return submissionGrid(submissionRows(client,names,(key,value)=>key==='Bill Amount'?currency(key,value):submittedValue(value)));
  }
  if(page==='project'){
    const names=submissionFields.project.filter(key=>!['Remote Site Visit','Remote Visit Notes'].includes(key)||supplied(snapshot.project['Remote Site Visit']));
    return submissionGrid(submissionRows(snapshot.project,names));
  }
  if(page==='grid'){
    const grid=snapshot.grid??{};
    const rows=submissionFields.grid.map(label=>{
      if(label==='NMI'&&!supplied(grid.NMI))return '<div class="mg-readonly"><dt>NMI</dt><dd>Not given</dd></div>';
      return submissionRows(grid,[label]);
    });
    return submissionGrid(rows.join(''));
  }
  if(page==='documents'){
    const list=snapshot.documents.map(file=>{
      const accessible=record.documents.some(document=>document.id===file.id);
      const url=accessible?`${endpoint}/documents/${encodeURIComponent(file.id)}`:safeDocumentUrl(file.url);
      return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(file.label)}</strong><small>${esc(file.name)} · View file ↗</small></a>`:
        `<div class="mg-readonly"><strong>${esc(file.label)}</strong><small>${esc(file.name)} · File link unavailable</small></div>`;
    });
    return `${list.length?`<div class="mg-document-list">${list.join('')}</div>`:''}
      ${submissionGrid(submissionRows({'Site Instructions / Rep Advice':snapshot.siteInstructions}))}`;
  }
  if(page==='products'){
    const groups=['panels','inverter','racking','battery'];
    const rank=product=>{
      const index=groups.findIndex(group=>product.group.toLowerCase().startsWith(group));
      return index<0?groups.length:index;
    };
    const cards=[...snapshot.products].sort((a,b)=>rank(a)-rank(b)).map(({group,fields})=>{
      const rows=submissionRows(fields);
      return rows?`<section class="mg-product"><h3>${esc(group)}</h3>${submissionGrid(rows)}</section>`:'';
    }).join('');
    return cards?`<div class="mg-product-columns">${cards}</div>`:'';
  }
  if(page==='price'){
    const rows=submissionRows(snapshot.price,submissionFields.price,currency);
    const extras=snapshot.extras.map(extra=>submissionGrid(submissionRows(extra,undefined,currency))).filter(Boolean);
    const finance=snapshot.price['OFP Pay Mode']==='Finance'?submissionRows(snapshot.finance,submissionFields.finance):'';
    return `${submissionGrid(rows)}${extras.length?`<section class="mg-product"><h3>Extras</h3>${extras.join('')}</section>`:''}
      ${finance?`<section class="mg-product"><h3>Finance</h3>${submissionGrid(finance)}</section>`:''}`;
  }
  const outstanding=snapshot.outstanding.map(item=>`<li>${esc(item)}</li>`).join('');
  const management=snapshot.path==='Management Approval Submission';
  return `${management||outstanding?`<section class="mg-submission-review"><h3>${management?'Management Review':'Outstanding items'}</h3>
    ${outstanding?`<p>Outstanding items</p><ul>${outstanding}</ul>`:'<p>No outstanding items were supplied.</p>'}</section>`:''}`;
}

function recordPage(panel,r,page,completed,requestedVersion) {
  const history=(r.saleSubmissions??[]).flatMap(submission=>[
    {key:`submission-${submission.version}`,label:`Sale Submission V${submission.version}`,snapshot:submission},
    ...(r.saleSubmissionCorrections??[]).filter(entry=>entry.version===submission.version).map(entry=>
      ({key:`correction-${entry.version}-${entry.orderVersion}`,label:`Approved correction · Order V${entry.orderVersion}`,snapshot:entry}))
  ]);
  const current=history.find(entry=>entry.key===requestedVersion)??history.at(-1);
  const snapshot=current?.snapshot;
  const f=snapshot?{...snapshot.client,'Sale ID':snapshot.saleId,'Client ID':r.fields['Client ID']}:r.fields;
  const returnHref=completed?archiveHref:registerHref;
  const endpoint=`${r.archive?'/api/completed-projects':'/api/clients'}/${encodeURIComponent(r.id)}`;
  const ids=f['Sale ID'];
  const versionHref=(target,key)=>`${recordHref(r,completed,target)}${key?`?version=${encodeURIComponent(key)}`:''}`;
  const summary=history.map(entry=>`<li><a href="${versionHref(page,entry.key)}" ${entry===current?'aria-current="true"':''}>${esc(entry.label)}</a>
    <small>${esc([entry.snapshot.path,date(entry.snapshot.at),entry.snapshot.person].filter(Boolean).join(' · '))}</small></li>`).join('');
  const showHistory=page==='outcome'||history.length>1;
  const historyLink=`<a href="#activity-logs/${encodeURIComponent(r.id)}">View client history →</a>`;
  const recordBody=snapshot?submissionContent(r,page,snapshot,endpoint):'';
  const references={};
  if(page==='outcome'){
    const sourceId=label=>{
      const source=history.findLast(entry=>entry.snapshot.version<=snapshot.version&&entry.snapshot.client[label]);
      const fallback=history.some(entry=>entry.snapshot.client[label])?null:r.fields[label];
      return source?.snapshot.client[label]||fallback||'Not recorded';
    };
    references['Deal ID']=sourceId('Deal ID');
    references['Client ID (CID)']=snapshot?.client['Client ID']||r.fields['Client ID']||'Not recorded';
    references['Lead ID']=sourceId('Lead ID');
    const outcome=snapshot?.outcome??{};
    const salesDate=date(snapshot?.salesDate||r.fields['Sales Date'],'Not recorded');
    if(snapshot){
      // Keep both dates in the right column even when a submitted value is missing.
      const layout=['Rep Name','Outcome','Sales Date','Status','Signed Contract Status','Status Update Date','Sale Submission Path'];
      for(const label of new Set([...layout,...submissionFields.outcome])){
        const value=label==='Sales Date'?salesDate:outcome[label];
        references[label]=supplied(value)?value:'Not recorded';
      }
    }else references['Sales Date']=salesDate;
  }
  document.querySelector('#page-description').textContent='Read-only record of what came across from Sale Submission.';
  panel.innerHTML=`<div class="grid-detail-back"><a href="${returnHref}" class="sales-button">← Back to Order Register</a></div>
    <div class="grid-detail-hero"><div><span>${esc(ids)}</span><h2>${esc(f['Preferred Name']||'Sales Order')}</h2>
    <p>${esc([f.Location,f.Suburb].filter(supplied).join(' · '))}</p></div>${snapshot?contacts({...r,fields:f}):''}</div>
    <div class="mg-submission-layout"><nav class="mg-record-nav mg-submission-nav" aria-label="Management record pages">
      ${pages.map((name,index)=>`<a href="${versionHref(slugs[index],current?.key)}" ${slugs[index]===page?'aria-current="page"':''}><span>${String(index+1).padStart(2,'0')}</span>${name}</a>`).join('')}
    </nav>
    <section class="mg-record-section mg-submission-content" aria-labelledby="mg-submission-title">
      <header class="mg-submission-heading"><h2 id="mg-submission-title">${pages[slugs.indexOf(page)]}</h2>
        <p class="mg-submission-version">${current?esc(current.label):'No sale submission recorded.'}</p>
      </header>
      <div class="mg-submission-body" data-page="${page}">
      ${submissionGrid(submissionRows(references))}
      <div id="mg-page-body">${recordBody||(snapshot&&page!=='outcome'?'<p>No information supplied for this section.</p>':'')}</div>
      ${showHistory?`<details class="mg-original mg-submission-history" ${page==='outcome'?'open':''}><summary>Submission History</summary>
        ${summary?`<ul>${summary}</ul>`:'<p>No sale submission recorded.</p>'}
        ${historyLink}</details>`:''}
      ${r.archive&&['outcome','documents'].includes(page)?originalProject(r,endpoint):''}
      </div>
    </section></div>`;
  if(snapshot)bindContacts(panel,[{...r,fields:f}]);
}
