import {isDeepStrictEqual} from 'node:util';
import {isAssignedInvoiceId} from './assigned-invoices.mjs';
import {unavailable} from './hosted-access-provider.mjs';

const day=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;
const shape=(v,names)=>v&&Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k));
export async function assignedIntake(rpc,before,target,refresh){
 const read=()=>rpc('accounts',[before.id,before.userId,before.providerId,target]);
 const r=await read();
 if(!shape(r,['native','actor','userId','provider','version','target','until','today','records'])||
    r.native!==before.id||r.actor!==before.actor||r.userId!==before.userId||r.provider!==before.providerId||
    r.version!==before.grantVersion||r.target!==target||!day(r.today)||!Array.isArray(r.records)||
    !Number.isSafeInteger(r.until)||r.until>before.until||r.until<=Date.now())throw unavailable();
 const assignments=new Set(),sales=new Set();
 const rows=r.records.map(v=>{
   if(!shape(v,['assignment','saleId','name','created','booked'])||!isAssignedInvoiceId(v.saleId)||
     !v.saleId.startsWith('YEG-')||sales.has(v.saleId)||(target!==null&&v.saleId!==target)||
     typeof v.assignment!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v.assignment)||
     assignments.has(v.assignment)||typeof v.name!=='string'||!v.name.trim()||v.name.length>250||
     !day(v.created)||v.created>r.today||(v.booked!==null&&(!day(v.booked)||v.booked<v.created)))throw unavailable();
   assignments.add(v.assignment);sales.add(v.saleId);
   const register=(v.booked??v.created).slice(0,4)<r.today.slice(0,4)?'Previous Years':v.booked?'Client Ready':'New Clients';
   return {sale_id:v.saleId,client_name:v.name,booked_date:v.booked,created_on:v.created,register,
     completed_date:null,invoice_no:null,due_date:null,invoice_cents:null,paid_cents:null};
 });
 if(!await refresh()||!isDeepStrictEqual(r,await read())||r.until<=Date.now())throw unavailable();
 return rows;
}
