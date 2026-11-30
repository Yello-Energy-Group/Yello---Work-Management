import {formatCrmDate} from './crm-standards.js';
import {inputDate} from './grid-model.js';

const base='#payment-management';
const statusTabs=['All','Install Scheduled','Missing Data','Invoice to Send','Invoice Sent','Payment Objection','Client Paid'];
const columns=['Client Name','Contact','Invoice No','Debt collection','Invoice Amount','Extra Amount','Total Invoice Amount','STC Amount','Total Amount','Paid','Balance','Balance Type','Status'];
const stcColumns=['Client Name','Contact','STC Amount','Paid','Balance','Status'];
const files=['CCEW','Owner Manual','Invoice'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const aud=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
const money=cents=>cents==null?'—':aud.format(cents/100);
const dollars=cents=>cents==null?'':(cents/100).toFixed(2);
const today=()=>inputDate(new Date().toISOString()).slice(0,10);
const filters={source:'',year:'All',month:'',from:'',to:'',query:'',status:'All',types:new Set()};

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
    }else if(id&&data.record.sourceUrl)exampleDetail(panel,tab,data.record);
    else if(id)record(panel,tab,data.record,data.authority);
    else register(panel,tab,data);
  }catch(error){if(pending.isConnected)panel.innerHTML=`<p class="mg-error" role="alert">${esc(error.message)}</p>`;}
}


