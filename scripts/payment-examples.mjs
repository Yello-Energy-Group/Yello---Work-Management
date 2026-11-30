import {readFile} from 'node:fs/promises';

const board='https://yelloenergy.monday.com/boards/18272932592';
const cents=value=>/^-?\d+(?:\.\d{1,2})?$/.test(value??'')?Math.round(Number(value)*100):null;
const date=value=>/^\d{4}-\d{2}-\d{2}(?: |$)/.test(value??'')?value.slice(0,10):'';

export async function readPaymentExamples(path){
  if(!path)return [];
  const rows=JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
  return rows.map(row=>{
    const stcOnly=row.type?.trim().toUpperCase()==='STC';
    const invoice=cents(row.invoice),paid=cents(row.paid);
    const bookedDate=date(row.booked),paidDate=date(row.paidDate),sentDate=date(row.sentDate);
    const balance=invoice!=null&&paid!=null?invoice-paid:null;
    const paymentDone=row.paymentStatus==='Payment Done';
    const flags=[];
    if(paid>0&&!paidDate)flags.push('Monday shows a paid amount without a payment date');
    if(paymentDone&&balance!==0)flags.push('Monday marks payment done but the amounts need reconciliation');
    if(stcOnly&&row.status==='STC Issues')flags.push('STC issue recorded on Monday');
    if(row.group==='Install Pending'&&sentDate)flags.push('Invoice date recorded while Monday still shows Install Pending');
    const status=paymentDone&&balance===0&&paidDate?'Client Paid':row.group==='Install Pending'?'Install Scheduled':
      flags.length?'Review Payment':sentDate?'Invoice Sent':'Missing Data';
    return {id:`monday-${row.id}`,sourceUrl:`${board}/pulses/${row.id}`,name:row.name,saleId:'',bookedDate,sentDate,paidDate,
      sourceStatus:row.status,sourcePaymentType:row.type,sourceInvoiceNo:row.invoiceNo,status,flags,
      phone:row.phone,email:row.email,address:row.address,clientId:row.clientId,
      panelDate:date(row.panelDate),batteryDate:date(row.batteryDate),paymentDone,
      cashSplit:cents(row.cashSplit),bankSplit:cents(row.bankSplit),
      boardRow:{group:row.group,chase:row.chase,invoice,paid,balance:/^-?\d+(?:\.\d{1,2})?$/.test(row.balance??'')?Math.round(Number(row.balance)*100):null},
      amounts:{base:stcOnly?null:cents(row.base),extra:stcOnly?null:cents(row.extra),stc:stcOnly?invoice:null},
      totalInvoice:stcOnly?null:invoice,total:stcOnly?invoice:null,paid:stcOnly?null:paid,balance:stcOnly?null:balance,
      stcPaid:stcOnly?paid:null,stcBalance:stcOnly?balance:null,
      receipts:paid>0&&paidDate&&!flags.length?[{kind:stcOnly?'stc':'client',amount:paid,paidOn:paidDate}]:[]};
  });
}
