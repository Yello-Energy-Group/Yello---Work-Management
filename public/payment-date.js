// Use the business date of the receipt that settled the client invoice.
export function settledPaymentDate(payment){
  const amounts={...payment?.invoice?.amounts,...payment?.adjustedAmounts};
  if(!payment?.sent||amounts?.base==null||amounts.extra==null)return null;
  const due=amounts.base+amounts.extra;
  if(due<=0)return null;
  let paid=0;
  const receipts=payment.receipts.filter(r=>r.kind==='client'&&r.paidOn)
    .sort((a,b)=>a.paidOn.localeCompare(b.paidOn));
  for(const receipt of receipts){
    paid+=receipt.amount;
    if(paid>=due)return receipt.paidOn;
  }
  return null;
}