function register(panel,tab,{records,examples=[],missingRecords,emailConfigured,readOnly=false}){
  const stc=tab==='stc-payment', headings=stc?stcColumns:columns;
  if(readOnly) filters.source='crm';
  filters.source||=examples.length?'examples':'crm';
  const exampleMode=filters.source==='examples', source=exampleMode?examples:records;
  const activityDates=r=>[r.bookedDate,r.completedDate,r.sent?.date||r.sentDate,r.paidDate,...r.receipts.map(p=>p.paidOn)].filter(Boolean);
  const years=[...new Set([today().slice(0,4),...source.flatMap(activityDates).map(d=>d.slice(0,4))])].sort().reverse();
  const paymentTypes=['OFP','STC','EXTRA'];
  panel.innerHTML=`<div class="pm-workspace"><div class="pm-register-head"><h2>${stc?'STC Payment':'Payment Register'}</h2>
    ${examples.length?`<div class="pm-segment" role="group" aria-label="Payment data source">${[['examples','Monday examples'],['crm','CRM records']].map(([value,label])=>`<button type="button" class="sales-button" data-source="${value}" aria-pressed="${value===filters.source}">${label}</button>`).join('')}</div>`:''}</div>
    ${readOnly?'<p class="pm-source-note">Read-only Finance QA payments from yello-crm-test.</p>':''}
    ${exampleMode?'<p class="pm-source-note">Read-only Monday examples. Amounts without a reliable payment date stay in the register for review.</p>':''}
    ${!readOnly&&!exampleMode&&!stc?`<p class="pm-source-note"><strong>Debt collection</strong> · Up to four weekly reminders for overdue client invoices, starting 14 days after installation completion. ${emailConfigured?'Email sending enabled.':'Email sending is off in this preview.'}</p>`:''}
    <div class="pm-metrics pm-overview" aria-label="Payment dashboard"></div>
    <div class="pm-filter-panel">
      <div class="pm-toolbar">${input('Find a payment','query','search',filters.query,'placeholder="Client, Sale ID, invoice number, suburb, phone or email"')}${input('Month','month','month',filters.month)}${input('From','from','date',filters.from)}${input('To','to','date',filters.to)}<button type="button" class="sales-button" data-reset>Clear filters</button></div>
      <div class="pm-filter-row"><div class="pm-filter-group"><span>Year</span><div class="pm-segment" role="group" aria-label="Year">${['All',...years].map(year=>`<button type="button" class="sales-button" data-year="${year}">${year==='All'?'All years':year}</button>`).join('')}</div></div>
      <fieldset class="pm-filter-group"><legend>Payment type</legend><div class="pm-type-options">${paymentTypes.map(type=>`<label class="pm-check"><input type="checkbox" value="${type}" name="paymentType" ${filters.types.has(type)?'checked':''}> ${type}</label>`).join('')}</div></fieldset></div>
      <p class="pm-range-note">The register matches booking, invoice or payment dates. Dashboard amounts use payment dates.</p>
      <p class="mg-error pm-date-error" role="alert" hidden>“To” must be on or after “From”.</p>
    </div>
    <div class="pm-status-tabs pm-segment" role="group" aria-label="Payment status">${(readOnly?['All','Invoice on file']:statusTabs).map(s=>`<button type="button" class="sales-button" data-status="${s}">${s}</button>`).join('')}</div>
    <p class="pm-count" role="status"></p><div class="grid-register-scroll pm-scroll" role="region" tabindex="0" aria-label="Payment register"><table class="grid-register pm-table"><thead><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody></tbody></table></div></div>`;
  function redraw(){
    const query=filters.query.trim().toLowerCase(),digits=query.replace(/\D/g,'');
    const invalidRange=filters.from&&filters.to&&filters.from>filters.to;
    const inRange=d=>!!d&&!invalidRange&&(filters.year==='All'||d.startsWith(filters.year))&&(!filters.month||d.startsWith(filters.month))&&(!filters.from||d>=filters.from)&&(!filters.to||d<=filters.to);
    const dateSelected=filters.year!=='All'||filters.month||filters.from||filters.to;
    const matchesType=(r,type)=>type==='STC'?r.amounts.stc>0||r.receipts.some(p=>p.kind==='stc'):
      type==='EXTRA'?r.amounts.extra>0:r.totalInvoice>0||r.amounts.base>0||r.receipts.some(p=>p.kind==='client');
    const includes=(r,term)=>[r.name,r.saleId,r.phone,r.email,r.address,r.sourceInvoiceNo,r.amounts.invoiceNo,r.sent?.reference].some(v=>String(v??'').toLowerCase().includes(term));
    const selected=source.filter(r=>(!stc||matchesType(r,'STC')||(r.amounts.stc==null&&!exampleMode))&&
      (!filters.types.size||[...filters.types].some(type=>matchesType(r,type)))&&
      (!dateSelected||activityDates(r).some(inRange))&&
      (!query||query.split(/\s+/).every(term=>includes(r,term))||(/^[+\d\s()-]+$/.test(query)&&digits.length>=3&&String(r.phone??'').replace(/\D/g,'').includes(digits))));
    const receipts=selected.flatMap(r=>r.receipts).filter(p=>inRange(p.paidOn));
    const sum=kind=>receipts.filter(p=>p.kind===kind).reduce((total,p)=>total+p.amount,0);
    const ofp=sum('client'),stcPaid=sum('stc');
    const needsReview=r=>r.flags.length>0||r.status==='Review Payment'||r.status==='Payment Objection';
    const reviewCount=selected.filter(needsReview).length;
    const cards=[['Total Payments',money(ofp+stcPaid)],['OFP',money(ofp)],['STC',money(stcPaid)]];
    panel.querySelector('.pm-metrics').hidden=readOnly;
    panel.querySelector('.pm-metrics').innerHTML=cards.map(([name,value])=>`<div><span>${name}</span><strong>${value}</strong></div>`).join('')+
      `<button type="button" class="pm-review-card" data-review aria-pressed="${filters.status==='Review Payment'}"><span>Review Payment</span><strong>${reviewCount}</strong></button>`;
    const rows=selected.filter(r=>filters.status==='All'||(filters.status==='Review Payment'?needsReview(r):r.status===filters.status))
      .sort((a,b)=>String(b.bookedDate??'').localeCompare(a.bookedDate??'')||a.name.localeCompare(b.name));
    panel.querySelector('.pm-date-error').hidden=!invalidRange;
    panel.querySelector('.pm-count').textContent=`${rows.length} ${rows.length===1?'job':'jobs'}${!exampleMode&&missingRecords?` · ${missingRecords} booked jobs without a payment record`:''}`;
    panel.querySelector('tbody').innerHTML=rows.map(r=>{
      const amounts=stc?[r.amounts.stc,r.stcPaid,r.stcBalance]:[r.amounts.base,r.amounts.extra,r.totalInvoice,r.amounts.stc,r.total,r.paid,r.balance];
      return `<tr><td><a href="${recordUrl(tab,r.id)}">${esc(r.name)}</a><small>${esc([r.saleId,r.bookedDate?formatCrmDate(r.bookedDate):''].filter(Boolean).join(' · '))}</small></td><td>${contacts(r)}</td>${stc?'':`<td>${esc(r.amounts.invoiceNo||r.sourceInvoiceNo||'—')}</td><td>${esc(r.collectionPlan?.state||'—')}${r.collectionPlan?.nextDate?`<small>${formatCrmDate(r.collectionPlan.nextDate)}</small>`:''}</td>`}${amounts.map(value=>`<td>${money(value)}</td>`).join('')}${stc?'':`<td>${esc(r.amounts.balanceType||'—')}</td>`}<td>${badge(r.status)}${r.flags.length?`<small title="${esc(r.flags.join(' · '))}">${esc(r.flags[0])}</small>`:''}</td></tr>`;
    }).join('')||`<tr><td colspan="${headings.length}">${source.length?'No jobs match these filters.':'Payment records appear after an installation is booked in Job Management.'}</td></tr>`;
    panel.querySelectorAll('[data-status]').forEach(b=>b.setAttribute('aria-pressed',String(filters.status===b.dataset.status)));
    panel.querySelectorAll('[data-year]').forEach(b=>b.setAttribute('aria-pressed',String(filters.year===b.dataset.year)));
  }
  function setPeriod(value){
    filters.month=value;filters.from='';filters.to='';
    if(value)filters.year=value.slice(0,4);
    for(const key of ['month','from','to'])panel.querySelector(`[name="${key}"]`).value=filters[key];
  }
  redraw();
  bindAddress(panel);
  panel.querySelector('[name="query"]').addEventListener('input',e=>{filters.query=e.target.value;redraw();});
  panel.querySelector('.pm-filter-panel').addEventListener('change',e=>{
    const {name,value,checked}=e.target;
    if(name==='paymentType'){if(checked)filters.types.add(value);else filters.types.delete(value);}
    if(name==='month')setPeriod(value);
    if(name==='from'||name==='to'){
      filters[name]=value;
      filters.month='';
      panel.querySelector('[name="month"]').value='';
    }
    redraw();
  });
  panel.querySelector('.pm-workspace').addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button)return;
    if(button.dataset.source){filters.source=button.dataset.source;register(panel,tab,{records,examples,missingRecords,emailConfigured,readOnly});return;}
    if(button.hasAttribute('data-reset')){Object.assign(filters,{query:'',year:'All',month:'',from:'',to:'',status:'All',types:new Set()});register(panel,tab,{records,examples,missingRecords,emailConfigured,readOnly});return;}
    if(button.dataset.year){const year=button.dataset.year;setPeriod('');filters.year=year;}
    else if(button.hasAttribute('data-review'))filters.status=filters.status==='Review Payment'?'All':'Review Payment';
    else if(button.dataset.status)filters.status=button.dataset.status;
    else return;
    redraw();
    if(button.hasAttribute('data-review'))panel.querySelector('[data-review]').focus();
  });
}

