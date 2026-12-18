import {CRM_TIME_ZONE,crmYear} from './crm-standards.js';

export const newOrderStatus = 'New Order';
export const orderStatuses = [newOrderStatus, 'In Progress', 'Order Completed'];
export const connectionTypes = ['New Connect', 'Additional Connect', 'Remove Connect'];
export const salesSystemTypes = ['PV Only','Battery Only','Cabinet Only','EV Only','PV + Battery','PV + EV','Battery + EV','Cabinet + PV','Cabinet + EV','PV + Battery + EV','Cabinet + PV + EV'];

function approvedSale(record) {
  return record.fields['Sale Submission Path']==='Approved Submission'||
    record.submissionHistory?.some(entry=>entry.path==='Approved Submission');
}

export function orderStatus(record) {
  if(record.orderStatus!=='Order Completed' && record.adminWork?.approval && record.adminWork.version===record.contracts?.at(-1)?.version)return 'Order Approved';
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

export function salesPeriod({from='',to='',year=[],month=[]}={},now=new Date()) {
  if(from||to)return {from,to};
  if(year.length||month.length)return {years:year,months:month};
  return {period:sydneyDay(now).slice(0,7)};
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
    const type=order.systemType||record.fields['System Type']||'';
    if(!products.length&&(type.includes(system)||(order.nativeCapacity&&!salesSystemTypes.includes(type))))sumMeasure(values,key,null);
    for(const product of products)sumMeasure(values,key,capacity(product.fields?.[field],unit));
  }
  for(const [key,field] of [['value','Total Price'],['ofp','OFP Balance'],['stc','STC Value']]){
    const value=order.price?.[field];
    sumMeasure(values,key,Number.isFinite(value)?Math.round(value*100):null);
  }
  return values;
}

const backupExtraIds=new Set(['extra-battery-backup','battery-partial-backup','battery-full-backup']);
const backupExtraNames=new Set(['battery back up','partial-home backup','full-home backup']);
const normalized=value=>String(value??'').trim().toLowerCase();

export function salesDashboardTotals(records,selection) {
  const totals={orders:0,totalValue:0,pv:0,battery:0,ofp:0,batteryOnly:0,pvBattery:0,commercial:0,residential:0,backup:0,missing:[],mixed:0,unknownMode:0};
  const payments=Object.fromEntries(['bank','cash','finance'].map(mode=>[mode,{value:0,orders:0,missing:[]}]));
  const ordersByMetric=Object.fromEntries(['orders','totalValue','pv','battery','ofp','batteryOnly','pvBattery','commercial','residential','backup',...Object.keys(payments)].map(key=>[key,[]]));
  for(const record of records){
    if(record.archive||!approvedSale(record))continue;
    const day=salesDay(record);
    if(!day||
      (selection.period&&!day.startsWith(selection.period))||
      (selection.from&&day<selection.from)||(selection.to&&day>selection.to)||
      (selection.years?.length&&!selection.years.includes(day.slice(0,4)))||
      (selection.months?.length&&!selection.months.includes(day.slice(5,7))))continue;

    totals.orders++;
    ordersByMetric.orders.push(record);
    const order=record.contracts.at(-1),values=signedSaleMeasures(record);
    for(const key of ['pv','battery','ofp']){
      sumMeasure(totals,key,values[key]);
      if(values[key]!==0)ordersByMetric[key].push(record);
      if(values.missing.includes(key))sumMeasure(totals,key,null);
    }
    sumMeasure(totals,'totalValue',values.stc+values.ofp);
    if(values.stc!==0||values.ofp!==0)ordersByMetric.totalValue.push(record);
    if(values.missing.includes('stc')||values.missing.includes('ofp'))sumMeasure(totals,'totalValue',null);

    const mode=normalized(order?.price?.['OFP Pay Mode']);
    if(Object.hasOwn(payments,mode)){
      const payment=payments[mode];
      payment.orders++;
      ordersByMetric[mode].push(record);
      sumMeasure(payment,'value',values.missing.includes('value')?null:values.value);
    }else if(mode==='bank + cash')totals.mixed++;
    else totals.unknownMode++;

    const system=normalized(order?.systemType||record.fields['System Type']);
    const site=normalized(order?.client?.['Site Type']||record.fields['Site Type']);
    const hasExtras=Array.isArray(order?.extras);
    const hasBackup=hasExtras&&order.extras.some(extra=>Number(extra.quantity)>0&&
      (backupExtraIds.has(extra.id)||backupExtraNames.has(normalized(extra.name?.split('·')[0]))));
    for(const [key,match] of [
      ['batteryOnly',system==='battery only'],['pvBattery',system==='pv + battery'||system==='pv + battery + ev'],
      ['commercial',site==='commercial'],['residential',site==='residential'],['backup',hasBackup]
    ]){
      if(!match)continue;
      totals[key]++;
      ordersByMetric[key].push(record);
    }
    if(!system){sumMeasure(totals,'batteryOnly',null);sumMeasure(totals,'pvBattery',null);}
    if(site!=='commercial'&&site!=='residential'){
      sumMeasure(totals,'commercial',null);sumMeasure(totals,'residential',null);
    }
    if(!hasExtras)sumMeasure(totals,'backup',null);
  }
  return {totals,payments,ordersByMetric};
}
