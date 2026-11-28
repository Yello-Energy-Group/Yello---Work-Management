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

const dateFormat=new Intl.DateTimeFormat('en-AU',{timeZone:CRM_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
function sydneyDay(date) {
  const {year,month,day}=Object.fromEntries(dateFormat.formatToParts(date).map(({type,value})=>[type,value]));
  return `${year}-${month}-${day}`;
}
export function salesDay(record) {
  if(!salesYear(record))return '';
  const value=record.fields['Sales Date'];
  return value.length===10?value:sydneyDay(new Date(value));
}
export const salesMonth=record=>salesDay(record).slice(0,7);

export function salesPeriod({from='',to='',year='',month=''}={},now=new Date()) {
  if(from||to)return {from,to};
  if(year==='unrecorded')return {unrecorded:true};
  const period=month?`${year||crmYear(now)}-${month}`:year||sydneyDay(now).slice(0,7);
  return {period};
}

const metricKeys=['pv','battery','value','ofp','stc'];
const measures=()=>({pv:0,battery:0,value:0,ofp:0,stc:0,missing:[]});
const sumMeasure=(row,key,value)=>{
  if(value==null){if(!row.missing.includes(key))row.missing.push(key);}
  else row[key]+=value;
};
function capacity(value,unit) {
  if(typeof value!=='string')return null;
  const match=value.trim().match(/^(\d+(?:\.\d+)?)\s*(kw|kwh)$/i);
  return match?.[2].toLowerCase()===unit?Math.round(Number(match[1])*1000):null;
}

export function signedSaleMeasures(record) {
  const order=record.contracts.at(-1);
  if(!order)return {pv:0,battery:0,value:0,ofp:0,stc:0,missing:[...metricKeys]};
  const values=measures();
  for(const [key,group,field,unit,system] of [
    ['pv','Panels','System Size','kw','PV'],
    ['battery','Battery','Battery Size','kwh','Battery']
  ]){
    const products=order.products?.filter(p=>p.group===group)??[];
    if(!products.length&&(order.systemType||record.fields['System Type']||'').includes(system))sumMeasure(values,key,null);
    for(const product of products)sumMeasure(values,key,capacity(product.fields?.[field],unit));
  }
  for(const [key,field] of [['value','Total Price'],['ofp','OFP Balance'],['stc','STC Value']]){
    const value=order.price?.[field];
    sumMeasure(values,key,Number.isFinite(value)?Math.round(value*100):null);
  }
  return values;
}

export function repSalesForPeriod(records,selection) {
  const byRep=new Map();
  const totals=measures();
  for(const record of records){
    if(record.archive)continue;
    const rep=record.fields['Rep Name']?.trim()||'Unassigned';
    const day=salesDay(record);
    const counts=approvedSale(record)&&!selection.unrecorded&&day&&
      (selection.period?day.startsWith(selection.period):(!selection.from||day>=selection.from)&&(!selection.to||day<=selection.to));
    if(rep==='Unassigned'&&!counts)continue;
    if(!byRep.has(rep))byRep.set(rep,{rep,...measures()});
    if(!counts)continue;
    const values=signedSaleMeasures(record),row=byRep.get(rep);
    for(const key of metricKeys){
      sumMeasure(row,key,values[key]);sumMeasure(totals,key,values[key]);
      if(values.missing.includes(key)){sumMeasure(row,key,null);sumMeasure(totals,key,null);}
    }
  }
  const rows=[...byRep.values()].sort((a,b)=>a.rep.localeCompare(b.rep));
  return {rows,totals};
}
