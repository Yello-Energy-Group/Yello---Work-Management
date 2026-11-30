import {gridStage} from './grid-stages.js';
import {meterRequestTypes,meterApplicationSources,sourceDocumentLabel,sectionName,hasGridDates,meterAcknowledgement,confirmationSources,gridDocumentLabels,gridSections,meterReasons,meterRequired,stageTwoConfirmed} from './grid-completion.js';
import {formatCrmDate} from './crm-standards.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(values,current)=>values.map(value=>`<option ${value===current?'selected':''}>${esc(value)}</option>`).join('');
const action=(key,label,disabled=false)=>`<button class="sales-button" type="submit" name="action" value="${key}" ${disabled?'disabled':''}>${label}</button>`;
const dateLine=(label,value)=>value?`<p><strong>${label}</strong> · ${esc(formatCrmDate(value))}</p>`:'';

export function completionView(item,sourceFiles,archived,details,selected,drafts){
  const s=item.workflow??{},docs=(s.documents??[]).map(d=>({...d,label:sourceDocumentLabel(d.label)||d.label}));
  const has=label=>docs.some(d=>d.label===label)||sourceFiles.some(d=>d.label===label);
  const locked=archived||Boolean(s.closed);
  const second=stageTwoConfirmed(s),required=meterRequired(s);
  const dates=s.sourceDates??{};
  const waiting=!hasGridDates(s)&&!locked;
  const meterLocked=waiting||!s.meterAcknowledgement;
  const currentStatus=gridStage(item);
  const proofAttached=has(gridDocumentLabels[4]);
  const submissionLocked=locked||meterLocked||!s.gridApproved||!second||!required;
  const meterFields=(preview=false)=>`<label>Meter apply date<input name="appliedDate" type="date" ${preview?'disabled':''} required></label>
    <label>Application source<select name="applicationSource" required><option value="">Choose source</option>${options(meterApplicationSources)}</select></label>
    <label>Type of request<select name="requestType" required><option value="">Choose request type</option>${options(meterRequestTypes)}</select></label>
    <label>Meter install date<input name="meterInstallDate" type="date" ${preview?'disabled':''}></label>
    <label>Attach proof · PNG or JPG<input name="file" type="file" ${preview?'disabled':''} accept=".png,.jpg,.jpeg" ${proofAttached?'':'required'}></label>
    ${proofAttached?'<small>Meter Work Proof attached</small>':''}`;
  const choices=[
    ['New Order','normal',!s.gridApplied&&['Urgent','New Order'].includes(currentStatus)],
    ['Urgent','urgent',!s.gridApplied&&['Urgent','New Order'].includes(currentStatus)],
    ['Grid Applied','gridApplied',!s.gridApplied&&has(gridDocumentLabels[3])],
    ['Install Done','install',!waiting&&!s.installConfirmed&&!s.paymentConfirmed],
    ['Payment Done',s.installConfirmed?'payment':'install',!waiting&&Boolean(s.installConfirmed)!==Boolean(s.paymentConfirmed)],
    ['Meter Applied','meterApplied',!meterLocked&&s.gridApproved&&second&&required===true&&!s.meterApplied],
    ['Meter Done','close',!meterLocked&&s.meterApplied]
  ];
  const statusBar=`<form class="grid-job-status"><strong>Grid Status · ${esc(currentStatus)}</strong>
    <label>Change status<select name="transition" required ${locked?'disabled':''}><option value="">Select status</option>${choices.map(([name,key,allowed])=>`<option value="${key}" ${!allowed||currentStatus===name?'disabled':''}>${name}</option>`).join('')}</select></label>
    <fieldset data-meter-fields hidden disabled>${meterFields()}</fieldset>
    <fieldset data-close-fields hidden disabled><label>Confirmation source<select name="source">${options(confirmationSources)}</select></label><label>Confirmed meter installation date<input type="date" name="meterDate" required></label><label>Confirmation details<textarea name="note" required maxlength="3000"></textarea></label></fieldset>
    <button type="button" class="sales-button" data-review disabled>Review change</button>
    <div data-confirm hidden><span></span> ${action('transition','Confirm status change')} <button type="button" class="sales-button" data-cancel>Cancel</button></div></form>`;
  const history=[...(s.history??[])].reverse();
  const entry=h=>`<article><strong>${esc(sectionName(h.section)||h.message)}</strong> · ${esc(formatCrmDate(h.at))} · ${esc(h.actor)}${h.note?`<p>${esc(h.note)}</p>`:''}</article>`;
  const section=(step,title,body)=>`<section data-work-section="${step}" class="monday-grid-card" ${step===selected?'':'hidden'}><h3>${title}</h3><div class="grid-work-fields">${body}</div>${details[step]||''}
    ${step===5?'':history.filter(h=>sectionName(h.section)===title).map(entry).join('')}
</section>`;
  const stage1=section(1,gridSections[0],`
    <form class="grid-extra-form"><fieldset ${locked||s.meterApplied?'disabled':''}>
      <label>Work Type<select name="approvalType"><option value="">Not given</option>${options(['Standard','Complex'],s.approvalType)}</select></label>
      <label><input type="checkbox" name="urgent" ${(s.stage??item.column_values.status)==='Urgent'?'checked':''} ${s.gridApplied?'disabled':''}> Urgent · Australia handling</label>
      <label>Existing PV system<select name="existingPV"><option value="">Choose</option><option value="yes" ${s.existingPV==='yes'?'selected':''}>Yes</option><option value="no" ${s.existingPV==='no'?'selected':''}>No</option></select></label>
      <div data-reasons ${s.existingPV==='yes'?'':'hidden'}><p>Existing PV is exempt unless one of these upgrades applies.</p>
      ${meterReasons.map(r=>`<label><input name="reasons" type="checkbox" value="${esc(r)}" ${s.reasons?.includes(r)?'checked':''}> ${r}</label>`).join('')}</div>
      ${action('setup','Save requirements')}</fieldset></form>
    ${dateLine('Grid application recorded',s.gridApplied)}${dateLine('Grid approved',s.gridApproved)}
    <form>${!s.gridApplied?action('gridApplied','Record submitted grid application',locked||!has(gridDocumentLabels[3])):!s.gridApproved?action('gridApproved','Confirm grid approval',locked||!has(gridDocumentLabels[0])):''}</form>
    ${!s.gridApplied&&!locked?'<small>Attach the grid application screenshot under Documents first.</small>':s.gridApplied&&!s.gridApproved&&!has(gridDocumentLabels[0])?'<small>Attach the Grid Approval Letter under Documents before confirming approval.</small>':''}`);
  const stage2=section(2,gridSections[1],`
    ${waiting?'<p>Preview · Confirmation opens when Projects and Accounts have supplied both dates.</p>':''}
    <form class="grid-extra-form"><fieldset ${locked||waiting||s.installConfirmed?'disabled':''}><label>Install date · Projects<strong>${esc(formatCrmDate(dates.installDate||s.installDate))}</strong></label>${action('install','Confirm installation completed')}</fieldset>
    ${dateLine('Installation confirmed',s.installConfirmed)}</form>
    <form class="grid-extra-form"><fieldset ${locked||waiting||s.paymentConfirmed?'disabled':''}><label>Payment date · Accounts<strong>${esc(formatCrmDate(dates.paymentDate||s.paymentDate))}</strong></label>${action('payment','Confirm client payment received')}</fieldset>${dateLine('Payment confirmed',s.paymentConfirmed)}</form>
    ${s.meterAcknowledgement?`<p>Net meter acknowledgement saved by ${esc(s.meterAcknowledgement.actor)} · ${esc(formatCrmDate(s.meterAcknowledgement.at))}</p>`:!s.meterApplied&&required!==false?`<form class="grid-extra-form grid-meter-ack"><fieldset ${locked||waiting||!second||required!==true?'disabled':''}><label><input type="checkbox" required name="acknowledged" value="yes"> ${esc(meterAcknowledgement)}</label>${action('acknowledgeMeter','Save acknowledgement')}</fieldset></form>`:''}`);
  const stage3=section(3,gridSections[2],`
    ${meterLocked&&required!==false?'<p>Preview · Meter Work opens when Admin accepts the disclaimer in Confirmation.</p>':''}
    ${required===null?'<p>Record the existing-PV decision in Stage 1.</p>':required===false?'<p>Existing PV · No net meter application required.</p>':''}
    ${second&&required&&!s.meterApplied&&!s.meterAcknowledgement?'<p>Save the Admin acknowledgement under Confirmation before submitting the application.</p>':''}
    ${s.meterApplied?`${dateLine('Meter apply date',s.meterApplication?.appliedDate||s.meterApplied)}${s.meterApplication?`${dateLine('Meter install date',s.meterApplication.installDate)}<p>Application source · ${esc(s.meterApplication.source)}</p><p>Type of request · ${esc(s.meterApplication.requestType)}</p>`:''}`:required!==false?`<form class="grid-extra-form"><fieldset class="meter-submission-fields" ${locked?'disabled':''}>${meterFields(submissionLocked)}${action('meterApplied','Record submission',submissionLocked)}</fieldset></form>`:''}
    ${s.closed?`<p>Completed · ${esc(s.confirmationSource)}${s.meterDate?' · '+esc(formatCrmDate(s.meterDate)):''}</p>`:s.meterApplied||second&&required===false?`<form class="grid-extra-form"><fieldset ${locked||waiting||(required!==false&&meterLocked)?'disabled':''}><label>Confirmation source<select name="source" required><option value="">Choose</option>${options(confirmationSources)}</select></label>${s.meterApplied?'<label>Confirmed meter installation date<input name="meterDate" type="date" required></label>':''}<label>${s.meterApplied?'Confirmation details':'Confirmation that no meter work is required'}<textarea name="note" maxlength="3000" required></textarea></label>${action(s.meterApplied?'close':'closeExempt','Complete Grid job')}</fieldset></form>`:''}`);
  const documents=section(4,'Documents',`
    ${gridDocumentLabels.map(label=>`<div class="grid-evidence"><strong>${label}${label===gridDocumentLabels[0]?' · Required':label===gridDocumentLabels[4]?' · Required for net meter applications':''}</strong>${docs.filter(d=>d.label===label).map(d=>`<a href="/api/grid-approvals/${item.id}/documents/${esc(d.id)}" target="_blank" rel="noopener">${esc(d.name)}</a>`).join('')}${sourceFiles.filter(d=>d.label===label).map(d=>`<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.name)}</a>`).join('')||''}${!has(label)&&!sourceFiles.some(d=>d.label===label)?'<small>Not attached</small>':''}</div>`).join('')}
    <form class="grid-extra-form"><label>Document type<select name="label">${options(gridDocumentLabels)}</select></label><label>File<input name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg"></label>${action('attach','Attach document')}</form>`);
  return `<div class="grid-completion">${statusBar}<aside class="grid-job-sidebar"><nav aria-label="Grid job sections">${gridSections.map((name,i)=>`<button type="button" data-section="${i+1}" ${waiting&&(i===1||i===2)?'aria-describedby="grid-waiting"':''} aria-pressed="${i+1===selected}"><span class="grid-section-index">${i+1}</span> <span>${name}</span></button>`).join('')}</nav>${waiting?`<p id="grid-waiting">Waiting for ${[!dates.installDate&&"Install date from Projects",!dates.paymentDate&&"Payment date from Accounts"].filter(Boolean).join(" and ")}.</p>`:'' }${details.sidebar}</aside>
    <div>${archived&&!s.closed?'<p>Historical completed order</p>':''}${stage1}${stage2}${stage3}${documents}${section(5,'Activity',history.map(entry).join(''))}</div><form class="grid-extra-form grid-section-note"><label>Notes · <span data-note-section>${esc(gridSections[selected-1])}</span><textarea required name="note" maxlength="3000">${esc(drafts[selected]||'')}</textarea></label>${action('note','Save note')}</form></div>`;
}

