import {renderSidebar,toggleSidebar} from './sidebar.js';
import {menus,labels,routeHash,parseHash,recordApiPath,orderPages,opaqueSaleId,jobpackLabels,matchRecordedSalesVersions,archiveHash,archiveItemId,archiveRoutes} from './db-routes.js';
import {salesYear,salesDay,salesPeriod,salesDashboardTotals,signedSaleMeasures,salesSystemTypes} from './sales-management-policy.js';
import {crmYear,formatCrmDate} from './crm-standards.js';
import {recordedJobProgress,recordedScheduling} from './db-job-progress.js';

const panel=document.querySelector('#module-panel'),nav=document.querySelector('#workspace-navigation'),title=document.querySelector('#page-title');
let epoch=0,controller,deadline=0,expiry,timedRefresh,generation,finance=false;
let cancelSessionCheck,staffPicker;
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
function clear(message='Checking access…',keepPicker=false) {
  if(!keepPicker)staffPicker?.dispose();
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
async function returnedReviews(host,view){
  try{
    const {records}=await request(view,'/api/systems-review/rechecks',{headers:{'X-WM-Systems':'1'}});
    if(!valid(view)||!host.isConnected||!records.length)return;
    host.replaceChildren(node('h3','Cross Bridge · Returned for review'),table([
      ['Client Name',r=>link(r.clientName,routeHash('job-source',r,'check-order'))],
      ['Status',()=> 'Recheck required'],['Sale ID',r=>r.saleId],
      ['Signed revision',r=>r.sourceVersion],['Returned',r=>new Date(r.withdrawnAt).toLocaleString('en-AU',{timeZone:'Australia/Sydney'})]
    ],records));
  }catch{if(valid(view)&&host.isConnected)host.replaceChildren();}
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
function jobpackStatus(value,session){
  if(session.role!=='projects')return value;
  return value==='Visit booked'?'Visit booked · Customer confirmed':
    ['Visit proposed','Ready to Schedule'].includes(value)?value:null;
}
function coordinatorRegister(route,records,view,session) {
  const paged=pager(view),block=node('section'),rows=node('div'),count=node('p');
  const search=node('input');search.type='search';search.setAttribute('aria-label','Search client or Sale ID');
  count.setAttribute('role','status');
  const columns=[
    ['Client Name',r=>link(r.clientName,routeHash(session.role==='projects'?'install-management/'+route.page:'job-management',r))],
    ...(session.role==='projects'?[['Status',r=>jobpackStatus(r.scheduleStatus,session)??'Review required']]:
      [['OFP Value',r=>r.ofpCents==null?'—':money(r.ofpCents)]]),
    ['System Type',r=>r.systemType?.trim()||'-'],
    ...(session.role==='projects'?[]:[['Status',r=>jobpackStatus(r.scheduleStatus,session)??'Release verified']]),
    ['Sale ID',r=>r.saleId],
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
  if(session.role==='projects'&&route.page==='job-scheduling'){
    if(session.crewRoster===true)crewPanel(block,view);
  }
  block.append(node('p',session.role==='projects'&&session.visitPlanning===true?
    'Open a released order to plan visits. A proposal needs customer confirmation before it becomes a booking.':
    'All listed orders have a verified release. Scheduling does not confirm a visit. Booking dates, crew, availability and day reasons are unavailable in the database view.'),
    search,count,rows);
  draw();return block;
}
// Only the protected roster reader supplies crew labels and availability.
function crewPanel(parent,view,record,visit){
 const manager=!visit,box=node('section'),calendar=node('input'),rows=node('div');
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format();
 const base='/api/project-roster/'+(manager?'manager':[record.id,record.sourceVersion,visit.id,visit.revision].join('/'))+'/';
 const headers={'X-WM-Roster':'1'};
 let version=0;
 const active=stamp=>valid(view)&&version===stamp&&box.isConnected;
 async function load(action){
   const stamp=++version,day=manager?calendar.value:visit.day;
   if(!day||day<today()){rows.replaceChildren(node('p','Choose today or a later Sydney date.'));return;}
   rows.replaceChildren(node('p',action?'Saving…':'Checking availability…'));
   calendar.disabled=!!action;
   try{
    const data=await request(view,base+day,action?{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(action)}:{headers});
    if(!active(stamp))return;
    if(data.day!==day||!Array.isArray(data.crews)||typeof data.binding!=='string')throw Error();
    if(manager&&!box.isConnected)return;
    box.hidden=false;
    rows.replaceChildren();
    if(action)rows.append(node('p','Saved for '+day+'.'));
    const save=(operation,ids,note=null)=>{if(active(stamp))load({operation,ids,note,binding:data.binding});};
    if(!data.crews.length){
      rows.append(node('p',manager?'No verified crews in this roster.':'No available crews for this date.'));
    }else if(manager){
      for(const c of data.crews){
        const line=node('div');
        line.append(node('strong',c.label+' · '+({available:'Available',unavailable:'Off roster',exception:'Exception approved',unknown:'Not recorded'})[c.state]));
        if(c.state==='unknown')line.append(button('Mark available',()=>save('available',[c.id])));
        if(c.state!=='unavailable')line.append(button('Mark off roster',()=>save('unavailable',[c.id])));
        else{
          const label=node('label','Exception reason '),reason=node('input');
          reason.maxLength=256;label.append(reason);
          const approve=button('Approve for this date',()=>save('exception',[c.id],reason.value.trim()));
          approve.disabled=true;reason.oninput=()=>{approve.disabled=!reason.value.trim();};
          line.append(label,approve);
        }
        rows.append(line);
      }
    }else{
      const inputs=[],saveTeam=button('Save crew selection',()=>save('select',inputs.filter(i=>i.checked).map(i=>i.value)));
      saveTeam.disabled=true;
      for(const c of data.crews){
        const label=node('label'),input=node('input');
        input.type='checkbox';input.value=c.id;input.checked=c.selected;
        input.onchange=()=>{saveTeam.disabled=!inputs.some((i,index)=>i.checked!==data.crews[index].selected);};
        inputs.push(input);label.append(input,document.createTextNode(' '+c.label));rows.append(label);
      }
      rows.append(saveTeam,node('p','Crew selection does not dispatch anyone.'));
    }
    rows.append(button('Refresh availability',()=>load()));
   }catch{
     if(!active(stamp))return;
     if(manager&&box.hidden)return;
     rows.replaceChildren(node('p',action?'Save unconfirmed. Refresh the roster before trying again.':'Roster unavailable.'),button('Refresh availability',()=>load()));
   }finally{if(active(stamp))calendar.disabled=false;}
 }
 box.append(node('h4',manager?'Crew roster':'Available crews'));
 if(manager){
    box.hidden=true;
    const label=node('label','Sydney date ');
    calendar.type='date';calendar.min=today();calendar.value=today();calendar.onchange=()=>load();
    label.append(calendar);box.append(label);
 }
 box.append(rows);parent.append(box);load();
}

function coordinatorDetails(route,record,view,session) {
  if(route.id!==record.id||route.version!=='?sourceVersion='+record.sourceVersion+'&orderVersion='+record.orderVersion)
    throw Error('Jobpack version unavailable.');
  const block=node('section'),planning=session.role==='projects'&&session.visitPlanning===true&&route.page==='job-scheduling'&&
    Number.isSafeInteger(record.sourceVersion)&&record.sourceVersion>0&&record.orderVersion===1;
  block.append(link('Back to Jobpack','#install-management/'+route.page),node('h2',record.clientName),
    details([['Site Type',record.siteType],['System Type',record.systemType],
      ...(!planning&&record.scheduleStatus?[['Scheduling',jobpackStatus(record.scheduleStatus,session)]]:[])]),
    record.products==null?node('p','Signed products unavailable.'):
      table([['Product',p=>p.name],['Quantity',p=>p.quantity],['Capacity',p=>p.capacity]],record.products));
  if(planning)projectVisits(block,record,view,session.crewRoster===true);
  return block;
}
function projectVisits(block,record,view,roster){
  const host=node('div'),path='/api/project-visits/'+record.id+'/'+record.sourceVersion+'/1';
  const headers={'X-WM-Visits':'1'},uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format();
  const dayOk=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&
    new Date(d).toISOString().slice(0,10)===d;
  const textOk=(s,max)=>typeof s==='string'&&s.length>0&&s===s.trim()&&[...s].length<=max&&!/[\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(s);
  const channels=['phone','email','sms','in-person'];
  function checked(data){
    const seen=new Set();
    if(typeof data?.binding!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(data.binding)||!Array.isArray(data.visits))throw Error();
    for(const v of data.visits){
      if(typeof v?.id!=='string'||!uuid.test(v.id)||seen.has(v.id)||!Number.isSafeInteger(v.revision)||v.revision<1||
         !['proposed','confirmed','cancelled'].includes(v.state)||!textOk(v.work,100)||
         (v.state==='cancelled'?v.day!==null:!dayOk(v.day)))throw Error();
      seen.add(v.id);
    }
    return data;
  }
  function checkSave(before,after,body){
    const adding=body.operation==='propose';
    if(before.binding===after.binding||after.visits.length!==before.visits.length+Number(adding))throw Error();
    const remaining=new Map(after.visits.map(v=>[v.id,v]));
    for(const v of before.visits){
      if(v.id===body.visitId)continue;
      const copy=remaining.get(v.id);
      if(!copy||copy.purpose!==v.purpose||copy.revision!==v.revision||copy.work!==v.work||copy.day!==v.day||copy.state!==v.state)throw Error();
      remaining.delete(v.id);
    }
    const [saved]=remaining.values();
    if(remaining.size!==1||(!adding&&saved.id!==body.visitId)||saved.revision!==body.revision+1||
       saved.purpose!==body.purpose||saved.work!==body.work||saved.day!==body.day||
       saved.state!==({propose:'proposed',move:'proposed',confirm:'confirmed',cancel:'cancelled'})[body.operation])throw Error();
  }
  function failed(){
    if(valid(view))host.replaceChildren(node('p','Visit status unavailable. Reopen this Jobpack to check the saved visits before trying again.'));
  }
  function draw(data){
    if(!valid(view))return;
    host.replaceChildren(node('p','Sydney dates. A booking records customer confirmation only. Crew selection is separate. No dispatch or customer notice is sent here.'));
    if(!data.visits.length)host.append(node('p','No visits recorded.'));
    const editor=node('div');
    function edit(operation,v){
      const purpose=node('select');
      const confirming=operation==='confirm',cancel=operation==='cancel',moving=operation==='move';
      const form=node('form'),date=node('input'),work=node('input'),channel=node('select'),reference=node('input'),yes=node('input');
      function field(label,input){
        const wrap=node('label',label+' ');input.required=true;wrap.append(input);form.append(wrap);
      }
      if(v)form.append(node('p',v.work+' · '+v.day+' · Visit '+v.id));
      if(!v){work.maxLength=100;field('Work planned',work);}
      if(!confirming&&!cancel){
        if(moving)form.append(node('p','Moving this visit creates a proposal. The new date needs fresh customer confirmation.'));
        date.type='date';date.min=today();field(moving?'New Sydney date':'Proposed Sydney date',date);
      }
      if(confirming){
        purpose.append(new Option('Choose a purpose',''),new Option('Installation','installation'),new Option('Other visit','other'));
        field('Visit purpose',purpose);
        channel.append(new Option('Select a channel',''),new Option('Phone','phone'),new Option('Email','email'),
          new Option('SMS','sms'),new Option('In person','in-person'));
        field('Customer confirmation channel',channel);
        reference.maxLength=160;field('Customer confirmation reference',reference);
        yes.type='checkbox';field('I verified that the customer confirmed this work and date.',yes);
        purpose.onchange=channel.onchange=reference.oninput=()=>{yes.checked=false;};
      }
      const warning=node('p');warning.setAttribute('role','status');
      const submit=node('button',({propose:'Save proposal',move:'Save new proposal',confirm:'Record customer confirmation',cancel:'Yes, cancel this visit'})[operation],'sales-button');
      submit.type='submit';
      form.append(warning,submit,button('Go back',()=>editor.replaceChildren()));
      form.onsubmit=async event=>{
        event.preventDefault();
        if(!valid(view)||!form.isConnected||submit.disabled)return;
        const body={binding:data.binding,operation,visitId:v?.id??null,revision:v?.revision??0,
          day:cancel?null:confirming?v.day:date.value,work:v?.work??work.value.trim(),
          purpose:confirming?purpose.value:null,channel:confirming?channel.value:null,reference:confirming?reference.value.trim():null};
        if(!textOk(body.work,100)||(!cancel&&(!dayOk(body.day)||body.day<today()))||(moving&&body.day===v.day)||
           (confirming&&(v.state!=='proposed'||!yes.checked||!channels.includes(body.channel)||!textOk(body.reference,160)))){
          warning.textContent='Check the work, Sydney date and any required customer confirmation.';return;
        }
        submit.disabled=true;host.replaceChildren(node('p','Saving visit…'));
        try{
          const after=checked(await request(view,path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}));
          checkSave(data,after,body);draw(after);
        }catch{failed();}
      };
      editor.replaceChildren(form);form.querySelector('input,select,button')?.focus();
    }
    for(const v of data.visits){
      const row=node('div');
      row.append(node('strong',v.work+' · '+(v.day?v.day+' · ':'')+
        ({proposed:'Proposed',confirmed:'Visit booked · Customer confirmed · '+(v.purpose==='installation'?'Installation':v.purpose==='other'?'Other visit':'Purpose not recorded'),cancelled:'Cancelled'})[v.state]),
        node('p','Visit '+v.id+' · Revision '+v.revision));
      if(v.state!=='cancelled'){
        if(roster&&v.day>=today())crewPanel(row,view,record,v);
        if(v.state==='proposed'&&v.day>=today())row.append(button('Confirm with evidence',()=>edit('confirm',v)));
        row.append(button('Move visit',()=>edit('move',v)),button('Cancel visit',()=>edit('cancel',v)));
      }
      host.append(row);
    }
    host.append(button('Propose a visit',()=>edit('propose')),editor);
  }
  block.append(node('h3','Visits'),host);host.append(node('p','Checking saved visits…'));
  request(view,path,{headers}).then(checked).then(draw).catch(failed);
}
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
  let letter=null,updateLetterMatch=null;
  let stcComparison=null;
  const stcMatches=new Map();
  const read=(suffix='',body)=>request(view,path+suffix,body?
    {method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}:{headers});
  function current(data){
    const final=data.finalApproval;
    if(!Number.isSafeInteger(data.revision)||data.revision<0||
      data.canApprove!==(final?.available===true)||data.approved!==(final?.approved===true)||
      data.checks.length!==6||data.files[0]?.label!=='Signed Contract')throw Error();
    if(final!=null&&(typeof final.available!=='boolean'||typeof final.approved!=='boolean'||
      (final.approved?typeof final.at!=='string'||!Number.isFinite(Date.parse(final.at)):final.at!==null)))throw Error();
    if(final?.recordedAt!==undefined&&(typeof final.recordedAt!=='string'||!Number.isFinite(Date.parse(final.recordedAt))||
      final.available||final.approved||!data.startedAt||data.exceptions.length||data.checks.some(c=>!c.confirmed)||
      data.corrections?.verified!==true||data.corrections.openCount!==0||data.grid||data.accounts||
      data.staffGrid||data.staffAccounts||data.staffStc||data.amendment||data.assessment))throw Error();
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
    const staff=data.finalApproval?.staff===true;
    if(staff?data.accounts!=null:data.staffAccounts!=null)return null;
    const a=staff?data.staffAccounts:data.accounts;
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
  const staffSteps=[['welcomeEmail','welcomeSms'],['application'],['approval'],['noticeEmail','noticeSms']];
  const staffNames={welcomeEmail:'Welcome email',welcomeSms:'Welcome SMS',application:'Grid application',
    approval:'Grid approval',noticeEmail:'Grid confirmation email',noticeSms:'Grid confirmation SMS'};
  const fileNames={application:'Grid Application Screenshot',approval:'Grid Approval Letter',
    vrc:'Voltage Rise Calculation (VRC)',legend:'Site Legend',sld:'Single Line Diagram (SLD)'};
  const stepOptions=index=>staffSteps[[0,0,1,2,3,3][index]]??[];
  const nextSteps=g=>stepOptions(g.stage).filter(step=>!g.history.some(h=>h.operation===step));
  const approvalNumber=v=>typeof v==='string'&&v===v.trim()&&/^[a-z0-9][a-z0-9 ./_-]{0,79}$/i.test(v);
  const sydneyDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format();
  const approvalDay=v=>signedDay(v)&&v<=sydneyDay();
  function staffFor(data){
    const g=data.staffGrid;
    if(!data.approved||data.finalApproval?.staff!==true||data.grid!=null||!g||
       typeof g.source!=='string'||!/^[a-f0-9]{64}$/.test(g.source)||
       typeof g.provider!=='string'||!g.provider.trim()||typeof g.nmi!=='string'||!g.nmi.trim()||
       !Number.isInteger(g.stage)||g.stage<0||g.stage>6||!Array.isArray(g.history)||g.history.length!==g.stage||
       g.history.some((h,i)=>!stepOptions(i).includes(h?.operation)||typeof h.id!=='string'||!h.id||
         typeof h.at!=='string'||!Number.isFinite(Date.parse(h.at)))||
       new Set(g.history.map(h=>h.operation)).size!==g.stage||new Set(g.history.map(h=>h.id)).size!==g.stage||
       !Array.isArray(g.files)||g.files.some(f=>!Object.hasOwn(fileNames,f?.kind)||
         typeof f.filename!=='string'||!f.filename||typeof f.digest!=='string'||!/^[a-f0-9]{64}$/.test(f.digest))||
       new Set(g.files.map(f=>f.kind)).size!==g.files.length||
       ![null,'Standard','Complex'].includes(g.workType)||
       (g.stage<4?g.number!==null||g.approvalDate!==null:!approvalNumber(g.number)||!approvalDay(g.approvalDate))||
       g.files.some(f=>f.kind==='approval')!==(g.stage>=4))return null;
    return g;
  }
  const electricians=['Matthew','Shane','Scott','Other'];
  const electricianName=value=>value.electrician==='Other'?value.other:value.electrician;
  const stcText=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&[...v].length<=max&&!/[\x00-\x1f\x7f]/.test(v);
  const stcFact=(v,max)=>stcText(v,max)&&v.length<=max&&!/[\x80-\x9f]/.test(v)&&
    !/^(?:not given|not supplied|not selected|not used|awaiting|unknown|n\/a|not applicable|unavailable|-|—)$/i.test(v);
  const stcClock=new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',hourCycle:'h23',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  function stcLocal(ms){
    const p=Object.fromEntries(stcClock.formatToParts(ms).map(part=>[part.type,part.value]));
    return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
  }
  function stcInstant(local){
    if(typeof local!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))return null;
    const utc=Date.parse(local+':00.000Z');
    if(!Number.isFinite(utc))return null;
    // Round-trip both Sydney offsets. No match means a gap, two mean a repeated hour.
    const times=[10,11].map(hours=>utc-hours*3600000).filter(ms=>stcLocal(ms)===local);
    return times.length===1&&times[0]<=Date.now()?new Date(times[0]).toISOString():null;
  }
  function stcEvidence(e){
    return e&&Object.keys(e).sort().join(',')==='completedAt,creator,kind,owner,platform'&&
      e.platform==='Bridgeselect'&&['export','screenshot'].includes(e.kind)&&stcFact(e.creator,100)&&stcFact(e.owner,100)&&
      typeof e.completedAt==='string'&&Number.isFinite(Date.parse(e.completedAt))&&
      stcInstant(stcLocal(Date.parse(e.completedAt)))===e.completedAt;
  }
  const sameEvidence=(a,b)=>Object.keys(a).every(key=>a[key]===b[key]);
  function stcFor(data){
    const s=data.staffStc;
    const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
    if(!s||staffFor(data)?.stage!==6||typeof s.source!=='string'||!/^[a-f0-9]{64}$/.test(s.source)||
       !Number.isSafeInteger(s.sequence)||s.sequence<0||(s.sequence===0?s.lastId!==null:!uuid(s.lastId))||
       (s.electrician===null?s.sequence!==0:!electricians.includes(s.electrician)||s.sequence===0)||
       (s.electrician==='Other'?!stcText(s.other,100):s.other!==(s.electrician===null?null:''))||
       (s.reference!==null&&(!s.electrician||!stcFact(s.reference,150)))||(s.reference===null)!==(s.proof===null)||
       (s.proof===null?s.evidence!==null:!stcEvidence(s.evidence))||
       (s.lockedAt===null?s.reviewedPage!==null:!Number.isInteger(s.reviewedPage)||s.reviewedPage<1||s.reviewedPage>500)||
       (s.lockedAt!==null&&(!s.proof||typeof s.lockedAt!=='string'||!Number.isFinite(Date.parse(s.lockedAt))))||
       (s.proof&&s.correction&&(s.proof.id===s.correction.id||s.proof.digest===s.correction.digest))||
       [s.proof,s.correction].some(f=>f!==null&&(!s.electrician||!uuid(f?.id)||!stcText(f.filename,125)||
         typeof f.digest!=='string'||!/^[a-f0-9]{64}$/.test(f.digest))))return null;
    return s;
  }
  function pendingRevision(item){
    return state.corrections?.verified===true&&
      state.corrections.history.findLast(e=>e.item===item)?.operation==='raise';
  }
  function unavailable(){
    letter=updateLetterMatch=null;
    stcComparison=null;stcMatches.clear();
    state=shown=gridPage=null;
    if(route.reviewPosition){delete route.reviewPosition.current;delete route.reviewPosition.draft;delete route.reviewPosition.staffDraft;}
    if(valid(view))group.replaceChildren(node('p','Review unavailable. Refresh to check the saved order.'));
  }
  async function save(action){
    if(!valid(view)||!state||busy)return;
    const staffAccounts=action.operation==='staffAccountsConfirm'||action.operation==='staffAccountsWithdraw';
    const accounts=staffAccounts||action.operation==='accountsConfirm'||action.operation==='accountsWithdraw';
    const withdrawing=action.operation==='staffAccountsWithdraw'||action.operation==='accountsWithdraw';
    const simulation=action.operation==='gridSimulation';
    const staff=action.operation==='staffGrid';
    const stc=action.operation==='staffStc';
    if(stc){
      const s=stcFor(state);
      if(!s||action.source!==s.source||action.confirmed!=='yes'||
         !['electrician','createSTC','lockElectrician'].includes(action.step)||
         (action.step==='electrician'&&(s.reference||s.correction)&&!action.payload.file)||
         (action.step==='createSTC'&&(!s.electrician||!action.payload.file||!stcEvidence(action.payload.evidence)))||
         (action.step==='lockElectrician'&&(!s.proof||s.lockedAt||!assessmentToken(action.payload.proof))))return;
    }else if(staff){
      const g=staffFor(state);
      if(!g||g.source!==action.source||!nextSteps(g).includes(action.step)||action.confirmed!=='yes')return;
    }else if(simulation){
      const g=gridFor(state);
      if(!g||g.stage>=4||action.confirmed!=='yes'||action.source!==g.source||action.step!==gridSteps[g.stage]||
        (g.stage<2?action.proof!==undefined:!gridPage||gridPage.kind!==action.step||gridPage.proof!==action.proof))return;
    }else if(accounts){
      const a=accountsFor(state);
      if(!a||staffAccounts!==(a===state.staffAccounts)||action.confirmed!=='yes'||a.source!==action.source||
         a.prior!==action.prior||a.confirmed!==withdrawing)return;
    }else if(state.approved)return;
    const approval=action.operation==='approve'||action.operation==='staffApprove';
    if(approval&&(!readyForApproval()||(action.operation==='staffApprove')!==(state.finalApproval.staff===true)||action.confirmed!=='yes'||
      action.sequence!==state.corrections.sequence))return;
    busy=true;
    group.replaceChildren(node('p','Saving review…'));
    try{
      const revision=state.revision;
      const next=current(await read('',{revision,...action}));
      if(!valid(view))return;
      if(stc){
        const s=stcFor(next),before=state.staffStc;
        if(!s||next.revision!==revision||s.source===before.source||s.sequence!==before.sequence+1||s.lastId!==action.id||
           (action.step==='electrician'?(s.electrician!==action.payload.electrician||s.other!==action.payload.other||
             s.reference||s.lockedAt||(action.payload.file&&s.correction?.id!==action.id)):
             s.electrician!==before.electrician||s.other!==before.other||
             (action.step==='createSTC'?s.reference!==action.payload.reference||s.proof?.id!==action.id||s.lockedAt||
               !sameEvidence(s.evidence,action.payload.evidence):
               !s.lockedAt||s.reviewedPage!==action.payload.page||s.reference!==before.reference||
               s.proof?.id!==before.proof.id||s.proof.digest!==before.proof.digest||!sameEvidence(s.evidence,before.evidence))))throw Error();
        delete route.reviewPosition.staffDraft;
      }else if(staff){
        const g=staffFor(next);
        const expected=action.step==='approval'?action.payload:state.staffGrid;
        if(!g||next.revision!==revision||g.stage!==state.staffGrid.stage+1||g.history.at(-1)?.id!==action.id||
           g.number!==expected.number||g.approvalDate!==expected.approvalDate||
           g.history.at(-1).operation!==action.step||state.staffGrid.history.some((h,i)=>g.history[i].id!==h.id))throw Error();
        delete route.reviewPosition.staffDraft;
      }else if(simulation){
        const g=gridFor(next);
        if(!g||next.revision!==revision||g.stage!==state.grid.stage+1||g.history.at(-1)?.id!==action.id||
           state.grid.history.some((h,i)=>g.history[i].id!==h.id))throw Error();
      }else if(accounts){
        const a=accountsFor(next);
        if(!a||staffAccounts!==(a===next.staffAccounts)||next.revision!==revision||a.source!==action.source||
           a.prior!==action.id||a.confirmed===withdrawing)throw Error();
      }else if(action.operation==='correction'){
        const c=next.corrections,last=c?.history?.at(-1);
        if(next.revision!==revision||c?.verified!==true||c.sequence!==action.sequence+1||
           last?.item!==action.item||last.operation!==action.action||last.note!==action.note)throw Error();
      }else if(action.operation==='exception'){
        const item=next.exceptions[action.index];
        if(next.revision!==revision||item.sequence!==action.sequence+1||item.verified!==action.verify)throw Error();
      }else if(next.revision!==revision+1)throw Error();
      if(approval&&(!next.approved||next.corrections?.sequence!==action.sequence||
         (action.operation==='staffApprove')!==(next.finalApproval.staff===true)))throw Error();
      state=next;shown=gridPage=null;draw();
    }catch{unavailable();}
    finally{busy=false;}
  }
  async function reviewTag(assessment){
    if(!route.reviewPosition||!assessment?.revision||!globalThis.crypto?.subtle)return null;
    // An equality check for navigation only. No API accepts this value.
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(assessment.binding));
    return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  async function pageData(file,page){
    const data=await read('/file/'+file+'/'+page);
    if(!valid(view)||data.page!==page||!Number.isInteger(data.pages)||data.pages<page||data.pages>500||
       !data.image?.startsWith('/9j/')||!data.proof)throw Error();
    const image=node('img');
    image.alt=state.files[file].label+', page '+page;
    image.src='data:image/jpeg;base64,'+data.image;
    await image.decode();
    if(!valid(view))throw Error();
    return {data,image};
  }
  async function revisit(assessment,positions,required,file){
    const refs=new Map();
    let comparison;
    // Only revisit pages previously seen in this unchanged review. Each
    // request rechecks the live assignment before and after rendering.
    for(const [slot,page] of positions.pages){
      if(slot===file)continue;
      if(!Number.isInteger(page)||page<1||page>500||
         !(required?.files.includes(slot)||(slot===0&&positions.compare)))throw Error();
      const {data}=await pageData(slot,page);
      const proofs=new Map();
      for(const p of data.assessmentProofs??[]){
        if(!assessmentToken(p.proof)||proofs.has(p.itemId)||
           !assessment.items.some(i=>i.itemId===p.itemId&&i.state===null))throw Error();
        proofs.set(p.itemId,p.proof);
      }
      if(required?.files.includes(slot)){
        if(!proofs.has(required.itemId))throw Error();
        refs.set(slot,{file:slot,page,proof:proofs.get(required.itemId)});
      }
      if(slot===0&&positions.compare){
        const signed=new Map([...proofs].filter(([id])=>compareSigned(id,assessment)));
        if(!signed.size)throw Error();
        comparison={assessment,page,refs:signed};
      }
    }
    return {comparison,requiredPages:{assessment,refs}};
  }
  async function open(file,page,restore=null){
    if(!valid(view)||!state||busy)return;
    let prior=shown?.comparison,viewed=shown?.requiredPages;
    busy=true;shown=gridPage=null;
    group.replaceChildren(node('p','Opening document…'));
    try{
      const assessment=assessmentFor(state),tag=await reviewTag(assessment);
      const required=assessment?.items.find(item=>item.itemId==='mandatory-documents'&&item.state===null);
      const resume=tag&&restore?.tag===tag;
      if(resume){
        const fresh=await revisit(assessment,restore,required,file);
        prior=fresh.comparison;viewed=fresh.requiredPages;
      }
      if(!valid(view))return;
      const {data,image}=await pageData(file,page);
      if(!valid(view))return;
      shown={file,page,pages:data.pages,image,proof:data.proof};
      const proofs=data.assessmentProofs,doc=state.files[file];
      const signed=file===0&&doc.type==='application/pdf';
      const support=Number.isInteger(file)&&file>0&&file<=7&&
        ['Identification','Electricity Bill','PV Design','Battery Location','Strata Approval','Site Legend'].includes(doc.label)&&
        ['application/pdf','image/jpeg','image/png'].includes(doc.type)&&state.files.filter(f=>f.label===doc.label).length===1;
      if((signed||support)&&doc.index===file&&assessment?.revision>0&&Array.isArray(proofs)&&
         proofs.length&&proofs.length<=assessment.items.length&&
         proofs.every(p=>p&&Object.keys(p).sort().join(',')==='itemId,proof'&&assessmentToken(p.proof)&&
           assessment.items.some(item=>item.itemId===p.itemId&&item.state===null))&&
         new Set(proofs.map(p=>p.itemId)).size===proofs.length&&new Set(proofs.map(p=>p.proof)).size===proofs.length){
        shown.assessmentProofs=new Map(proofs.map(p=>[p.itemId,p.proof]));
        // Retain only original page references needed for the current comparisons.
        // Closing, saving or remounting the review discards them with the viewer.
        if(signed&&(!restore||resume)){
          const refs=new Map([...shown.assessmentProofs].filter(([id])=>compareSigned(id,assessment)));
          if(refs.size)shown.comparison={assessment,page,refs};
        }else if(support&&['Identification','Electricity Bill','Strata Approval'].includes(doc.label)&&prior?.assessment===assessment)
          shown.comparison=prior;
      }
      if((!restore||resume)&&assessment?.revision>0&&required&&mandatoryDocuments(state,required)){
        const refs=viewed?.assessment===assessment?viewed.refs:new Map();
        const proof=shown.assessmentProofs?.get(required.itemId);
        if(required.files.includes(file)){
          if(assessmentToken(proof))refs.set(file,{file,page,proof});
          else refs.clear();
        }
        shown.requiredPages={assessment,refs};
      }
      if(tag){
        const pages=new Map();
        for(const ref of shown.requiredPages?.refs.values()??[])pages.set(ref.file,ref.page);
        if(shown.comparison)pages.set(0,shown.comparison.page);
        if(pages.size)shown.positions={tag,pages:[...pages],compare:Boolean(shown.comparison)};
      }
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
  // A Windows file picker can blur the window. Keep the panel cleared while it is
  // away. Even a successful selection goes through a fresh session and order read.
  function pickStaffFile(kind,draft){
    if(!valid(view)||busy||staffPicker||route.reviewPosition.staffDraft!==draft)return;
    const input=node('input'),position=route.reviewPosition;
    input.type='file';input.accept='.pdf,.jpg,.jpeg,.png';input.hidden=true;
    document.body.append(input);
    const dispose=()=>{
      clearTimeout(timeout);input.remove();input.onchange=input.oncancel=null;
      staffPicker=undefined;
    };
    function finish(){
      if(staffPicker?.dispose!==dispose)return;
      const file=input.files?.[0];
      if(file){
        draft.error=(!/^[a-z0-9][a-z0-9_(). -]{0,119}[.](pdf|png|jpe?g)$/i.test(file.name)||file.name.includes('..'))
          ?'Use a PDF, JPG or PNG. Start the filename with a letter or digit. Use up to 120 characters before the extension, with no double dots.':
          file.size<100||file.size>3145728?'Select a document between 100 bytes and 3 MiB.':'';
        if(draft.error)delete draft.files[kind];else draft.files[kind]=file;
      }
      dispose();
      void mount(undefined,position);
    }
    const timeout=setTimeout(()=>{dispose();blocked('Session expired. Sign in again.');},Math.max(0,deadline-Date.now()));
    staffPicker={dispose};
    input.onchange=input.oncancel=finish;
    input.click();
  }
  function showStaffGrid(){
    const g=staffFor(state),position=route.reviewPosition;
    if(!position)return;
    if(!g){delete position.staffDraft;return;}
    const anchor=node('section'),viewer=node('div'),actions=node('div');
    const statuses=['Waiting for welcome','Waiting for welcome','New Order','Grid Applied','Grid Approved','Grid Approved','Client contact recorded'];
    const previous=position.staffDraft,stc=stcFor(state);
    if(!previous||previous.source!==g.source||previous.stage!==g.stage||previous.revision!==state.revision||
       previous.stcSource!==stc?.source||previous.stcSequence!==stc?.sequence){
      position.staffDraft={revision:state.revision,source:g.source,stage:g.stage,files:{},workType:'',number:'',approvalDate:'',australia:false,
        stcSource:stc?.source,stcSequence:stc?.sequence,electrician:stc?.electrician??'',other:stc?.other??'',
        reference:'',kind:'',creator:'',owner:'',completed:''};
      if(previous)anchor.append(node('p','The order changed. Check the current details and select the evidence again.'));
    }
    const draft=position.staffDraft;
    const active=()=>valid(view)&&anchor.isConnected&&state?.staffGrid===g&&position.staffDraft===draft;
    anchor.append(node('h4','Welcome and Grid · Staff review'),
      node('p','Record messages already sent outside the CRM. This page sends nothing and does not verify delivery.'),
      details([['Grid Status',statuses[g.stage]],['Work Type',g.workType],['Approval Number',g.number],
        ['NMI',g.nmi],['Grid Provider',g.provider],['Grid Approval Date',g.approvalDate&&formatCrmDate(g.approvalDate)]]));
    for(const h of g.history)anchor.append(node('p',staffNames[h.operation]+' · Recorded '+formatCrmDate(h.at)));
    let stcPage=null,refreshLock=null,cancelLock=null;
    function clearStaffPage(){
      letter=stcPage=stcComparison=null;
      cancelLock?.();refreshLock?.();updateLetterMatch?.();
      for(const update of stcMatches.values())update();
    }
    function canLock(){
      return active()&&stc&&state.staffStc===stc&&!stc.lockedAt&&stcPage?.image.isConnected&&
        stcPage.file===stc.proof&&draft.electrician===stc.electrician&&draft.other===stc.other&&
        !draft.reference&&!draft.kind&&!draft.creator&&!draft.owner&&!draft.completed&&!draft.files.proof;
    }
    async function viewFile(file,page){
      if(!active()||busy)return;
      busy=true;clearStaffPage();viewer.replaceChildren(node('p','Opening document…'));
      try{
        const isStc=stc&&(file===stc.proof||file===stc.correction);
        const data=await read('',isStc?{operation:'staffStcFile',revision:state.revision,source:stc.source,id:file.id,page}:
          {operation:'staffGridFile',revision:state.revision,source:g.source,kind:file.kind,page});
        if(!active())return;
        if(data.page!==page||!Number.isInteger(data.pages)||data.pages<page||data.pages>500||
           !data.image?.startsWith('/9j/'))throw Error();
        const image=node('img');
        image.alt=file.filename+', page '+page;image.src='data:image/jpeg;base64,'+data.image;
        await image.decode();
        if(!active())return;
        viewer.replaceChildren(node('p',file.filename+' · Page '+page+' of '+data.pages));
        if(page>1)viewer.append(button('Previous page',()=>viewFile(file,page-1)));
        if(page<data.pages)viewer.append(button('Next page',()=>viewFile(file,page+1)));
        viewer.append(button(isStc?'Close STC evidence':'Close Grid evidence',()=>{
          viewer.replaceChildren();clearStaffPage();
        }),image);
        if(isStc&&file===stc.proof&&!stc.lockedAt&&assessmentToken(data.lockProof)){
          stcPage={file,page,image,proof:data.lockProof};refreshLock?.();
        }else if(isStc&&file===stc.proof&&stc.lockedAt&&stcMatches.size){
          const rows=data.assessmentProofs;
          if(Array.isArray(rows)&&rows.length&&rows.length<=stcFields.size&&
             rows.every(p=>p&&Object.keys(p).sort().join(',')==='itemId,proof'&&assessmentToken(p.proof)&&
               stcFields.has(p.itemId)&&state.assessment.items.some(i=>i.itemId===p.itemId&&i.state===null))&&
             new Set(rows.map(p=>p.itemId)).size===rows.length&&new Set(rows.map(p=>p.proof)).size===rows.length){
            const proofs=new Map(rows.map(p=>[p.itemId,p.proof]));
            stcComparison={page,proofs,image,file,stc,assessment:state.assessment};
            for(const update of stcMatches.values())update();
          }
        }else if(!isStc&&file.kind==='approval'&&updateLetterMatch&&assessmentToken(data.assessmentProof)){
          letter={page,proof:data.assessmentProof,image,file,grid:g,assessment:state.assessment};
          updateLetterMatch();
        }
      }catch{if(active())unavailable();}
      finally{busy=false;}
    }
    for(const f of g.files)anchor.append(button(fileNames[f.kind]+' · '+f.filename,()=>viewFile(f,1)));
    anchor.append(viewer,actions);group.append(anchor);
    if(g.stage===6&&!stc)return;
    const form=node('fieldset'),preview=node('div'),message=node('p',draft.error);
    message.setAttribute('role','alert');
    const application=g.stage===2,approval=g.stage===3,endeavour=/endeavour/i.test(g.provider);
    const fileKinds=()=>application?['application',...(draft.workType==='Complex'?['vrc','legend','sld']:[])]:approval?['approval']:[];
    const evidenceLabels={...fileNames,proof:'Supporting evidence',correction:'Proof of BridgeSelect update'};
    function attachments(kinds){
      const inputs=node('div');
      for(const kind of kinds){
        const row=node('div');
        row.append(button('Attach '+evidenceLabels[kind],()=>pickStaffFile(kind,draft)),
          node('span',draft.files[kind]?.name??' Required'));
        inputs.append(row);
      }
      return inputs;
    }
    if(stc){
      const name=electricianName(stc),needsCorrection=!!(stc.reference||stc.correction);
      const facts=e=>details([['Platform',e.platform],['Evidence type',e.kind],['Creator',e.creator],
        ['Responsible person',e.owner],['Completed (Sydney)',stcLocal(Date.parse(e.completedAt)).replace('T',' ')]]);
      actions.append(node('h4','STC Progress'),details([['Allocated electrician',name],['Application reference',stc.reference]]));
      if(stc.evidence)actions.append(facts(stc.evidence));
      if(stc.lockedAt)actions.append(node('p','Electrician locked · '+name+' · '+formatCrmDate(stc.lockedAt)+' · Reviewed page '+stc.reviewedPage));
      for(const key of ['proof','correction']){
        const file=stc[key];
        if(file)actions.append(button(evidenceLabels[key]+' · '+file.filename,()=>viewFile(file,1)));
      }
      const choice=select('Allocated electrician',['',...electricians]),label=node('label','Allocated electrician ');
      choice.value=draft.electrician;
      choice.onchange=()=>{draft.electrician=choice.value;delete draft.files.correction;draw();};
      label.append(choice);form.append(label);
      if(draft.electrician==='Other'){
        const label=node('label','Other name '),other=node('input');
        other.maxLength=100;other.value=draft.other;
        other.oninput=()=>{draft.other=other.value;delete draft.files.correction;update();};
        label.append(other);form.append(label);
      }
      const controls=node('div');
      form.append(controls);
      function update(){
        refreshLock=null;
        controls.replaceChildren();
        const selected=electricianName(draft).trim();
        if(!selected||selected.toLowerCase()!==name?.toLowerCase()){
          if(needsCorrection)controls.append(node('p','Changing the electrician clears the BridgeSelect reference and electrician lock. Attach fresh proof of the update.'),
            attachments(['correction']));
          controls.append(button('Save allocation',()=>{
            if(!stcText(selected,100)){message.textContent='Choose an electrician and enter a name if you selected Other.';return;}
            confirmStep('electrician',{electrician:draft.electrician,other:draft.electrician==='Other'?selected:''},
              needsCorrection?['correction']:[],[node('strong','Allocate '+selected+'?'),
                node('p',needsCorrection?'This clears the current reference and lock. Save the new BridgeSelect record before locking again.':'Save this allocation?')]);
          }));
          return;
        }
        const lock=node('div');
        refreshLock=()=>{
          lock.replaceChildren();
          if(!canLock())return;
          const current=stcPage;
          lock.append(button('Lock electrician',()=>{
            if(!canLock()||current!==stcPage)return;
            confirmStep('lockElectrician',{page:current.page,proof:current.proof},[],[
              node('strong','Lock electrician · '+name+'?'),facts(stc.evidence),
              node('p','Confirm page '+current.page+' of the BridgeSelect '+stc.evidence.kind+' matches this job, reference '+
                stc.reference+', electrician '+name+' and the recorded details. This records the allocation only.')]);
          }));
        };
        function field(key,title,max){
          const label=node('label',title+' '),input=key==='kind'?select(title,['','export','screenshot']):node('input');
          if(key==='completed'){input.type='datetime-local';input.step='60';}
          if(max)input.maxLength=max;
          input.value=draft[key];input.required=true;
          input[key==='kind'?'onchange':'oninput']=()=>{draft[key]=input.value;refreshLock();};
          label.append(input);return label;
        }
        if(stc.proof&&!stc.lockedAt)controls.append(node('p','Open the saved supporting evidence to review the electrician before locking.'),lock);
        controls.append(node('p',stc.proof?'Replace the BridgeSelect record':'Record an existing BridgeSelect export or screenshot.'),
          field('reference','Application reference',150),field('kind','Evidence type'),field('creator','Creator',100),
          field('owner','Responsible person',100),field('completed','Completed (Sydney)'),attachments(['proof']),button('Save BridgeSelect record',()=>{
          const value=draft.reference.trim();
          if(!stcFact(value,150)){message.textContent='Enter a valid application reference of up to 150 characters.';return;}
          const evidence={platform:'Bridgeselect',kind:draft.kind,creator:draft.creator.trim(),owner:draft.owner.trim(),
            completedAt:stcInstant(draft.completed)};
          if(!evidence.completedAt){message.textContent='Enter the recorded Sydney completion time. Future, skipped or repeated minutes cannot be used.';return;}
          if(!stcEvidence(evidence)){message.textContent='Select export or screenshot and enter the recorded creator and responsible person.';return;}
          confirmStep('createSTC',{reference:value,evidence},['proof'],[node('strong','Save BridgeSelect record · '+value+' · '+name+'?'),facts(evidence),
            node('p',stc.proof?'Replacing the evidence clears the electrician lock.':'Review the reference and supporting evidence.')]);
        }));
        refreshLock();
      }
      update();
      actions.append(node('p','PDF, JPG or PNG · Up to 3 MiB.'),form,message,preview);
      return;
    }
    if(application){
      const type=select('Work Type',['','Standard','Complex']),label=node('label','Work Type ');
      type.value=draft.workType;label.append(type);form.append(label);
      type.onchange=()=>{draft.workType=type.value;draw();};
      if(endeavour){
        const label=node('label'),box=node('input');box.type='checkbox';box.checked=draft.australia;
        box.onchange=()=>{draft.australia=box.checked;};
        label.append(box,document.createTextNode(' Lodged from Australia'));form.append(label);
      }
    }else if(approval){
      const label=node('label','Approval Number '),number=node('input');number.maxLength=80;number.value=draft.number;
      number.oninput=()=>{draft.number=number.value;};label.append(number);form.append(label);
      const dateLabel=node('label','Grid Approval Date (from letter) '),date=node('input');
      date.type='date';date.required=true;date.max=sydneyDay();date.value=draft.approvalDate;
      date.oninput=()=>{draft.approvalDate=date.value;};dateLabel.append(date);form.append(dateLabel);
    }
    if(application||approval)form.append(node('p','PDF, JPG or PNG · Up to 3 MiB in total.'),attachments(fileKinds()));
    function review(step){
      if(!active()||busy)return;
      if(application&&!draft.workType){message.textContent='Choose the work type.';return;}
      if(application&&endeavour&&!draft.australia){message.textContent='Confirm lodgement from Australia for Endeavour.';return;}
      const number=draft.number.trim();
      if(approval&&!approvalNumber(number)){
        message.textContent='Enter the approval number starting with a letter or digit. Use only letters, digits, spaces, dots, slashes, underscores or hyphens.';return;
      }
      if(approval&&!approvalDay(draft.approvalDate)){
        message.textContent='Enter the date on the Grid Approval Letter, no later than today in Sydney.';return;
      }
      const payload=application?{workType:draft.workType,australia:draft.australia}:approval?{number,approvalDate:draft.approvalDate}:{};
      confirmStep(step,payload,fileKinds(),[node('strong','Review status change'),
        node('p',statuses[g.stage]+' → '+statuses[g.stage+1]),
        node('p',application?'Record submitted application · '+payload.workType+(payload.australia?' · Lodged from Australia':''):
          approval?'Confirm Grid approval · '+number+' · '+formatCrmDate(payload.approvalDate):'Record '+staffNames[step]+' as already sent outside the CRM?')]);
    }
    function confirmStep(step,payload,kinds,rows){
      if(!active()||busy||form.disabled)return;
      const files=kinds.map(kind=>({kind,file:draft.files[kind]}));
      if(files.some(f=>!f.file)){message.textContent='Attach each required document.';return;}
      if(files.reduce((total,f)=>total+f.file.size,0)>3145728){message.textContent='Choose files totalling 3 MiB or less.';return;}
      message.textContent='';form.disabled=true;
      preview.replaceChildren(...rows);
      for(const f of files)preview.append(node('p',evidenceLabels[f.kind]+' · '+f.file.name));
      const yes=button('Yes',async()=>{
        if(!active()||busy||!yes.isConnected)return;
        busy=true;yes.disabled=cancel.disabled=true;
        try{
          const encoded=await Promise.all(files.map(async({kind,file})=>{
            const bytes=new Uint8Array(await file.arrayBuffer());
            const marker=/\.pdf$/i.test(file.name)?[37,80,68,70,45]:/\.png$/i.test(file.name)?
              [137,80,78,71,13,10,26,10]:[255,216,255];
            if(bytes.length!==file.size||marker.some((v,i)=>v!==bytes[i]))throw Error();
            let binary='';
            for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
            if(stc&&(stc.proof||stc.correction)){
              const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
              if(digest===stc.proof?.digest||digest===stc.correction?.digest)throw Error();
            }
            return {...(stc?{}:{kind}),filename:file.name,content:btoa(binary)};
          }));
          if(new Set(encoded.map(f=>f.content)).size!==files.length)throw Error();
          if(stc&&files.length)payload.file=encoded[0];
          else if(files.length)payload.files=encoded;
        }catch{
          message.textContent='Select a different readable PDF, JPG or PNG for each document. Check that each filename matches its file type.';
          preview.replaceChildren();form.disabled=false;return;
        }finally{busy=false;}
        if(step==='lockElectrician'&&(!canLock()||stcPage.page!==payload.page||stcPage.proof!==payload.proof)){
          cancelLock?.();return;
        }
        if(active())return save({operation:stc?'staffStc':'staffGrid',step,source:stc?.source??g.source,id:crypto.randomUUID(),confirmed:'yes',payload});
      });
      const cancel=button('Cancel',()=>{preview.replaceChildren();form.disabled=false;cancelLock=null;});
      if(step==='lockElectrician')cancelLock=cancel.onclick;
      preview.append(yes,cancel);
    }
    for(const step of nextSteps(g))form.append(button(application||approval?'Review status change':'Record '+staffNames[step]+' sent',()=>review(step)));
    actions.append(form,message,preview);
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
  function amendmentFor(data){
    const a=data.amendment;
    if(!a||typeof a!=='object'||Array.isArray(a)||
       Object.keys(a).sort().join(',')!=='answered,finalized,proposed,revision,stage'||
       !Number.isSafeInteger(a.revision)||a.revision<0||!Number.isInteger(a.answered)||a.answered<0||a.answered>45||
       typeof a.finalized!=='boolean'||(a.finalized&&a.answered!==45)||
       !Number.isSafeInteger(a.proposed)||a.proposed<0||a.proposed>2||
       !['assessment','proposed','uploaded','prepared'].includes(a.stage)||
       (a.stage==='assessment'?a.proposed!==0:!a.finalized||!a.proposed))return;
    // Amendment scope is independent of staff final approval. Never display it
    // alongside trial controls or for a trial order.
    if(data.grid!=null||data.accounts!=null||data.finalApproval?.staff===false||
       ((data.canApprove||data.approved)&&data.finalApproval?.staff!==true)||
       [record.saleId,record.clientId].some(id=>typeof id==='string'&&/^(QA-|HIST-TEST-|(YEG|PL)-9000[0-9]{3}$)/i.test(id.trim())))return;
    return a;
  }
  function assessmentToken(value){
    return typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
  }
  const assessmentNote=value=>typeof value==='string'&&value.length>0&&value===value.trim()&&[...value].length<=1500;
  const assessmentTime=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&
    Number.isFinite(Date.parse(value))&&new Date(value.slice(0,10)).toISOString().slice(0,10)===value.slice(0,10);
  function assessmentReplies(rows){
    return Array.isArray(rows)&&rows.every((v,i)=>v&&Object.keys(v).sort().join(',')==='at,response,sequence'&&
      v.sequence===i+1&&assessmentTime(v.at)&&assessmentNote(v.response)&&
      (!i||Date.parse(rows[i-1].at)<=Date.parse(v.at)));
  }
  function sameReplies(before,after){
    return before.length===after.length&&before.every((v,i)=>v.sequence===after[i].sequence&&
      v.at===after[i].at&&v.response===after[i].response);
  }
  function savedResolutions(before,after,reason){
    const prior=before.resolutions,rows=after.resolutions;
    if(rows.length!==prior.length+Number(reason!==undefined)||!prior.every((v,i)=>v.request===rows[i].request&&
       v.reason===rows[i].reason&&v.at===rows[i].at&&sameReplies(v.responses,rows[i].responses)))return false;
    if(reason===undefined)return true;
    const last=rows.at(-1);
    return last.request===before.revisionNote&&last.reason===reason&&sameReplies(before.responses,last.responses);
  }
  const comparisonItems=new Set(['field-Legal Name','client-address','stc-site']);
  const strataId='field-Strata Managed';
  const compareSigned=(id,s)=>comparisonItems.has(id)||(id===strataId&&s.items.some(i=>i.itemId===id&&i.strata==='Yes'));
  const designFiles=new Map([['pv-design','PV Design'],['battery-location','Battery Location']]);
  const assessmentFields=['Email 1','Contact 1','Site Type','System Type','Phase Type','Roof Type','Height','NMI','Building Type','Strata Managed'];
  const productFields=new Map([['pv-match','PV Match'],['battery-match','Battery Match'],
    ['racking-match','Racking Match'],['extra-product-match','Extra Product Match']]);
  const stcFields=new Map([['stc-correct','STC Correct'],['stc-electrician','STC Electrician Correct'],['stc-product','STC Product Correct'],
    ['stc-client','STC Client Details Correct'],['stc-site','STC Site Details Correct']]);
  const priceFields=new Map([['price-Total Price','Total Price'],['price-OFP Balance','OFP Balance'],
    ['price-Extra Balance','Extra Balance'],['price-Deposit','Deposit'],['final-balance','Balance Price Correct']]);
  const extraFields=new Map([['extras-given','Extra Given'],['extras-match','Extras Match']]);
  const exclusions=new Map([
    ...['pv-design','pv-match','racking-match'].map(id=>[id,['PV','PV']]),
    ...['battery-location','battery-match'].map(id=>[id,['Battery','battery']]),
    ['ev-location',['EV','EV charger']],['extra-product-match',['EV','EV charger and cabinet']]
  ]);
  const notApplicable=item=>extraFields.has(item.itemId)||Object.hasOwn(item,'unsoldReason');
  const matchedState=state=>state==='Checked'||state==='Not Applicable';
  const instructions='Site Instructions / Rep Advice';
  const assessmentLabels=new Map([['field-Legal Name','Legal Name'],['client-address','Location, Suburb, Postcode'],
    ['signed-status','Contract Signed'],...assessmentFields.map(field=>['field-'+field,field]),
    ['inspection-done','Inspection Done'],['grid-approval','Grid Approval Done'],...Array.from(designFiles,([id,label])=>[id,label+' Approved']),
    ['ev-location','EV charger Location'],...productFields,...stcFields,...priceFields,...extraFields,
    ['mandatory-documents','Mandatory Document Match'],['field-'+instructions,instructions]]);
  const assessmentIds=[...assessmentLabels.keys()];
  const fieldLabel=item=>assessmentLabels.get(item.itemId);
  const signedText=(value,max=300)=>typeof value==='string'&&value.trim()&&[...value].length<=max&&
    !/^(unknown|n\/a|not applicable|unavailable|-|—|not given|not supplied|optional · not supplied|not selected|not used|awaiting|select yes or no|no instructions recorded)$/i.test(value.trim());
  const signedDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
    Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  // The equipment check preserves original group names. Use the same exact
  // group mapping as the amendment source without combining repeated lines.
  const productGroups=new Map([
    ...['Panel','Panels','Solar panel','Inverter 1','Inverter 2'].map(label=>[label,'pv-match']),
    ['Battery','battery-match'],['Battery storage','battery-match'],
    ['Racking','racking-match'],['Racking Kits','racking-match'],
    ['Cabinet','extra-product-match'],['EV Charger','extra-product-match']
  ]);
  const quantityFields=new Map([['Panel','No Of Panels'],['Battery','No Of Battery'],
    ['Racking Kits','No Of Racking Kits'],['Cabinet','No Of Cabinet']]);
  function signedProducts(data,item){
    const checks=data.checks.filter(check=>check.id==='equipment'),signed=record.signed?.products;
    const sections=checks.length===1?checks[0].sections:null;
    if(!Array.isArray(sections)||!Array.isArray(signed)||!sections.length||signed.length!==sections.length)return null;
    const lines=[];
    let panels=false;
    for(const [index,section] of sections.entries()){
      const group=section?.label,source=signed[index],kind=productGroups.get(group);
      if(!kind||!source||source.group!==group)return null;
      if(['Panel','Panels','Solar panel'].includes(group))panels=true;
      if(item.itemId!=='stc-product'&&kind!==item.itemId)continue;
      if(!Array.isArray(section.values)||!section.values.every(row=>Array.isArray(row)&&row.length===2))return null;
      const values=new Map(section.values),name=values.get('Name'),quantity=values.get(quantityFields.get(group)??'Quantity');
      const capacity=values.get('Capacity'),hasCapacity=values.has('Capacity');
      if(values.size!==section.values.length||values.size!==(hasCapacity?3:2)||!signedText(name)||source.name!==name||
         !Number.isSafeInteger(quantity)||quantity<=0||quantity!==source.quantity||
         capacity!==(source.capacity??undefined))return null;
      if(hasCapacity&&!signedText(capacity))return null;
      if(kind!=='racking-match'&&(!hasCapacity||!/^\d+(?:\.\d+)? *(W|kW|Wh|kWh|VA|kVA|Ah)$/i.test(capacity.trim())||
         !Number.isFinite(parseFloat(capacity))||parseFloat(capacity)<=0))return null;
      lines.push(group+' · '+name+' × '+quantity+(hasCapacity?' · '+capacity.trim():''));
    }
    if(!lines.length||(!panels&&['pv-match','racking-match'].includes(item.itemId)))return null;
    return lines.join(' / ');
  }
  function signedPriceValue(data,item){
    // The five signed comparisons are one set. An earlier upload's OFP Price
    // cannot stand in for a missing balance, even if the amounts happen to agree.
    const signed=record.signed,checks=data.checks.filter(check=>check.id==='price');
    if((priceFields.has(item.itemId)&&![...priceFields.keys()].every(id=>data.assessment.items.some(row=>row.itemId===id)))||
       signed?.kind!=='Approved Submission'||!Array.isArray(signed.outstanding)||signed.outstanding.length||
       !Array.isArray(signed.extras)||signed.extras.length||checks.length!==1)return null;
    const {values,sections}=checks[0];
    if(!Array.isArray(sections)||sections.length||!Array.isArray(values)||
       !values.every(row=>Array.isArray(row)&&row.length===2&&typeof row[0]==='string'))return null;
    const terms=new Map(values),mode=terms.get('OFP Pay Mode'),notes=terms.get('Payment Notes');
    if(terms.size!==values.length||!['Cash','Bank','Bank + Cash'].includes(mode)||mode!==signed.paymentMethod||
       (notes!=null&&(typeof notes!=='string'||!notes.trim()||[...notes].length>1500)))return null;
    const cents=new Map();
    for(const key of ['Total Price','STC Value','OFP Price','Discount Applied','Deposit','OFP Balance',
      'Total Extras','Extras Included / Discount','Extra Balance','Final OFP Balance']){
      const value=terms.get(key);
      if(typeof value!=='number')return null;
      const amount=Math.round(value*100);
      if(!Number.isSafeInteger(amount)||amount<0||amount>99999999999999||amount/100!==value)return null;
      cents.set(key,amount);
    }
    const balance=cents.get('OFP Balance'),extra=cents.get('Extra Balance'),final=cents.get('Final OFP Balance');
    if(cents.get('Total Price')!==signed.priceCents||cents.get('STC Value')!==signed.stcCents||
       cents.get('OFP Price')!==signed.ofpCents||cents.get('Deposit')!==record.contractDepositCents||
       balance!==signed.priceCents-signed.stcCents-cents.get('Discount Applied')-record.contractDepositCents||
       cents.get('Total Extras')!==0||cents.get('Extras Included / Discount')!==0||extra!==0||final!==balance+extra)return null;
    if(extraFields.has(item.itemId))return 'Signed order lists no extras and all extras amounts are zero.';
    if(item.itemId!=='final-balance')return money(cents.get(fieldLabel(item)));
    return 'OFP Balance '+money(balance)+' · Extra Balance '+money(extra)+' · Final OFP Balance '+money(final)+
      ' · OFP Pay Mode '+mode+(notes==null?'':' · Payment Notes · '+notes);
  }
  function soldDocuments(){
    const {products,systemType}=record.signed??{};
    if(!Array.isArray(products)||!products.length||typeof systemType!=='string'||
       !products.every(p=>productGroups.has(p?.group)&&Number.isSafeInteger(p.quantity)&&p.quantity>0))return null;
    const panels=products.some(p=>['Panel','Panels','Solar panel'].includes(p.group));
    const battery=products.some(p=>productGroups.get(p.group)==='battery-match');
    if(systemType.includes('PV')!==panels||systemType.includes('Battery')!==battery)return null;
    const labels=['Signed Contract','Identification','Electricity Bill'];
    if(panels)labels.push('PV Design');
    if(battery)labels.push('Battery Location');
    return labels;
  }
  function excludedProduct(data,item){
    const rule=exclusions.get(item.itemId),labels=soldDocuments();
    if(!rule||!labels||item.unsoldReason!=='Signed system and product schedule exclude '+rule[1]+'.')return null;
    const {systemType,products}=record.signed;
    if(!salesSystemTypes.includes(systemType)||systemType.includes(rule[0])||
       (item.itemId==='extra-product-match'&&systemType.includes('Cabinet'))||
       systemType.includes('EV')!==products.some(p=>p.group==='EV Charger')||
       systemType.includes('Cabinet')!==products.some(p=>p.group==='Cabinet')||
       (!systemType.includes('PV')&&products.some(p=>['pv-match','racking-match'].includes(productGroups.get(p.group))))||
       data.files.some(f=>['PV Design','Battery Location'].includes(f.label)&&!labels.includes(f.label)))return null;
    const equipment=data.checks.filter(c=>c.id==='equipment'),sections=equipment.length===1?equipment[0].sections:null;
    if(signedValue(data,{itemId:'field-System Type'})!==systemType||!Array.isArray(sections)||sections.length!==products.length||
       !products.every((p,i)=>signedText(p.name)&&p.group===sections[i]?.label))return null;
    return item.unsoldReason;
  }
  function designDocument(data,item){
    const label=designFiles.get(item.itemId);
    if(!soldDocuments()?.includes(label))return null;
    const index=data.files.findIndex(f=>f.label===label),doc=data.files[index];
    return index>0&&index<=7&&doc.index===index&&data.files.filter(f=>f.label===label).length===1&&
      ['application/pdf','image/jpeg','image/png'].includes(doc.type)?doc:null;
  }
  function mandatoryDocuments(data,item){
    const labels=soldDocuments();
    if(!labels)return null;
    if(!Array.isArray(item.files)||item.files.length!==labels.length||item.files[0]!==0||
       !labels.every((label,i)=>{
         const index=item.files[i],doc=data.files[index];
         return Number.isInteger(index)&&index>=0&&index<=7&&doc?.index===index&&doc.label===label&&
           data.files.filter(f=>f.label===label).length===1&&
           (i===0?doc.type==='application/pdf':['application/pdf','image/jpeg','image/png'].includes(doc.type));
       }))return null;
    return labels;
  }
  function signedValue(data,item){
    if(item.itemId===strataId){
      const approvals=data.files.filter(f=>f.label==='Strata Approval'),doc=approvals[0];
      if(item.strata==='No')return approvals.length?null:'No';
      return item.strata==='Yes'&&approvals.length===1&&Number.isInteger(doc.index)&&doc.index>0&&doc.index<=7&&
        data.files[doc.index]===doc&&['application/pdf','image/jpeg','image/png'].includes(doc.type)?'Yes':null;
    }
    if(Object.hasOwn(item,'unsoldReason'))return excludedProduct(data,item);
    if(item.itemId==='ev-location')return null;
    if(stcFields.has(item.itemId)){
      const s=stcFor(data);
      if(!s?.lockedAt)return null;
      if(item.itemId==='stc-electrician')return stcFact(item.assignment,100)&&item.assignment===(s.other||s.electrician)?
        'Current Instructions · '+item.assignment+' · Locked STC · '+(s.other||s.electrician):null;
      if(item.itemId==='stc-product')return signedProducts(data,item);
      if(item.itemId==='stc-client'||item.itemId==='stc-site'){
        const site=item.itemId==='stc-site';
        if(site){
          const bills=data.files.filter(f=>f.label==='Electricity Bill'),bill=bills[0];
          if(bills.length!==1||!Number.isInteger(bill.index)||bill.index<1||bill.index>7||data.files[bill.index]!==bill||
             !['application/pdf','image/jpeg','image/png'].includes(bill.type)||!signedText(record.signed?.location))return null;
        }
        const ids=site?['client-address','field-Site Type','field-Phase Type','field-NMI']:
          ['field-Legal Name','field-Email 1','field-Contact 1'];
        const values=ids.map(itemId=>signedValue(data,{itemId}));
        if(values.some(v=>v===null))return null;
        return ids.map((id,i)=>assessmentLabels.get(id)+' · '+values[i]).join(' · ');
      }
      const e=s.evidence;
      return e.platform+' '+e.kind+' · Creator '+e.creator+' · Responsible person '+e.owner+
        ' · Reference '+s.reference+' · Completed '+stcLocal(Date.parse(e.completedAt)).replace('T',' ')+' (Sydney)';
    }
    if(designFiles.has(item.itemId)){
      const doc=designDocument(data,item);
      return doc?'Check approval evidence in '+doc.label+' against this job and its current products.':null;
    }
    if(item.itemId==='grid-approval'){
      const g=staffFor(data);
      if(!g||g.stage<4||g.provider!==record.signed?.gridProvider||g.nmi!==record.signed?.nmi||
         !/^\d{10}$/.test(g.nmi)||new Set(g.nmi).size<2)return null;
      return 'Grid Approval Date '+formatCrmDate(g.approvalDate)+' · Approval Number '+g.number+
        ' · Grid Provider '+g.provider+' · NMI '+g.nmi;
    }
    if(item.itemId==='mandatory-documents')return mandatoryDocuments(data,item)?.join(' · ')??null;
    if(priceFields.has(item.itemId)||extraFields.has(item.itemId))return signedPriceValue(data,item);
    if(productFields.has(item.itemId))return signedProducts(data,item);
    const signature=item.itemId==='signed-status';
    const field=signature?'Legal Name':fieldLabel(item);
    const area=field==='System Type'?'equipment':field===instructions||item.itemId==='inspection-done'?'instructions':field==='NMI'?'grid':'client';
    const checks=data.checks.filter(check=>check.id===area);
    if(checks.length!==1||!Array.isArray(checks[0].values))return null;
    const readField=key=>{
      const fields=checks[0].values.filter(row=>Array.isArray(row)&&row[0]===key);
      return fields.length===1&&fields[0].length===2?fields[0][1]:null;
    };
    if(item.itemId==='inspection-done'){
      const notes=readField('Site Visit Notes');
      return readField('Site Visit (rep)')==='Visit Done'&&signedText(notes,1500)&&
        !readField('Remote Site Visit (rep)')&&!readField('Remote Visit Notes')&&
        data.files.filter(f=>f.label==='Site Legend').length===1?'Visit Done (rep) · '+notes:null;
    }
    if(item.itemId==='client-address'){
      const address=['Location','Suburb','Postcode'].map(readField);
      if(!address.every(v=>signedText(v))||(record.signed?.location!=null&&record.signed.location!==address[0]))return null;
      return address.join(', ');
    }
    const value=readField(field);
    if(!signedText(value,field===instructions?1500:300))return null;
    if(field==='NMI'&&(!/^\d{10}$/.test(value)||new Set(value).size<2||value!==record.signed?.nmi))return null;
    if(signature){
      if(!signedDay(item.signedOn)||!signedDay(item.submittedOn)||item.signedOn>item.submittedOn||
         !Number.isSafeInteger(record.sourceVersion)||record.sourceVersion<1)return null;
      return 'Legal Name · '+value+' · Signed '+formatCrmDate(item.signedOn)+' · Submission V'+record.sourceVersion+
        ' recorded '+formatCrmDate(item.submittedOn)+' (Sydney). Check the signature, signer and signed date on the original page before selecting Matched.';
    }
    if(field==='Site Type'&&(!['Residential','Commercial'].includes(value)||value!==record.signed?.site))return null;
    if(field==='System Type'&&value!==record.signed?.systemType)return null;
    return value;
  }
  function validFinding(item,revision){
    const keys=item?.itemId==='signed-status'?'binding,itemId,resolutions,responses,revisionNote,signedOn,state,submittedOn':
      item?.itemId==='stc-electrician'?'assignment,binding,itemId,resolutions,responses,revisionNote,state':
      item?.itemId===strataId?'binding,itemId,resolutions,responses,revisionNote,state,strata':
      item?.itemId==='mandatory-documents'?'binding,files,itemId,resolutions,responses,revisionNote,state':
      item&&exclusions.has(item.itemId)&&Object.hasOwn(item,'unsoldReason')?
        'binding,itemId,resolutions,responses,revisionNote,state,unsoldReason':
      'binding,itemId,resolutions,responses,revisionNote,state';
    return item&&Object.keys(item).sort().join(',')===keys&&
      (item.itemId!==strataId||['Yes','No'].includes(item.strata))&&
      assessmentToken(item.binding)&&(notApplicable(item)?[null,'Not Applicable','Revision']:
        [null,'Checked','Needs Fix','Revision']).includes(item.state)&&
      assessmentReplies(item.responses)&&(!item.responses.length||item.state==='Revision')&&
      (item.state==='Revision'?revision>=2&&assessmentNote(item.revisionNote):item.revisionNote===null)&&
      Array.isArray(item.resolutions)&&item.resolutions.every((v,i)=>v&&Object.keys(v).sort().join(',')==='at,reason,request,responses'&&
        assessmentNote(v.request)&&assessmentNote(v.reason)&&assessmentTime(v.at)&&assessmentReplies(v.responses)&&
        v.responses.length&&Date.parse(v.responses.at(-1).at)<=Date.parse(v.at)&&
        (!i||Date.parse(item.resolutions[i-1].at)<=Date.parse(v.at)));
  }
  function assessmentFor(data){
    const a=amendmentFor(data),s=data.assessment;
    if(a?.stage!=='assessment'||a.finalized||data.corrections?.verified!==true||data.exceptions.length||
       !s||Object.keys(s).sort().join(',')!=='binding,items,revision'||!assessmentToken(s.binding)||
       s.revision!==a.revision||s.revision<a.answered+Number(a.answered>0)||
       !Array.isArray(s.items)||!s.items.length||s.items.length>assessmentIds.length)return;
    let index=-1,answered=0;
    const bindings=new Set([s.binding]);
    for(const item of s.items){
      if(!validFinding(item,s.revision)||assessmentIds.indexOf(item.itemId)<=index||bindings.has(item.binding))return;
      index=assessmentIds.indexOf(item.itemId);bindings.add(item.binding);
      if(matchedState(item.state)||item.state==='Needs Fix')answered++;
    }
    if(answered>a.answered||a.answered-answered>45-s.items.length)return;
    return s;
  }
  function matchEvidence(item){
    if(item.itemId==='stc-electrician'){
      const ref=stcComparison,s=stcFor(state),proof=ref?.proofs.get(item.itemId);
      return s?.lockedAt&&ref?.image.isConnected&&ref.assessment===state.assessment&&ref.stc===s&&
        ref.file===s.proof&&assessmentToken(proof)&&signedValue(state,item)?
        {page:ref.page,proof}:null;
    }
    if(item.itemId==='grid-approval'){
      if(!letter?.image.isConnected||letter.assessment!==state.assessment||letter.grid!==staffFor(state)||
         !letter.grid.files.includes(letter.file)||letter.file.kind!=='approval'||!assessmentToken(letter.proof))return null;
      return {page:letter.page,proof:letter.proof};
    }
    const proof=shown?.assessmentProofs?.get(item.itemId);
    if(!assessmentToken(proof))return null;
    const {page,file,comparison}=shown,label=state.files[file].label;
    if(notApplicable(item))return file===0?{page,proof}:null;
    if(stcFields.has(item.itemId)){
      const source=stcComparison,s=stcFor(state),stcProof=source?.proofs.get(item.itemId);
      if(!shown.image.isConnected||!s?.lockedAt||!source?.image.isConnected||
         source.assessment!==state.assessment||source.stc!==s||source.file!==s.proof||
         !assessmentToken(stcProof)||stcProof===proof)return null;
      const evidence={page:source.page,proof:stcProof};
      if(item.itemId!=='stc-site')return file===0?{...evidence,signedPage:page,signedProof:proof}:null;
      if(file===0||label!=='Electricity Bill'||comparison?.assessment!==state.assessment)return null;
      const signedProof=comparison.refs.get(item.itemId);
      if(!assessmentToken(signedProof)||signedProof===proof||signedProof===stcProof)return null;
      return {...evidence,signedPage:comparison.page,signedProof,file,billPage:page,billProof:proof};
    }
    if(item.itemId==='mandatory-documents'){
      const viewed=shown.requiredPages;
      if(viewed?.assessment!==state.assessment||!mandatoryDocuments(state,item)||!item.files.includes(file)||
         viewed.refs.get(file)?.proof!==proof||viewed.refs.get(file)?.page!==page)return null;
      const pages=item.files.map(index=>viewed.refs.get(index));
      if(pages.some((p,i)=>!p||p.file!==item.files[i]||!assessmentToken(p.proof))||
         new Set(pages.map(p=>p.proof)).size!==pages.length)return null;
      return {pages};
    }
    if(designFiles.has(item.itemId))return designDocument(state,item)?.index===file?{file,page,proof}:null;
    if(item.itemId==='inspection-done')return file>0&&label==='Site Legend'?{file,page,proof}:null;
    if(item.itemId==='field-NMI')return file>0&&label==='Electricity Bill'?{file,page,proof}:null;
    if(!compareSigned(item.itemId,state.assessment))return file===0?{page,proof}:null;
    if(file===0||comparison?.assessment!==state.assessment||
       (item.itemId===strataId?label!=='Strata Approval':
         !(label==='Identification'||(item.itemId==='client-address'&&label==='Electricity Bill'))))return null;
    const signedProof=comparison.refs.get(item.itemId);
    return assessmentToken(signedProof)&&signedProof!==proof?{file,page,proof,signedPage:comparison.page,signedProof}:null;
  }
  async function saveAssessment(control,s,step,item,note){
    const resolving=step==='resolve';
    if(!valid(view)||!state||busy||!control.isConnected||assessmentFor(state)!==s||
       (s.revision===0)!==(step==='start'))return;
    const assessment={step,confirmed:true,binding:s.binding,revision:s.revision};
    if(step!=='start'){
      if(!s.items.includes(item)||!signedValue(state,item)||item.state==='Needs Fix'||
         (item.state==='Revision')!==resolving||(resolving&&!item.responses.length))return;
      assessment.itemId=item.itemId;assessment.binding=item.binding;
    }
    let expected=null;
    if(step==='match'){
      const evidence=matchEvidence(item);
      if(item.state!==null||state.corrections.openCount!==0||!evidence||
         (item.itemId!=='grid-approval'&&!shown?.image.isConnected))return;
      Object.assign(assessment,evidence);expected=notApplicable(item)?'Not Applicable':'Checked';
    }else if(step==='revise'||resolving){
      if(!assessmentNote(note)||note.length>1500)return;
      assessment.note=note;expected=resolving?null:'Revision';
    }else if(step!=='start'&&(step!=='unmatch'||!matchedState(item.state)))return;
    busy=true;
    const revision=state.revision;
    const answered=state.amendment.answered+Number(matchedState(expected))-Number(matchedState(item?.state));
    shown=gridPage=letter=updateLetterMatch=null;
    stcComparison=null;stcMatches.clear();
    group.replaceChildren(node('p','Saving assessment…'));
    try{
      const next=current(await read('',{operation:'amendmentStep',revision,assessment}));
      if(!valid(view))return;
      const saved=assessmentFor(next);
      if(!saved||next.revision!==revision||saved.revision!==s.revision+1||saved.binding===s.binding||
         saved.items.length!==s.items.length||next.amendment.answered!==answered)throw Error();
      if(step==='match'&&stcFields.has(item.itemId)&&
         (stcFor(next)?.source!==state.staffStc.source||next.staffStc.proof?.id!==state.staffStc.proof.id||
          next.staffStc.proof.digest!==state.staffStc.proof.digest))throw Error();
      for(const [i,before] of s.items.entries()){
        const after=saved.items[i],target=before===item;
        if(after.itemId!==before.itemId||after.binding===before.binding||signedValue(next,after)!==signedValue(state,before)||
           (before.itemId==='mandatory-documents'&&JSON.stringify(before.files)!==JSON.stringify(after.files))||
           after.state!==(target?expected:before.state)||
           after.revisionNote!==(target?(expected==='Revision'?note:null):before.revisionNote)||
           !savedResolutions(before,after,target&&resolving?note:undefined)||
           (target?after.responses.length:!sameReplies(before.responses,after.responses)))throw Error();
      }
      state=next;draw();
    }catch{unavailable();}
    finally{busy=false;}
  }
  function assessmentRevision(s,item,note='',action='revise'){
    const resolving=action==='resolve',field=fieldLabel(item);
    if(!valid(view)||busy||assessmentFor(state)!==s||!s.revision||!s.items.includes(item)||!signedValue(state,item)||
       (resolving?item.state!=='Revision'||!item.responses.length:item.state!==null&&!matchedState(item.state)))return;
    const dialog=node('dialog'),label=node('label',resolving?'Required reason':'Required Notes'),input=node('textarea');
    const draft={action,itemId:item.itemId,binding:item.binding,assessmentRevision:s.revision,note};
    if(route.reviewPosition)route.reviewPosition.draft=draft;
    dialog.setAttribute('aria-label',resolving?'Resolve '+field+' correction':'Revision · '+field);
    dialog.append(node('h4',resolving?'Resolve the '+field+' correction?':field+' · Are you sure?'),
      node('p',resolving?'Explain how the rep response resolves this request. The signed value stays unchanged and '+field+' remains unmatched.':
        'Record a correction for the rep. The signed value stays unchanged. No message will be sent.'));
    input.required=true;input.maxLength=1500;input.rows=4;input.value=note;
    input.oninput=()=>{draft.note=input.value;input.setCustomValidity('');};
    label.append(input);
    function close(){
      if(route.reviewPosition?.draft===draft)delete route.reviewPosition.draft;
      dialog.close();dialog.remove();
    }
    dialog.oncancel=e=>{e.preventDefault();close();};
    dialog.append(label,button('Yes',()=>{
      const text=input.value.trim();
      if(!text)input.setCustomValidity(resolving?'Enter a reason for resolving this correction.':'Enter required notes.');
      if(!input.reportValidity()||!dialog.isConnected)return;
      close();
      return saveAssessment(group,s,action,item,text);
    }),button('No',close));
    group.append(dialog);dialog.showModal();input.focus();
  }
  function amendmentProgress(){
    const a=amendmentFor(state);
    if(!a)return;
    const status={
      assessment:a.finalized?'Assessment finalised.':a.revision?'Assessment in progress.':'Assessment not started.',
      proposed:'Awaiting a replacement signed contract.',
      uploaded:'Replacement signed contract uploaded. Acceptance has yet to be recorded.',
      prepared:'Acceptance recorded. Recheck the evidence before applying the changes.'
    };
    group.append(node('h4','Signed contract amendment'),
      node('p','Saved assessment · '+a.answered+' of 45 answered · '+a.proposed+' proposed '+(a.proposed===1?'change':'changes')),
      node('p',status[a.stage]));
    const s=assessmentFor(state);
    if(!s)return;
    const visible=s.items.filter(item=>signedValue(state,item)!==null);
    if(stcFor(state)?.lockedAt&&!visible.some(item=>item.itemId==='stc-electrician'))
      group.append(node('p','STC Electrician Correct needs a matching, independently saved assignment in Current Instructions.'));
    if(!visible.length)return;
    if(visible.some(item=>priceFields.has(item.itemId)))group.append(node('p','Compare the amounts with the signed contract. The signed values stay unchanged.'));
    if(s.revision===0){
      for(const item of visible)group.append(node('p',fieldLabel(item)+' · '+signedValue(state,item)));
      const start=button('Start assessment',()=>saveAssessment(start,s,'start'));
      group.append(start);
      return;
    }
    if(state.corrections.openCount&&visible.some(item=>item.state===null))
      group.append(node('p','Resolve open Admin corrections before matching.'));
    else if(visible.some(item=>item.state===null&&!compareSigned(item.itemId,s)&&(!designFiles.has(item.itemId)||notApplicable(item))&&
      item.itemId!=='field-NMI'&&item.itemId!=='inspection-done'&&item.itemId!=='mandatory-documents'&&item.itemId!=='grid-approval'&&!stcFields.has(item.itemId)))
      group.append(node('p',shown?.file===0&&shown.assessmentProofs?.size?
        'Compare the signed values with contract page '+shown.page+'.':'Open the original signed contract to match signed values.'));
    for(const item of visible)assessmentRow(s,item);
  }
  function assessmentRow(s,item){
    const row=node('div'),field=fieldLabel(item);
    row.setAttribute('role','group');row.setAttribute('aria-label',field);
    row.append(node('span',field+' · '+signedValue(state,item)+' '));
    const matched=node('input'),revision=node('input'),matchLabel=node('label'),revLabel=node('label');
    matched.type=revision.type='checkbox';
    matched.checked=matchedState(item.state);revision.checked=item.state==='Revision';
    const locked=revision.checked||item.state==='Needs Fix';
    const evidence=matchEvidence(item);
    matched.disabled=locked||(!matched.checked&&(state.corrections.openCount>0||!evidence));
    revision.disabled=locked||item.itemId==='stc-electrician';
    matched.onchange=()=>{
      const checked=matched.checked;
      matched.checked=matchedState(item.state);
      if(!matched.disabled&&matched.checked!==checked)return saveAssessment(matched,s,checked?'match':'unmatch',item);
    };
    revision.onchange=()=>{
      const checked=revision.checked;
      revision.checked=item.state==='Revision';
      if(checked&&!revision.disabled&&revision.isConnected)assessmentRevision(s,item);
    };
    matchLabel.append(matched,document.createTextNode(' Matched'));
    revLabel.append(revision,document.createTextNode(' Revision'));
    row.append(matchLabel,revLabel);
    if(item.state==='Not Applicable')row.append(node('span',' Matched · Not Applicable'));
    else if(item.state==='Needs Fix')row.append(node('span',' Needs Fix · Read only'));
    else if(item.state===null&&!state.corrections.openCount){
      if(notApplicable(item))row.append(node('small',' Matching records Not Applicable.'));
      else if(stcFields.has(item.itemId)){
        const hint=node('small'),site=item.itemId==='stc-site';
        const update=()=>{
          const current=matchEvidence(item);
          matched.disabled=!current;
          if(item.itemId==='stc-electrician'){
            hint.textContent=current?' Verify the electrician on STC page '+current.page+' against Current Instructions.':
              ' Open the locked STC evidence. Resolve assignment differences in Job Management.';
            return;
          }
          const signedPage=site?(shown?.comparison?.refs.has(item.itemId)?shown.comparison.page:null):
            shown?.file===0&&assessmentToken(shown.assessmentProofs?.get(item.itemId))?shown.page:null;
          const bill=site&&shown&&state.files[shown.file].label==='Electricity Bill'&&shown.assessmentProofs?.has(item.itemId);
          hint.textContent=current?' Compare contract page '+current.signedPage+
            (site?' and Electricity Bill page '+current.billPage:'')+' with STC evidence page '+current.page+'.':
            !signedPage?' Open the signed contract, then '+(site?'Electricity Bill, then ':'')+'the saved STC supporting evidence.':
            site&&!bill?' Open Electricity Bill to compare with contract page '+signedPage+'.':
            ' Open the saved STC supporting evidence to compare with contract page '+signedPage+'.';
        };
        stcMatches.set(item.itemId,update);update();row.append(hint);
      }else if(item.itemId==='grid-approval'){
        const hint=node('small');
        updateLetterMatch=()=>{
          const current=matchEvidence(item);
          matched.disabled=!current;
          hint.textContent=current?' Compare the details with Grid Approval Letter page '+current.page+'.':
            ' Open the Grid Approval Letter to compare the details.';
        };
        updateLetterMatch();row.append(hint);
      }else if(item.itemId==='mandatory-documents'){
        const outstanding=item.files.filter(file=>!shown?.requiredPages?.refs.has(file)).map(file=>state.files[file].label);
        row.append(node('small',' Check the client, site, version and legibility of each file. '+
          (outstanding.length?'Still to view · '+outstanding.join(', '):evidence?
            'Select Matched only after reviewing all required documents.':'Reopen a required document to match.')));
      }else if(compareSigned(item.itemId,s)){
        const source=item.itemId===strataId?'Strata Approval':item.itemId==='client-address'?'Identification or Electricity Bill':'Identification';
        const page=shown?.comparison?.refs.has(item.itemId)?shown.comparison.page:null;
        row.append(node('small',evidence?' Compare contract page '+page+' with '+state.files[shown.file].label+' page '+shown.page+'.':
          page?' Contract page '+page+' selected. Open '+source+'.':' Open the signed contract page, then '+source+'.'));
      }else if(designFiles.has(item.itemId))row.append(node('small',evidence?
        ' Confirm only if page '+evidence.page+' shows the approval.':' Open '+designFiles.get(item.itemId)+' to review approval.'));
      else if(item.itemId==='inspection-done')row.append(node('small',evidence?
        ' Match only if Site Legend page '+shown.page+' documents the completed inspection and agrees with the notes.':
        ' Open Site Legend to verify the inspection findings. A booking or request is insufficient.'));
      else if(item.itemId==='field-NMI')row.append(node('small',evidence?
        ' Compare the signed NMI with Electricity Bill page '+shown.page+'.':' Open Electricity Bill to compare the signed NMI.'));
    }
    group.append(row);
  }
  function history(){
    const s=assessmentFor(state);
    const corrections=s?.items.filter(item=>signedValue(state,item)!==null&&
      (item.state==='Revision'||item.resolutions.length))??[];
    if(corrections.length){
      const when=at=>new Date(at).toLocaleString('en-AU',{timeZone:'Australia/Sydney',timeZoneName:'short'});
      group.append(node('h4','Amendment corrections'));
      function correction(item,title,request,responses){
        const entry=node('details');
        entry.append(node('summary',fieldLabel(item)+' · '+title),node('strong','Required Notes'),node('p',request));
        for(const reply of responses)entry.append(node('strong','Rep response '+reply.sequence+' · '+when(reply.at)),
          node('p',reply.response));
        group.append(entry);
        return entry;
      }
      for(const item of corrections){
        for(const row of item.resolutions){
          const entry=correction(item,'Resolved · '+when(row.at),row.request,row.responses);
          entry.append(node('strong','Resolution reason'),node('p',row.reason));
        }
        if(item.state==='Revision'){
          const entry=correction(item,item.responses.length?'Rep responded · Open':'Pending rep correction',item.revisionNote,item.responses);
          if(!item.responses.length)entry.append(node('p','No message sent.'));
          else entry.append(button('Resolved',()=>{if(entry.isConnected)assessmentRevision(s,item,'','resolve');}));
        }
      }
    }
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
    letter=updateLetterMatch=null;
    stcComparison=null;stcMatches.clear();
    const check=state.checks[selected],confirmed=state.checks.filter(c=>c.confirmed).length;
    const accounts=accountsFor(state);
    // Keep only navigation coordinates for this page's next access check.
    // Never carry the image, proof or a permission across a refresh.
    if(route.reviewPosition)route.reviewPosition.current={
      revision:state.revision,check:check.id,file:shown?.file,page:shown?.page,
      label:shown&&state.files[shown.file].label,
      ...(gridPage?{gridKind:gridPage.kind,gridStage:state.grid?.stage}:{}),
      ...(shown?.positions?{positions:shown.positions}:{})
    };
    group.replaceChildren(node('h3','Project review'));
    amendmentProgress();
    if(state.finalApproval?.recordedAt){
      group.append(node('p','Admin approval recorded · '+formatCrmDate(state.finalApproval.recordedAt)+'. Read only. Scheduling remains locked.'));
    }else if(state.approved){
      group.append(node('p','Project approved · '+formatCrmDate(state.finalApproval.at)+'. Scheduling remains locked.'));
      showGridSimulation();
      showStaffGrid();
      if(accounts&&check.id!=='price')group.append(node('p','Open Price and extras to review the Accounts confirmation.'));
    }else if(readyForApproval()){
      const label=node('label'),yes=node('input'),sequence=state.corrections.sequence;
      yes.type='checkbox';yes.name='confirmed';yes.value='yes';yes.required=true;
      label.append(yes,document.createTextNode(' Yes, I confirm the current order is ready for approval.'));
      const staff=state.finalApproval.staff===true;
      const approve=button(staff?'Approve project · Staff':'Approve project',()=>{
        if(yes.checked)return save({operation:staff?'staffApprove':'approve',sequence,confirmed:'yes'});
      });
      approve.disabled=true;
      yes.onchange=()=>{approve.disabled=!yes.checked;};
      group.append(node('p',state.finalApproval.staff===true?'Staff review · Scheduling remains locked.':'Scheduling remains locked.'),label,approve);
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
      if(!state.approved&&!state.finalApproval?.recordedAt)group.append(state.exceptions.some(d=>d.verified&&d.check===check.id)?node('p','Reopen the linked Sales exception before undoing this check.'):
        button('Undo confirmation',()=>save({operation:'confirmOrderCheck',item:check.id,confirmed:false})));
    }
    if(accounts&&check.id==='price'){
      const {confirmed,at,source,prior}=accounts;
      const controls=node('div'),staff=accounts===state.staffAccounts;
      const operation=staff?(confirmed?'staffAccountsWithdraw':'staffAccountsConfirm'):(confirmed?'accountsWithdraw':'accountsConfirm');
      controls.append(button(confirmed?'Withdraw Accounts confirmation':'Confirm signed amounts',()=>controls.replaceChildren(
        node('p',confirmed?'Withdraw the Accounts confirmation for this order?':'Do all amounts above match the original signed contract?'),
        button('Yes',()=>controls.isConnected&&save({operation,source,prior,id:crypto.randomUUID(),confirmed:'yes'})),button('Cancel',draw))));
      group.append(node('h4',staff?'Accounts confirmation · Staff':'Accounts confirmation · Test only'),
        node('p',(confirmed?'Confirmed':prior?'Withdrawn':'Awaiting confirmation')+(at?' · '+formatCrmDate(at):'')),
        node('p',staff?'Compare each amount with the original signed contract.':'Compare the amounts with the signed original. This check does not record a receipt, settle a balance or release the order.'),controls);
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
      if(['Electricity Bill','Identification','Battery Location'].includes(state.files[file].label))
        group.append(node('p','For comparison only. Open the signed contract to confirm this check.'));
      else if(check.id==='contract'&&file!==0)group.append(node('p','Open the current signed contract to confirm this check.'));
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
      if(draft.itemId&&(draft.action==='revise'||draft.action==='resolve')){
        const s=assessmentFor(state);
        const item=s?.items.find(item=>item.itemId===draft.itemId);
        if(index>=0&&item&&draft.assessmentRevision===s.revision&&draft.binding===item.binding){
          assessmentRevision(s,item,draft.note,draft.action);
          return;
        }
      }
      if(index>=0&&draft.item===prior.check&&draft.revision===state.revision&&state.corrections?.verified===true&&
         state.corrections.sequence===draft.sequence){
        clarification(state.checks[index],draft.action,draft.note);
        return;
      }
      group.prepend(node('p','Review changed. Recheck the current item. Your notes were not saved.'));
    }
    if(index>=0&&prior.gridKind&&prior.gridStage===gridFor(state)?.stage)await openGridFile(prior.gridKind);
    else if(index>=0&&Number.isInteger(prior.file)&&state.files[prior.file]?.label===prior.label&&
       Number.isInteger(prior.page)&&prior.page>0&&prior.page<=500)await open(prior.file,prior.page,prior.positions??{});
  }catch{if(route.reviewPosition)delete route.reviewPosition.draft;}
}

// Same order and version as Job Crossover Check. Never infer a Systems
// assignment from the session's Management role or expose staff controls
// from the read-only intake response alone.
async function systemsPanel(host,route,r,view){
  const returned=route.section==='job-source';
  const path='/api/systems-review/'+(returned?'recheck/':'')+r.id+'/'+r.sourceVersion+'/1';
  const headers={'X-WM-Systems':'1'};
  const selected=route.page.startsWith('check-')?route.page.slice(6):null;
  const open=()=>valid(view)&&host.isConnected;
  const unavailable=()=>host.replaceChildren(node('p','Systems review unavailable. Reopen the order to check access and current evidence.'),
    link('Back to order',routeHash(route.section,r,'client')),
    ...(returned?[link('Back to register',routeHash('job-crossover-check'))]:[]));
  let data;
  try{data=await request(view,path,{headers});}
  catch{if(selected&&open())unavailable();return;}
  if(!open())return;
  if(!selected){
    host.replaceChildren(link('Cross Bridge · '+data.progress+'%',routeHash(route.section,r,'check-order')));
    return;
  }
  function render(){
    const current=data.checks.find(c=>c.key===selected);
    if(!current&&selected!=='submit')return unavailable();
    const nav=node('nav',null,'mg-status-filters');
    nav.setAttribute('aria-label','Project checks');
    const maySubmit=data.projectsSubmit===true&&data.progress===100;
    for(const [i,c] of [...data.checks,{key:'submit',label:'Submit to Projects',state:maySubmit?'Review':'Locked'}].entries()){
      const choice=link((i+1)+'. '+c.label+' · '+c.state,routeHash(route.section,r,'check-'+c.key));
      if(c.key===selected)choice.setAttribute('aria-current','page');
      nav.append(choice);
    }
    host.replaceChildren(link('Back to order',routeHash(route.section,r,'client')),
      ...(returned?[link('Back to register',routeHash('job-crossover-check'))]:[]),
      node('h2',r.signed.clientName),node('h3','Cross Bridge checks · '+data.progress+'%'),nav);
    if(!current&&maySubmit){
      const actions=node('div'),prompt=node('p','Check the current evidence before submitting this job to Projects.');
      const prepare=node('button','Review submission','sales-button primary');
      const send=async(operation,challenge)=>{
        if(!open()||!actions.isConnected)return;
        actions.replaceChildren();
        prompt.textContent='Checking the current order…';
        try{
          const body={action:'crossover-projects',operation,binding:data.binding,
            ...(challenge&&{challenge}),...(operation==='submit'&&{confirmation:'YES'})};
          const result=await request(view,path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
            body:JSON.stringify(body)});
          if(!open()||!actions.isConnected)return;
          if(operation==='prepare'&&result.challenge){
            prompt.textContent='Submit this order to Projects? '+r.saleId+' · Signed revision '+r.sourceVersion+' · '+r.signed.clientName;
            const yes=node('button','YES','sales-button primary'),cancel=node('button','Cancel','sales-button');
            yes.onclick=()=>send('submit',result.challenge);
            cancel.onclick=()=>send('cancel',result.challenge);
            actions.append(yes,cancel);
          }else if(operation==='cancel'&&result.operation==='cancel')render();
          else if(operation==='submit'&&result.operation==='submit'){
            host.replaceChildren(node('p','Submitted to Projects.'),link('Back to register',routeHash('job-crossover-check')));
          }else throw Error();
        }catch{
          if(!open()||!actions.isConnected)return;
          prompt.textContent=operation==='submit'?'Submission could not be confirmed. Reopen the register to check the current status.':
            'Reopen the order to check current evidence and permission before submitting.';
          actions.append(link('Back to register',routeHash('job-crossover-check')));
        }
      };
      prepare.onclick=()=>send('prepare');
      actions.append(prepare);host.append(prompt,actions);
      return;
    }
    if(!current){
      host.append(node('p',data.progress===100?'Review complete. Projects submission is unavailable. A separate YES is required.':
        'Complete all eight checks and Final Rep Voice first.'));
      return;
    }
    const source={order:'project',products:'products',pricing:'price',grid:'grid',stc:'documents',
      inventory:'products',documents:'documents',notes:'client'}[selected];
    host.append(node('h3',current.label),node('p',current.state));
    if(source&&selected!=='documents')host.append(link('Open order source',routeHash(route.section,r,source)));
    if(selected==='products'||selected==='inventory'){
      host.append(table([['Signed product',p=>p.name],['Quantity',p=>p.quantity],['Capacity',p=>p.capacity]],r.signed.products));
    }
    if(selected==='grid')host.append(details([['NMI',r.signed.nmi]]));
    const documents=selected==='documents';
    if(!documents||current.state!=='Pending'||current.viewable!==true){
      for(const value of current.values)host.append(node('p',value));
      if(documents&&(current.state==='Unavailable'||current.state==='Pending')){
        host.append(node('p','Document access is unavailable for this review. Verification requires all current files.'));
        return;
      }
    }
    if(current.state==='New'){
      host.append(node('p',selected==='call'?'Verify all eight checks before the final rep call.':'Waiting for the required evidence.'));
      return;
    }
    if(selected==='notes'&&!current.values.length)host.append(node('p','No install notes supplied.'));
    if(current.state!=='Pending')return;
    const voice=selected==='call',form=node('form'),submit=node('button',voice?'Confirm final rep call':'Verify '+current.label,'sales-button primary');
    const note=node('textarea');
    if(voice){
      const label=node('label','Rep call outcome');
      note.required=true;note.maxLength=500;
      const draft=route.reviewPosition?.draft;
      if(draft?.systemsBinding===data.binding)note.value=draft.note;
      note.oninput=()=>{if(route.reviewPosition)route.reviewPosition.draft={systemsBinding:data.binding,note:note.value};};
      label.append(note);form.append(label);
    }
    const proofs=[];
    if(documents){
      const panel=node('section'),buttons=[];
      submit.disabled=true;
      let loading=false;
      const show=async(slot,page)=>{
        if(loading||!open()||!panel.isConnected||!form.isConnected)return;
        loading=true;submit.disabled=true;
        panel.replaceChildren(node('p','Opening document…'));
        try{
          const file=await request(view,path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
            body:JSON.stringify({action:'systems-page',slot,page,binding:data.binding})});
          if(!open()||!panel.isConnected||!form.isConnected)return;
          if(file.slot!==slot||file.page!==page||!file.proof||!file.image)throw Error();
          const image=node('img'),label=current.values[slot-1];
          image.alt=label+', page '+page;
          image.src='data:image/jpeg;base64,'+file.image;
          await image.decode();
          if(!open()||!panel.isConnected||!form.isConnected)return;
          const controls=node('div');
          for(const [title,target] of [['Previous page',page-1],['Next page',page+1]]){
            if(target<1||target>file.pages)continue;
            const button=node('button',title,'sales-button');
            button.onclick=()=>show(slot,target);controls.append(button);
          }
          panel.replaceChildren(node('p',label+' · Page '+page+' of '+file.pages),controls,image);
          proofs[slot-1]=file.proof;
          buttons[slot-1].textContent='Opened · '+label;
          submit.disabled=!current.values.every((_,i)=>proofs[i]);
          loading=false;
        }catch{if(open()&&panel.isConnected)unavailable();}
      };
      host.append(node('p','Open each current file before verifying the documents.'));
      current.values.forEach((label,i)=>{
        const button=node('button','View '+label,'sales-button');
        button.onclick=()=>show(i+1,1);
        buttons.push(button);host.append(button);
      });
      host.append(panel);
    }
    submit.type='submit';form.append(submit);host.append(form);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!open()||!form.isConnected||submit.disabled||(voice&&!note.value.trim()))return;
      submit.disabled=note.disabled=true;
      const action=voice?{action:'crossover-rep-call',confirmed:true,note:note.value.trim()}:
        {action:'crossover-verify',key:selected,...(documents&&{proofs})};
      try{
        const next=await request(view,path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
          body:JSON.stringify({...action,binding:data.binding})});
        if(!open()||!form.isConnected)return;
        if(!next.checks.some(c=>c.key===selected&&c.state==='Done'))throw Error();
        if(route.reviewPosition)delete route.reviewPosition.draft;
        data=next;render();
      }catch{if(open())unavailable();}
    };
  }
  render();
}
// Original signed product lines only. Never default a count or infer an SKU.
function stockPanel(host,record,view){
 const panel=node('section'),path='/api/accounts-stock/'+record.id+'/'+record.sourceVersion+'/1';
 const headers={'X-WM-Stock':'1'};
 const live=()=>valid(view)&&panel.isConnected;
 const call=action=>request(view,path,action?{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(action)}:{headers});
 const input=(parent,label,type='text')=>{
  const wrapper=node('label',label+' '),el=node('input');el.type=type;
  wrapper.append(el);parent.append(wrapper);return el;
 };
 const fail=()=>{if(live())panel.replaceChildren(node('p','Stock could not be verified. Reopen this order before trying again.'))};
 const save=async action=>{
  if(!live())return;
  panel.replaceChildren(node('p','Saving stock evidence…'));
  try{
   const receipt=await call(action);
   if(!live())return;
   if(action.operation==='opening'){
    const saved=await call({operation:'balance',index:action.index,sku:action.sku});
    if(!saved.recorded||saved.units!==action.units||!receipt.recorded||saved.sku!==action.sku)throw Error();
    if(live())await refresh('Opening count saved · '+saved.sku+' · '+saved.units);
   }else await refresh('Reservation saved. Systems verification is still required.',action.skus);
  }catch{fail()}
 };
 async function refresh(message,expected){
  const current=await call();
  if(!live())return;
  if(current.saleId!==record.saleId||current.lines.length!==record.signed.products?.length||
    (expected&&JSON.stringify(current.held)!==JSON.stringify(expected)))throw Error();
  const body=node('div'),inputs=[];
  for(const l of current.lines){
   const p=record.signed.products[l.index];
   if(p.name!==l.name||p.quantity!==l.quantity||(p.capacity??null)!==l.capacity)throw Error();
   const row=node('div');body.append(row);
   row.append(node('p',[l.name,l.group,l.capacity,'Signed quantity '+l.quantity].filter(Boolean).join(' · ')));
   const held=current.held?.[l.index],details=node('div');
   if(held)row.append(node('p','Reserved · '+held+' × '+l.quantity));
   const sku=held?null:input(row,'SKU');
   if(sku){
    inputs.push(sku);
    sku.oninput=()=>{details.replaceChildren();if(confirm)confirm.checked=false};
   }
   row.append(button('Check opening count',async()=>{
    const code=held||sku.value.trim();if(!code||!live())return;
    details.replaceChildren(node('p','Checking count…'));
    try{
     const item=await call({operation:'balance',index:l.index,sku:code});
     if(!live()||!row.isConnected||(sku&&code!==sku.value.trim()))return;
     if(item.sku!==code||item.index!==l.index)throw Error();
     if(item.recorded){details.replaceChildren(node('p','Opening count '+item.units+' · Available '+item.available));return}
     if(held)throw Error();
     details.replaceChildren(node('p','No verified opening count recorded for this SKU.'));
     const model=input(details,'Count sheet model'),group=input(details,'Product group'),capacity=input(details,'Capacity if applicable');
     const units=input(details,'Verified units','number'),reference=input(details,'Accounts count reference');
     units.min='0';units.step='1';
     const verified=input(details,'I matched the SKU, product and count to the Accounts record.','checkbox');
     const message=node('p');message.setAttribute('role','status');details.append(message);
     units.oninput=reference.oninput=model.oninput=group.oninput=capacity.oninput=()=>{verified.checked=false;message.textContent=''};
     details.append(button('Save opening count',()=>{
      if(!details.isConnected||sku.value.trim()!==code)return;
      if(model.value.trim()!==l.name||group.value.trim()!==l.group||(capacity.value.trim()||null)!==l.capacity){
       message.textContent='The count sheet must match the signed model, group and capacity.';return;
      }
      if(!verified.checked||!reference.value.trim()||!/^\d+$/.test(units.value)||Number(units.value)>2147483647){
       message.textContent='Enter whole units and a reference, then verify the count.';return;
      }
      save({operation:'opening',index:l.index,sku:code,binding:item.binding,id:crypto.randomUUID(),model:model.value.trim(),group:group.value.trim(),capacity:capacity.value.trim()||null,reference:reference.value.trim(),units:Number(units.value),verified:true});
     }));
    }catch{if(live()&&row.isConnected&&(held||code===sku.value.trim()))details.replaceChildren(node('p','Count unavailable for this SKU or assignment.'))}
   }),details);
  }
  let confirm;
  if(current.mayReserve&&!current.held){
   const ref=input(body,'Reservation reference');
   confirm=input(body,'I verified the SKU and signed quantity for each product.','checkbox');
   const message=node('p');message.setAttribute('role','status');body.append(message);
   ref.oninput=()=>{confirm.checked=false;message.textContent=''};
   body.append(button('Confirm reservation',()=>{
    const skus=inputs.map(x=>x.value.trim());
    if(!body.isConnected)return;
    if(!confirm.checked||!ref.value.trim()||skus.some(x=>!x)){
     message.textContent='Enter each SKU and a reservation reference, then verify the quantities.';return;
    }
    save({operation:'confirm',id:crypto.randomUUID(),binding:current.binding,skus,reference:ref.value.trim(),verified:true});
   }));
  }
  panel.replaceChildren(node('h3','Inventory'),body);
  if(message)panel.append(node('p',message));
 }
 host.append(panel);
 refresh().catch(()=>{if(live())panel.remove()});
}

