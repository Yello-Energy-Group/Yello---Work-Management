import {settledPaymentDate} from './payment-date.js';
import {gridBoard} from './admin-grid.js';
import {stcBoard} from './admin-stc.js';
import {meterBoard,meterDates} from './admin-meter.js';
export const boards={
  stc:stcBoard,meter:meterBoard,
  grid:gridBoard,
  order:{title:'Order Management',icon:'sales',sections:['Order review','Documents','Install Notes','Activity'],description:'Review sold projects and release approved work to Admin.',columns:['System Type','Sales Rep','Sale Date','Start Work Date','Approval Date','Creation Date'],statuses:['New Project','Under Review','Project Approved'],value:projectValue}
};
export const adminPages=()=>Object.entries(boards).map(([key,b])=>({id:key+'-management',title:b.title,icon:b.icon,description:b.description||'Review sold orders and release the approved job to Admin.'}));
export function sold(r){return Boolean(r.contracts?.length && (r.saleSubmissions?.length || r.submissionHistory?.some(h=>h.path==='Approved Submission')));}
export function work(r){return r.adminWork?.version===r.contracts?.at(-1)?.version?r.adminWork:{};}
export function currentStatus(r,key){
  const w=work(r);
  if(key==='order')return w.approval?'Project Approved':w.review?'Under Review':'New Project';
  return boards[key].status(w,r);
}
export function soldDate(r){return r.fields['Sale Date']||r.fields['Sales Date']||r.fields['Creation Date']||'';}
export function value(r,label){
  if(label==='Sale Date')return soldDate(r);
  if(label==='Install Date')return r.projectCompletion?.installDate;
  if(label==='Payment Date')return r.paymentHandoff?.paymentDate||settledPaymentDate(r.payment);
  return r.fields[label];
}
function projectValue(r,label){
  if(label==='Sales Rep')return r.fields['Sales Rep']||r.fields['Rep Name'];
  if(label==='Start Work Date')return work(r).review?.at;
  if(label==='Approval Date')return work(r).approval?.at;
  return value(r,label);
}
export function eligible(r,key){return sold(r)&&(key==='order'||Boolean(work(r).approval))&&(key!=='meter'||Boolean(meterDates(r).paymentDate));}
export function finished(r,key){return currentStatus(r,key)===boards[key].statuses.at(-1);}
export function inPeriod(r,key,year,month){
  const date=String(soldDate(r)), saleYear=date.slice(0,4), saleMonth=date.slice(5,7);
  if(!saleYear)return false;
  if(year==='All' || saleYear===year)return month==='All'||saleMonth===month;
  if(saleYear>year)return false;
  const end=(key==='order'?work(r).approval?.at:work(r).finished?.[key])?.slice(0,10);
  return !end||end>=(year+'-'+(month==='All'?'01':month)+'-01');
}
