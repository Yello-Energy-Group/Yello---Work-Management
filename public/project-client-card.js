const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const join=values=>values.filter(v=>v!=null&&v!=='').join(' · ');
const aud=n=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(n);

export function clientCardFields(record){
  const f=record.fields||{},order=record.contracts?.at(-1),products=order?.products||[];
  function equipment(lines){
    return lines.map(({fields})=>join(Object.entries(fields||{}).filter(([key])=>/Brand|Model|No Of|Size/.test(key)).map(([key,v])=>v==null?'':key+': '+v))).filter(Boolean).join('\n');
  }
  const panel=products.filter(p=>/^panels?$/i.test(p.group));
  const inverter=products.filter(p=>/^inverter/i.test(p.group));
  const price=order?.price?.['Total Price'];
  const extras=order?.extras;
  return [
    ['Client Name',f['Client Name']||f['Preferred Name']],['Job Type',order?.systemType||f['System Type']],
    ['Panels',equipment(panel)||join([f['No Of Panels'],f['Panel Brand'],f['Panel Model No']])],
    ['Inverter',equipment(inverter)||join([f['Inverter Size'],f['Inverter Model No']])],
    ['System Size',panel[0]?.fields?.['System Size']||f['System Size']],['Phase Type',f['Phase Type']],
    ['Roof Type',f['Roof Type']],['Height',f.Height],
    ['Rep Notes',f['Rep Notes']||f['Site Instructions / Rep Advice']],
    ['Install Notes',f['Install Notes']||f['Installation Notes']],
    ['Price Sold',price!=null&&price!==''&&Number.isFinite(Number(price))?aud(Number(price)):price],
    ['Extras',extras?.length?extras.map(e=>join([e.name,e.quantity!=null?'Qty '+e.quantity:'',e.amount!=null?aud(e.amount):''])).join('\n'):Array.isArray(extras)?'None recorded':'']
  ];
}
export function cardMarkup(fields){
  return '<dl class="ps-client-fields">'+fields.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value||'Not recorded')+'</dd></div>').join('')+'</dl>';
}
export function jobInformation(record){
  const f=record.fields,order=record.contracts?.at(-1);
  const files=(record.documents||[]).map(d=>{
    const url='/api/clients/'+encodeURIComponent(record.id)+'/documents/'+encodeURIComponent(d.id);
    return '<li><strong>'+esc(d.label)+'</strong> '+esc(d.name)+' <a target="_blank" rel="noopener" href="'+url+'">Preview ↗</a> <a href="'+url+'" download="'+esc(d.name)+'">Download</a></li>';
  });
  return '<details class="ps-info"><summary>View job · Client, site, equipment and notes</summary>'+cardMarkup([
    ['Contact Number',f['Contact Number']||f['Contact 1']],['Email',f.Email||f['Email 1']],['Location',f.Location||f.Address||f.Suburb],
    ...clientCardFields(record),['Battery',order?.products?.filter(p=>/battery/i.test(p.group)).map(p=>join(Object.values(p.fields||{}))).join(', ')||f['Battery Model']],
    ['Panels to Remove',f['Panels to Remove']],['Site instructions',f['Site Instructions / Rep Advice']]
  ])+'</details><details class="ps-info"><summary>Documents · '+files.length+'</summary>'+(files.length?'<ul>'+files.join('')+'</ul>':'<p>No documents attached to this job.</p>')+'</details>';
}
export function openClientCard(root,record){
  const dialog=document.createElement('dialog');
  dialog.className='grid-dialog ps-client-card';dialog.setAttribute('aria-label','Client job details');
  dialog.innerHTML='<header><h2>Client job details</h2><form method="dialog"><button autofocus>Close</button></form></header>'+jobInformation(record);
  dialog.querySelector("details").open=true;
  root.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
