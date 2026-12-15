export const escapePaymentHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const aud=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
export const paymentMoney=cents=>cents==null?'—':aud.format(cents/100);
export function paymentInput(label,name,type='text',value='',attributes=''){
  return `<label>${label}<input name="${name}" type="${type}" value="${escapePaymentHtml(value)}" ${attributes}></label>`;
}
export const paymentButton=(value,primary=false)=>`<button class="sales-button${primary?' primary':''}" type="submit">${value}</button>`;
export const paymentField=(label,value)=>`<div class="mg-readonly"><span>${label}</span><strong>${escapePaymentHtml(value??'—')}</strong></div>`;