function exampleDetail(panel,tab,r){
  panel.innerHTML=`<div class="pm-workspace"><div class="grid-detail-back"><a href="${base}/${tab}" class="sales-button">← Payment Register</a>${badge(r.status)}</div>
    <div class="grid-detail-hero"><div><h2>${esc(r.name)}</h2><p>Read-only Monday example</p></div><a class="sales-button" href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">Open Monday item ↗</a></div>
    <div class="pm-metrics pm-record-metrics">${[['Invoice Amount',r.amounts.base],['Extra Amount',r.amounts.extra],['Total Invoice Amount',r.totalInvoice],['STC Amount',r.amounts.stc],['Paid',r.paid??r.stcPaid],['Balance',r.balance??r.stcBalance]].map(([label,value])=>field(label,money(value))).join('')}</div>
    <div class="pm-card pm-form">${field('Monday status',r.sourceStatus)}${field('Payment type on Monday',r.sourcePaymentType)}${field('Invoice number',r.sourceInvoiceNo)}${field('Install booked for',r.bookedDate?formatCrmDate(r.bookedDate):'—')}${field('Invoice sent',r.sentDate?formatCrmDate(r.sentDate):'—')}${field('Payment done date',r.paidDate?formatCrmDate(r.paidDate):'—')}</div>
    ${r.flags.length?`<section class="pm-flags"><h3>Review Payment</h3><ul>${r.flags.map(flag=>`<li>${esc(flag)}</li>`).join('')}</ul></section>`:''}</div>`;
}

