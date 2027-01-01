// Run with node scripts/preview-sales.mjs. Each run starts a fresh local review.
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSampleOrders} from '../public/sample-orders.js';
import {CRM_TIME_ZONE} from '../public/crm-standards.js';
import {createClients} from './client-model.mjs';
import {sampleSaleSubmission,saveSaleSubmission} from './sale-submission.mjs';

const directory=await mkdtemp(join(tmpdir(),'work-sales-preview-'));
Object.assign(process.env,{
  PORT:'3176', WORK_CRM_REVIEW_DATA_DIR:directory,
  WORK_CRM_COMPLETED_PROJECTS_SNAPSHOT:join(directory,'archive.json'),
  WORK_CRM_SALE_SUBMISSIONS_PATH:'', WORK_CRM_PAYMENT_EXAMPLES_PATH:'',
});
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:CRM_TIME_ZONE}).format(new Date());
// The current register includes every sale this year, even completed ones.
const end='2026-12-31';
const orders=createSampleOrders().slice(0,20);
for(const [i,order] of orders.entries()){
  const day=String(Math.min(i+1,Number(today.slice(-2)))).padStart(2,'0');
  order.fields['Lead ID']='AL-'+String(1245+i).padStart(6,'0');
  order.fields['Sales Date']=i<10?today.slice(0,8)+day:end.slice(0,8)+String(i);
}
// CID belongs to the order. Repeat purchases receive a fresh CID.
let nextCurrent=5001, nextHistorical=5000;
for(const order of [...orders].sort((a,b)=>a.fields['Sales Date'].localeCompare(b.fields['Sales Date']))){
  const number=order.fields['Sales Date']<'2027-01-01'?nextHistorical--:nextCurrent++;
  order.fields['Client ID']='CID-'+number;
}
let records=createClients({soldPreview:true,orders});
for(const record of records)records=saveSaleSubmission(records,sampleSaleSubmission(record));
for(const record of records.slice(10)){
  record.orderStatus='Order Completed';
  record.completedAt=end;
}
await writeFile(join(directory,'clients.json'),JSON.stringify(records));
await import('./serve.mjs');
