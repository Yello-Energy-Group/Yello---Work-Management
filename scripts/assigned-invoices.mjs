export function isAssignedInvoiceId(value){
  // Preserve the original identifier from either assigned-invoice source.
  return typeof value==='string'&&/^(?:YEG-\d{6}|WM-SALE-\d{3})(?![\s\S])/.test(value);
}

export function projectAssignedInvoices(rows,saleId){
  if(!Array.isArray(rows))throw Error('Invalid assigned invoice response.');
  const ids=new Set();
  const nullableText=value=>value==null||typeof value==='string';
  const nullableCents=value=>value==null||Number.isSafeInteger(value);
  return rows.map(row=>{
    const id=row?.sale_id;
    if(!isAssignedInvoiceId(id)||ids.has(id)||(saleId&&id!==saleId)||
      ![row.client_name,row.booked_date,row.completed_date,row.invoice_no,row.due_date].every(nullableText)||
      ![row.invoice_cents,row.paid_cents].every(nullableCents)){
      throw Error('Invalid assigned invoice response.');
    }
    ids.add(id);
    return {id,saleId:id,name:row.client_name,bookedDate:row.booked_date,
      completedDate:row.completed_date,totalInvoice:row.invoice_cents,paid:row.paid_cents,
      amounts:{invoiceNo:row.invoice_no,dueDate:row.due_date},receipts:[],flags:[],snapshot:true};
  });
}