function order(route,r,protectedReadOnly,view,canAllocate=false,canCheck=false,stockEnabled=false) {
  const reviewRoute=route.section==='job-crossover-check'&&route.area==='admin'||
    route.section==='job-source'&&route.area==='job-workspace'&&route.page?.startsWith('check-');
  const systems=protectedNative&&protectedReadOnly&&canCheck&&reviewRoute&&
    r.id===route.id&&route.version==='?sourceVersion='+r.sourceVersion+'&orderVersion=1'&&
    r.orderVersion===1&&r.releaseCurrent===false&&r.signed.kind==='Approved Submission'&&r.signed.outstanding?.length===0;
  if(reviewRoute&&route.page?.startsWith('check-')){
    if(!systems)return node('p','Systems review unavailable.');
    const host=node('section');host.append(node('p','Checking current evidence…'));
    void systemsPanel(host,route,r,view);
    return host;
  }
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
    if(stockEnabled&&protectedNative&&protectedReadOnly&&route.section==='job-crossover-check'&&route.area==='admin'&&
      r.id===route.id&&route.version==='?sourceVersion='+r.sourceVersion+'&orderVersion=1'&&r.orderVersion===1&&
      r.releaseCurrent===false&&s.kind==='Approved Submission'&&s.outstanding?.length===0)stockPanel(block,r,view);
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
  if(protectedNative&&protectedReadOnly&&page==='client'){
    if(canAllocate&&route.section==='job-crossover-check'&&route.area==='admin'&&r.id===route.id&&
       route.version==='?sourceVersion='+r.sourceVersion+'&orderVersion=1'&&
       r.orderVersion===1&&r.releaseCurrent===false&&r.jobStatus==='New Order'&&
       s.kind==='Approved Submission'&&s.outstanding?.length===0){
      const control=node('div');block.append(control);
      void instructionForm(control,r,view,true);
    }
    if(systems){
      const entry=node('div');block.append(entry);
      void systemsPanel(entry,{...route,page:'client'},r,view);
    }
    void assignedProjectReview(block,route,r,view);
  }
  return block;
}
async function instructionForm(host,r,view,first=false){
  const path='/api/job-instruction/'+r.id+'/'+r.sourceVersion+'/1'+(first?'/first':'');
  const headers={'X-WM-Instruction':'1'};
  let binding;
  try{({binding}=await request(view,path,{headers}));}catch{return;}
  if(!valid(view)||!host.isConnected||!assessmentKey(binding))return;
  function assessmentKey(v){return typeof v==='string'&&/^[\w-]{43}$/.test(v);}
  const form=node('form'),label=node('label','Assigned electrician '),select=node('select');
  const custom=node('label','Electrician name '),other=node('input');
  const submit=node('button',first?'Save first assignment':'Save instructions','sales-button'),status=node('p');
  status.setAttribute('role','status');
  select.required=true;
  for(const value of ['','Matthew','Shane','Scott','Other']){
    const option=node('option',value||'Select electrician');option.value=value;select.append(option);
  }
  custom.hidden=true;other.maxLength=100;
  select.onchange=()=>{custom.hidden=select.value!=='Other';other.required=!custom.hidden;other.value='';};
  label.append(select);custom.append(other);
  form.append(label,custom,node('p',first?'Save the first electrician assignment here. Make later changes in Job Workspace under Current instructions.':
    'Saving replaces the current assignment and requires a new STC comparison. Previous instructions stay in history.'),submit,status);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!valid(view)||!form.isConnected||submit.disabled||!select.value)return;
    submit.disabled=select.disabled=other.disabled=true;
    const body=JSON.stringify({binding,choice:select.value,other:custom.hidden?'':other.value.trim()});
    status.textContent='Saving instructions…';
    try{
      const saved=await request(view,path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body});
      if(saved.saved!==true)throw Error();
      if(valid(view)&&form.isConnected){
        if(first)host.replaceChildren(node('p','First electrician assignment saved.'),link('Open current instructions',routeHash('job-management',r)));
        else await mount();
      }
    }catch{if(valid(view)&&form.isConnected)status.textContent='Save could not be confirmed. Reopen the job to check the current instruction.';}
  };
  host.append(form);
}
function job(r,role,view,protectedReadOnly,jobInstructions=false) {
  const block=node('section');block.append(link('Back to eligible jobs','#job-management'),node('h2',r.signed.clientName),
    details([['Job status',r.jobStatus],['Sale ID',r.saleId],['Source version',r.sourceVersion],['Order version',r.orderVersion],['Assigned Rep',r.assignedRep||'Unassigned'],['Signing rep',r.signed.signingRep],['Current release',r.releaseCurrent?'Verified':'Unavailable'],['Scheduling',recordedScheduling(r)],['Booking','Unavailable']]));
  const mayCheck=protectedNative&&protectedReadOnly&&role==='management'&&jobInstructions&&r.orderVersion===1&&r.releaseCurrent===false;
  block.append(node('p',mayCheck?'Posting team messages and final sign-off are unavailable.':'Posting team messages, changing instructions and final sign-off are unavailable.'));
  const progress=recordedJobProgress(r);
  if(progress.length){
    block.append(node('h3','Recorded evidence for this signed version'),details(progress));
    block.append(node('p','These timestamps show when the evidence was recorded. Actual installation dates and crew are unavailable.'));
  }
  const newest=(a,b)=>Date.parse(b.at)-Date.parse(a.at)||String(b.id).localeCompare(String(a.id));
  const facts=[...r.jobFacts].sort(newest);
  const instructions=facts.filter(f=>f.kind==='instruction');
  const current=instructions.filter(f=>f.sourceVersion===r.sourceVersion&&f.orderVersion===r.orderVersion);
  const latest=current[0]&&(!current[1]||Date.parse(current[0].at)>Date.parse(current[1].at))?current[0]:null;
  const describe=f=>node('p',[formatCrmDate(f.at),f.signer,f.description].filter(Boolean).join(' | '));
  block.append(node('h3','Current instructions'),latest?describe(latest):node('p',current.length?'Conflicting instructions. Review the history.':'No current instructions recorded.'));
  if(mayCheck){
    const control=node('div');block.append(control);
    void instructionForm(control,r,view);
  }
  if(instructions.length>Number(!!latest)){
    const history=node('details');history.append(node('summary','Previous instructions'),...instructions.filter(f=>f!==latest).map(describe));block.append(history);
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
    const projects=session.role==='projects';
    const scheduling='#install-management/job-scheduling';
    if(projects&&location.hash!==scheduling&&!location.hash.startsWith(scheduling+'/')){
      location.replace(scheduling);return;
    }
    const defaultHash=protectedReadOnly&&session.role==='rep'?'#job-management':'';
    const archives=protectedNative&&protectedReadOnly&&session.role==='management'?session.archives:undefined;
    const route=parseHash(location.hash||defaultHash,session.role,finance,archives);
    if(projects&&(!route.jobpack||route.page!=='job-scheduling'||
       location.hash!==scheduling+(route.id?'/'+route.id+route.version:'')))throw Error('Jobpack unavailable.');
    const reviewPosition=protectedNative&&protectedReadOnly&&session.role==='management'&&
      route.section==='job-crossover-check'&&route.area==='admin'&&route.id&&session.actor
      ?{actor:session.actor,generation,hash:location.hash}:null;
    if(reviewPosition){
      if(previousReview&&previousReview.actor===session.actor&&previousReview.generation===generation&&
         previousReview.hash===location.hash){
        reviewPosition.current=previousReview.current;
        // Only the automatic refresh or a file picker return can carry drafts in memory.
        // Its exact revision and correction sequence are rechecked before display.
        reviewPosition.draft=previousReview.draft;
        reviewPosition.staffDraft=previousReview.staffDraft;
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
      if(projects)content=route.id?coordinatorDetails(route,data.record,view,session):coordinatorRegister(route,data.records,view,session);
      else if(route.jobpack)content=route.id?jobpackDetails(route,data.record):jobpackRegister(route,data.records,view);
      else if(route.signedPayments)content=signedPaymentOrders(route,data,view,protectedReadOnly);
      else if(route.area==='payments')content=payments(route,data,view,protectedReadOnly);
      else if(route.area==='activity')content=await activity(route,data,view,session.actor,draft,protectedReadOnly);
      else if(!route.id && route.area==='clients')content=salesScreen(route,data.records,view);
      else if(route.id)content=route.section==='job-source'?order(route,data.job,protectedReadOnly,view,false,session.role==='management'&&session.systemsReview===true):route.area==='job-workspace'?job(data.job,session.role,view,protectedReadOnly,session.jobInstructions===true):order(route,data.record,protectedReadOnly,view,session.role==='management'&&session.jobInstructions===true,session.role==='management'&&session.systemsReview===true,session.role==='management'&&session.accountsStock===true);
      else{
        content=register(route,data.records||data.jobs,view);
        if(route.section==='job-crossover-check'&&protectedReadOnly&&session.role==='management'&&session.systemsReview===true){
          const returned=node('section');content.append(returned);void returnedReviews(returned,view);
        }
      }
    }
    if(!valid(view))return;
    const role=session.role,sections=menus[role],shortcuts=[];
    if(role==='rep' && !protectedReadOnly && route.section!=='assigned-records')shortcuts.push(link('Assigned Records','#assigned-records'));
    if(role==='management' && route.area==='payments')
      shortcuts.push(link('Signed payment orders',routeHash('payment-management',null,'signed-orders')));
    if(route.signedPayments && finance)shortcuts.push(link('Payment Register',routeHash('payment-management')));
    if(role==='management'){
      if(route.section!=='release-inbox')shortcuts.push(link('Release Inbox','#release-inbox'));
      if(route.section==='job-management'||route.section==='release-inbox')
        shortcuts.push(link('System Job Schedule','#install-management/front-jobs-pick'));
      if(route.jobpack)for(const [page,label] of Object.entries(jobpackLabels)){
        if(page!==route.page)shortcuts.push(link(label,'#install-management/'+page));
      }
    }
    function destination(id,group){
      if(projects)return !group&&id==='install-management/job-scheduling'?scheduling:null;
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
      if(!staffPicker&&valid(view))void mount(undefined,reviewPosition);
    },60000);
  }catch(e){if(view===epoch)blocked(e.message||'Workspace unavailable.');}
}
document.querySelector('.skip-link').addEventListener('click',event=>{event.preventDefault();document.querySelector('#main').focus();});
window.addEventListener('hashchange',mount);
window.addEventListener('pagehide',()=>clear());
// The module starts the initial read below. Only a restored document needs
// another pageshow read; a normal pageshow would abort and restart sign-in checks.
window.addEventListener('pageshow',event=>{if(event.persisted)mount();});
window.addEventListener('focus',()=>{if(!staffPicker)void mount();});
window.addEventListener('blur',()=>clear(undefined,Boolean(staffPicker)));
document.addEventListener('visibilitychange',()=>suspended()?clear():mount());
window.addEventListener('wm-session-change',()=>{if(!showAuthRecovery())clear();});
window.addEventListener('wm-session-complete',()=>{
  if(showAuthRecovery())return;
  if(protectedNative&&window.wmChanging()){clear();return;}
  if(window.wmChanging() || generation!==window.wmGeneration())blocked('Account changed. Check access again.');
});
mount();
