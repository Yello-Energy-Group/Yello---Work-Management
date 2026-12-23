import {CRM_TIME_ZONE,formatCrmDate} from './crm-standards.js';
import {inputDate} from './grid-model.js';
import {escapePaymentHtml as esc,paymentMoney as money,paymentInput as input,paymentButton as button,paymentField as field} from './payment-display.js';

const base='#payment-management';
const assignedTab='assigned-invoices';
const recordUrl=(tab,id)=>`${base}/${tab}/${encodeURIComponent(id)}`;
const assignedUrl=`${base}/${assignedTab}`;
const assignedApi='/api/assigned-invoices';

const dueMonthFormat=new Intl.DateTimeFormat('en-AU',{timeZone:CRM_TIME_ZONE,month:'long',year:'numeric'});

function recordedDueDate(value){
  if(typeof value!=='string')return null;
  const match=/^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if(!match||match[0]!==value||match[1].startsWith('0000')||new Date(`${match[1]}T00:00:00Z`).toJSON()?.slice(0,10)!==match[1])return null;
  const date=value.replace(' ','T');
  return Number.isFinite(Date.parse(date))?date:null;
}

const invoiceFields=[
  ['Client Name',r=>r.name||'—'],
  ['Sale ID',r=>r.saleId],
  ['Booking Date',r=>formatCrmDate(r.bookedDate,'—')],
  ['Completion Date',r=>formatCrmDate(r.completedDate,'—')],
  ['Invoice No',r=>r.amounts.invoiceNo||'—'],
  ['Due Date',r=>formatCrmDate(recordedDueDate(r.amounts.dueDate),'—')],
  ['Invoice Amount',r=>money(Number.isSafeInteger(r.totalInvoice)?r.totalInvoice:null)],
  ['Recorded Paid',r=>money(Number.isSafeInteger(r.paid)?r.paid:null)],
];

const orderFields=[invoiceFields[0],['Status',r=>r.register||'—'],invoiceFields[1],
  ['Accepted',r=>formatCrmDate(r.createdOn,'—')],...invoiceFields.slice(2)];
const note='<p>Client Ready means an installation is booked. It does not confirm completion or payment.</p>';
export async function mountAssignedInvoices(panel,financeSession,segments){
  const alert=message=>{panel.innerHTML=`<p class="mg-error" role="alert">${message}</p>`;};
  if(!financeSession){alert('Assigned Invoices requires a Finance QA assignment.');return;}
  const [id]=segments;
  if(segments.length>1||id===''){alert('Assigned invoice not found.');return;}
  panel.innerHTML='<div class="mg-loading" role="status">Loading assigned invoices…</div>';
  const pending=panel.firstElementChild;
  try{
    const response=await fetch(id?`${assignedApi}/${encodeURIComponent(id)}`:assignedApi);
    if(!pending.isConnected)return;
    if(response.status===401){alert('Sign in to view assigned invoices.');return;}
    if(response.status===403){alert('Assigned Invoices requires a Finance QA assignment.');return;}
    if(response.status===404&&id){alert('Assigned invoice not found.');return;}
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!pending.isConnected)return;
    if(id){
      const r=data.record;
      if(r?.snapshot!==true||r.saleId!==id)throw Error();
      panel.innerHTML=`<div class="pm-workspace"><div><a class="sales-button" href="${assignedUrl}">Assigned Invoices</a></div><h2>${r.register?"Assigned order":"Assigned Invoice"}</h2>${r.register?note:""}<div class="pm-card pm-form">${(r.register?orderFields:invoiceFields).map(([label,value])=>field(label,value(r))).join('')}</div></div>`;
    }else{
      if(data.readOnly!==true||!Array.isArray(data.records))throw Error();
      assignedRegister(panel,data.records);
    }
  }catch{if(pending.isConnected)alert('Assigned invoices are temporarily unavailable.');}
}

function assignedRegister(panel,records){
  const intake=records.some(r=>r.register);
  const columns=intake?orderFields:invoiceFields;
  const months=new Map();
  const invoices=records.map(record=>{
    const date=recordedDueDate(record.amounts.dueDate);
    if(!date)return {record,dueMonth:'missing'};
    const [year,month]=(date.length===10?date:inputDate(date)).split('-');
    const period=Number(year)*12+Number(month);
    if(!months.has(period))months.set(period,dueMonthFormat.format(new Date(date)));
    return {record,dueMonth:String(period)};
  });
  const dueOptions=[...months].sort(([a],[b])=>b-a).map(([period,label])=>`<option value="${period}">${label}</option>`).join('');
  panel.innerHTML=`<div class="pm-workspace"><h2>Assigned Invoices</h2>${intake?note:""}
    <form class="mg-register-tools" aria-label="Search assigned invoices">${button('Submit',true)}<button class="sales-button" type="reset">Clear</button>${input('Client Name, Sale ID or Invoice No','query','search')}
    <label>Invoice due month<select name="dueMonth"><option value="">All months</option>${dueOptions}<option value="missing">No due date recorded</option></select></label></form>
    <p class="pm-count" role="status"></p><div class="grid-register-scroll pm-scroll" role="region" tabindex="0" aria-label="Assigned invoices"><table class="grid-register pm-table"><thead><tr>${columns.map(([label])=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody></tbody></table></div></div>`;
  const form=panel.querySelector('form'),count=panel.querySelector('.pm-count'),body=panel.querySelector('tbody');
  function render(query='',month=''){
    const term=query.trim().toLowerCase();
    const rows=invoices.filter(({record,dueMonth})=>(!month||month===dueMonth)&&
      [record.name,record.saleId,record.amounts.invoiceNo].some(value=>String(value??'').toLowerCase().includes(term))).map(row=>row.record);
    count.textContent=`${rows.length} of ${records.length} assigned ${intake?"records":"invoices"}`;
    body.innerHTML=rows.length?rows.map(r=>`<tr>${columns.map(([,value],column)=>column===0?
      `<td><a href="${recordUrl(assignedTab,r.saleId)}">${esc(value(r))}</a></td>`:`<td>${esc(value(r))}</td>`).join('')}</tr>`).join(''):
      `<tr><td colspan="${columns.length}">No matching ${intake?"records":"invoices"}.</td></tr>`;
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const data=new FormData(form);
    render(data.get('query'),data.get('dueMonth'));
  });
  form.addEventListener('reset',()=>render());
  render();
}