function record(panel,tab,r,authority,message=''){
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
    <div class="pm-detail-layout"><section class="pm-card"><h3>Invoice details</h3><div class="pm-form">${field('Signed payment method',r.paymentMethod)}${field('Finance provider',r.financeProvider)}</div>${r.invoice?`<div class="pm-form">${field('Invoice No',r.amounts.invoiceNo)}${field('Add-on description',r.amounts.addOnDescription??r.signedExtras)}${field('Invoice Amount',money(r.amounts.base))}${field('Extra Amount',money(r.amounts.extra))}${field('Balance Type',r.amounts.balanceType)}${field('Invoice due date',formatCrmDate(r.amounts.dueDate))}</div>`:
      `<form data-action="save-details"><div class="pm-form">${input('Invoice No','invoiceNo','text',r.details.invoiceNo,'maxlength="100"')}${input('Add-on description','addOnDescription','text',r.details.addOnDescription??r.signedExtras,'maxlength="1000"')}${input('Invoice Amount','base','number',dollars(r.details.base),'required min="0" step="0.01"')}${input('Extra Amount','extra','number',dollars(r.details.extra),'required min="0" step="0.01"')}${input('STC Amount','stc','number',dollars(r.details.stc),'required min="0" step="0.01"')}${select('Balance Type','balanceType',['Select','Client','Finance Provider','Split'],r.details.balanceType)}${input('Invoice due date','dueDate','date',r.details.dueDate,'required')}${input('STC signature reference','stcSignature','text',r.details.stcSignature,'maxlength="1000"')}</div><label class="pm-check"><input name="extrasConfirmed" type="checkbox" ${r.details.extrasConfirmed?'checked':''}> Add-ons reviewed and confirmed</label>${button('Save invoice details')}</form>`}</section>
    <section class="pm-card"><h3>Send Client Invoice</h3><ul class="pm-package">${docLinks}</ul>${invoiceForm}</section>
    <section class="pm-card"><h3>Debt collection</h3>
      <p><strong>${esc(r.collectionPlan.state)}</strong>${r.collectionPlan.nextDate?` · Email ${r.collectionPlan.number} of 4 eligible ${formatCrmDate(r.collectionPlan.nextDate)}`:''}</p>
      ${r.collectionDecision?`<p>${esc(r.collectionDecision.reason)} ${r.collectionDecision.until?' · Through '+formatCrmDate(r.collectionDecision.until):''}</p>`:''}
      <form data-action="collection-decision"><div class="pm-form">${select('Stop reminders','kind',['Conclusion recorded','Extension agreed','Contact on hold'])}${input('Extension through','until','date')}</div><label>Reason or agreed terms<textarea name="reason" required maxlength="1000"></textarea></label>${button('Save and stop reminders',true)}</form>
      <ul class="pm-history">${(r.collectionEmails||[]).map(e=>`<li>Email ${esc(e.number)} · ${esc(e.status)} · ${formatCrmDate(e.at)}<small>${esc(e.recipient)}</small></li>`).join('')}</ul></section>
    <section class="pm-card"><h3>STC paperwork</h3><p>${esc(r.stcPaperwork?.state||'No paperwork decision recorded')} ${esc(r.stcPaperwork?.reference||'')}</p><form data-action="stc-paperwork">${select('Paperwork status','state',['Awaiting documents','Rectification required','Paperwork complete'],r.stcPaperwork?.state)}${input('Evidence or outstanding issue','reference','text','','required maxlength="1000"')}${button('Record paperwork status')}</form></section>
    <section class="pm-card"><h3>Payment conversations</h3><form data-action="follow-up"><div class="pm-form">${select('Contact method','channel',['Phone','Email','SMS','Other'])}${input('Promised payment date','promisedDate','date')}${input('Next follow-up','nextDate','date')}</div><label>Conversation outcome<textarea name="outcome" required maxlength="1000"></textarea></label>${button('Record conversation')}</form><ul class="pm-history">${[...r.followUps].reverse().map(f=>`<li><strong>${esc(f.channel)} · ${formatCrmDate(f.at)} · ${esc(f.by)}</strong><p>${esc(f.outcome)}</p>${f.promisedDate?`<small>Promised ${formatCrmDate(f.promisedDate)}</small>`:''}${f.nextDate?`<small>Next follow-up ${formatCrmDate(f.nextDate)}</small>`:''}</li>`).join('')}</ul></section>
    <section class="pm-card"><h3>Payment objection and escalation</h3>${r.objection?`<p>${esc(r.objection)}</p>`:''}${r.sent&&r.balance>0?`<form data-action="${r.objection?'resolve-objection':'objection'}">${input(r.objection?'Resolution':'Objection reason','reason','text','','required maxlength="1000"')}${button(r.objection?'Resolve objection':'Record objection')}</form>`:''}
    <ol class="pm-history">${r.escalations.map(s=>`<li><strong>Step ${s.step} · ${esc(s.owner)}</strong>${s.decision?`<p>${esc(s.decision)}</p>`:''}<p>${esc(s.reason)}</p><small>Next action ${formatCrmDate(s.nextDate)} · ${esc(s.by)}</small></li>`).join('')}</ol>
    ${availableForEscalation&&(r.escalations.length===0||authority==='senior-management')?`<form data-action="escalate"><div class="pm-form">${input('Escalation owner','owner','text','','required maxlength="1000"')}${input('Next action date','nextDate','date','','required')}${input('Reason','reason','text','','required maxlength="1000"')}${r.escalations.length?select('Decision','decision',['Select','Higher management follow-up','Debt collection referral authorised']):''}</div>${button(r.escalations.length?'Record authorised Step 2':'Escalate to Step 1')}</form>`:availableForEscalation?'<p>Step 2 requires higher management approval.</p>':!r.objection&&!r.escalations.length?'<p>No payment escalation recorded.</p>':''}</section>
    <section class="pm-card"><h3>Verified receipts</h3>${authority?`<form data-action="receipt"><div class="pm-form">${select('Receipt type','kind',tab==='stc-payment'?['stc','client']:['client','stc'])}${input('Amount','amount','number','','required min="0.01" step="0.01"')}${input('Payment date','paidOn','date',today(),'required')}${input('Verified payment reference','reference','text','','required maxlength="1000"')}</div>${button('Record verified receipt',true)}</form>`:'<p>Receipt verification is restricted to accounting or authorised higher management.</p>'}<ul class="pm-history">${[...r.receipts].reverse().map(v=>`<li><strong>${v.kind==='stc'?'STC':'Client'} · ${money(v.amount)} · ${formatCrmDate(v.paidOn)}</strong><small>${esc(v.reference)} · ${esc(v.by)}</small></li>`).join('')}</ul></section>
    <section class="pm-card"><h3>Activity history</h3><ul class="pm-history">${[...r.history].reverse().map(a=>`<li><strong>${esc(a.action)}</strong><small>${formatCrmDate(a.at)} · ${esc(a.actor)}</small></li>`).join('')||'<li>No payment activity recorded yet.</li>'}</ul></section></div></div>`;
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
      if(location.hash===currentRoute)record(panel,tab,data.record,data.authority,'Saved.');
    }catch(error){if(errorBox.isConnected){errorBox.textContent=error.message;errorBox.scrollIntoView({block:'nearest'});}}
    finally{submit.disabled=false;}
  }));
}

export async function mountFullCompletion(panel){
  const route=location.hash;
  try{
    const response=await api('/api/job-management');
    const records=response.records.filter(r=>r.installBooking||r.projectCompletion);
    if(location.hash!==route)return;
    panel.innerHTML=`<div class="pm-workspace"><h2>Installation Completion</h2>${records.map(r=>`<section class="pm-card"><h3>${esc(r.fields['Preferred Name'])}</h3><p>${esc(r.fields['Sale ID'])}</p>${r.partialCompletion?`<p>Partially completed ${formatCrmDate(r.partialCompletion.at)} · ${esc(r.partialCompletion.by)}</p>`:''}${r.projectCompletion?`<p>Completed ${formatCrmDate(r.projectCompletion.at)} · ${esc(r.projectCompletion.by)}</p>`:`<form data-id="${esc(r.id)}" data-revision="${r.revision}">${input('Completion evidence or reference','evidence','text','','required maxlength="1000"')}${r.partialCompletion?'':'<button class="sales-button" type="submit" value="partial-completion">Record Partial Completion</button>'}<button class="sales-button primary" type="submit" value="full-completion">Record Full Completion</button><p class="mg-error" role="alert"></p></form>`}</section>`).join('')||'<p>No booked jobs are ready for completion review.</p>'}</div>`;
    panel.querySelectorAll('form').forEach(form=>form.addEventListener('submit',async event=>{
      event.preventDefault();const submit=event.submitter;if(!submit)return;submit.disabled=true;
      try{await api(`/api/payments/${encodeURIComponent(form.dataset.id)}`,{action:submit.value,revision:Number(form.dataset.revision),evidence:new FormData(form).get('evidence')});if(location.hash===route)await mountFullCompletion(panel);}
      catch(error){form.querySelector('.mg-error').textContent=error.message;submit.disabled=false;}
    }));
  }catch(error){if(location.hash===route)panel.innerHTML=`<p class="mg-error" role="alert">${esc(error.message)}</p>`;}
}
