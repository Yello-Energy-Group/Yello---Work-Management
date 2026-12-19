import {renderSidebar,toggleSidebar} from './sidebar.js';
import {menus,labels,routeHash,parseHash,recordApiPath,orderPages,opaqueSaleId,jobpackLabels,matchRecordedSalesVersions,archiveHash,archiveItemId,archiveRoutes} from './db-routes.js';
import {salesYear,salesDay,salesPeriod,salesDashboardTotals,signedSaleMeasures,salesSystemTypes} from './sales-management-policy.js';
import {crmYear,formatCrmDate} from './crm-standards.js';
import {recordedJobProgress,recordedScheduling} from './db-job-progress.js';

const panel=document.querySelector('#module-panel'),nav=document.querySelector('#workspace-navigation'),title=document.querySelector('#page-title');
let epoch=0,controller,deadline=0,expiry,timedRefresh,generation,finance=false;
let cancelSessionCheck;
const protectedNative=Boolean(document.querySelector('meta[name="wm-protected-native"]'));
const menuToggle=document.querySelector('#menu-toggle');
function openMenu(open) {
  document.querySelector('.sidebar').classList.toggle('menu-open',open);
  menuToggle.setAttribute('aria-expanded',String(open));
}
menuToggle.addEventListener('click',()=>openMenu(menuToggle.getAttribute('aria-expanded')!=='true'));
nav.addEventListener('click',event=>{if(!toggleSidebar(event)&&event.target.closest('a'))openMenu(false);});
const suspended=()=>document.visibilityState==='hidden';
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
const link=(text,href)=>{const el=node('a',text,'sales-button');el.href=href;return el;};
const button=(text,fn)=>{const el=node('button',text,'sales-button');el.type='button';el.onclick=fn;return el;};
const money=cents=>Number.isSafeInteger(cents)?new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(cents/100):'Unavailable';
const show=v=>v===null||v===undefined||v===''?'Unavailable':String(v);
function clear(message='Checking access…') {
  ++epoch;controller?.abort();controller=null;deadline=0;clearTimeout(expiry);clearTimeout(timedRefresh);
  cancelSessionCheck?.();cancelSessionCheck=undefined;
  nav.replaceChildren();title.textContent='Work Management';panel.replaceChildren(node('p',message));
}
function blocked(message) {
  salesFilter=undefined;drilldown=undefined;
  clear(message);panel.append(link('Sign in','/auth/login'),button('Check access',mount));
}
function showAuthRecovery() {
  if(!protectedNative||window.wmAuthTransition()!=='expired')return false;
  clear('Sign-in or sign-out could not be confirmed.');
  panel.append(link('Retry sign-out','/auth/logout/retry'));
  return true;
}
async function checkSession(view) {
  if(!protectedNative)return request(view,'/api/session');
  const waitMs=15_000;
  const expires=Date.now()+waitMs;
  const unavailable=()=>{if(view===epoch)blocked('Work Management access is temporarily unavailable.');};
  let timer,cancel;
  const wait=new Promise((_,reject)=>{
    cancel=()=>{clearTimeout(timer);reject(Error('View changed.'));};
    timer=setTimeout(unavailable,waitMs);
  });
  function requireTime(){
    if(Date.now()<expires)return;
    unavailable();
    throw Error('View changed.');
  }
  cancelSessionCheck=cancel;
  let session;
  try{
    session=await Promise.race([request(view,'/api/session',undefined,expires),wait]);
  }catch(error){
    requireTime();
    throw error;
  }finally{
    clearTimeout(timer);
    if(cancelSessionCheck===cancel)cancelSessionCheck=undefined;
  }
  requireTime();
  return session;
}
function valid(view) {
  if(view!==epoch||suspended()||window.wmChanging()||generation!==window.wmGeneration())return false;
  if(Date.now()>=deadline){blocked('Session expired. Sign in again.');return false;}
  return true;
}
async function request(view,path,options,authorizationExpires) {
  const start=Date.now(),response=await fetch(path,{...options,cache:'no-store',signal:controller.signal});
  const data=await response.json();
  if(view!==epoch||suspended()||(authorizationExpires!==undefined&&Date.now()>=authorizationExpires))
    throw Error('View changed.');
  const financeGrant=response.headers.get('X-WM-Finance')==='1';
  if(!response.ok){const err=Error(data.error || 'Request unavailable.');err.status=response.status;err.noteRejected=response.headers.get('X-WM-Note-Rejected')==='1';throw err;}
  const remaining=response.headers.get('X-WM-Display-Ms');
  if(remaining===null||!/^\d+$/.test(remaining))throw Error('Session deadline unavailable.');
  deadline=Math.min(deadline,start+Number(remaining));
  if(!valid(view))throw Error('Session expired.');
  finance=financeGrant;
  clearTimeout(expiry);expiry=setTimeout(()=>{if(view===epoch)blocked('Session expired. Sign in again.');},Math.max(0,deadline-Date.now()));
  return data;
}
function table(columns,entries) {
  const wrap=node('div',null,'sales-table-scroll'),t=node('table',null,'sales-table'),head=t.createTHead().insertRow();
  for(const [label] of columns)head.append(node('th',label));
  const body=t.createTBody();
  for(const record of entries){
    const row=body.insertRow();
    for(const [,getter] of columns){const cell=row.insertCell(),v=getter(record);cell.append(v instanceof Node?v:document.createTextNode(show(v)));}
    const anchor=row.querySelector('a');
    if(anchor){row.onclick=e=>{if(!e.target.closest('a,button,input,select'))anchor.click();};row.onkeydown=e=>{if(e.target===row&&e.key==='Enter')anchor.click();};row.tabIndex=0;}
  }
  wrap.append(t);if(!entries.length)wrap.append(node('p','No matching records.'));return wrap;
}
function details(entries) {
  const list=node('dl');for(const [label,value] of entries)list.append(node('dt',label),node('dd',show(value)));return list;
}
function select(label,values) {
  const el=node('select');el.setAttribute('aria-label',label);
  for(const value of values){const o=node('option',value);o.value=value;el.append(o);}return el;
}
function recordedSalesDate(value) {
  if(typeof value!=='string'||!salesYear({fields:{'Sales Date':value.slice(0,10)}}))return null;
  return salesDay({fields:{'Sales Date':value}})?value:null;
}
// Only protected signed snapshots use unit wattage. Preserve the signed
// record for drill-downs and the older system-total fields for legacy rows.
function policyProduct({group,quantity,capacity}) {
  if(group==='Solar panel'){
    const watts=typeof capacity==='string'&&capacity.trim().match(/^(\d+)\s*W$/i);
    const valid=Number.isSafeInteger(quantity)&&quantity>0;
    const total=watts&&valid?Number(watts[1])*quantity:null;
    const size=Number.isSafeInteger(total)?total/1000+' kW':
      quantity===1&&typeof capacity==='string'&&/^\d+(?:\.\d{1,3})?\s*kW$/i.test(capacity.trim())?capacity:null;
    return {group:'Panels',fields:{'System Size':size}};
  }
  if(group==='Battery storage'){
    // A multi-unit label alone cannot distinguish per-unit from total storage.
    const size=quantity===1&&typeof capacity==='string'&&/^\d+(?:\.\d{1,3})?\s*kWh$/i.test(capacity.trim())&&
      Number.isSafeInteger(Math.round(parseFloat(capacity)*1000))?capacity:null;
    return {group:'Battery',fields:{'Battery Size':size}};
  }
  return {group,fields:{'System Size':capacity,'Battery Size':capacity}};
}
function policyRecord(record) {
  const s=record.signed;
  return {record,fields:{'Sales Date':recordedSalesDate(s.saleDate),'Sale Submission Path':s.kind,'System Type':s.systemType,'Site Type':s.site},
    contracts:[{systemType:s.systemType,client:{'Site Type':s.site},products:s.products?.map(policyProduct),nativeCapacity:true,
      extras:s.extras?.map(name=>({name,quantity:1})),price:{'OFP Pay Mode':s.paymentMethod,'Total Price':s.priceCents==null?null:s.priceCents/100,
      'OFP Balance':s.ofpCents==null?null:s.ofpCents/100,'STC Value':s.stcCents==null?null:s.stcCents/100}}]};
}
function timeline(rows,section='sales-management',showInvoiceLinks=true) {
  const list=node('div');
  for(const e of rows){const entry=node('article',null,'job-entry');
    if(e.client && e.sale)entry.append(node('strong',e.client+' | '+e.sale));
    entry.append(node('small',show(e.person)+' · '+formatCrmDate(e.at)+' · V'+e.orderVersion),node('p',e.text),link('Open source',routeHash(section,{id:e.root,sourceVersion:e.sourceVersion,orderVersion:e.orderVersion})));
    if(showInvoiceLinks&&e.kind==='payment'&&e.paymentSaleId)entry.append(link('Open invoice',routeHash('payment-management',{id:opaqueSaleId(e.paymentSaleId)})));
    list.append(entry);
  }return list;
}
function payments(route,data,view,protectedReadOnly) {
  const block=node('section');
  if(route.id&&data.missing===true){
    block.append(link('Back to Payment Register','#payment-management/register'),
      node('p','No assigned invoice is available for this Sale ID.'));
    return block;
  }
  block.append(node('p','Read-only. Receipt recording, invoice packages, email and attachments are unavailable.'));
  if(route.id){const r=data.record;block.append(link('Back to Payment Register','#payment-management/register'),node('h2',r.amounts.invoiceNo),
    details([['Sale ID',r.saleId],['Client',r.name],['Booked',formatCrmDate(r.bookedDate,'Unavailable')],['Completed',formatCrmDate(r.completedDate,'Unavailable')],['Invoice due',formatCrmDate(r.amounts.dueDate,'Unavailable')],
    ['Invoiced',money(r.totalInvoice)],['Paid',money(r.paid)],...(!protectedReadOnly?[['Outstanding',money(r.balance)]]:[])]));return block;}
  const filters=node('div'),list=node('div'),error=node('p'),paged=pager(view);
  error.setAttribute('role','alert');
  function input(label,type){
    const wrap=node('label',label),el=node('input');el.type=type;
    wrap.append(el);filters.append(wrap);return el;
  }
  const search=input('Find a payment','search'),month=input('Month','month'),from=input('From','date'),to=input('To','date');
  const dates=r=>[r.bookedDate,r.completedDate,r.amounts.dueDate].filter(Boolean);
  const year=select('Payment year',['All years',...new Set(data.records.flatMap(dates).map(d=>d.slice(0,4)).sort().reverse())]);
  const columns=[['Client Name',r=>link(r.name,routeHash('payment-management',r))],['Sale ID',r=>r.saleId],
    ['Invoice',r=>r.amounts.invoiceNo],['Due',r=>formatCrmDate(r.amounts.dueDate,'Unavailable')],['Invoiced',r=>money(r.totalInvoice)],['Paid',r=>money(r.paid)]];
  if(!protectedReadOnly)columns.push(['Outstanding',r=>money(r.balance)]);
  function draw(){
    if(!valid(view))return;
    const invalid=from.value && to.value && from.value>to.value;
    error.textContent=invalid?'To must be on or after From.':'';
    const words=search.value.trim().toLowerCase().split(/\s+/);
    const dateSelected=year.value!=='All years'||month.value||from.value||to.value;
    const records=data.records.filter(r=>!invalid && words.every(w=>[r.name,r.saleId,r.amounts.invoiceNo].some(v=>String(v??'').toLowerCase().includes(w))) &&
      (!dateSelected || dates(r).some(d=>(year.value==='All years'||d.startsWith(year.value)) && (!month.value||d.startsWith(month.value)) &&
        (!from.value||d>=from.value)&&(!to.value||d<=to.value))));
    list.replaceChildren(paged(columns,records));
  }
  const controls=[search,month,from,to,year];
  for(const el of controls)el.addEventListener('input',draw);
  filters.append(year,button('Clear filters',()=>{for(const el of controls)el.value=el===year?'All years':'';draw();}));
  block.append(filters,node('p','Dates match booking, completion or invoice due date. Payment type and payment status classifications are unavailable.'),error,list);
  draw();return block;
}
async function appendHistory(block,record,view){
  const status=node('p','Checking historical records…');
  status.setAttribute('role','status');
  block.append(status);
  const read=()=>request(view,'/api/reconciled-history/'+record.id+'/1/1',{headers:{'X-WM-History':'1'}});
  try{
    let h;
    try{h=await read();}
    catch(error){
      if(!valid(view)||![502,503,504].includes(error.status)&&!(error instanceof TypeError))throw error;
      status.textContent='Rechecking historical records…';
      await new Promise(resolve=>setTimeout(resolve,600));
      if(!valid(view))return;
      h=await read();
    }
    if(!valid(view))return;
    const day=value=>formatCrmDate(value,'Not recorded');
    block.append(node('h3','Historical scheduling and crew'),
      node('p','Monday Jobpack and Client Projectline records. These entries do not confirm a visit, attendance or completion.'),
      details([['Booked date',day(h.booking)],['Electrician label',h.electrician],
        ['Battery install date',day(h.battery)],['Panel install date',day(h.panel)],['Projectline install date',day(h.installation)]]),
      node('h3','Historical payment record'),
      node('p','Monday records only. Delivery, receipt and settlement remain unverified.'),
      details([['Invoice number',h.invoice],['Recorded sent',day(h.sent.slice(0,10))+' '+h.sent.slice(11)+' (timezone unknown)'],
        ['Recorded paid',money(h.paidCents)],['Payment Done date',day(h.done)]]));
    if(h.evidence){
      const e=h.evidence;
      const timestamp=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',day:'numeric',month:'short',
        year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
      const at=value=>timestamp.format(new Date(value));
      block.append(node('h3','Jobpack and payment updates'),
        node('p','Update times are Sydney time. The arrival window is as written in the booking email.'),
        details([['Booking email logged',at(e.bookingEmailAt)],
          ['Planned arrival',day(e.visitDay)+' · '+e.arrivalFrom+'–'+e.arrivalTo],
          ['Staff recorded booking confirmation with client',at(e.bookingNoteAt)],
          ['Installation completion email logged',at(e.completionEmailAt)],
          ['Invoice reported sent',at(e.invoiceNoteAt)],
          ['Revised invoice reported sent',at(e.revisionNoteAt)],
          ['Payment follow-up noted',at(e.followupNoteAt)],
          ['Payment update with unverified attachment',at(e.attachmentNoteAt)]]),
        node('p','The revised invoice needs reconciliation. No delivery or settlement has been verified.'));
    }
    status.remove();
  }catch(error){
    if(!valid(view))return;
    if(error.status===401){blocked('Session expired. Sign in again.');return;}
    status.textContent=error.status===403||error.status===404?'Historical records unavailable for this review.':
      'Historical records could not load. Use Refresh to check again.';
  }
}
function signedPaymentOrders(route,{record,records},view,protectedReadOnly) {
  const block=node('section');
  const submission=r=>r.submission??'Unavailable';
  block.append(node('p','Signed amounts come from the order. Verified receipts, outstanding balances and settlement are unavailable here.'));
  if(route.id){
    block.append(link('Back to signed orders',routeHash('payment-management',null,'signed-orders')),
      node('h2',record.clientName),details([['Sale ID',record.saleId],['Submission',submission(record)],['Signed payment method',record.paymentMethod],
        ['Finance provider','Unavailable'],['Signed OFP Balance',money(record.ofpCents)],
        ['Source version',record.sourceVersion],['Order version',record.orderVersion]]));
    if(protectedReadOnly&&record.id===route.id&&record.sourceVersion===1&&record.orderVersion===1&&
      record.submission==='Management Approval Submission'&&record.saleId.startsWith('HIST-TEST-'))appendHistory(block,record,view);
    if(protectedReadOnly&&finance){
      block.append(link('Check assigned invoice for this sale',
        routeHash('payment-management',{id:opaqueSaleId(record.saleId)})),
        node('p','The invoice lookup uses the Sale ID across order versions.'));
    }
    return block;
  }
  const search=node('input'),rows=node('div'),count=node('p'),paged=pager(view);
  search.type='search';search.setAttribute('aria-label','Search client or Sale ID');
  count.setAttribute('role','status');
  const columns=[
    ['Client Name',r=>link(r.clientName,routeHash('payment-management',r,'signed-orders'))],
    ['Submission',submission],['Sale ID',r=>r.saleId],['Signed payment method',r=>r.paymentMethod],
    ['Signed OFP Balance',r=>money(r.ofpCents)],['Order version',r=>r.orderVersion],
  ];
  function draw(){
    if(!valid(view))return;
    const query=search.value.trim().toLowerCase();
    const filtered=records.filter(r=>[r.clientName,r.saleId].some(value=>value.toLowerCase().includes(query)));
    count.textContent=filtered.length+' of '+records.length+' signed orders';
    rows.replaceChildren(paged(columns,filtered));
  }
  search.addEventListener('input',draw);
  block.append(search,count,rows);
  draw();return block;
}
function pager(view) {
  let page=0;
  return (columns,records)=>{
    const pages=Math.max(1,Math.ceil(records.length/20));
    page=Math.min(page,pages-1);
    const wrap=node('div');
    function draw(){
      if(!valid(view))return;
      const prev=button('Previous',()=>{if(valid(view)&&page>0){page--;draw();}});
      const next=button('Next',()=>{if(valid(view)&&page<pages-1){page++;draw();}});
      prev.disabled=page===0;next.disabled=page===pages-1;
      wrap.replaceChildren(table(columns,records.slice(page*20,page*20+20)),prev,node('span',' Page '+(page+1)+' of '+pages+' '),next);
    }
    draw();return wrap;
  };
}
const completedFields=[
  ['Year','year'],['Sales Date','saleDate',true],['Historical Rep','historicalRep'],['System Size','systemSize'],
  ['Retailer','retailer'],['Site Type','siteType'],
];
const completedDetailFields=[
  ['Connection Type','connectionType'],['Roof Type','roofType'],['Height','height'],['Phase Type','phaseType'],['Grid Provider','gridProvider'],
];
const gridFields=[
  ['Grid Status','status'],['Approval Number','approvalNumber'],['NMI','nmi'],['Grid Provider','provider'],
  ['Grid Applied Date','appliedDate',true],['Grid Approval Date','approvalDate',true],
];
function archiveClient(r){
  const name=r.clientName?.trim();
  if(name)return name;
  const item='Item '+r.itemId;
  let description;
  if(r.boardId===archiveRoutes.completedSales.boardId){
    description=formatCrmDate(r.saleDate,'') || (Number.isSafeInteger(r.year)?'Archive year '+r.year:'')
      || r.retailer?.trim() || (r.historicalRep?.trim()?'Rep '+r.historicalRep.trim():'');
  }else{
    description=r.approvalNumber?.trim()?'Approval '+r.approvalNumber.trim():
      r.provider?.trim()||formatCrmDate(r.appliedDate,'')||r.status?.trim();
  }
  return description?item+' · '+description:item;
}
const archiveText=value=>String(value??'').normalize('NFKC').trim().toLowerCase();
const archiveField=(r,key,date)=>date?formatCrmDate(r[key]):r[key];
function archiveRecord(r,boardId){
  return r?.boardId===boardId&&typeof r.itemId==='string'&&archiveItemId.test(r.itemId);
}
const archiveSourceYear=r=>Number.isSafeInteger(r.year)?String(r.year):'unrecorded';
const archiveChoices=(records,key)=>[...new Set(records.map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'en-AU'));
const archiveMonthName=new Intl.DateTimeFormat('en-AU',{timeZone:'UTC',month:'long'});
const archiveMonths=Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),archiveMonthName.format(new Date(Date.UTC(2026,i,1)))]);
const archiveOptions=values=>values.map(value=>[value,value]);
function archiveSearch(name,label,accessibleName=label){
  const field=node('label',label+' '),input=node('input');
  input.type='search';input.name=name;input.setAttribute('aria-label',accessibleName);
  field.append(input);return field;
}
function archiveSelect(name,label,options){
  const field=node('label',label+' '),input=node('select');input.name=name;
  for(const [value,text] of [['','All'],...options]){
    const option=node('option',text);option.value=value;input.append(option);
  }
  field.append(input);return field;
}
function archiveChoicesMenu(name,label,allLabel,options){
  const field=node('div',null,'mg-filter-field'),menu=node('details'),summary=node('summary');
  summary.setAttribute('aria-label',label);
  const selection=node('span'),group=node('fieldset'),choices=node('div',null,'mg-filter-options');
  group.append(node('legend',label,'mg-visually-hidden'),choices);summary.append(selection);
  const checks=[['',allLabel],...options].map(([value,text])=>{
    const input=node('input'),choice=node('label');input.type='checkbox';input.name=name;input.value=value;
    input.defaultChecked=value==='';choice.append(input,node('span',text));choices.append(choice);
    return {input,text};
  });
  const all=checks[0].input;
  const update=()=>{
    const selected=checks.slice(1).filter(({input})=>input.checked);
    selection.textContent=selected.length===1?selected[0].text:selected.length?selected.length+' selected':allLabel;
  };
  menu.addEventListener('change',event=>{
    if(event.target===all&&all.checked)for(const {input} of checks.slice(1))input.checked=false;
    all.checked=!checks.slice(1).some(({input})=>input.checked);
    update();
  });
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&menu.open){menu.open=false;summary.focus();}
  });
  menu.append(summary,group);field.append(node('span',label),menu);update();
  return {field,close(){menu.open=false;update();}};
}
function filterCompletedArchive(records,filters){
  const selected=key=>{const values=filters.getAll(key);return values.includes('')?[]:values;};
  const years=selected('year'),months=selected('month'),reps=new Set(selected('rep').map(archiveText));
  const name=archiveText(filters.get('client'));
  return records.filter(r=>(!years.length||years.includes(archiveSourceYear(r)))
    && (!months.length||months.includes(r.saleDate?.slice(5,7)))
    && (!reps.size||reps.has(archiveText(r.historicalRep)))&&archiveText(archiveClient(r)).includes(name));
}
function filterGridArchive(records,filters){
  const client=archiveText(filters.get('client')),nmi=archiveText(filters.get('nmi'));
  const status=filters.get('status'),provider=filters.get('provider'),year=filters.get('year'),month=filters.get('month');
  return records.filter(r=>archiveText(archiveClient(r)).includes(client)&&archiveText(r.nmi).includes(nmi)
    && (!status||r.status===status)&&(!provider||r.provider===provider)
    && (!year||r.appliedDate?.slice(0,4)===year)&&(!month||r.appliedDate?.slice(5,7)===month));
}
function archiveRegister(route,records,fields,view){
  if(!records.length)return node('p','No archive records available.');
  const completed=route.archive==='completedSales';
  const anonymous=!records.some(r=>r.clientName?.trim());
  const searchLabel=anonymous?'Item ID or label':'Client Name';
  const block=node('section'),rows=node('div'),count=node('p'),form=node('form',null,'mg-register-tools mg-sales-filters');
  const submit=node('button','Submit','sales-button primary');submit.type='submit';
  const actions=node('div',null,'mg-filter-actions'),menus=[];
  actions.append(submit,button('Clear',()=>{form.reset();apply(records);}));form.append(actions);
  form.setAttribute('aria-label',completed?'Completed Sales filters':'Grid History filters');
  if(completed){
    const observedYears=new Set(records.map(archiveSourceYear));
    const unrecorded=observedYears.delete('unrecorded');
    const current=crmYear(),recordedYears=[...observedYears].map(Number);
    const years=archiveOptions([
      ...recordedYears.filter(year=>year<=current).sort((a,b)=>b-a),
      ...recordedYears.filter(year=>year>current).sort((a,b)=>a-b),
    ].map(String));
    if(unrecorded)years.push(['unrecorded','Year Not Recorded']);
    menus.push(archiveChoicesMenu('year',anonymous?'Archive year':'Sales year','All Years',years),
      archiveChoicesMenu('month','Sales Date month','All Months',archiveMonths),
      archiveChoicesMenu('rep','Historical Rep','All Reps',archiveOptions(archiveChoices(records,'historicalRep'))));
    form.append(...menus.map(menu=>menu.field),archiveSearch('client',searchLabel,anonymous?searchLabel:'Search completed sales'));
  }else{
    const years=[...new Set(records.map(r=>r.appliedDate?.slice(0,4)).filter(Boolean))].sort().reverse();
    form.append(archiveSelect('status','Grid Status',archiveOptions(archiveChoices(records,'status'))),
      archiveSelect('year','Year',archiveOptions(years)),archiveSelect('month','Month',archiveMonths),
      archiveSearch('client',searchLabel),archiveSelect('provider','Grid Provider',archiveOptions(archiveChoices(records,'provider'))));
    if(records.some(r=>Object.hasOwn(r,'nmi')))form.append(archiveSearch('nmi','NMI'));
  }
  count.setAttribute('role','status');
  const referenceCount=node('strong'),dateCount=node('strong'),totals=node('div');
  if(!completed){
    totals.setAttribute('role','group');totals.setAttribute('aria-label','Recorded fields in matching archive rows');
    for(const [label,value] of [['Approval reference recorded',referenceCount],['Approval date recorded',dateCount]]){
      const item=node('p');item.append(node('span',label),document.createTextNode(' '),value);totals.append(item);
    }
  }
  const columns=[[anonymous?'Archive item':'Client Name',r=>link(archiveClient(r),archiveHash(route.archive,r.itemId))],
    ...fields.filter(([,key])=>!anonymous||records.some(r=>Object.hasOwn(r,key)))
      .map(([label,key,date])=>[label,r=>archiveField(r,key,date)])];
  function apply(matching){
    if(!valid(view))return;
    for(const menu of menus)menu.close();
    count.textContent=matching.length+' of '+records.length+' archive records';
    if(!completed){
      referenceCount.textContent=matching.filter(r=>r.approvalNumber).length;
      dateCount.textContent=matching.filter(r=>r.approvalDate).length;
    }
    rows.replaceChildren(pager(view)(columns,matching));
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();if(!valid(view))return;
    const filters=new FormData(form);
    apply(completed?filterCompletedArchive(records,filters):filterGridArchive(records,filters));
  });
  if(anonymous)block.append(node('p','Client names are unavailable in this view. Use the source item ID to identify a record.'));
  block.append(form,count,...(completed?[]:[totals]),rows);apply(records);return block;
}
function archiveDocuments(route,view,count,proposal=false){
  const group=node('section'),controls=node('div'),viewer=node('div');
  let current=0;
  viewer.setAttribute('aria-live','polite');
  const close=()=>{
    current++;
    viewer.replaceChildren();
    if(proposal&&valid(view))viewer.append(button('View signed proposal',()=>open(1,1)));
  };
  async function open(slot,page,download=false){
    if(!valid(view))return;
    const step=++current;
    viewer.replaceChildren(node('p','Checking access and preparing page…'),button('Close',close));
    try{
      const result=await request(view,proposal?'/api/proposal-page/'+route.id+'/1/1/'+page:'/api/archive-page/'+route.archive+'/'+route.id+'/'+slot+'/'+page,
        {headers:{'X-WM-Page':'1'}});
      if(step!==current||!valid(view))return;
      if(result.slot!==slot||result.page!==page||!Number.isSafeInteger(result.pages)||result.pages<page||
        result.pages>500||typeof result.image!=='string'||!result.image.startsWith('/9j/'))throw Error();
      const src='data:image/jpeg;base64,'+result.image;
      const image=node('img');
      image.alt='File '+slot+', page '+page;
      image.src=src;
      const tools=node('div');
      tools.append(node('p','File '+slot+' of '+count+' · Page '+page+' of '+result.pages));
      if(page>1)tools.append(button('Previous page',()=>open(slot,page-1)));
      if(page<result.pages)tools.append(button('Next page',()=>open(slot,page+1)));
      if(!proposal)tools.append(button('Download page (JPEG)',()=>open(slot,page,true)));
      tools.append(button('Close',close));
      viewer.replaceChildren(tools,image);
      if(download&&!proposal){
        const bytes=Uint8Array.from(atob(result.image),c=>c.charCodeAt(0));
        const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
        const a=link('Download page',url);
        a.download='archive-file-'+slot+'-page-'+page+'.jpg';
        try{a.click();tools.append(node('p','Download requested. Check your browser for completion.'));}
        finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
      }
    }catch(error){
      const message=['File lookup unavailable.','File verification unavailable.','Private storage unavailable.',
        'Stored file unavailable.','Storage authorization unavailable.',
        'Storage permission unavailable.','Storage bucket unavailable.','Storage identity unavailable.',
        'Storage query unavailable.','Private object unavailable.',
        'Integrity check unavailable.','Page rendering unavailable.'].includes(error.message)?error.message:
        error.status===403?'Document access denied.':error.status===503?'Document service unavailable.':'Page unavailable. Check access or try again.';
      if(step===current&&valid(view))viewer.replaceChildren(node('p',message),button('Close',close));
    }
  }
  if(proposal){group.className='archive-documents';group.append(viewer);open(1,1);return group;}
  for(let slot=1;slot<=count;slot++)controls.append(button('View file '+slot,()=>open(slot,1)));
  group.append(node('p','Private copies. Download one rendered page at a time.'),controls,viewer);
  group.className='archive-documents';
  return group;
}
async function archivedRecords(route,view){
  const completed=route.archive==='completedSales';
  const back=()=>link(completed?'Back to Completed Sales':'Back to Grid History',archiveHash(route.archive));
  try{
    const {record,records,count,attachments}=await request(view,recordApiPath(route));
    const {boardId}=archiveRoutes[route.archive],fields=completed?completedFields:gridFields;
    if(route.id){
      if(!archiveRecord(record,boardId)||record.itemId!==route.id)throw Error('Archive record unavailable.');
      const block=node('section'),detailFields=completed?[...fields,...completedDetailFields]:fields;
      block.append(back(),node('h2',archiveClient(record)));
      if(!record.clientName?.trim())block.append(node('p','Client name unavailable in this view.'));
      block.append(details([
        ['Source Item ID',record.itemId],...detailFields.filter(([,key])=>Object.hasOwn(record,key))
          .map(([label,key,date])=>[label,archiveField(record,key,date)]),
        ...(attachments ? [['Historical attachments',attachments.total===0?'No file references recorded':
          attachments.sampled+' of '+attachments.total+' files imported.']] : []),
      ]));
      if(attachments?.sampled>0)block.append(archiveDocuments(route,view,attachments.sampled));
      return block;
    }
    if(!Array.isArray(records)||records.length!==count||records.some(r=>!archiveRecord(r,boardId))
      ||new Set(records.map(r=>r.itemId)).size!==records.length)throw Error('Archive records unavailable.');
    return archiveRegister(route,records,fields,view);
  }catch(error){
    if(error.status===401||!valid(view))throw error;
    const message=error.status===403?'Archive access is denied.':error.status===404?'Archive record unavailable.':'Archive records are temporarily unavailable.';
    const block=node('section');
    if(route.id)block.append(back());
    block.append(node('p',message));
    return block;
  }
}
function register(route,records,view) {
  const intake=route.area==='admin'&&protectedNative;
  const paged=pager(view);
  const block=node('section'),rows=node('div'),search=node('input');search.type='search';search.setAttribute('aria-label','Search records');
  const years=[...new Set(records.map(r=>salesYear(policyRecord(r))||'Year Not Recorded'))].sort().reverse();
  const repLabel=r=>intake?r.signed.signingRep||'Not recorded':r.assignedRep||'Unassigned';
  const year=select('Sales year',['All Years',...years]),rep=select(intake?'Signing rep':'Assigned Rep',['All Reps',...new Set(records.map(repLabel))]);
  const isJobRegister=route.area==='job-workspace'||route.area==='job-management';
  const statuses=isJobRegister?[...new Set(records.map(r=>r.jobStatus).filter(Boolean))].sort():null;
  const status=statuses?select('Job status',['All statuses',...statuses]):null;
  if(status)status.options[0].value='';
  const count=isJobRegister?node('p'):null;
  function draw(){
    if(!valid(view))return;
    const filtered=records.filter(r=>(year.value==='All Years'||year.value===(salesYear(policyRecord(r))||'Year Not Recorded')) &&
      (rep.value==='All Reps'||rep.value===repLabel(r))&&(!status?.value||r.jobStatus===status.value)&&
      [r.signed.clientName,r.saleId,r.clientId,route.area==='admin'?r.signed.location:''].join(' ').toLowerCase().includes(search.value.toLowerCase()));
    const cols=[[intake?'Client Name':'Client',r=>link(r.signed.clientName,routeHash(route.section,r))],['Sale ID',r=>r.saleId],['Client ID',r=>r.clientId],
      [intake?'Signing rep':'Assigned Rep',repLabel],['Sales Date',r=>formatCrmDate(r.signed.saleDate)],['Submission',r=>r.signed.kind],['Order Version',r=>r.orderVersion]];
    if(intake){
      cols.splice(1,0,['Status',r=>r.jobStatus]);
      cols.push(['Location',r=>r.signed.location],['Outstanding sales items',r=>r.signed.outstandingCount]);
    }else if(route.area==='admin')cols.push(['Location',r=>r.signed.location],['Release status',r=>r.releaseCurrent?'Released':'Release unverified'],['Crossover checks',()=>'Unavailable']);
    if(route.area==='rep-clients')cols.push(['Latest shared note',r=>r.events.find(e=>e.kind==='shared-note')?.text || '—']);
    if(isJobRegister){
      cols.push(['Job status',r=>r.jobStatus]);
      count.textContent=filtered.length+(filtered.length===1?' matching job':' matching jobs')+' out of '+records.length;
    }
    if(intake&&!filtered.length){
      rows.replaceChildren(node('p',records.length?'No orders match these filters.':'No new approved orders are awaiting crossover review.'));
      return;
    }
    rows.replaceChildren(paged(cols.map(([label,fn])=>[label,typeof fn==='function'?fn:()=>fn]),filtered));
  }
  if(intake)block.append(node('p','New approved sales · Read-only review. Open a client to check the signed order and outstanding sales items. Scheduling remains locked.'));
  const controls=status?[year,rep,status,search]:[year,rep,search];
  for(const el of controls)el.addEventListener('input',draw);
  block.append(...controls);
  if(count)block.append(count);
  block.append(rows);draw();return block;
}
function jobpackRegister(route,records,view) {
  const paged=pager(view),block=node('section'),rows=node('div'),count=node('p');
  const search=node('input');search.type='search';search.setAttribute('aria-label','Search client or Sale ID');
  count.setAttribute('role','status');
  const columns=[
    ['Client Name',r=>link(r.clientName,routeHash('job-management',r))],
    ['OFP Value',r=>r.ofpCents==null?'—':money(r.ofpCents)],
    ['System Type',r=>r.systemType?.trim()||'-'],
    ['Status',r=>r.scheduleStatus??'Release verified'],['Sale ID',r=>r.saleId],
    ['Source version',r=>r.sourceVersion],['Order version',r=>r.orderVersion],
    ['Details',r=>link('Signed Products',routeHash('install-management/'+route.page,r))],
  ];
  function draw(){
    if(!valid(view))return;
    const query=search.value.trim().toLowerCase();
    const filtered=records.filter(r=>[r.clientName,r.saleId].some(value=>value.toLowerCase().includes(query)));
    count.textContent=filtered.length+' of '+records.length+' released orders';
    rows.replaceChildren(paged(columns,filtered));
  }
  search.addEventListener('input',draw);
  block.append(node('p','All listed orders have a verified release. Scheduling does not confirm a visit. Booking dates, crew, availability and day reasons are unavailable in the database view.'),
    search,count,rows);
  draw();return block;
}
function jobpackDetails(route,record) {
  const block=node('section');
  block.append(link('Back to Jobpack','#install-management/'+route.page),node('h2',record.clientName),
    details([['Site Type',record.siteType],['System Type',record.systemType],
      ...(record.scheduleStatus?[['Scheduling',record.scheduleStatus]]:[])]),
    record.products==null?node('p','Signed products unavailable.'):
      table([['Product',p=>p.name],['Quantity',p=>p.quantity],['Capacity',p=>p.capacity]],record.products));
  return block;
}
let salesFilter;
let drilldown;
function salesScreen(route,records,view) {
  const paged=pager(view);
  const today=salesPeriod({}).period;
  if(!salesFilter || salesFilter.generation!==generation) {
    salesFilter={generation,year:today.slice(0,4),months:[today.slice(5)],reps:[],systems:[],search:'',metric:null};
  }
  const f=salesFilter,section=node('section'),form=node('form'),body=node('div');
  const selectedYear=f.year==='Year Not Recorded'?[]:[f.year];
  const years=[...new Set([today.slice(0,4),...selectedYear,...records.map(r=>salesYear(policyRecord(r))).filter(Boolean)])].sort().reverse();
  const year=select('Sales year',[...years,'Year Not Recorded']);year.value=f.year;
  const search=node('input');search.type='search';search.setAttribute('aria-label','Search records');search.value=f.search;
  function choices(label,options,selected,display=value=>value) {
    const group=node('fieldset');group.append(node('legend',label));
    for(const value of options){
      const wrap=node('label'),input=node('input');input.type='checkbox';input.value=value;input.checked=selected.includes(value);
      wrap.append(input,document.createTextNode(display(value)));group.append(wrap);
    }
    form.append(group);
    return ()=>Array.from(group.querySelectorAll('input:checked'),el=>el.value);
  }
  form.append(year,search);
  const monthName=new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'});
  const months=choices('Month',Array.from({length:12},(_,n)=>String(n+1).padStart(2,'0')),f.months,
    value=>monthName.format(new Date(Date.UTC(2000,Number(value)-1,1))));
  const monthGroup=form.querySelector('fieldset');
  monthGroup.append(button('All months',()=>{for(const input of monthGroup.querySelectorAll('input'))input.checked=false;}));
  const reps=choices('Rep name',[...new Set(records.map(r=>r.signed.signingRep).filter(Boolean))].sort(),f.reps);
  const systems=choices('System type',salesSystemTypes,f.systems);
  const submit=node('button','Submit');submit.type='submit';
  form.append(submit,button('Clear',()=>{salesFilter=undefined;drilldown=undefined;mount();}));section.append(form,body);
  form.onsubmit=e=>{
    e.preventDefault();if(!valid(view))return;
    Object.assign(f,{year:year.value,months:months(),reps:reps(),systems:systems(),search:search.value.trim(),metric:null});
    if(drilldown){drilldown=undefined;mount();}else draw();
  };
  function draw(){
    if(!valid(view))return;
    const chosen=records.map(policyRecord).filter(item=>{
      const r=item.record,day=salesDay(item);
      return (day?day.slice(0,4)===f.year:f.year==='Year Not Recorded') &&
        (!day || !f.months.length || f.months.includes(day.slice(5,7))) &&
        (!f.reps.length || f.reps.includes(r.signed.signingRep)) && (!f.systems.length || f.systems.includes(r.signed.systemType)) &&
        (!f.search || [r.signed.clientName,r.clientId,r.saleId,r.signed.location].join(' ').toLowerCase().includes(f.search.toLowerCase()));
    });
    const values=salesDashboardTotals(chosen,{}),totals=values.totals;
    const metrics=node('div'),dashboard=route.section==='sales-dashboard';
    function metric(key,label,value) {
      const b=button(label,()=>{
        if(!valid(view))return;
        f.metric=key;
        if(dashboard){
          const cohort=values.ordersByMetric.orders;
          drilldown={generation,versions:cohort.map(({record:r})=>({id:r.id,sv:r.sourceVersion,ov:r.orderVersion}))};
          location.hash='#sales-management';
        }else if(drilldown){mount();}else draw();
      });
      metrics.append(b,node('span',value));
    }
    metric('orders','Total No. of Sales',totals.orders);
    const number=(m,k,unit)=>m.missing.includes(k)?'Unavailable':m[k]/1000+' '+unit;
    for(const [key,label,value] of [
      ['totalValue','Total Value',totals.missing.includes('totalValue')?'Unavailable':money(totals.totalValue)],
      ['ofp','Total OFP Price',totals.missing.includes('ofp')?'Unavailable':money(totals.ofp)],
      ['pv','PV sold',number(totals,'pv','kW')],['battery','Battery sold',number(totals,'battery','kWh')],
      ...Object.entries(values.payments).map(([k,v])=>[k,k+' orders',v.orders+' / '+(v.missing.includes('value')?'Unavailable':money(v.value))]),
      ...Object.entries({batteryOnly:'Battery Only',pvBattery:'PV + Battery',commercial:'Commercial',residential:'Residential',backup:'Backup Protection'}).map(([k,label])=>[k,label,totals.missing.includes(k)?'Unavailable':totals[k]])
    ])metric(key,label,value);
    metrics.append(node('p','Bank + Cash orders: '+totals.mixed));
    if(f.metric)metrics.append(button('Clear metric',()=>{f.metric=null;drilldown=undefined;mount();}));
    const visible=(f.metric?values.ordersByMetric[f.metric]:dashboard?values.ordersByMetric.orders:chosen)||[];
    const cols=[['Client',r=>link(r.record.signed.clientName,routeHash('sales-management',r.record))],
      ['Sale ID',r=>r.record.saleId],['Client ID',r=>r.record.clientId],['Sales Date',r=>formatCrmDate(r.fields['Sales Date'])],
      ['Rep Name',r=>r.record.signed.signingRep],['System Type',r=>r.record.signed.systemType],['Site Type',r=>r.record.signed.site],
      ['PV sold',r=>number(signedSaleMeasures(r),'pv','kW')],['Battery sold',r=>number(signedSaleMeasures(r),'battery','kWh')],
      ['OFP Price',r=>money(r.record.signed.ofpCents)],['Signed price',r=>money(r.record.signed.priceCents)],
      ['Submission',r=>r.record.signed.kind],['Completion',()=>'Unavailable']];
    body.replaceChildren(metrics,paged(cols,visible));
  }
  draw();return section;
}
// Only the exact active Admin assignment can open this order's saved checks.
async function assignedProjectReview(host,route,record,view){
  if(!valid(view)||route.section!=='job-crossover-check'||route.area!=='admin'||
      route.id!==record.id||record.orderVersion!==1||!Number.isSafeInteger(record.sourceVersion)||
      route.version!=='?sourceVersion='+record.sourceVersion+'&orderVersion=1')return;
  const path='/api/admin-review/'+route.id+'/'+record.sourceVersion+'/1';
  const group=node('section'),headers={'X-WM-Admin-Review':'1'};
  let state,selected=0,shown=null,gridPage=null,busy=false;
  const read=(suffix='',body)=>request(view,path+suffix,body?
    {method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}:{headers});
  function current(data){
    const final=data.finalApproval;
    if(!Number.isSafeInteger(data.revision)||data.revision<0||
      data.canApprove!==(final?.available===true)||data.approved!==(final?.approved===true)||
      data.checks.length!==6||data.files[0]?.label!=='Signed Contract')throw Error();
    if(final!=null&&(typeof final.available!=='boolean'||typeof final.approved!=='boolean'||
      (final.approved?typeof final.at!=='string'||!Number.isFinite(Date.parse(final.at)):final.at!==null)))throw Error();
    const c=data.corrections;
    if(c?.verified===true){
      if(!Array.isArray(c.history)||c.history.length!==c.sequence)throw Error();
      const pending=new Set();
      for(const [i,event] of c.history.entries()){
        if(event.sequence!==i+1||!data.checks.some(check=>check.id===event.item)||
           event.operation!==(pending.has(event.item)?'resolve':'raise')||
           typeof event.note!=='string'||!event.note.trim()||!Number.isFinite(Date.parse(event.at)))throw Error();
        if(event.operation==='raise')pending.add(event.item);else pending.delete(event.item);
      }
      if(pending.size!==c.openCount)throw Error();
    }
    return data;
  }
  function readyForApproval(){
    return state.finalApproval?.available===true&&!state.approved&&state.startedAt&&
      state.corrections?.verified===true&&state.corrections.openCount===0&&
      state.exceptions.length===0&&state.checks.every(check=>check.confirmed===true);
  }
  function accountsFor(data){
    const a=data.accounts;
    if(!data.approved||!a||!data.checks.some(c=>c.id==='price'&&c.confirmed===true)||
       typeof a.source!=='string'||!/^[a-f0-9]{64}$/.test(a.source)||typeof a.confirmed!=='boolean'||
       (a.prior!==null&&(typeof a.prior!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(a.prior)))||
       (a.at!==null&&(typeof a.at!=='string'||!Number.isFinite(Date.parse(a.at))))||
       (a.confirmed&&(!a.prior||!a.at)))return null;
    return a;
  }
  const gridSteps=['email','sms','application','approval'];
  const gridLabels=['Welcome email','Welcome SMS','Standard Grid application','Standard Grid approval'];
  function gridFor(data){
    const g=data.grid;
    if(!data.approved||!g||typeof g.source!=='string'||!/^[a-f0-9]{64}$/.test(g.source)||
       !Number.isInteger(g.stage)||g.stage<0||g.stage>4||!Array.isArray(g.history)||g.history.length!==g.stage||
       g.history.some((h,i)=>h?.operation!==gridSteps[i]||typeof h.id!=='string'||!h.id||
         typeof h.at!=='string'||!Number.isFinite(Date.parse(h.at)))||
       !Array.isArray(g.files)||g.files.some(f=>!['application','approval'].includes(f?.kind)||
         typeof f.filename!=='string'||!f.filename||typeof f.digest!=='string'||!/^[a-f0-9]{64}$/.test(f.digest))||
       new Set(g.files.map(f=>f.kind)).size!==g.files.length||
       (g.number!==null&&typeof g.number!=='string'))return null;
    return g;
  }
  function pendingRevision(item){
    return state.corrections?.verified===true&&
      state.corrections.history.findLast(e=>e.item===item)?.operation==='raise';
  }
  function unavailable(){
    state=shown=gridPage=null;
    if(route.reviewPosition)delete route.reviewPosition.draft;
    if(valid(view))group.replaceChildren(node('p','Review unavailable. Refresh to check the saved order.'));
  }
  async function save(action){
    if(!valid(view)||!state||busy)return;
    const accounts=action.operation==='accountsConfirm'||action.operation==='accountsWithdraw';
    const simulation=action.operation==='gridSimulation';
    if(simulation){
      const g=gridFor(state);
      if(!g||g.stage>=4||action.confirmed!=='yes'||action.source!==g.source||action.step!==gridSteps[g.stage]||
        (g.stage<2?action.proof!==undefined:!gridPage||gridPage.kind!==action.step||gridPage.proof!==action.proof))return;
    }else if(accounts){
      const a=accountsFor(state);
      if(!a||action.confirmed!=='yes'||a.source!==action.source||a.prior!==action.prior||
         a.confirmed!==(action.operation==='accountsWithdraw'))return;
    }else if(state.approved)return;
    if(action.operation==='approve'&&(!readyForApproval()||action.confirmed!=='yes'||
      action.sequence!==state.corrections.sequence))return;
    busy=true;
    group.replaceChildren(node('p','Saving review…'));
    try{
      const revision=state.revision;
      const next=current(await read('',{revision,...action}));
      if(!valid(view))return;
      if(simulation){
        const g=gridFor(next);
        if(!g||next.revision!==revision||g.stage!==state.grid.stage+1||g.history.at(-1)?.id!==action.id||
           state.grid.history.some((h,i)=>g.history[i].id!==h.id))throw Error();
      }else if(accounts){
        const a=accountsFor(next);
        if(!a||next.revision!==revision||a.source!==action.source||a.prior!==action.id||
           a.confirmed!==(action.operation==='accountsConfirm'))throw Error();
      }else if(action.operation==='correction'){
        const c=next.corrections,last=c?.history?.at(-1);
        if(next.revision!==revision||c?.verified!==true||c.sequence!==action.sequence+1||
           last?.item!==action.item||last.operation!==action.action||last.note!==action.note)throw Error();
      }else if(action.operation==='exception'){
        const item=next.exceptions[action.index];
        if(next.revision!==revision||item.sequence!==action.sequence+1||item.verified!==action.verify)throw Error();
      }else if(next.revision!==revision+1)throw Error();
      if(action.operation==='approve'&&(!next.approved||next.corrections?.sequence!==action.sequence))throw Error();
      state=next;shown=gridPage=null;draw();
    }catch{unavailable();}
    finally{busy=false;}
  }
  async function open(file,page){
    if(!valid(view)||!state||busy)return;
    busy=true;shown=gridPage=null;
    group.replaceChildren(node('p','Opening document…'));
    try{
      const data=await read('/file/'+file+'/'+page);
      if(!valid(view))return;
      if(data.page!==page||!Number.isInteger(data.pages)||data.pages<page||data.pages>500||
         !data.image?.startsWith('/9j/')||!data.proof)throw Error();
      const image=node('img');
      image.alt=state.files[file].label+', page '+page;
      image.src='data:image/jpeg;base64,'+data.image;
      await image.decode();
      if(!valid(view))return;
      shown={file,page,pages:data.pages,image,proof:data.proof};
      draw();
    }catch{unavailable();}
    finally{busy=false;}
  }
  async function openGridFile(kind){
    if(!valid(view)||!state||busy)return;
    const g=gridFor(state),file=g?.files.find(f=>f.kind===kind);
    if(!file||gridSteps.indexOf(kind)>g.stage)return;
    busy=true;shown=gridPage=null;
    group.replaceChildren(node('p','Opening simulated Grid evidence…'));
    try{
      const data=await read('',{operation:'gridFile',revision:state.revision,source:g.source,kind});
      if(!valid(view))return;
      if(data.page!==1||data.pages!==1||!data.image?.startsWith('/9j/')||
         typeof data.proof!=='string'||!data.proof)throw Error();
      const image=node('img');
      image.alt=file.filename+' · simulated evidence, page 1';
      image.src='data:image/jpeg;base64,'+data.image;
      await image.decode();
      if(!valid(view)||state.grid!==g)return;
      gridPage={kind,image,proof:data.proof};
      draw();
    }catch{unavailable();}
    finally{busy=false;}
  }
  function showGridSimulation(){
    const g=gridFor(state);
    if(!g)return;
    const step=gridSteps[g.stage],label=gridLabels[g.stage];
    group.append(node('h4','Welcome and Grid · QA simulation only'),
      node('p','No messages or applications are sent. This simulation does not release work or change meter status.'));
    for(const [i,h] of g.history.entries()){
      const row=node('p',gridLabels[i]+' · Simulated · '+formatCrmDate(h.at));
      if(i===3&&g.number)row.append(document.createTextNode(' · Approval number '+g.number));
      if(g.files.some(f=>f.kind===h.operation))row.append(button('View '+h.operation+' PDF',()=>openGridFile(h.operation)));
      group.append(row);
    }
    if(gridPage)group.append(button('Close Grid evidence',()=>{gridPage=null;draw();}),gridPage.image);
    if(!step)return;
    if(g.stage>=2&&gridPage?.kind!==step){
      const file=g.files.find(f=>f.kind===step);
      group.append(file?button('View '+step+' PDF · '+file.filename,()=>openGridFile(step)):
        node('p',label+' · Test evidence unavailable.'));
      return;
    }
    const controls=node('div');
    controls.append(button('Simulate '+label,()=>controls.replaceChildren(
      node('p','Record this simulation for '+label+'?'),
      button('Yes',()=>save({operation:'gridSimulation',step,source:g.source,id:crypto.randomUUID(),
        confirmed:'yes',...(g.stage>=2?{proof:gridPage?.proof}:{})})),button('Cancel',draw))));
    group.append(controls);
  }
  function clarification(check,action,note=''){
    if(!valid(view)||busy||state.approved||!state.startedAt||state.corrections?.verified!==true||check.confirmed||
       pendingRevision(check.id)!==(action==='resolve'))return;
    const sequence=state.corrections.sequence;
    const dialog=node('dialog'),label=node('label','Required Notes'),input=node('textarea');
    const draft={revision:state.revision,item:check.id,sequence,action,note};
    if(route.reviewPosition)route.reviewPosition.draft=draft;
    const raising=action==='raise';
    dialog.setAttribute('aria-label',(raising?'Revision':'Resolved')+' · '+check.label);
    dialog.append(node('h4',check.label+' · Are you sure?'),node('p',raising?
      'Record a clarification for Management. This check will stay open.':
      'Explain the resolution. The order will stay unchanged and the check will need to be confirmed again.'));
    input.required=true;input.maxLength=1500;input.rows=4;input.value=note;
    input.oninput=()=>{draft.note=input.value;input.setCustomValidity('');};
    label.append(input);
    function close(){
      if(route.reviewPosition)delete route.reviewPosition.draft;
      dialog.close();dialog.remove();
    }
    dialog.oncancel=e=>{e.preventDefault();close();};
    dialog.append(label,button('Yes',()=>{
      const text=input.value.trim();
      if(!text)input.setCustomValidity('Enter required notes.');
      if(!input.reportValidity())return;
      close();
      void save({operation:'correction',action,sequence,item:check.id,note:text,confirmed:true});
    }),button('No',close));
    group.append(dialog);dialog.showModal();input.focus();
  }
  function history(){
    const c=state.corrections;
    if(c?.verified!==true||!c.history.length)return;
    group.append(node('h4','Review Corrections · '+c.openCount+' open'));
    const list=node('ol');
    for(const event of c.history){
      const row=node('li'),entry=node('details'),check=state.checks.find(v=>v.id===event.item);
      const status=event.operation==='raise'?'Revision raised':'Resolved';
      entry.append(node('summary',check.label+' · '+status+' · '+formatCrmDate(event.at)),
        node('strong','Required Notes'),node('p',event.note));
      row.append(entry);list.append(row);
    }
    group.append(list);
  }
  function draw(){
    const check=state.checks[selected],confirmed=state.checks.filter(c=>c.confirmed).length;
    const accounts=accountsFor(state);
    // Keep only navigation coordinates for this page's next access check.
    // Never carry the image, proof or a permission across a refresh.
    if(route.reviewPosition)route.reviewPosition.current={
      revision:state.revision,check:check.id,file:shown?.file,page:shown?.page,
      label:shown&&state.files[shown.file].label,gridKind:gridPage?.kind,gridStage:state.grid?.stage
    };
    group.replaceChildren(node('h3','Project review'));
    if(state.approved){
      group.append(node('p','Project approved · '+formatCrmDate(state.finalApproval.at)+'. Scheduling remains locked.'));
      showGridSimulation();
      if(accounts&&check.id!=='price')group.append(node('p','Open Price and extras to review the Accounts confirmation.'));
    }else if(readyForApproval()){
      const label=node('label'),yes=node('input'),sequence=state.corrections.sequence;
      yes.type='checkbox';yes.name='confirmed';yes.value='yes';yes.required=true;
      label.append(yes,document.createTextNode(' Yes, I confirm the current order is ready for approval.'));
      const approve=button('Approve project',()=>{
        if(yes.checked)return save({operation:'approve',sequence,confirmed:'yes'});
      });
      approve.disabled=true;
      yes.onchange=()=>{approve.disabled=!yes.checked;};
      group.append(node('p','Scheduling remains locked.'),label,approve);
    }else group.append(node('p','Approval and scheduling remain locked.'));
    if(!state.approved&&!state.startedAt)group.append(button('Start project review',()=>save({operation:'review'})));
    group.append(node('h4','Order checklist'),node('p',confirmed+' of '+state.checks.length+' confirmed · Order V1'));
    state.checks.forEach((c,i)=>{
      const choice=button(c.label+' · '+(pendingRevision(c.id)?'Revision':c.confirmed?'Confirmed':'To check'),()=>{selected=i;draw();});
      choice.setAttribute('aria-pressed',String(i===selected));
      group.append(choice);
    });
    const facts=entries=>{
      const rows=entries.filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[k,Array.isArray(v)?v.join(' · '):
        check.id==='price'&&typeof v==='number'&&k!=='Quantity'?new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(v):v]);
      return rows.length?details(rows):node('p','No details supplied.');
    };
    group.append(node('h4',check.label));
    if(check.id==='instructions'&&!check.values.some(([,value])=>value!=null&&value!=='')){
      group.append(node('p','No instructions were saved as separate fields. Check the signed contract and attachments for site instructions and visit notes.'));
    }else group.append(facts(check.values));
    if(check.id==='client'&&check.values.some(([,value])=>value==null||value==='')){
      group.append(node('p','Some client or site fields are missing. Check the signed contract before confirming.'));
    }
    for(const section of check.sections)group.append(node('h5',section.label),facts(section.values));
    const openIssue=pendingRevision(check.id);
    if(!state.approved&&state.startedAt&&state.corrections?.verified===true&&!check.confirmed){
      const wrap=node('label'),revision=node('input');
      revision.type='checkbox';revision.checked=openIssue;revision.disabled=openIssue;
      revision.onchange=()=>{revision.checked=false;clarification(check,'raise');};
      wrap.append(revision,document.createTextNode(' Revision'));group.append(wrap);
      if(openIssue)group.append(node('p',state.corrections.history.findLast(e=>e.item===check.id).note),
        button('Resolved',()=>clarification(check,'resolve')));
    }else if(state.corrections&&state.corrections.verified!==true){
      group.append(node('p','Correction history is unverified. Revisions are unavailable.'));
    }
    if(check.confirmed){
      const source=state.files[check.file];
      group.append(node('p','Confirmed · '+formatCrmDate(check.at)+' · '+source.label+(check.page?' · Page '+check.page:'')));
      if(!state.approved)group.append(state.exceptions.some(d=>d.verified&&d.check===check.id)?node('p','Reopen the linked Sales exception before undoing this check.'):
        button('Undo confirmation',()=>save({operation:'confirmOrderCheck',item:check.id,confirmed:false})));
    }
    if(accounts&&check.id==='price'){
      const {confirmed,at,source,prior}=accounts;
      const controls=node('div'),operation=confirmed?'accountsWithdraw':'accountsConfirm';
      controls.append(button(confirmed?'Withdraw Accounts confirmation':'Confirm signed amounts',()=>controls.replaceChildren(
        node('p',confirmed?'Withdraw the Accounts confirmation for this order?':'Do all amounts above match the original signed contract?'),
        button('Yes',()=>save({operation,source,prior,id:crypto.randomUUID(),confirmed:'yes'})),button('Cancel',draw))));
      group.append(node('h4','Accounts confirmation · Test only'),
        node('p',(confirmed?'Confirmed':prior?'Withdrawn':'Awaiting confirmation')+(at?' · '+formatCrmDate(at):'')),
        node('p','Compare the amounts with the signed original. This check does not record a receipt, settle a balance or release the order.'),controls);
    }
    if(state.exceptions.length){
      const pending=state.exceptions.filter(d=>!d.verified).length;
      group.append(node('h4','Sales exceptions · '+pending+' of '+state.exceptions.length+' open'));
      const list=node('ol');
      state.exceptions.forEach((d,index)=>{
        const row=node('li'),source=state.checks.find(c=>c.id===d.check);
        row.append(node('strong',d.item));
        const reference=source?.confirmed&&d.available?
          source.label+' · '+state.files[source.file].label+(source.page?' · Page '+source.page:''):'';
        row.append(node('p',d.verified?'Verified · '+reference:
          reference?'Open · '+reference:source?'Open · Requires matching evidence in '+source.label:
          'Open · Requires additional evidence or review in the owning workflow.'));
        if(!state.approved&&(d.verified||reference)){
          const controls=node('div');
          const action=d.verified?'Reopen item':'Verify against saved evidence';
          controls.append(button(action,()=>controls.replaceChildren(
            node('span',d.verified?'Reopen this exception?':'Does this evidence resolve the item without changing signed terms?'),
            button('Yes',()=>save({operation:'exception',index,sequence:d.sequence,verify:!d.verified})),
            button('Cancel',draw))));
          row.append(controls);
        }
        list.append(row);
      });
      group.append(list);
    }
    group.append(node('h4','Attached documents'));
    for(const file of state.files){
      const choice=button(file.label+(file.name?' · '+file.name:''),()=>open(file.index,1));
      choice.setAttribute('aria-pressed',String(shown?.file===file.index));
      group.append(choice);
    }
    if(!shown){history();return;}
    const {file,page,pages,image,proof}=shown;
    group.append(node('p',state.files[file].label+' · Page '+page+' of '+pages));
    if(pages>1){
      const jump=node('input');
      jump.type='number';jump.min='1';jump.max=String(pages);jump.value=String(page);
      jump.setAttribute('aria-label','Document page');
      group.append(jump,button('Go to page',()=>{
        const n=jump.valueAsNumber;
        if(Number.isInteger(n)&&n>=1&&n<=pages&&n!==page)void open(file,n);
      }));
    }
    if(page>1)group.append(button('Previous page',()=>open(file,page-1)));
    if(page<pages)group.append(button('Next page',()=>open(file,page+1)));
    group.append(button('Close',()=>{shown=null;draw();}),image);
    if(!state.approved&&state.startedAt&&!check.confirmed&&!openIssue){
      if(check.id==='contract'&&file!==0)group.append(node('p','Open the current signed contract to confirm this check.'));
      else group.append(button('Confirm check',()=>save({operation:'confirmOrderCheck',item:check.id,confirmed:true,file,page,proof,
        correctionSequence:state.corrections?.verified===true?state.corrections.sequence:undefined})));
    }
    history();
  }
  try{
    state=current(await read());
    if(!valid(view))return;
    const prior=route.reviewPosition?.current;
    const index=prior?.revision===state.revision?state.checks.findIndex(c=>c.id===prior.check):-1;
    if(index>=0)selected=index;
    draw();host.append(group);
    const draft=route.reviewPosition?.draft;
    if(draft){
      delete route.reviewPosition.draft;
      if(index>=0&&draft.item===prior.check&&draft.revision===state.revision&&state.corrections?.verified===true&&
         state.corrections.sequence===draft.sequence){
        clarification(state.checks[index],draft.action,draft.note);
        return;
      }
      group.prepend(node('p','Review changed. Recheck the current item. Your notes were not saved.'));
    }
    if(index>=0&&prior.gridKind&&prior.gridStage===gridFor(state)?.stage)await openGridFile(prior.gridKind);
    else if(index>=0&&Number.isInteger(prior.file)&&state.files[prior.file]?.label===prior.label&&
       Number.isInteger(prior.page)&&prior.page>0&&prior.page<=500)await open(prior.file,prior.page);
  }catch{if(route.reviewPosition)delete route.reviewPosition.draft;}
}