export function bindCompletion(panel,item,onSaved,drafts={}){
  const root=panel.querySelector('.grid-completion');
  const nav=root.querySelector('nav');
  const noteForm=root.querySelector('.grid-section-note');
  const note=noteForm.elements.note;
  let active=Number(nav.querySelector('[aria-pressed=true]').dataset.section);
  note.oninput=()=>{drafts[active]=note.value;};
  nav.onclick=e=>{
    const button=e.target.closest('[data-section]');
    if(!button)return;
    active=Number(button.dataset.section);
    note.value=drafts[active]||'';
    noteForm.querySelector('[data-note-section]').textContent=gridSections[active-1];
    noteForm.querySelector('[role=status]')?.remove();
    for(const b of nav.children)b.setAttribute('aria-pressed',String(b===button));
    for(const pane of root.querySelectorAll('[data-work-section]'))pane.hidden=pane.dataset.workSection!==button.dataset.section;
  };
  const pv=root.querySelector('[name=existingPV]');
  pv.onchange=()=>{root.querySelector('[data-reasons]').hidden=pv.value!=='yes';};
  const bar=root.querySelector('.grid-job-status'), picker=bar.elements.transition;
  const review=bar.querySelector('[data-review]'), confirm=bar.querySelector('[data-confirm]'), closeFields=bar.querySelector('[data-close-fields]');
  function resetReview(){
    confirm.hidden=true;review.hidden=false;review.disabled=!picker.value;
  }
  const meterForm=bar.querySelector('[data-meter-fields]');
  bar.oninput=()=>{resetReview();meterForm.hidden=meterForm.disabled=picker.value!=='meterApplied';closeFields.hidden=closeFields.disabled=picker.value!=='close';};
  review.onclick=()=>{
    if(!bar.reportValidity())return;
    confirm.querySelector('span').textContent='Change Grid Status to '+picker.selectedOptions[0].text+'?';
    confirm.hidden=false;review.hidden=true;
  };
  bar.querySelector('[data-cancel]').onclick=()=>{picker.value='';meterForm.hidden=meterForm.disabled=true;closeFields.hidden=closeFields.disabled=true;resetReview();};
  let saving=false;
  root.onsubmit=async e=>{
    e.preventDefault();
    if(saving)return;
    const form=e.target,button=e.submitter,data=new FormData(form);
    const body={...Object.fromEntries(data),action:button?.value,revision:item.workflow?.revision??0,reasons:data.getAll('reasons'),urgent:data.has('urgent')};
    if(form===bar){
      if(confirm.hidden||body.action!=='transition')return;
      body.action=picker.value;
    }
    const submittedSection=active;
    if(body.action==='note')body.section=gridSections[submittedSection-1];
    let status=form.querySelector('[role=status]');
    if(!status){status=document.createElement('p');status.setAttribute('role','status');form.append(status);}
    saving=true;button.disabled=true;
    try{
      if(body.action==='attach'||(body.action==='meterApplied'&&data.get('file')?.size)){
        const file=data.get('file');
        if(!file?.size||file.size>8*1024*1024)throw Error('Choose a file up to 8 MB.');
        const reader=new FileReader();
        body.content=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Could not read the selected file.'));reader.readAsDataURL(file);});
        body.name=file.name;delete body.file;
      }
      const response=await fetch('/api/grid-approvals/'+item.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const saved=await response.json();
      if(!response.ok)throw Error(saved.error);
      if(root.isConnected){
        if(body.action==='note' && drafts[submittedSection]===body.note)delete drafts[submittedSection];
        onSaved(saved,Number(nav.querySelector('[aria-pressed=true]').dataset.section),drafts);
      }
    }catch(error){status.textContent=error.message;}
    finally{saving=false;button.disabled=false;}
  };
}
