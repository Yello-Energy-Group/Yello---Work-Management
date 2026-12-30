import {sourcePanel} from './systems-review.js';
import {bridgeApproval as approvedForInventory} from './crossover-policy.js';
import {installStep,focusedInstallId} from './install-steps.js';
import {sydneyToday,monday,dayPlus} from './project-plan.js';
import {mountOrderReview} from './order-review.js';
import {mountRepReview} from './review-corrections.js';
import {formatCrmDate} from './crm-standards.js';
import {renderBridgeRegister} from './cross-bridge-register.js';
import {bridgeProgress,CHECKS,CHECK_LABELS,currentOrder,productLines,checkState,ready,stampFor,submitted,workStatus,WORK_STATUSES,dateChecked,formatCheckedAt} from './crossover-policy.js';
import {inputDate,fromSydney,timing} from './grid-model.js';
const tabs=[['order','Order Details'],['grid','Grid'],['stc','STC'],['inventory','Inventory'],['pricing','Pricing'],['extras','Extras'],['submission','Submission'],['activity','Activity Log']];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>formatCrmDate(v);
const local=v=>v?inputDate(v):'';
const instant=v=>v?fromSydney(v):'';
const hours=v=>v?`${Math.max(0,Math.floor((Date.now()-Date.parse(v))/3600000))}h`:'—';
const input=(key,label,value='',type='text')=>`<label>${esc(label)}<input name="${esc(key)}" type="${type}" value="${esc(type==='datetime-local'?local(value):value)}" ${type==='number'?'min="0" step="1"':''} maxlength="500"></label>`;
const read=(label,value)=>`<div class="mg-readonly"><span>${esc(label)}</span><strong>${esc(value||'Not recorded')}</strong></div>`;
const light=(r,key,compact=false)=>{const s=checkState(r,key);return `<span class="cx-light ${s.green?'good':''}" title="${esc(s.green?`Checked by ${s.review.by} · ${date(s.review.at)}`:s.errors.join(' ')||(s.stale?'Changed — recheck required':'Awaiting Admin check'))}"><span class="cx-square" aria-hidden="true"></span><span class="${compact?'visually-hidden':''}">${s.green?'Checked':s.stale?'Recheck':'Pending'}</span></span>`;};
async function api(path,body){const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),data=await response.json();if(!response.ok)throw Error(data.error||'Could not load records.');return data;}
function check(r,key){const s=checkState(r,key);return `<section class="cx-verification"><div><h3>${CHECK_LABELS[key]}</h3><p>${s.green?`Approved by ${esc(s.review.by)} · ${date(s.review.at)}`:s.errors.length?esc(s.errors.join(' ')):s.stale?'Information changed. Check the current details again.':'Ready for Admin verification.'}</p></div>${light(r,key)}<button class="sales-button" data-check="${key}" ${s.green||s.errors.length?'disabled':''}>Check & Approve</button></section>`;}
function timeline(e){if(!e?.completedAt)return e?.dueAt?`Due ${date(e.dueAt)} · ${Date.now()>Date.parse(e.dueAt)?'Overdue':'In progress'}`:'Due date not agreed';if(!e.dueAt)return 'Completed · no agreed due date';const delta=Date.parse(e.completedAt)-Date.parse(e.dueAt);return delta>0?`Completed ${Math.ceil(delta/3600000)}h late`:'Completed on time';}
function common(e){return input('owner','Responsible Person',e.owner)+input('reference','Evidence / Reference',e.reference)+input('completedAt','Completion Time',e.completedAt,'datetime-local')+input('dueAt','Agreed Due Time (Optional)',e.dueAt,'datetime-local');}
function wrapForm(key,fields){return `<form class="cx-evidence" data-evidence="${key}"><div class="mg-form-grid">${fields}</div><button class="sales-button primary">Save Evidence</button></form>`;}
function release(r){const c=r.crossover||{},ok=submitted(r);return `<div class="cx-release ${ok?'released':''}"><div><h2>${ok?'Submitted to Job Management':ready(r)?'Ready for Submission':'Checks in Progress'}</h2><p>${ok?`Submitted ${date(c.submission.at)} · ${esc(c.submission.by)}`:`${Math.round(bridgeProgress(r)*9/100)} of 9 checks approved. ${ready(r)?'Submission and Yes confirmation are still required.':'Complete every stage before Submission.'}`}</p></div><strong>${ok?'Submitted':workStatus(r)}</strong></div>`;}
export async function mountCrossover(panel,route){
  document.querySelector('main').classList.add('management-page','crossover-page');document.querySelector('.journey').hidden=true;document.querySelector('#next-section').hidden=true;
  const token=crypto.randomUUID();panel.dataset.crossoverMount=token;panel.innerHTML='<p class="mg-loading">Loading job handover records…</p>';
  try{const session=await api('/api/session'),parts=route.split('/');if(panel.dataset.crossoverMount!==token)return;if(parts[1]&&!['previous-years','final-destination','inbox'].includes(parts[1])&&(parts[2]==='rep'||session.role==='rep')){await mountRepReview(panel,parts[1],session);return;}}catch(error){panel.innerHTML=`<p class="mg-error">${esc(error.message)}</p>`;return;}
  try{const data=await api('/api/clients');if(panel.dataset.crossoverMount!==token)return;const parts=route.split('/'),r=data.records.find(r=>r.id===parts[1]);if(parts[1]&&!['previous-years','final-destination','inbox'].includes(parts[1])&&!r)throw Error('Job not found or outside your permitted records.');if(r)mountOrderReview(panel,r,detail,confirmSubmission);else renderBridgeRegister(panel,data.records,parts[1]||'current',confirmSubmission,api);}catch(error){if(panel.dataset.crossoverMount===token)panel.innerHTML=`<p class="mg-error">${esc(error.message)}</p>`;}
}
async function confirmSubmission(panel,r,onSubmitted){
  if(!r.canVerifyFindings)throw Error('Systems approval is required to release a project.');
  const route=location.hash,{record:prepared}=await api(`/api/clients/${r.id}`,{action:'crossover-prepare-submission',revision:r.revision});
  if(location.hash!==route)return;
  const token=prepared.crossover.confirmation.token;
  const dialog=document.createElement('dialog');dialog.className='grid-dialog cx-confirmation';
  dialog.innerHTML=`<h2>Are you sure?</h2><p>All required checks are complete for ${esc(prepared.fields['Preferred Name'])}, ${esc(prepared.fields['Sale ID'])}.</p><p>Yes will release this job to Projects and queue an Email and SMS saying the order is ready for booking.</p><p class="grid-muted">Sample review: delivery is not connected. No message will be sent.</p><p class="mg-error" role="alert"></p><div class="cx-print-actions"><button class="sales-button" data-no>No</button><button class="sales-button primary" data-yes>Yes</button></div>`;
  let sending=false,closed=false;
  async function cancel(){if(sending||closed)return;closed=true;try{await api(`/api/clients/${r.id}`,{action:'crossover-cancel-submission',revision:prepared.revision,token});}catch{}dialog.close();dialog.remove();}
  dialog.querySelector('[data-no]').onclick=cancel;dialog.addEventListener('cancel',event=>{event.preventDefault();cancel();});
  dialog.querySelector('[data-yes]').onclick=async()=>{if(sending)return;sending=true;dialog.querySelectorAll('button').forEach(b=>b.disabled=true);try{const {record}=await api(`/api/clients/${r.id}`,{action:'crossover-submit',revision:prepared.revision,token,confirmed:true});closed=true;dialog.close();dialog.remove();if(location.hash===route)onSubmitted(record);}catch(e){dialog.querySelector('[role=alert]').textContent=e.message;dialog.querySelector('[data-no]').disabled=false;sending=false;}};
  panel.append(dialog);dialog.showModal();dialog.querySelector('[data-no]').focus();
}
function detail(panel,r,tab,message='',embedded=null){
  if(!tabs.some(t=>t[0]===tab))tab='order';const c=r.crossover||{},order=currentOrder(r),f=r.fields;
  panel.innerHTML=`<div class="mg-record-top"><a class="sales-button" href="#job-crossover-check">← Job Register</a><a class="sales-button" href="#sales-management/${r.id}">Open Sales Record ↗</a></div><div class="mg-record-summary"><span class="eyebrow">ADMIN HANDOVER · SAMPLE REVIEW</span><h2>${esc(f['Preferred Name'])}</h2><p>${esc(f['Sale ID'])} · ${order?'Approved order V'+order.version:'Signed order not recorded'} · Admin: ${esc(c.order?.owner||'Unassigned')}</p></div><nav class="cx-tabs" aria-label="Crossover record pages">${tabs.map(([id,title])=>`<a href="#job-crossover-check/${r.id}/${id}" ${tab===id?'aria-current="page"':''}>${title}</a>`).join('')}</nav><div class="cx-detail"><p class="mg-message" role="status">${esc(message)}</p>${release(r)}<div class="cx-status-editor"><label>Workflow Status<select id="cx-work-status">${WORK_STATUSES.map(v=>`<option ${v===workStatus(r)?'selected':''} ${(v==='Approved'&&!submitted(r))||(submitted(r)&&v!=='Approved')?'disabled':''}>${v}</option>`).join('')}</select></label><button class="sales-button" id="cx-save-status">Save Status</button>${read('Date Checked',formatCheckedAt(dateChecked(r)))}</div><div id="cx-tab"></div><p class="mg-error" id="cx-error" role="alert"></p></div>`;
  const box=panel.querySelector('#cx-tab');
  if(tab==='order'){
    box.innerHTML=`<h2>Order Details</h2><div class="mg-form-grid">${['Site Type','System Type','Roof Type','Height','Phase Type','Location','Site Instructions / Rep Advice','Site Visit Notes'].map(k=>read(k,f[k])).join('')}</div>${wrapForm('order',input('owner','Responsible Admin',c.order?.owner)+input('dueAt','Agreed Handover Due Time (Optional)',c.order?.dueAt,'datetime-local'))}${check(r,'order')}<h2>Products & Changes</h2><p class="grid-muted">Signed original remains preserved. These products reflect the current approved order version.</p>${products(r)}${r.changes.map(v=>`<article class="cx-change"><strong>${esc(v.field)} · ${esc(v.status)}</strong><p>${esc(v.old)} → ${esc(v.value)}</p><small>${esc(v.decidedBy||v.requestedBy)} · ${date(v.decidedAt||v.requestedAt)}</small><a href="#sales-management/${r.id}/products">View Approval Record ↗</a></article>`).join('')||'<p>No product or price change requests.</p>'}${check(r,'products')}<h2>Extras</h2>${(order?.extras||[]).map(e=>read(e.name,`${e.quantity} × $${e.amount}`)).join('')||'<p>No extras in the signed order.</p>'}`;
  }else if(tab==='grid'){
    const g=r.gridReview,fields=g?.fields||{};box.innerHTML=`<h2>Grid Completion</h2><p class="grid-muted">Summary from the same Grid record. Meter work remains in Grid Management.</p><div class="mg-form-grid">${['Grid Status','Grid Provider','NMI','Grid Applied Date','Approval Number','Approval Date'].map(k=>read(k,k.includes('Date')?date(fields[k]):fields[k])).join('')}${read('Completed / Updated By',g?.events?.at(-1)?.person)}${read('Last Update',date(fields['Last Update']))}${read('Sale to Grid Approval',fields['Approval Date']?Math.max(0,Math.round(timing(g).grid.elapsed/3600000))+'h':'Waiting')}${read('10-Day Grid Target',fields['Approval Date']?(timing(g).grid.late?'Completed late':'Completed on time'):'See Grid deadline')}</div><a class="sales-button" href="#grid-management/${r.id}/grid">Open Full Grid Record ↗</a>${check(r,'grid')}`;
  }else if(tab==='stc'){
    const e=c.stc||{};box.innerHTML=`<h2>STC Completion</h2><p class="grid-muted">Admin confirms work completed in Bridgeselect. This does not submit an STC application.</p>${wrapForm('stc',input('platform','Platform',e.platform||'Bridgeselect')+input('creator','Creator',e.creator)+common(e))}<p class="cx-timing">${timeline(e)}</p>${check(r,'stc')}`;
  }else if(tab==='inventory'){
    const e=c.inventory||{};box.innerHTML=`<h2>Inventory Alignment</h2><p class="grid-muted">Compare the current approved products with Inventory. Ordered is visible; it does not pass readiness by itself. Reserved or Prepared are the provisional review criteria.</p><form class="cx-evidence" data-evidence="inventory"><div class="mg-form-grid"><label>Inventory Status<select name="status">${['Not Ordered','Ordered','Reserved','Prepared'].map(v=>`<option ${v===e.status?'selected':''}>${v}</option>`).join('')}</select></label>${common(e)}</div>${productLines(r).map(p=>{const l=e.lines?.[p.index]||{};return `<article class="cx-product"><h3>${esc(p.group)}</h3><p>${Object.entries(p.fields).map(([k,v])=>`${esc(k)}: ${esc(v)}`).join(' · ')}</p><div class="mg-form-grid">${read('Approved Quantity',p.quantity||'Source quantity missing — resolve in Sales')}${input('quantity-'+p.index,'Inventory Quantity',l.quantity??p.quantity??0,'number')}${input('packed-'+p.index,'Packed Quantity',l.packed||0,'number')}<label class="cx-checkbox"><input type="checkbox" name="matched-${p.index}" ${l.matched?'checked':''}>Product and specification match the approved order</label></div></article>`;}).join('')}<button class="sales-button primary">Save Evidence</button></form><p class="cx-timing">${timeline(e)}</p>${check(r,'inventory')}<div class="cx-print-actions"><button class="sales-button" id="cx-pack" ${checkState(r,'inventory').errors.length?'disabled':''}>Prepare Packing Slip</button><button class="sales-button" id="cx-print" ${!c.packingSlip||c.packingSlip.stamp!==stampFor(r,'inventory')?'disabled':''}>Print Saved Packing Slip</button></div>${packing(r)}`;
  }else if(tab==='pricing'){
    const p=order?.price;
    box.innerHTML=`<h2>Pricing Checked</h2><p class="grid-muted">Review the current approved signed pricing. Changes must use the Sales approval workflow.</p>${p?`<div class="mg-form-grid">${['Total Price','STC Value','Discount Applied','Deposit','OFP Balance','Extra Balance','OFP Pay Mode','Payment Notes'].map(k=>read(k,typeof p[k]==='number'?new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(p[k]):p[k])).join('')}${read('Final OFP Balance',new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format((Math.round(p['OFP Balance']*100)+Math.round(p['Extra Balance']*100))/100))}</div>${(order.extras||[]).map(e=>read(e.name,`${e.quantity} × ${new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(e.amount)}`)).join('')}${order.finance?`<h3>Finance Application</h3><div class="mg-form-grid">${Object.entries(order.finance).map(([k,v])=>read(k,v)).join('')}</div>`:''}`:'<p>Pricing is locked until the signed contract is recorded.</p>'}${check(r,'pricing')}`;
  }else if(tab==='submission'){
    box.innerHTML=`<h2>Submission</h2><p>Every stage must be checked and approved before this job can cross to Job Management.</p><div class="cx-submission-checks">${CHECKS.map(k=>`<div><span>${CHECK_LABELS[k]}</span>${light(r,k)}</div>`).join('')}</div><button class="sales-button primary" id="cx-submit" ${!ready(r)?'hidden':''} ${submitted(r)?'disabled':''}>Submit</button><p class="grid-muted">Submit opens an Are you sure? Yes / No confirmation. No keeps the job here.</p><h3>24-Hour Reminder</h3><div class="mg-form-grid">${read('All Checks Green Since',date(c.readyWindow?.readyAt))}${read('Client Reminder Due',date(c.readyWindow?.dueAt))}${read('Reminder Status',submitted(r)?'Not required — Submission confirmed':c.readyWindow?.closedAt?c.readyWindow.closedReason:c.readyWindow?.reminderQueuedAt?'Queued — delivery not connected':c.readyWindow?'Waiting for 24 hours without Submission':'Timer starts when all ten checks are green')}</div><h3>Draft Client Messages</h3>${messageDrafts(r)}<h3>Submission History</h3>${c.submissions?.map(v=>`<article class="cx-change"><strong>${v.invalidatedAt?'Reopened':'Submitted'} · Order V${v.version}</strong><p>${esc(v.by)} · ${date(v.at)}</p>${v.invalidatedAt?`<small>Readiness changed ${date(v.invalidatedAt)}</small>`:''}</article>`).join('')||'<p>Not submitted.</p>'}`;
  }else if(tab==='extras'){
    const extras=order?.extras||[];box.innerHTML=`<h2>Extras Alignment</h2><p class="grid-muted">This list comes from the signed order. The wider extras catalogue will be added when supplied.</p>${wrapForm('extras',extras.map((x,i)=>{const e=c.extras?.items?.[i]||{};return `<fieldset class="cx-extra"><legend>${esc(x.name)} · Quantity ${esc(x.quantity)}</legend><label class="cx-checkbox"><input type="checkbox" name="organised-${i}" ${e.organised?'checked':''}>Organised</label>${input('owner-'+i,'Responsible Person',e.owner)}${input('reference-'+i,'Arrangement / Reference',e.reference)}${input('completedAt-'+i,'Completion Time',e.completedAt,'datetime-local')}${input('dueAt-'+i,'Agreed Due Time (Optional)',e.dueAt,'datetime-local')}<p>${timeline(e)}</p></fieldset>`;}).join('')||'<p>No extras sold. Admin can verify this as not applicable.</p>')}${check(r,'extras')}`;
  }else{
    box.innerHTML=`<h2>Client Activity Log</h2><p class="grid-muted">Shared client history, newest first. Existing entries are read-only.</p><h3>Client Interaction Queue</h3>${c.interactions?.map(i=>`<article class="cx-change"><strong>${i.kind==='submission-reminder'?'24-Hour Reminder · ':''}${esc(i.channel||'Interaction')} · ${esc(i.status)}</strong><p>${esc(i.recipient||'')}</p>${i.subject?`<h3>${esc(i.subject)}</h3>`:''}<p class="cx-message-body">${esc(i.text)}</p><small>${date(i.at)} · ${esc(i.id)}</small></article>`).join('')||'<p>No readiness interaction queued. All checks must pass first.</p>'}<h3>Stage Responsibility & Timing</h3><div class="cx-timing-grid">${['order','stc','inventory'].map(k=>read(k==='order'?'Admin Handover':CHECK_LABELS[k],`${c[k]?.owner||'Unassigned'} · ${timeline(k==='order'?{...c.order,completedAt:c.release?.at}:c[k])}`)).join('')}</div><div class="mg-activity">${[...r.events].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).map(e=>`<article><time>${date(e.at)} · ${esc(e.person)}</time><strong>${esc(e.source)}</strong><p>${esc(e.action)}</p></article>`).join('')}</div>`;
  }
  const route=location.hash;
  const returnSection=route.split('/').at(-1);
  for(const link of panel.querySelectorAll('a[href^="#grid-management/"],a[href^="#sales-management/"]')){
    link.hash+='?fromBridge='+encodeURIComponent(returnSection);
  }
  async function act(body,msg){try{const result=await api(`/api/clients/${r.id}`,{revision:r.revision,...body});if(location.hash===route){if(embedded)embedded(result.record);else detail(panel,result.record,tab,msg);}}catch(e){if(location.hash===route)panel.querySelector('#cx-error').textContent=e.message;}}
  panel.querySelector('#cx-save-status')?.addEventListener('click',()=>act({action:'crossover-status',status:panel.querySelector('#cx-work-status').value},'Workflow status saved.'));
  panel.querySelector('#cx-submit')?.addEventListener('click',async()=>{try{await confirmSubmission(panel,r,updated=>embedded?embedded(updated):detail(panel,updated,tab,'Submitted to Job Management. Draft Email and SMS queued — delivery not connected.'));}catch(e){panel.querySelector('#cx-error').textContent=e.message;}});
  panel.querySelectorAll('[data-check]').forEach(b=>b.onclick=()=>{b.disabled=true;act({action:'crossover-check',key:b.dataset.check},'Check and approval recorded. Readiness recalculated.').finally(()=>{if(b.isConnected)b.disabled=false;});});
  panel.querySelectorAll('[data-evidence]').forEach(form=>form.onsubmit=async event=>{event.preventDefault();const key=form.dataset.evidence,d=new FormData(form),e=Object.fromEntries(d);for(const k of ['completedAt','dueAt'])if(k in e)e[k]=instant(e[k]);if(key==='inventory')e.lines=productLines(r).map(p=>({quantity:Number(d.get('quantity-'+p.index)),packed:Number(d.get('packed-'+p.index)),matched:d.has('matched-'+p.index)}));if(key==='extras')e.items=(order?.extras||[]).map((_,i)=>({organised:d.has('organised-'+i),owner:d.get('owner-'+i),reference:d.get('reference-'+i),completedAt:instant(d.get('completedAt-'+i)),dueAt:instant(d.get('dueAt-'+i))}));const b=form.querySelector('button');b.disabled=true;await act({action:'crossover-save',key,evidence:e},'Evidence saved. Review the current details before approving.');if(b.isConnected)b.disabled=false;});
  panel.querySelector('#cx-pack')?.addEventListener('click',()=>act({action:'crossover-pack'},'Packing slip prepared. Review it below, then print.'));
  panel.querySelector('#cx-print')?.addEventListener('click',()=>window.print());
}
function products(r){return productLines(r).map(p=>`<article class="cx-product"><h3>${esc(p.group)}</h3><div class="mg-form-grid">${Object.entries(p.fields).map(([k,v])=>read(k,v)).join('')}</div></article>`).join('')||'<p>Products remain locked until the signed contract is recorded.</p>';}
function packing(r){const slip=r.crossover?.packingSlip;if(!slip)return '';const stale=slip.stamp!==stampFor(r,'inventory');return `<section class="cx-packing ${stale?'stale':''}" aria-label="Packing slip"><h2>Packing Slip — SAMPLE</h2><p>${esc(r.fields['Preferred Name'])} · ${esc(r.fields['Sale ID'])} · Order V${slip.version}</p><p>${esc(r.fields.Location)} · ${esc(r.fields.Suburb)}</p><p>${esc(slip.id)} · ${date(slip.at)} · ${esc(slip.by)}</p>${stale?'<strong>SUPERSEDED — PREPARE A CURRENT SLIP</strong>':''}<table><thead><tr><th>Product</th><th>Specifications</th><th>Packed</th></tr></thead><tbody>${slip.lines.map(p=>`<tr><td>${esc(p.group)}</td><td>${Object.entries(p.fields).map(([k,v])=>`${esc(k)}: ${esc(v)}`).join('<br>')}</td><td>${p.packed}</td></tr>`).join('')}</tbody></table><p>Sample review only. Confirm physical stock and packing in the Inventory source system.</p></section>`;}

