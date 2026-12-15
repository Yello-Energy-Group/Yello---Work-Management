import {RequestError} from './request-error.mjs';

export function saleKey(value) {
  return '~' + Buffer.from(value,'utf8').toString('base64url');
}
export function readSaleKey(key) {
  if (/^[A-Za-z0-9_-]+$/.test(key)) return key;
  if (!/^~[A-Za-z0-9_-]+$/.test(key)) throw new RequestError(404,'Invoice unavailable.');
  const value = Buffer.from(key.slice(1),'base64url').toString('utf8');
  if (saleKey(value) !== key) throw new RequestError(404,'Invoice unavailable.');
  return value;
}
export function recordedPaymentFacts(row) {
  const {sale_id,client_name,booked_date,completed_date,due_date,invoice_no,invoice_cents=null,paid_cents=null} = row;
  if (typeof sale_id !== 'string' || !sale_id || ![invoice_cents,paid_cents].every(n => n === null || Number.isSafeInteger(n))) {
    throw new RequestError(503,'Incomplete invoice mapping.');
  }
  return {id:saleKey(sale_id),saleId:sale_id,name:client_name,bookedDate:booked_date,completedDate:completed_date,
    totalInvoice:invoice_cents,paid:paid_cents,
    amounts:{invoiceNo:invoice_no,dueDate:due_date},readOnly:true};
}

export function paymentRecord(row) {
  const facts=recordedPaymentFacts(row);
  const {totalInvoice,paid}=facts;
  return {...facts,balance:totalInvoice===null||paid===null?null:totalInvoice-paid};
}
