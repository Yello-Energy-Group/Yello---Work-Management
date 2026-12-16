import {installStep,focusedInstallId} from './install-steps.js';
import {bindRegisterScroll} from './admin-board.js';
import {crmYear,formatCrmDate} from './crm-standards.js';
import {settledPaymentDate} from './payment-date.js';
import {inputDate} from './grid-model.js';

const base='#payment-management';
const files=['CCEW','Owner Manual','Invoice'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const aud=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
const money=cents=>cents==null?'—':aud.format(cents/100);
const dollars=cents=>cents==null?'':(cents/100).toFixed(2);
const today=()=>inputDate(new Date().toISOString()).slice(0,10);

async function api(path,body){
  const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Payment Management could not be loaded.');
  return data;
}

function input(label,name,type='text',value='',attributes=''){
  return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attributes}></label>`;
}
function select(label,name,choices,value=''){
  return `<label>${label}<select name="${name}">${choices.map(choice=>`<option ${choice===value?'selected':''}>${esc(choice)}</option>`).join('')}</select></label>`;
}
const button=(value,primary=false)=>`<button class="sales-button${primary?' primary':''}" type="submit">${value}</button>`;
const field=(label,value)=>`<div class="mg-readonly"><span>${label}</span><strong>${esc(value??'—')}</strong></div>`;
const badge=status=>`<span class="grid-badge${status==='Client Paid'?' good':['Missing Data','Payment Objection','Review Payment'].includes(status)?' late':''}">${esc(status)}</span>`;
const recordUrl=(tab,id)=>`${base}/${tab}/${encodeURIComponent(id)}`;
function contacts(r){
  const values=[['Contact','☎',r.phone,/^[+\d\s()-]+$/.test(r.phone??'')?`tel:${r.phone.replace(/[^+\d]/g,'')}`:''],['Email','✉',r.email,/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(r.email??'')?`mailto:${encodeURIComponent(r.email)}`:'']];
  return `<span class="pm-contacts">${values.map(([name,icon,value,href])=>href?`<a href="${esc(href)}" title="${esc(value)}" aria-label="${name} ${esc(r.name)}">${icon}</a>`:`<span title="${name} not recorded" aria-label="${name} not recorded">${icon}</span>`).join('')}<button type="button" data-address="${esc(r.address||'')}" aria-label="View address for ${esc(r.name)}" ${r.address?'':'disabled'}>⌖</button></span>`;
}

function bindAddress(panel){
  panel.querySelector('.pm-workspace').addEventListener('click',event=>{
    const address=event.target.closest('[data-address]')?.dataset.address;
    if(!address)return;
    const dialog=document.createElement('dialog');
    dialog.className='grid-dialog';
    dialog.innerHTML=`<form method="dialog"><header><h2>Address</h2>${button('Close')}</header><p>${esc(address)}</p></form>`;
    dialog.addEventListener('close',()=>dialog.remove());panel.append(dialog);dialog.showModal();
  });
}

export async function mountPayments(panel,tab,id){
  panel.innerHTML='<div class="mg-loading" role="status">Loading payments…</div>';
  const pending=panel.firstElementChild;
  try{
    const data=await api(id?`/api/payments/${encodeURIComponent(id)}`:'/api/payments');
    if(!pending.isConnected)return;
    if(id&&data.record.snapshot){
      const r=data.record;
      panel.innerHTML=`<div class="pm-workspace"><a class="sales-button" href="${base}/${tab}">Payment Register</a><h2>${esc(r.name)}</h2><div class="pm-card pm-form">${field('Sale ID',r.saleId)}${field('Invoice No',r.amounts.invoiceNo)}${field('Installation completed',formatCrmDate(r.completedDate))}${field('Due date',formatCrmDate(r.amounts.dueDate))}${field('Invoice amount',money(r.totalInvoice))}${field('Paid',money(r.paid))}${field('Balance',money(r.balance))}</div></div>`;
    }else if(id&&(data.record.sourceUrl||data.record.sample))exampleDetail(panel,tab,data.record);
    else if(id)record(panel,tab,data.record,data.authority);
    else register(panel,tab,data);
  }catch(error){if(pending.isConnected)panel.innerHTML=`<p class="mg-error" role="alert">${esc(error.message)}</p>`;}
}


const paymentStatuses=['New Client','Install Done','Invoice Sent','Escalate','Debt Collection','Client Paid'];
const registerMonths=['January','February','March','April','May','June','July','August','September','October','November','December'];

let registerSource='';

export function registerRow(r){
  const board=r.boardRow;
  const extra=r.amounts.extra??0;
  const clientInvoice=r.totalInvoice??(board&&!r.amounts.stc?board.invoice:null);
  const ofp=r.amounts.base??(clientInvoice==null?null:clientInvoice-extra);
  const invoice=board?.invoice??r.total??clientInvoice;
  const paid=board?(board.paid??(invoice!=null&&board.balance!=null?invoice-board.balance:null)):r.paid;
  const balance=board?board.balance:r.balance==null?null:r.balance+(r.stcBalance??0);
  const parts={};
  const add=(key,total,allocated)=>{
    if(total==null||total===0)return;
    parts[key]={total,paid:allocated,balance:allocated==null?null:total-allocated};
  };
  add('STC',r.amounts.stc,board?paid:r.stcPaid);
  // A partial combined receipt carries no allocation between OFP and Extra.
  const settled=clientInvoice!=null&&paid===clientInvoice;
  add('Extra',extra,settled?extra:!ofp?paid:paid===0?0:null);
  add('OFP',ofp,settled?ofp:!extra?paid:paid===0?0:null);
  const sent=r.sentDate||r.sent?.date;
  const confirmed=r.paymentDone||board?.group==='Payment Done'||['Payment Complete','Client Paid'].includes(r.status);
  const closed=confirmed&&balance!=null&&balance<=0;
  const source=r.sourceStatus||'';
  const status=closed?'Client Paid':/debt collection/i.test(source)||r.collectionEmails?.some(e=>e.status==='Accepted by provider')?'Debt Collection':
    /escalat/i.test(source)||r.escalations?.length||r.objection?'Escalate':sent||/sent invoice/i.test(source)?'Invoice Sent':
    r.complete||r.completedDate||board?.group==='Install Done'?'Install Done':'New Client';
  let mode=r.sourcePaymentType||r.paymentMethod||'';
  if(['STC','EXTRA','OFP'].includes(mode.toUpperCase()))mode='';
  if(mode==='Finance'&&r.financeProvider)mode+=' - '+r.financeProvider;
  if(/^(cash\s*\+\s*bank|bank\s*\+\s*cash)$/i.test(mode))mode='Cash + Bank';
  const dates=[...new Set([r.panelDate,r.batteryDate,r.completedDate].filter(Boolean))];
  if(!dates.length&&r.bookedDate)dates.push(r.bookedDate);
  const registerDate=sent||dates.slice().sort().at(-1)||r.paidDate||r.createdAt||'';
  const ready=dates.length>0||r.complete||board?.group==='Install Done'||!!sent||['Invoice Sent','Escalate','Debt Collection'].includes(status);
  const registerTab=closed?'completed-clients':ready?'client-ready':'new-clients';
  return {r,parts,balance,paid:board?paid:paid==null?null:paid+(r.stcPaid??0),sent,status,mode,dates,registerDate,registerTab};
}

const clientAmounts=({r})=>{
  const stcOnly=r.sourcePaymentType?.trim().toUpperCase()==='STC';
  const paid=stcOnly?0:r.boardRow?.paid??r.paid;
  const balance=stcOnly?0:r.boardRow?.balance??r.balance;
  const total=r.boardRow?.invoice??r.total??r.totalInvoice;
  const due=balance==null?null:Math.max(0,balance);
  const allocated=r.allocationStatus==='Allocated'?due:r.allocationStatus==='Not Allocated'||due===0?0:null;
  return {total,paid,balance,due,allocated,unallocated:allocated==null||due==null?null:due-allocated};
};

function register(panel,tab,{records,examples=[],readOnly=false}){
  const snapshot=examples.length&&!readOnly&&registerSource!=='crm';
  const source=snapshot?examples:records;
  const completed=tab==='completed-clients';
  const ready=tab==='client-ready';
  const outstanding=tab==='outstanding-payment';
  const archive=tab==='previous-years';
  const year=crmYear();
  const title=archive?'Previous Years':completed?'Completed Clients':`${outstanding?'Outstanding Payment':ready?'Client Ready':'New Clients'} · ${year}`;
  const jobs=source.map(r=>registerRow((r.sourceUrl||r.sample)?previewPayment(r):r)).filter(row=>{
    const recordYear=Number(row.registerDate.slice(0,4));
    if(completed)return row.registerTab===tab;
    if(archive)return recordYear>0&&recordYear<year;
    if(recordYear && recordYear!==year)return false;
    if(outstanding)return row.registerTab!=='completed-clients' && clientAmounts(row).due>0;
    return row.registerTab===tab;
  });

  const headings=['Client Name','Payment Status','Completion Date','Invoice Updated','Owner Manual Done','OFP Amount','Extra Amount','STC Amount','Total Amount','Paid Amount','Balance Amount','Payment Type','Final Payment Date','Paid Frequency','Creation Log','Last Update Log'];
  const years=[...new Set([...(completed?[String(year)]:[]),...jobs.map(row=>row.registerDate.slice(0,4)).filter(Boolean)])].sort().reverse();
  const month=registerMonths[Number(today().slice(5,7))-1];
  panel.innerHTML=`<div class="pm-workspace pm-board"><header class="pm-register-head"><h2>${title}</h2>${examples.length&&!readOnly?`<div class="pm-segment" aria-label="Register source"><button class="sales-button" data-source="board" aria-pressed="${!!snapshot}">${examples[0]?.sample?'Sample clients':'Monday register'}</button><button class="sales-button" data-source="crm" aria-pressed="${!snapshot}">CRM records</button></div>`:''}</header>
    <section class="pm-ledger-kpis" aria-label="Payment totals"></section>
    <form class="mg-register-tools pm-board-search" aria-label="Search payment register">${button('Submit',true)}<button type="reset" class="sales-button">Clear</button>${select('Month','month',['All Months',...registerMonths],archive?'All Months':month)}${select('Status','status',['All',...paymentStatuses])}${input('Client name, address or phone','query','search')}${completed||archive?select('Year','year',['All Years',...years],completed?String(year):'All Years'):''}</form>
    <div><p class="pm-count" role="status"></p><div class="adm-top"><div></div></div><div class="adm-scroll grid-register-scroll pm-scroll" role="region" tabindex="0" aria-label="Client register"><table class="grid-register pm-table"><colgroup><col style="width:280px"><col span="15"></colgroup><thead><tr class="pm-groups"><th scope="colgroup">Client details</th><th scope="colgroup" colspan="4">Invoicing</th><th scope="colgroup" colspan="7">Payment details</th><th scope="colgroup" colspan="2">Payment Dates</th><th scope="colgroup" colspan="2">Activity</th></tr><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div></div></div>`;
  const form=panel.querySelector('form');
  let selectedMetric=null;
  let applied=new FormData(form);
  function render(){
    const f=applied,query=f.get('query').trim().toLowerCase();
    const rows=jobs.filter(({r,parts,status,registerDate})=>[r.name,r.clientId,r.saleId,r.sourceInvoiceNo,r.amounts.invoiceNo,r.email,r.address,r.phone].some(v=>String(v??'').toLowerCase().includes(query))&&
      (f.get('status')==='All'||f.get('status')===status)&&(!f.get('year')||f.get('year')==='All Years'||registerDate.startsWith(f.get('year')))&&(f.get('month')==='All Months'||registerMonths[Number(registerDate.slice(5,7))-1]===f.get('month')));
    const amounts=rows.map(clientAmounts);
    const cards=[['Total Amount','total'],['Outstanding Payment','due'],['Allocated Payment','allocated'],['Not Allocated Payment','unallocated'],['Payment Collected','paid']];
    panel.querySelector('.pm-ledger-kpis').innerHTML=cards.map(([label,key])=>{
      const known=amounts.every(a=>Number.isFinite(a[key]));
      return `<button type="button" data-metric="${key}" aria-pressed="${selectedMetric===key}"><span class="pm-kpi-title">${label}</span><strong>${known?money(amounts.reduce((sum,a)=>sum+a[key],0)):'Not recorded'}</strong></button>`;
    }).join('');
    const label=cards.find(([,key])=>key===selectedMetric)?.[0];
    const visible=rows.filter((row,i)=>!selectedMetric||amounts[i][selectedMetric]!==0);
    panel.querySelector('.pm-count').textContent=`${label?label+' · ':''}${visible.length} of ${jobs.length} clients · ${snapshot?(examples[0]?.sample?'Fictional sample clients':'Monday board snapshot'):'CRM records'}`;
    panel.querySelector('tbody').innerHTML=visible.map(row=>{
      const {r,status,mode}=row,{total,paid,balance}=clientAmounts(row);
      const date=value=>formatCrmDate(value,'—');
      const latest=[r.updatedAt,...(r.history||[]).map(event=>event.at),r.createdAt].filter(Boolean).sort().at(-1);
      const manual=r.documents?.some(file=>file.label==='Owner Manual');
      const split=mode==='Cash + Bank'?`<small>Cash ${money(r.cashSplit)} · Bank ${money(r.bankSplit)}</small>`:'';
      const cells=[esc(status),date(r.completedDate),date(r.invoice?.at||row.sent),manual===undefined?'—':manual?'Done':'Pending',
        money(r.amounts.base),money(r.amounts.extra),money(r.amounts.stc),money(total),money(paid),money(balance),
        esc(mode||'—')+split,date(row.registerTab==='completed-clients'?(r.paidDate||settledPaymentDate(r)):null),
        esc(r.paidFrequency||'—'),date(r.createdAt),date(latest)];
      return `<tr><td><div class="pm-name-cell"><a href="${recordUrl(tab,r.id)}">${esc(r.name)}</a>${contacts(r)}</div><small>Client ID · ${esc(r.clientId||'Not recorded')}</small></td>${cells.map(value=>`<td><div class="pm-value-box">${value}</div></td>`).join('')}</tr>`;
    }).join('')||`<tr><td colspan="${headings.length}">No matching clients.</td></tr>`;
  }
  panel.querySelector('.pm-ledger-kpis').onclick=e=>{
    const card=e.target.closest('button[data-metric]');
    if(!card)return;
    selectedMetric=selectedMetric===card.dataset.metric?null:card.dataset.metric;
    render();
    panel.querySelector('[data-metric="'+card.dataset.metric+'"]').focus({preventScroll:true});
  };
  form.onsubmit=e=>{e.preventDefault();applied=new FormData(form);render();};
  form.onreset=()=>setTimeout(()=>{selectedMetric=null;applied=new FormData(form);render();},0);
  for(const b of panel.querySelectorAll('[data-source]'))b.onclick=()=>{registerSource=b.dataset.source;register(panel,tab,{records,examples,readOnly});};
  bindAddress(panel);
  render();
  bindRegisterScroll(panel);
}

const paymentSteps=['Send Documents','Contact Client','Escalation Request','Debt Collection','Payment Complete','Net Meter Request','Payment Work'];
const workCategories=[['base','OFP'],['stc','STC'],['extra','Extra']];
const adjustmentKey=id=>'pm-preview-adjustments:'+id;
function previewPayment(original){
  const r=structuredClone(original);
  const entries=JSON.parse(localStorage.getItem(adjustmentKey(r.id))||'[]');
  for(const {category,before,amount} of entries){
    const delta=amount-(before??0);
    r.amounts[category]=amount;
    for(const key of ['invoice','balance'])if(r.boardRow?.[key]!=null)r.boardRow[key]+=delta;
    if(r.total!=null)r.total+=delta;
    if(category!=='stc'&&r.totalInvoice!=null){r.totalInvoice+=delta;if(r.sample)r.balance+=delta;}
  }
  return r;
}
function attachSteps(panel,r,initial=1,canAdjust=false){
  const body=panel.querySelector('.pm-detail-layout'),preview=!!(r.sourceUrl||r.sample),key='pm-preview-notes:'+r.id;
  const notes=()=>preview?JSON.parse(localStorage.getItem(key)||'[]'):(r.stepNotes||[]);
  const wrap=document.createElement('div');
  wrap.className='pm-step-layout';body.before(wrap);
  const payment=registerRow(r);
  const paymentFields=[
    ['Status',payment.status],
    ['Payment Needed',Object.keys(payment.parts).join(' + ')],
    ['Pay Mode',payment.mode],
    ...(payment.mode==='Cash + Bank'?[['Cash split',money(r.cashSplit)],['Bank split',money(r.bankSplit)]]:[]),
    ['Invoice Number',r.sourceInvoiceNo||r.amounts.invoiceNo],
    ['Invoice Date',formatCrmDate(payment.sent,'—')],
    ['Total',money(r.boardRow?.invoice??r.total??r.totalInvoice)],
    ['Paid',money(payment.paid)],
    ['Balance',money(payment.balance)]
  ];
  wrap.innerHTML=`<aside><nav aria-label="Payment steps">${paymentSteps.map((name,i)=>`<button type="button" data-step="${i+1}">${i+1} · ${name}</button>`).join('')}</nav><section class="pm-card"><h3>Payment Details</h3>${paymentFields.map(([label,value])=>field(label,value||'—')).join('')}</section></aside>`;
  wrap.append(body);
  for(const [category,label] of workCategories){
    const part=payment.parts[label],value=r.amounts[category]??part?.total;
    const form=canAdjust?`<form data-action="adjust-payment"><input type="hidden" name="category" value="${category}"><div class="pm-form">${input('Final '+label+' amount','amount','number',dollars(value),'required min="0" max="99999999.99" step="0.01"')}${input('Reason for change','reason','text','','required maxlength="1000"')}</div>${button('Save '+label+' amount',true)}</form>`:'';
    body.insertAdjacentHTML('beforeend',`<section class="pm-card" data-work-step="7"><h3>${label} Payment Work</h3><div class="pm-form">${field('Total',money(value))}${field('Paid',money(part?.paid))}${field('Balance',money(part?.balance))}</div>${form}</section>`);
  }
  if(!preview)body.insertAdjacentHTML('beforeend',`<section class="pm-card" data-work-step="6"><h3>Net Meter Request</h3>${field('Payment date',formatCrmDate(settledPaymentDate(r),'Awaiting confirmed payment'))}${r.netMeterReadyAt&&r.released?`<a href="#grid-management/${encodeURIComponent(r.id)}/meter">Open Grid Management</a>`:'Awaiting eligible payment handoff.'}</section>`);
  body.insertAdjacentHTML('beforeend',`<section class="pm-card"><h3>Notes</h3><ul class="pm-history" data-notes></ul><form data-action="step-note"><input type="hidden" name="step"><label>Note<textarea name="note" maxlength="1000" required></textarea></label>${button('Save note',true)}</form></section>`);
  const form=body.querySelector('[data-action="step-note"]');
  function show(step){
    wrap.querySelectorAll('[data-step]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.step)===step)));
    body.querySelectorAll('[data-work-step]').forEach(el=>el.hidden=Number(el.dataset.workStep)!==step&&el.dataset.workStep!=='0');
    form.elements.step.value=step;form.elements.note.value='';
    body.querySelector('[data-notes]').innerHTML=notes().filter(n=>Number(n.step)===step).map(n=>`<li>${esc(n.note)}<small>${esc(n.by)} · ${formatCrmDate(n.at)}</small></li>`).join('');
  }
  wrap.querySelector('nav').onclick=e=>{const b=e.target.closest('[data-step]');if(b)show(Number(b.dataset.step));};
  if(preview)form.onsubmit=e=>{
    e.preventDefault();const step=Number(form.elements.step.value),note=form.elements.note.value.trim();if(!note)return;
    localStorage.setItem(key,JSON.stringify([...notes(),{step,note,by:'Local preview',at:new Date().toISOString()}]));show(step);
  };
  show(initial);
}
function exampleDetail(panel,tab,original,step=1){
  const r=previewPayment(original);
  const row=registerRow(r),facts=[
    [field('Invoice number',r.sourceInvoiceNo),field('Invoice sent',formatCrmDate(r.sentDate)),field('Invoice amount',money(r.totalInvoice)),field('Base amount',money(r.amounts.base)),field('Extra amount',money(r.amounts.extra)),field('STC amount',money(r.amounts.stc)),field('Payment type',r.sourcePaymentType)],
    [field('Phone',r.phone),field('Email',r.email)],
    [field('Escalation status',row.status==='Escalate'?'Escalated':'No escalation recorded')],
    [field('Collection status',row.status==='Debt Collection'?'Debt Collection':'No referral recorded')],
    [field('Total',money(r.total)),field('Paid',money(row.paid)),field('Balance',money(row.balance)),field('Payment date',formatCrmDate(r.paidDate))],
    [field('Payment date',formatCrmDate(row.status==='Client Paid'?r.paidDate:null,'Awaiting confirmed payment')),field('Request status','No request recorded in this snapshot')]
  ];
  panel.innerHTML=`<div class="pm-workspace"><div class="grid-detail-back"><a href="${base}/${tab}" class="sales-button">← Payment Register</a>${r.sourceUrl?`<a class="sales-button" href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">Open Monday item ↗</a>`:''}</div><div class="grid-detail-hero"><div><h2>${esc(r.name)}</h2><p>${r.sample?'Fictional sample client':'Monday snapshot'} · Notes and amount changes saved in this browser</p></div>${contacts(r)}</div><div class="pm-detail-layout">${facts.map((fields,i)=>`<section class="pm-card" data-work-step="${i+1}"><h3>${paymentSteps[i]}</h3><div class="pm-form">${fields.join('')}</div></section>`).join('')}</div></div>`;
  if(r.flags?.length)panel.querySelector('.pm-detail-layout').insertAdjacentHTML('afterbegin','<section class="pm-flags"><h3>Review Payment</h3><ul>'+r.flags.map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul></section>');
  attachSteps(panel,r,step,true);bindAddress(panel);
  panel.querySelectorAll('[data-action="adjust-payment"]').forEach(form=>form.onsubmit=e=>{
    e.preventDefault();
    const {category,amount,reason}=Object.fromEntries(new FormData(form));
    const label=workCategories.find(([key])=>key===category)[1];
    const before=r.amounts[category]??row.parts[label]?.total??null;
    const cents=Math.round(Number(amount)*100);
    if(cents===before||!reason.trim())return;
    const key=adjustmentKey(r.id),entries=JSON.parse(localStorage.getItem(key)||'[]');
    localStorage.setItem(key,JSON.stringify([...entries,{category,before,amount:cents,reason,at:new Date().toISOString()}]));
    exampleDetail(panel,tab,original,7);
  });
}
function record(panel,tab,r,authority,message='',step=1){

  const path=`/api/payments/${encodeURIComponent(r.id)}`;
  const currentRoute=location.hash;
  const packageFiles=files.map(label=>r.invoice?.files.find(file=>file.label===label)||r.documents.findLast(file=>file.label===label));
  const docLinks=files.map((label,i)=>`<li><span>${label}</span>${packageFiles[i]?`<a href="${path}/documents/${encodeURIComponent(packageFiles[i].id)}" target="_blank" rel="noopener">${esc(packageFiles[i].name)} ↗</a>`:'<small>Missing</small>'}</li>`).join('');
  const availableForEscalation=r.stuck&&r.balance>0&&r.escalations.length<2;
  const invoiceForm=r.invoice?r.sent?`<p>Sent ${formatCrmDate(r.sent.date)} · ${esc(r.sent.by)}</p><p>${esc(r.sent.reference)}</p>`:
    `<p>Prepared for ${esc(r.invoice.recipient)} · ${formatCrmDate(r.invoice.at)}</p><a class="sales-button" href="${path}/invoice-email" download>Download email draft with attachments</a><form data-action="record-invoice-sent"><div class="pm-form">${input('Invoice sent date','sentDate','date',today(),'required')}${input('Delivery reference','reference','text','','required maxlength="1000"')}</div><label class="pm-check"><input type="checkbox" name="confirm" required> This package was sent to the client</label>${button('Record invoice sent',true)}</form><form data-action="cancel-invoice">${button('Withdraw unsent package')}</form>`:
    `<form data-action="upload"><div class="pm-form">${select('Document','label',files)}${input('Attachment','file','file','','required accept=".pdf,.png,.jpg,.jpeg,.txt"')}</div>${button('Attach file')}</form><form data-action="prepare-invoice">${input('Recipient email','recipient','email',r.email,'required')}<label class="pm-check"><input type="checkbox" name="confirm" required> I reviewed the recipient and all three attachments</label>${button('Prepare invoice package',true)}</form>`;
  panel.innerHTML=`<div class="pm-workspace"><div class="grid-detail-back"><a href="${base}/${tab}" class="sales-button">← Payment Register</a>${badge(r.status)}</div><div class="grid-detail-hero"><div><span>${esc(r.saleId)}</span><h2>${esc(r.name)}</h2><p>${esc(r.address)}</p></div>${contacts(r)}</div>
    <div class="pm-metrics pm-record-metrics">${[['Total Invoice Amount',r.totalInvoice],['STC Amount',r.amounts.stc],['Total Amount',r.total],['Paid',r.paid],['Balance',r.balance]].map(([label,value])=>field(label,money(value))).join('')}</div>
    <p class="pm-notice" role="status">${esc(message)}</p><p class="mg-error" role="alert"></p>
    ${r.flags.length?`<section class="pm-flags"><h3>Needs attention</h3><ul>${r.flags.map(flag=>`<li>${esc(flag)}</li>`).join('')}</ul></section>`:''}
    ${r.netMeterReadyAt?`<p class="grid-demo">${r.released?'Payment verified for net metering.':'Net-meter handoff on hold pending crossover review.'} <a href="#grid-management/${encodeURIComponent(r.id)}/meter">Open Grid Management</a></p>`:''}
    <div class="pm-detail-layout"><section class="pm-card" data-work-step="1"><h3>Invoice details</h3><div class="pm-form">${field('Signed payment method',r.paymentMethod)}${field('Finance provider',r.financeProvider)}</div>${r.invoice?`<div class="pm-form">${field('Invoice No',r.amounts.invoiceNo)}${field('Add-on description',r.amounts.addOnDescription??r.signedExtras)}${field('Invoice Amount',money(r.amounts.base))}${field('Extra Amount',money(r.amounts.extra))}${field('Balance Type',r.amounts.balanceType)}${field('Invoice due date',formatCrmDate(r.amounts.dueDate))}</div>`:
      `<form data-action="save-details"><div class="pm-form">${input('Invoice No','invoiceNo','text',r.details.invoiceNo,'maxlength="100"')}${input('Add-on description','addOnDescription','text',r.details.addOnDescription??r.signedExtras,'maxlength="1000"')}${input('Invoice Amount','base','number',dollars(r.details.base),'required min="0" step="0.01"')}${input('Extra Amount','extra','number',dollars(r.details.extra),'required min="0" step="0.01"')}${input('STC Amount','stc','number',dollars(r.details.stc),'required min="0" step="0.01"')}${select('Balance Type','balanceType',['Select','Client','Finance Provider','Split'],r.details.balanceType)}${input('Invoice due date','dueDate','date',r.details.dueDate,'required')}${input('STC signature reference','stcSignature','text',r.details.stcSignature,'maxlength="1000"')}</div><label class="pm-check"><input name="extrasConfirmed" type="checkbox" ${r.details.extrasConfirmed?'checked':''}> Add-ons reviewed and confirmed</label>${button('Save invoice details')}</form>`}</section>
    <section class="pm-card" data-work-step="1"><h3>Send Client Invoice</h3><ul class="pm-package">${docLinks}</ul>${invoiceForm}</section>
    <section class="pm-card" data-work-step="4"><h3>Debt collection</h3>
      <p><strong>${esc(r.collectionPlan.state)}</strong>${r.collectionPlan.nextDate?` · Email ${r.collectionPlan.number} of 4 eligible ${formatCrmDate(r.collectionPlan.nextDate)}`:''}</p>
      ${r.collectionDecision?`<p>${esc(r.collectionDecision.reason)} ${r.collectionDecision.until?' · Through '+formatCrmDate(r.collectionDecision.until):''}</p>`:''}
      <form data-action="collection-decision"><div class="pm-form">${select('Stop reminders','kind',['Conclusion recorded','Extension agreed','Contact on hold'])}${input('Extension through','until','date')}</div><label>Reason or agreed terms<textarea name="reason" required maxlength="1000"></textarea></label>${button('Save and stop reminders',true)}</form>
      <ul class="pm-history">${(r.collectionEmails||[]).map(e=>`<li>Email ${esc(e.number)} · ${esc(e.status)} · ${formatCrmDate(e.at)}<small>${esc(e.recipient)}</small></li>`).join('')}</ul></section>
    <section class="pm-card" data-work-step="1"><h3>STC paperwork</h3><p>${esc(r.stcPaperwork?.state||'No paperwork decision recorded')} ${esc(r.stcPaperwork?.reference||'')}</p><form data-action="stc-paperwork">${select('Paperwork status','state',['Awaiting documents','Rectification required','Paperwork complete'],r.stcPaperwork?.state)}${input('Evidence or outstanding issue','reference','text','','required maxlength="1000"')}${button('Record paperwork status')}</form></section>
    <section class="pm-card" data-work-step="2"><h3>Payment conversations</h3><form data-action="follow-up"><div class="pm-form">${select('Contact method','channel',['Phone','Email','SMS','Other'])}${input('Promised payment date','promisedDate','date')}${input('Next follow-up','nextDate','date')}</div><label>Conversation outcome<textarea name="outcome" required maxlength="1000"></textarea></label>${button('Record conversation')}</form><ul class="pm-history">${[...r.followUps].reverse().map(f=>`<li><strong>${esc(f.channel)} · ${formatCrmDate(f.at)} · ${esc(f.by)}</strong><p>${esc(f.outcome)}</p>${f.promisedDate?`<small>Promised ${formatCrmDate(f.promisedDate)}</small>`:''}${f.nextDate?`<small>Next follow-up ${formatCrmDate(f.nextDate)}</small>`:''}</li>`).join('')}</ul></section>
    <section class="pm-card" data-work-step="3"><h3>Payment objection and escalation</h3>${r.objection?`<p>${esc(r.objection)}</p>`:''}${r.sent&&r.balance>0?`<form data-action="${r.objection?'resolve-objection':'objection'}">${input(r.objection?'Resolution':'Objection reason','reason','text','','required maxlength="1000"')}${button(r.objection?'Resolve objection':'Record objection')}</form>`:''}
    <ol class="pm-history">${r.escalations.map(s=>`<li><strong>Step ${s.step} · ${esc(s.owner)}</strong>${s.decision?`<p>${esc(s.decision)}</p>`:''}<p>${esc(s.reason)}</p><small>Next action ${formatCrmDate(s.nextDate)} · ${esc(s.by)}</small></li>`).join('')}</ol>
    ${availableForEscalation&&(r.escalations.length===0||authority==='senior-management')?`<form data-action="escalate"><div class="pm-form">${input('Escalation owner','owner','text','','required maxlength="1000"')}${input('Next action date','nextDate','date','','required')}${input('Reason','reason','text','','required maxlength="1000"')}${r.escalations.length?select('Decision','decision',['Select','Higher management follow-up','Debt collection referral authorised']):''}</div>${button(r.escalations.length?'Record authorised Step 2':'Escalate to Step 1')}</form>`:availableForEscalation?'<p>Step 2 requires higher management approval.</p>':!r.objection&&!r.escalations.length?'<p>No payment escalation recorded.</p>':''}</section>
    <section class="pm-card" data-work-step="5"><h3>Verified receipts</h3>${authority?`<form data-action="receipt"><div class="pm-form">${select('Receipt type','kind',tab==='stc-payment'?['stc','client']:['client','stc'])}${input('Amount','amount','number','','required min="0.01" step="0.01"')}${input('Payment date','paidOn','date',today(),'required')}${input('Verified payment reference','reference','text','','required maxlength="1000"')}</div>${button('Record verified receipt',true)}</form>`:'<p>Receipt verification is restricted to accounting or authorised higher management.</p>'}<ul class="pm-history">${[...r.receipts].reverse().map(v=>`<li><strong>${v.kind==='stc'?'STC':'Client'} · ${money(v.amount)} · ${formatCrmDate(v.paidOn)}</strong><small>${esc(v.reference)} · ${esc(v.by)}</small></li>`).join('')}</ul></section>
    <section class="pm-card" data-work-step="0"><h3>Activity history</h3><ul class="pm-history">${[...r.history].reverse().map(a=>`<li><strong>${esc(a.action)}</strong><small>${formatCrmDate(a.at)} · ${esc(a.actor)}</small></li>`).join('')||'<li>No payment activity recorded yet.</li>'}</ul></section></div></div>`;
  attachSteps(panel,r,step,Boolean(authority));
  bindAddress(panel);
  panel.querySelectorAll('form[data-action]').forEach(form=>form.addEventListener('submit',async event=>{
    event.preventDefault();
    const submit=form.querySelector('button');submit.disabled=true;
    const errorBox=panel.querySelector('.mg-error');errorBox.textContent='';
    const fields=new FormData(form),action=form.dataset.action;
    try{
      let data;
      if(action==='upload'){
        const file=fields.get('file');
        if(!file?.size||file.size>8*1024*1024)throw Error('Select a non-empty file up to 8 MB.');
        const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
        data=await api(`${path}/documents`,{revision:r.revision,label:fields.get('label'),name:file.name,content});
      }else data=await api(path,{...Object.fromEntries(fields),action,revision:r.revision,confirm:fields.has('confirm'),extrasConfirmed:fields.has('extrasConfirmed')});
      if(location.hash===currentRoute)record(panel,tab,data.record,data.authority,'Saved.',Number(panel.querySelector('[data-step][aria-pressed=true]').dataset.step));
    }catch(error){if(errorBox.isConnected){errorBox.textContent=error.message;errorBox.scrollIntoView({block:'nearest'});}}
    finally{submit.disabled=false;}
  }));
}

export async function mountFullCompletion(panel){
  const route=location.hash;
  try{
    const response=await api('/api/job-management');
    const records=response.records.filter(r=>installStep(r)==='installation'&&(!focusedInstallId()||r.id===focusedInstallId()));
    if(location.hash!==route)return;
    panel.innerHTML=`<div class="pm-workspace"><h2>Partial Install / Install</h2>${records.map(r=>`<section class="pm-card"><h3>${esc(r.fields['Preferred Name'])}</h3><p>${esc(r.fields['Sale ID'])}</p>${r.partialCompletion?`<p>Partially completed ${formatCrmDate(r.partialCompletion.at)} · ${esc(r.partialCompletion.by)}</p>`:''}${r.projectCompletion?`<p>Completed ${formatCrmDate(r.projectCompletion.at)} · ${esc(r.projectCompletion.by)}</p>`:`<form data-id="${esc(r.id)}" data-revision="${r.revision}">${input('Completed installation date','installDate','date','')}${input('Completion evidence or reference','evidence','text','','required maxlength="1000"')}${r.partialCompletion?'':'<button class="sales-button" type="submit" value="partial-completion">Record Partial Completion</button>'}<button class="sales-button primary" type="submit" value="full-completion">Record Full Completion</button><p class="mg-error" role="alert"></p></form>`}</section>`).join('')||'<p>No booked jobs are ready for completion review.</p>'}</div>`;
    panel.querySelectorAll('form').forEach(form=>form.addEventListener('submit',async event=>{
      event.preventDefault();const submit=event.submitter;if(!submit)return;const date=form.elements.installDate;if(submit.value==='full-completion'&&!date.value){date.setCustomValidity('Enter the completed installation date.');date.reportValidity();date.setCustomValidity('');return;}submit.disabled=true;
      try{await api(`/api/payments/${encodeURIComponent(form.dataset.id)}`,{action:submit.value,revision:Number(form.dataset.revision),installDate:date.value,evidence:new FormData(form).get('evidence')});if(location.hash===route)await mountFullCompletion(panel);}
      catch(error){form.querySelector('.mg-error').textContent=error.message;submit.disabled=false;}
    }));
  }catch(error){if(location.hash===route)panel.innerHTML=`<p class="mg-error" role="alert">${esc(error.message)}</p>`;}
}