function messageDrafts(r){const name=r.fields['Preferred Name'],sale=r.fields['Sale ID'];return `<article class="cx-change"><h3>Email</h3><strong>Your order is ready for booking</strong><p>Hi ${esc(name)}, your order ${esc(sale)} has passed our checks and is ready for booking. Our team will contact you to arrange your installation. Thank you, Yello Energy Group.</p></article><article class="cx-change"><h3>SMS</h3><p>Hi ${esc(name)}, your order ${esc(sale)} is ready for booking. Our team will contact you to arrange installation. Yello Energy Group.</p></article><p class="grid-muted">Interim wording for review. Email and SMS are queued only after Yes-confirmed Submission; delivery is not connected.</p>`;}
export async function mountJobInbox(panel,allowBooking){
  const route=location.hash;const box=document.createElement('section');box.className='cx-job-inbox';
  panel.replaceChildren(box);
  try{
    const data=await api('/api/job-management');
    if(location.hash!==route||!box.isConnected)return;
    box.innerHTML=`<h2>${allowBooking?'Job Booking':'Job Scheduling'}</h2><p>${allowBooking?'Confirm the date with the client before saving the booking.':'Assign a crew and propose an installation date for released jobs.'}</p>${data.records.filter(r=>!allowBooking||(installStep(r)==='job-booking'&&(!focusedInstallId()||r.id===focusedInstallId()))).map(r=>{
      const id=encodeURIComponent(r.id),schedule=r.jobSchedule?.submissionId===r.crossover.submission.id?r.jobSchedule:null;
      const canBook=Boolean(schedule||r.installBooking&&!r.jobSchedule);
      const label=allowBooking?'Confirmed installation date':'Proposed installation date';
      const value=allowBooking?r.installBooking?.date||schedule?.date:schedule?.date;
      return `<article class="pm-booking"><a href="#job-management/${id}">${esc(r.fields['Preferred Name'])} · ${esc(r.fields['Sale ID'])}<small>Submitted ${date(r.crossover.submission.at)} · ${esc(r.crossover.submission.by)}</small></a>
        ${r.projectCompletion?'<p>Project Complete</p>':allowBooking&&!canBook?'<a href="#install-management/job-scheduling">Schedule this job first →</a>':
        `<form data-install-job="${id}" data-revision="${r.revision}">
          ${allowBooking?schedule?`<p>${esc(schedule.crew)} · ${schedule.reason?'Locked':'Proposed'} ${date(schedule.date)}</p>${schedule.reason?'<a href="#install-management/job-scheduling/client/'+id+'">Review or change schedule</a>':''}`:'':`<label>Installer or crew<input name="crew" value="${esc(schedule?.crew||'')}" required maxlength="200"></label>`}
          <label>${label}<input type="date" name="date" ${allowBooking&&schedule?.reason?'readonly':''} ${allowBooking?'min="'+sydneyToday()+'" max="'+dayPlus(monday(sydneyToday()),13)+'"':''} value="${esc(value||'')}" required></label>
          <button class="sales-button" type="submit">${allowBooking?(r.installBooking?'Update booking':'Confirm booking'):'Save schedule'}</button><p role="status"></p>
        </form>`}</article>`;
    }).join('')||'<p>No jobs submitted yet.</p>'}`;
    box.querySelectorAll('[data-install-job]').forEach(form=>form.addEventListener('submit',async e=>{
      e.preventDefault();
      const submit=form.querySelector('button'),notice=form.querySelector('[role="status"]');
      submit.disabled=true;
      try{
        const body={revision:Number(form.dataset.revision),...Object.fromEntries(new FormData(form))};
        if(allowBooking){
          const {record}=await api(`/api/job-management/${form.dataset.installJob}/booking`,body);
          form.dataset.revision=record.revision;
          submit.textContent='Update booking';
          notice.textContent='Booking saved. Confirmation drafts are in Communication Logs.';
        }else{
          const {job}=await api(`/api/job-workspace/${form.dataset.installJob}`,{...body,action:'schedule'});
          form.dataset.revision=job.revision;
          notice.textContent='Schedule saved. Ready for Job Booking.';
        }
      }catch(error){notice.textContent=error.message;}
      finally{submit.disabled=false;}
    }));
  }catch(e){box.textContent=e.message;}
}

