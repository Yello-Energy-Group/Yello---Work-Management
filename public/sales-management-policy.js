import {CRM_TIME_ZONE,crmYear} from './crm-standards.js';

export const newOrderStatus = 'New Order';
export const orderStatuses = [newOrderStatus, 'In Progress', 'Order Completed'];
export const connectionTypes = ['New Connect', 'Additional Connect', 'Remove Connect'];

function approvedSale(record) {
  return record.fields['Sale Submission Path']==='Approved Submission'||
    record.submissionHistory?.some(entry=>entry.path==='Approved Submission');
}

export function orderStatus(record) {
  return record.orderStatus || (approvedSale(record) ? newOrderStatus : 'In Progress');
}

export const orderStatusLabel=status=>status===newOrderStatus?'NEW ORDER':status;

export function salesYear(record) {
  const value = record.fields['Sales Date'];
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
      ? value.slice(0, 4)
      : '';
  }
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? String(crmYear(date)) : '';
}

const monthFormat=new Intl.DateTimeFormat('en-AU',{timeZone:CRM_TIME_ZONE,month:'2-digit'});
export function salesMonth(record) {
  const year=salesYear(record);
  if(!year)return '';
  const value=record.fields['Sales Date'];
  return `${year}-${value.length===10?value.slice(5,7):monthFormat.format(new Date(value))}`;
}

export function monthlyRepSales(records,now=new Date()) {
  const period=`${crmYear(now)}-${monthFormat.format(now)}`;
  const byRep=new Map();
  for(const record of records){
    if(record.archive)continue;
    const rep=record.fields['Rep Name']?.trim()||'Unassigned';
    const counts=approvedSale(record)&&salesMonth(record)===period;
    if(rep==='Unassigned'&&!counts)continue;
    if(!byRep.has(rep))byRep.set(rep,{rep,count:0,ofp:0,stc:0});
    if(!counts)continue;
    const row=byRep.get(rep),price=record.contracts.at(-1)?.price;
    row.count++;
    if(Number.isFinite(price?.['OFP Balance']))row.ofp+=Math.round(price['OFP Balance']*100);
    if(Number.isFinite(price?.['STC Value']))row.stc+=Math.round(price['STC Value']*100);
  }
  const rows=[...byRep.values()].sort((a,b)=>a.rep.localeCompare(b.rep));
  const totals=rows.reduce((total,row)=>({count:total.count+row.count,ofp:total.ofp+row.ofp,stc:total.stc+row.stc}),{count:0,ofp:0,stc:0});
  return {rows,totals};
}