function order(route,r,protectedReadOnly,view) {
  const block=node('section'),s=r.signed,page=route.page||'client',tabs=node('nav',null,'mg-status-filters');
  for(const [slug,label] of Object.entries(orderPages))tabs.append(link(label,routeHash(route.section,r,slug)));
  block.append(link('Back to register',routeHash(route.section==='job-source'?'job-management':route.section)),node('h2',s.clientName),tabs);
  const outcomeStatus=route.section==='release-inbox'
    ? [['Crossover release',r.releaseCurrent?'Verified':'Unavailable'],['Job status',r.jobStatus]]
    : [['Completion status','Unavailable']];
  const salesDate=route.section==='sales-management'?recordedSalesDate(s.saleDate):s.saleDate;
  const fields={client:[['Sale ID',r.saleId],['Client ID',r.clientId],...(protectedReadOnly&&route.area==='admin'?[]:[['Assigned Rep',r.assignedRep||'Unassigned']]),['Signing rep',s.signingRep],['Sales Date',formatCrmDate(salesDate)]],
    project:[['System Type',s.systemType],['Site',s.site],['Location',s.location],['Connection Type',s.connectionType]],
    grid:[['Grid Provider',s.gridProvider],['NMI',s.nmi?.trim()||'Not given']],price:[['Signed total',money(s.priceCents)],['OFP',money(s.ofpCents)],['STC',money(s.stcCents)],['Payment method',s.paymentMethod],
      ...(protectedReadOnly&&route.area==='admin'&&route.section==='job-crossover-check'&&s.kind==='Approved Submission'
        ?[['Contract deposit (not a receipt)',money(r.contractDepositCents)]]:[])],
    outcome:[['Signed submission',s.kind],['Source version',r.sourceVersion],['Order version',r.orderVersion],['Outstanding items',s.outstanding?.join(', ')||'None recorded'],...outcomeStatus]};
  if(page==='products'){
    block.append(s.products==null?node('p','Signed products unavailable.'):
      table([['Product',p=>p.name],['Quantity',p=>p.quantity],['Capacity',p=>p.capacity]],s.products));
    block.append(details([['Extras',s.extras==null?'Unavailable':s.extras.join(', ')||'None recorded']]));
  }
  else if(page==='documents'&&protectedReadOnly&&route.section==='sales-management'&&route.area==='clients'&&
    r.id===route.id&&r.sourceVersion===1&&r.orderVersion===1&&s.kind==='Management Approval Submission'){
    block.append(node('h3','Signed proposal'),archiveDocuments(route,view,1,true));
  }
  else if(page==='documents'&&protectedNative&&protectedReadOnly&&route.area==='admin'){
    const panel=node('section');
    block.append(panel);
    panel.append(node('p','Checking document access…'));
    void assignedProjectReview(panel,route,r,view).then(()=>{
      if(valid(view)&&panel.childElementCount===1)panel.replaceChildren(node('p','Documents unavailable for this assignment.'));
      else if(valid(view))panel.firstElementChild.remove();
    });
  }
  else if(fields[page])block.append(details(fields[page]));else block.append(node('p','Documents or selected order page unavailable.'));
  if(route.area==='clients')block.append(link('View client history',routeHash('activity-logs',r)));
  if(route.area==='rep-clients')block.append(node('h3','Shared notes'),timeline(r.events,route.section));
  if(route.section==='job-source')block.append(link('Back to job',routeHash('job-management',r)));
  if(route.area==='admin')block.append(details([['Submission',s.kind],['Outstanding items',s.outstanding?.join(', ')||'None recorded'],['Release',r.releaseCurrent?'Verified':'Unavailable']]));
  if(protectedNative&&protectedReadOnly&&page==='client')void assignedProjectReview(block,route,r,view);
  return block;
}
function job(r,role,view,protectedReadOnly) {
  const block=node('section');block.append(link('Back to eligible jobs','#job-management'),node('h2',r.signed.clientName),
    details([['Job status',r.jobStatus],['Sale ID',r.saleId],['Source version',r.sourceVersion],['Order version',r.orderVersion],['Assigned Rep',r.assignedRep||'Unassigned'],['Signing rep',r.signed.signingRep],['Current release',r.releaseCurrent?'Verified':'Unavailable'],['Scheduling',recordedScheduling(r)],['Booking','Unavailable']]));
  block.append(node('p','Posting team messages, changing instructions and final sign-off are unavailable.'));
  const progress=recordedJobProgress(r);
  if(progress.length){
    block.append(node('h3','Recorded evidence for this signed version'),details(progress));
    block.append(node('p','These timestamps show when the evidence was recorded. Actual installation dates and crew are unavailable.'));
  }
  const newest=(a,b)=>Date.parse(b.at)-Date.parse(a.at)||String(b.id).localeCompare(String(a.id));
  const facts=[...r.jobFacts].sort(newest);
  const instructions=facts.filter(f=>f.kind==='instruction');
  const describe=f=>node('p',[formatCrmDate(f.at),f.signer,f.description].filter(Boolean).join(' | '));
  block.append(node('h3','Current instructions'),instructions.length?describe(instructions[0]):node('p','No current instructions recorded.'));
  if(instructions.length>1){
    const history=node('details');history.append(node('summary','Previous instructions'),...instructions.slice(1).map(describe));block.append(history);
  }
  const events=[...r.events,...facts.map(f=>({...f,root:r.id,person:f.signer||f.kind,text:f.description||f.kind,communication:f.kind==='conversation'}))].sort(newest);
  const section=role==='projects'?'job-source':role==='rep'?(protectedReadOnly?'job-source':'assigned-records'):'sales-management';
  const filters=node('nav'),list=node('div');filters.setAttribute('aria-label','Job timeline filters');
  function draw(filter) {
    if(!valid(view))return;
    for(const item of filters.children)item.setAttribute('aria-pressed',String(item.textContent===filter));
    list.replaceChildren(timeline(events.filter(e=>filter==='All activity'||Boolean(e.communication)===(filter==='Communication Logs')),
      section,!protectedReadOnly||finance));
  }
  for(const label of ['All activity','System Logs','Communication Logs'])filters.append(button(label,()=>draw(label)));
  block.append(node('h3','Job Timeline'),filters,list);draw('All activity');return block;
}
const receiptKey='wm-note-operations';
function operations(){return JSON.parse(sessionStorage.getItem(receiptKey)||'[]');}
function operationId(entry){return typeof entry==='string'?entry:entry.id;}
function retain(entry){
  if(!operations().some(current=>operationId(current)===entry.id))sessionStorage.setItem(receiptKey,JSON.stringify([...operations(),entry]));
}
function resolved(op){sessionStorage.setItem(receiptKey,JSON.stringify(operations().filter(entry=>operationId(entry)!==op)));}
async function activity(route,data,view,actor,draft,protectedReadOnly) {
  const block=node('section'),r=data.record,bar=node('nav');for(const [tab,label] of [['all','All Logs'],['communication','2-Way Logs']])
    bar.append(link(label,routeHash('activity-logs',r,tab)));
  block.append(bar);if(r)block.append(node('h2',r.signed.clientName),link('View all activity','#activity-logs/all'));
  if(route.page==='communication' && !data.communicationsMapped)block.append(node('p','Two-way communication history is unavailable.'));
  block.append(timeline(route.page==='communication'?data.events.filter(event=>event.communication):data.events,
    'sales-management',!protectedReadOnly||finance));
  if(protectedReadOnly||!r?.canNote||!data.form)return block;
  const form=node('form'),label=node('label','Activity note'),input=node('textarea'),submit=node('button','Add note','sales-button'),
    message=node('p');message.setAttribute('role','status');submit.type='submit';label.append(input);form.append(label,submit,message);block.append(form);
  let pending,busy=false,unconfirmed=false;
  const scope={actor,root:r.id,sourceVersion:r.sourceVersion,orderVersion:r.orderVersion};
  if(draft && Object.entries(scope).every(([key,value])=>draft[key]===value))input.value=draft.text;
  const reloadDraft=button('Reload note form',()=>{if(valid(view))mount({...scope,text:input.value});});
  async function startSeparateNote(){
    if(!valid(view))return;
    unconfirmed=false;submit.disabled=false;startSeparate.remove();
    message.textContent='The earlier note may still be saved. You can enter a separate note.';
    input.focus();
  }
  const startSeparate=button('Start a separate note',startSeparateNote);
  async function send(event) {
    event.preventDefault();if(busy||unconfirmed||!valid(view))return;
    if(!input.value.isWellFormed()||!input.value.trim()||[...input.value].length>4000){message.textContent='Enter between 1 and 4,000 characters.';return;}
    if(pending&&pending.text!==input.value){message.textContent='Resolve the previous note before entering another.';return;}
    const retrying=Boolean(pending);
    pending??={operation:crypto.randomUUID(),text:input.value,form:data.form,revision:r.revision,sourceVersion:r.sourceVersion,orderVersion:r.orderVersion};
    busy=true;submit.disabled=true;
    try {retain({id:pending.operation,...scope});await request(view,'/api/activity/'+r.id+'/notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending)});
      if(valid(view)){resolved(pending.operation);await mount();}
    }catch(e){if(view!==epoch)return;
      if(!retrying && e.noteRejected){
        resolved(pending.operation);pending=undefined;
        if(e.status===409){
          unconfirmed=true;message.textContent='The record changed. Reload the note form to keep editing your draft.';
          form.append(reloadDraft);return;
        }
      }
      if(e.status===401||e.status===403||(e.status===404&&e.noteRejected)){blocked(e.message);return;}
      if(!pending){message.textContent=e.message;return;}
      message.textContent='Result unconfirmed. Retry this same note or check its receipt after signing in.';submit.textContent='Retry same note';
    }finally{busy=false;submit.disabled=unconfirmed;}
  }
  form.addEventListener('submit',send);
  for(const entry of operations()){
    if(typeof entry!=='string' && Object.entries(scope).some(([key,value])=>entry[key]!==value))continue;
    const op=operationId(entry);
    try {const receipt=await request(view,'/api/note-receipts/'+op+'?root='+r.id+'&sourceVersion='+r.sourceVersion+'&orderVersion='+r.orderVersion);if(valid(view)){message.textContent='Previously submitted note confirmed · '+receipt.eventId;resolved(op);}}
    catch(e){if(e.status!==404)throw e;unconfirmed=true;}
  }
  if(unconfirmed && valid(view)){
    message.textContent='An earlier note is still unconfirmed. Refresh to check its receipt.';
    submit.disabled=true;form.append(startSeparate);
  }
  return block;
}
async function mount(draft,previousReview){
  clear();if(suspended()||showAuthRecovery()||window.wmChanging())return;generation=window.wmGeneration();const view=epoch;controller=new AbortController();deadline=Infinity;
  try {
    const session=await checkSession(view);
    const protectedReadOnly=session.protectedReadOnly===true;
    const defaultHash=protectedReadOnly&&session.role==='rep'?'#job-management':'';
    const archives=protectedNative&&protectedReadOnly&&session.role==='management'?session.archives:undefined;
    const route=parseHash(location.hash||defaultHash,session.role,finance,archives);
    const reviewPosition=protectedNative&&protectedReadOnly&&session.role==='management'&&
      route.section==='job-crossover-check'&&route.area==='admin'&&route.id&&session.actor
      ?{actor:session.actor,generation,hash:location.hash}:null;
    if(reviewPosition){
      if(previousReview&&previousReview.actor===session.actor&&previousReview.generation===generation&&
         previousReview.hash===location.hash){
        reviewPosition.current=previousReview.current;
        // Only the automatic refresh can carry an unsaved note in memory.
        // Its exact revision and correction sequence are rechecked before display.
        reviewPosition.draft=previousReview.draft;
      }
      route.reviewPosition=reviewPosition;
    }
    if(drilldown && (generation!==drilldown.generation || route.section!=='sales-management'))drilldown=undefined;
    if(route.redirect){location.replace(route.redirect);return;}

    let content=node('p','This workflow is unavailable in the test database.');
    if(route.archive)content=await archivedRecords(route,view);
    else if(!route.unavailable){
      const selection=route.area==='clients'&&!route.id?drilldown?.versions:undefined;
      const data=selection&&!protectedReadOnly
        ? await request(view,'/api/clients/versioned-register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(selection)})
        : await request(view,recordApiPath(route)).catch(error=>{
          if(protectedReadOnly&&route.area==='payments'&&route.id&&error.status===404)return {missing:true};
          throw error;
        });
      if(selection&&protectedReadOnly)data.records=matchRecordedSalesVersions(data.records,selection);
      if(route.jobpack)content=route.id?jobpackDetails(route,data.record):jobpackRegister(route,data.records,view);
      else if(route.signedPayments)content=signedPaymentOrders(route,data,view,protectedReadOnly);
      else if(route.area==='payments')content=payments(route,data,view,protectedReadOnly);
      else if(route.area==='activity')content=await activity(route,data,view,session.actor,draft,protectedReadOnly);
      else if(!route.id && route.area==='clients')content=salesScreen(route,data.records,view);
      else if(route.id)content=route.section==='job-source'?order(route,data.job,protectedReadOnly):route.area==='job-workspace'?job(data.job,session.role,view,protectedReadOnly):order(route,data.record,protectedReadOnly,view);
      else content=register(route,data.records||data.jobs,view);
    }
    if(!valid(view))return;
    const role=session.role,sections=menus[role],shortcuts=[];
    if(role==='rep' && !protectedReadOnly && route.section!=='assigned-records')shortcuts.push(link('Assigned Records','#assigned-records'));
    if(role==='management' && route.area==='payments')
      shortcuts.push(link('Signed payment orders',routeHash('payment-management',null,'signed-orders')));
    if(route.signedPayments && finance)shortcuts.push(link('Payment Register',routeHash('payment-management')));
    if(role==='projects'||role==='management'){
      if(route.section!=='release-inbox')shortcuts.push(link('Release Inbox','#release-inbox'));
      if(route.section==='job-management'||route.section==='release-inbox')
        shortcuts.push(link('Front Jobpack','#install-management/front-jobs-pick'));
      if(route.jobpack)for(const [page,label] of Object.entries(jobpackLabels)){
        if(page!==route.page)shortcuts.push(link(label,'#install-management/'+page));
      }
    }
    function destination(id,group){
      if(group)return null;
      if(protectedReadOnly&&['assigned-records','admin-management','job-crossover-check'].includes(id)&&
        !(role==='management'&&id==='job-crossover-check'))return null;
      if(id==='dashboards/company-view' && role==='management')return '#sales-dashboard';
      if(id==='dashboards/finance')return finance?'#'+id:null;
      if(id==='payment-management'){
        if(finance)return routeHash(id);
        return role==='management'?routeHash(id,null,'signed-orders'):null;
      }
      if(id==='install-management/job-scheduling' && (role==='projects'||role==='management'))return '#'+id;
      if(id==='job-crossover-check' && sections.includes('admin-management'))return '#'+id;
      if(id.startsWith('activity-logs/') && sections.includes('activity-logs'))return '#'+id;
      if(id==='completed-sales')return archives?.completedSales===true?archiveHash('completedSales'):null;
      if(id==='grid-management')return archives?.gridHistory===true?archiveHash('gridHistory'):null;
      if(id==='finance-management')return null;
      return sections.includes(id)?'#'+id:null;
    }
    const active=route.section==='sales-dashboard'?'dashboards/company-view':route.section==='job-source'?'job-management':route.section;
    renderSidebar(nav,{active,tab:route.page,destination});
    title.textContent=(route.signedPayments?'Signed payment orders':route.jobpack?jobpackLabels[route.page]:labels[route.section])||'Work Management';
    panel.replaceChildren(button('Refresh',mount),...shortcuts,content);
    if(route.section==='job-crossover-check')timedRefresh=setTimeout(()=>{
      if(valid(view))void mount(undefined,reviewPosition);
    },60000);
  }catch(e){if(view===epoch)blocked(e.message||'Workspace unavailable.');}
}
document.querySelector('.skip-link').addEventListener('click',event=>{event.preventDefault();document.querySelector('#main').focus();});
window.addEventListener('hashchange',mount);
window.addEventListener('pagehide',()=>clear());
// The module starts the initial read below. Only a restored document needs
// another pageshow read; a normal pageshow would abort and restart sign-in checks.
window.addEventListener('pageshow',event=>{if(event.persisted)mount();});
window.addEventListener('focus',mount);
window.addEventListener('blur',()=>clear());
document.addEventListener('visibilitychange',()=>suspended()?clear():mount());
window.addEventListener('wm-session-change',()=>{if(!showAuthRecovery())clear();});
window.addEventListener('wm-session-complete',()=>{
  if(showAuthRecovery())return;
  if(protectedNative&&window.wmChanging()){clear();return;}
  if(window.wmChanging() || generation!==window.wmGeneration())blocked('Account changed. Check access again.');
});
mount();