export async function mountInventory(panel){
  const route=location.hash,id=route.split('?')[0].split('/')[2];
  try{
    const {records}=await api('/api/clients');
    if(location.hash!==route)return;
    const jobs=records.filter(approvedForInventory);
    if(!id){
      panel.innerHTML='<div class="adm"><h2>Inventory readiness</h2><div class="adm-top"><div></div></div><div class="adm-scroll"><table><thead><tr><th>Client Name</th><th>Status</th><th>Reference</th></tr></thead><tbody>'+
        jobs.map(r=>'<tr><td><a href="#inventory-management/job/'+encodeURIComponent(r.id)+'">'+esc(r.fields['Preferred Name'])+'</a></td><td>'+esc(r.crossover?.inventory?.status||'Not Ordered')+'</td><td>'+esc(r.crossover?.inventory?.reference||'—')+'</td></tr>').join('')+'</tbody></table></div></div>';
      return;
    }
    function draw(r){
      if(!r)throw Error('Approved project not found.');
      detail(panel,r,'inventory','',draw);
      for(const el of panel.querySelectorAll('.cx-tabs,.cx-release,.cx-status-editor,.cx-verification,.mg-record-top'))el.remove();
      panel.querySelector('.mg-record-summary').textContent=r.fields['Preferred Name']+' · Inventory';
      panel.insertAdjacentHTML('afterbegin','<a href="#inventory-management">← Inventory register</a>');
      sourcePanel(panel,r,'inventory',async body=>draw((await api('/api/clients/'+id,body)).record));
    }
    draw(jobs.find(r=>r.id===decodeURIComponent(id)));
  }catch(error){if(location.hash===route)panel.textContent=error.message;}
}
