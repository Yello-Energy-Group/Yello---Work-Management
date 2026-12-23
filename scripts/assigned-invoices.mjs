export function isAssignedInvoiceId(value){
  // Preserve the original identifier from either assigned-invoice source.
  // Staff intake pads to at least six digits and caps issuance at MAX_SAFE_INTEGER.
  // Validate the shape only. Assignment and access come from the scoped reader.
  if(typeof value!=='string')return false;
  if(/^(?:YEG-\d{6}|WM-SALE-\d{3})(?![\s\S])/.test(value))return true;
  return /^YEG-[1-9]\d{6,15}(?![\s\S])/.test(value)&&Number.isSafeInteger(Number(value.slice(4)));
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
    const intake=Object.hasOwn(row,'register');
    if(intake&&(!['New Clients','Client Ready','Previous Years'].includes(row.register)||
      [row.invoice_cents,row.paid_cents,row.invoice_no,row.due_date,row.completed_date].some(v=>v!==null)))throw Error('Invalid intake.');
    return {id,saleId:id,...(intake?{register:row.register,createdOn:row.created_on}:{}),name:row.client_name,bookedDate:row.booked_date,
      completedDate:row.completed_date,totalInvoice:row.invoice_cents,paid:row.paid_cents,
      amounts:{invoiceNo:row.invoice_no,dueDate:row.due_date},receipts:[],flags:[],snapshot:true};
  });
}
