import {recordedPaymentFacts} from '../native-payment-projection.mjs';
import {RequestError} from '../request-error.mjs';
import {projectAssignedInvoices} from '../assigned-invoices.mjs';
import {sydneyEvidenceDay} from './evidence-day.mjs';

// Proposed private reader output. Only the authenticated, assignment-scoped RPC
// may supply the Accounts evidence. No request fields or local workflow state.
const invalid=()=>new RequestError(503,'Accounts evidence unavailable.');
const text=value=>typeof value==='string'&&value.trim().length>0;
const cents=value=>Number.isSafeInteger(value)&&value>=0;

// Both inputs must come from the same current Finance assignment snapshot.
// The assigned reader alone determines membership. Never append Accounts rows.
export function reconcileAssignedAccounts(assigned,evidence,saleId,today){
  if(assigned===null)throw new RequestError(403,'No Finance assignment.');
  if(!Array.isArray(assigned)||!Array.isArray(evidence))throw invalid();
  let facts;
  try{facts=projectAssignedInvoices(assigned,saleId??undefined);}
  catch{throw invalid();}
  const allowed=new Map(facts.map(row=>[row.saleId,row]));
  const invoices=new Map();
  for(const invoice of evidence){
    const row=allowed.get(invoice?.saleId);
    if(!row||invoices.has(row.saleId)||!text(row.amounts.invoiceNo)||
      invoice.invoiceNo!==row.amounts.invoiceNo||invoice.invoiceCents!==row.totalInvoice||
      invoice.paidCents!==row.paid||!cents(row.totalInvoice)||!cents(row.paid))throw invalid();
    invoices.set(row.saleId,invoice);
  }
  const records=facts.map(row=>({
    sale_id:row.saleId,client_name:row.name,booked_date:row.bookedDate,completed_date:row.completedDate,
    invoice_no:row.amounts.invoiceNo,due_date:row.amounts.dueDate,invoice_cents:row.totalInvoice,
    paid_cents:row.paid,accountsInvoice:invoices.get(row.saleId)
  }));
  return reviewAccountsRegister({records,count:records.length},saleId,today);
}

function day(value){
  if(value==null)return null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||
    new Date(value+'T00:00:00Z').toJSON()?.slice(0,10)!==value)throw invalid();
  return value;
}

function verifiedDay(event,invoice,today){
  if(event==null)return null;
  if(event.saleId!==invoice.saleId||event.invoiceId!==invoice.id)throw invalid();
  if(event.verified!==true||!text(event.reference)||!text(event.by)||!text(event.at))return null;
  const date=day(event.date);
  const verified=sydneyEvidenceDay(event.at);
  if(!date||!verified||date>verified||verified>today)throw invalid();
  return date;
}

function invoiceFacts(invoice,facts,today){
  const unknown={issued:null,delivered:null,customerBalance:null,lenderBalance:null,lastReceipt:null,complete:false};
  if(invoice==null)return unknown;
  if(!text(invoice.id)||invoice.saleId!==facts.saleId)throw invalid();
  const issued=verifiedDay(invoice.issue,invoice,today);
  if(!issued)return unknown;
  const delivered=verifiedDay(invoice.delivery,invoice,today);
  if(delivered&&delivered<issued)throw invalid();
  const {totalInvoice,paid}=facts;
  if(invoice.reconciled!==true||!cents(invoice.customerCents)||!cents(invoice.lenderCents)||
    !cents(totalInvoice)||invoice.customerCents+invoice.lenderCents!==totalInvoice||
    !Array.isArray(invoice.receipts))return {...unknown,issued,delivered};
  const seen=new Set(),references=new Set();
  let customerBalance=invoice.customerCents,lenderBalance=invoice.lenderCents,lastReceipt=null;
  for(const receipt of invoice.receipts){
    const date=verifiedDay(receipt,invoice,today);
    if(!date)return {...unknown,issued,delivered};
    const reference=receipt.reference.trim().toLowerCase();
    if(!text(receipt.id)||seen.has(receipt.id)||references.has(reference)||!cents(receipt.amount)||receipt.amount===0)throw invalid();
    seen.add(receipt.id);
    references.add(reference);
    if(receipt.kind==='customer')customerBalance-=receipt.amount;
    else if(receipt.kind==='lender')lenderBalance-=receipt.amount;
    else throw invalid();
    if(!Number.isSafeInteger(customerBalance)||!Number.isSafeInteger(lenderBalance))throw invalid();
    if(!lastReceipt||date>lastReceipt)lastReceipt=date;
  }
  const received=totalInvoice-customerBalance-lenderBalance;
  if(!Number.isSafeInteger(received)||paid!==received)return {...unknown,issued,delivered};
  const completion=verifiedDay(invoice.completion,invoice,today);
  const complete=Boolean(completion&&lastReceipt&&totalInvoice>0&&completion>=lastReceipt&&completion>=issued&&
    customerBalance<=0&&lenderBalance<=0);
  return {issued,delivered,customerBalance,lenderBalance,lastReceipt,complete};
}

export function reviewAccountsRegister(result,saleId,today){
  if(result===null)throw new RequestError(403,'No Finance assignment.');
  if(!day(today)||!Array.isArray(result?.records)||result.count!==result.records.length||
    (saleId!==null&&(!text(saleId)||result.count>1)))throw invalid();
  const seen=new Set();
  const records=result.records.map(row=>{
    if(!text(row?.sale_id)||seen.has(row.sale_id)||(saleId!==null&&row.sale_id!==saleId))throw invalid();
    seen.add(row.sale_id);
    const facts=recordedPaymentFacts(row);
    const invoice=invoiceFacts(row.accountsInvoice,facts,today);
    const installation=day(facts.completedDate)||day(facts.bookedDate);
    const registerDate=invoice.delivered||installation||invoice.lastReceipt||day(row.created_on);
    let register=null;
    if(registerDate&&registerDate.slice(0,4)<today.slice(0,4))register='Previous Years';
    else if(invoice.complete)register='Completed Clients';
    else if(installation||invoice.issued)register='Client Ready';
    else if(row.approved_intake===true)register='New Clients';
    // Never chase an unexplained split or a fully covered invoice. Accounts
    // must reconcile an overpayment before either portion can be aged.
    const ageFrom=invoice.customerBalance>0 && invoice.lenderBalance>=0 && !row.accountsInvoice?.completion?.verified &&
      facts.totalInvoice>facts.paid ? invoice.delivered : null;
    return {saleId:facts.saleId,clientName:facts.name,registerDate,register,issued:invoice.issued,
      delivered:invoice.delivered,customerBalance:invoice.customerBalance,lenderBalance:invoice.lenderBalance,ageFrom};
  });
  if(saleId===null)return {records,count:records.length};
  if(!records.length)throw new RequestError(404,'Invoice unavailable.');
  return {record:records[0]};
}
