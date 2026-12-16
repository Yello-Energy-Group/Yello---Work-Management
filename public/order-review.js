import {readGridAttachmentBlob} from './grid.js';
import {mountFindings} from './bridge-findings.js';
import {directMatchRequest} from './direct-match.js';
import {mountCorrections,correctionDialog} from './review-corrections.js';
import {activeReview,reviewItems,reviewSignature,reviewScore,reviewSection,REVIEW_SECTIONS} from './order-review-policy.js';
import {formatCrmDate} from './crm-standards.js';
import {fromSydney} from './grid-model.js';
import {bridgeColumns,bridgeSummary,checkState,stampFor} from './crossover-policy.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const value=v=>v==null||v===''?'Not recorded':Array.isArray(v)?v.map(value).join(' · '):typeof v==='object'?Object.entries(v).map(([k,v])=>`${k}: ${value(v)}`).join(' · '):typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(v)?formatCrmDate(v):String(v);
const ui={documentId:'example-contract',group:'client',operation:'grid',selectedItem:'',notice:''};
const groups={
 client:{label:'Client and Site Details',checks:['order'],operations:[]},
 site:{label:'Site Details',checks:['order'],operations:[]},
 grid:{label:'Grid and Design',checks:['grid'],operations:['grid']},
 products:{label:'Product Check',checks:['products'],operations:[]},
 inventory:{label:'Inventory and STC Check',checks:['stc','inventory'],operations:['stc','inventory']},
 pricing:{label:'Pricing and Extras',checks:['pricing','extras'],operations:['extras']},
 notes:{label:'Notes and Documents',checks:['order'],operations:[]}
};
function sectionState(r,key){const states=groups[key].checks.map(k=>checkState(r,k));return {green:states.every(s=>s.green),errors:[...new Set(states.flatMap(s=>s.errors))]};}
async function api(r,body){const response=await fetch(`/api/clients/${r.id}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:r.revision,...body})}),data=await response.json();if(!response.ok)throw Error(data.error||'Could not save review.');return data.record;}
export function mountOrderReview(panel,r,operational,confirmSubmission){
  if(ui.recordId!==r.id){Object.assign(ui,{recordId:r.id,documentId:'example-contract',group:'client',operation:'grid',selectedItem:'',notice:''});}
  const route=location.hash,round=activeReview(r),current=round?.signature===reviewSignature(r),score=reviewScore(current?round:null),firstScore=r.documentReview?.rounds.find(v=>v.finalizedAt),items=current?round.items:reviewItems(r),contract=r.contracts.at(-1);
  const selected=ui.documentId==='example-contract'||ui.documentId.startsWith('grid:')?null:r.documents.find(d=>d.id===ui.documentId)||r.documents.find(d=>d.label==='Signed Contract')||r.documents[0];if(ui.documentId!=='example-contract'&&!ui.documentId.startsWith('grid:'))ui.documentId=selected?.id||'';
  panel.innerHTML=`<div class="or-top"><a class="sales-button" href="#job-crossover-check">← Job Register</a><div><span class="eyebrow">DOCUMENT REVIEW · SAMPLE WORKSPACE</span><h2>${esc(r.fields['Preferred Name'])}</h2><p>${esc(r.fields['Sale ID'])} · ${esc(r.fields['Rep Name'])} · Order V${contract?.version||'—'}</p></div><div class="or-score"><strong>${(firstScore?firstScore.score:score.score)==null?'—':(firstScore?firstScore.score:score.score)+'/100'}</strong><span>${firstScore?'First Review Score · Saved':'Provisional Submission Score'}</span><small>${score.covered}/${score.total||items.length} assessed · Equal weighting</small></div></div><div class="or-notice" role="status">${esc(ui.notice)}</div><p id="or-error" class="mg-error" role="alert"></p><section class="bridge-job-checks" aria-label="Cross Bridge checks"></section><nav class="or-approval-strip" aria-label="Section approvals">${Object.entries(groups).map(([key,section])=>{const label=section.label,state=sectionState(r,key);return `<button class="or-approval-box ${state.green?'complete':''}" data-section="${key}" aria-pressed="${ui.group===key}" title="${esc(state.green?'Approved':state.errors.join(' ')||'Awaiting approval')}"><span class="or-approval-square" aria-hidden="true"></span><strong>${label}</strong><small>${state.green?'Approved':'Pending'}</small></button>`;}).join('')}</nav><div class="or-workspace"><section class="or-source"><header><div><h3>Source Document</h3><p>Keep the document open while checking the items on the right.</p></div></header><section class="or-attachments"><h3>Attachments</h3><p>All attached order and Grid files. Open a file here to compare it with the checklist.</p><div class="or-attachment-list"><div class="or-attachment-row"><div><strong>Contract · Fictional Example</strong><small>Preview only · not approval evidence</small></div><button class="sales-button" data-example-contract>Open File</button></div>${r.documents.map(d=>`<div class="or-attachment-row"><div><strong>${esc(d.label)}${d.orderVersion?' · V'+d.orderVersion:''}</strong><small>${esc(d.name)}</small></div><button class="sales-button" data-open-doc="${d.id}">Open File</button></div>`).join('')}${(r.gridReview?.files||[]).filter(f=>!r.documents.some(d=>d.gridSourceFileId===f.id)).map(f=>`<div class="or-attachment-row"><div><strong>${f.group==='grid'?'Grid Approval':f.group==='payment'?'Payment Proof':'Net Meter File'}${f.sample?' · Example':''}</strong><small>${esc(f.name)}</small></div><button class="sales-button" data-open-grid="${f.id}">Open File</button></div>`).join('')}${!r.documents.length&&!r.gridReview?.files?.length?'<p>No files attached yet.</p>':''}</div></section><div id="or-viewer"></div></section><aside class="or-checklist"><header><h3>${esc(groups[ui.group]?.label||'Cross-check Checklist')}</h3><p>Compare the recorded details with the open source. Changes and checks save automatically.</p></header><div class="or-review-actions"><button class="sales-button" id="or-start" ${current?'disabled':''}>${round?'Start New Review':'Start Review'}</button><button class="sales-button" id="or-finalise" ${!round||round?.finalizedAt?'disabled':''}>Finalise Assessment</button></div>${!current?'<p class="or-review-hint">Start a current review to check these source details.</p>':''}<div class="or-items">${items.filter(i=>reviewSection(i)===groups[ui.group].label).sort((a,b)=>REVIEW_SECTIONS.indexOf(reviewSection(a))-REVIEW_SECTIONS.indexOf(reviewSection(b))).map((item,index,visible)=>{const section=reviewSection(item),heading=index===0||reviewSection(visible[index-1])!==section?`<h4 class="or-section-heading">${esc(section)}</h4>`:'';
    const answer=current?(round?.answers[item.id]||round?.drafts?.[item.id]):null,first=current?round?.firstFindings[item.id]:null,pendingRevision=(r.reviewCorrections||[]).some(c=>c.itemId===item.id&&c.status!=='Resolved');
    return `${heading}<details class="or-item ${answer?.state==='Checked'?'checked':answer?.state==='Needs Fix'?'issue':''}" ${ui.selectedItem===item.id?'open':''}><summary><span class="or-item-marker">${answer?.state==='Checked'?'✓':answer?.state==='Needs Fix'?'!':'○'}</span><span><strong>${esc(item.label)}</strong><small>${esc(pendingRevision?'Revision Open':answer?.state||'Not checked')}</small></span></summary><p class="or-value">${esc(value(item.value))}</p><p class="or-source-hint">Compare with: ${esc(item.sources.join(' / '))}${item.id.startsWith('file-')?' · Confirm correct job, readable pages, format and current version.':item.id==='signed-status'?' · Verify the actual signature and signer, not the filename.':''}</p>${item.instructions?`<p class="or-source-hint">${esc(item.instructions)}</p>`:''}<form data-item="${esc(item.id)}"><div class="or-result-options" role="group" aria-label="${esc(item.label)} result"><label class="or-checkbox"><input type="checkbox" name="checked" ${!pendingRevision&&['Checked','Not Applicable'].includes(answer?.state)?'checked':''} ${pendingRevision||!current||round?.finalizedAt?'disabled':''}>Matched</label><label class="or-checkbox"><input type="checkbox" name="revision" ${pendingRevision?'checked disabled':!current?'disabled':''}>Revision</label></div><p class="or-check-message" role="status"></p></form>${first?`<p class="or-first">First finding: ${esc(first.state)}${first.cause?' · '+esc(first.cause):''}. ${first.state==='Needs Fix'?'A later correction does not erase this finding.':''}</p><small>${esc(answer.by)} · ${formatCrmDate(answer.at)}</small>`:''}</details>`;
  }).join('')}</div><details class="or-completion"><summary>Completion Details</summary><div class="or-operational-slot" id="or-operational"></div></details><div class="or-score-note"><strong>Coaching Score</strong><p>Checked items earn equal credit. Rep-submission issues lose credit. Later changes, review corrections and Not Applicable are excluded. Unclear causes must be resolved before scoring. The score uses the version saved when this review starts. Earlier submissions are not scored retrospectively.</p>${score.unclassified?`<p>${score.unclassified} issue cause(s) remain unclear.</p>`:''}</div><section class="or-stage-controls">${groups[ui.group].checks.map(key=>{const state=checkState(r,key);return '<div><button class="sales-button primary" data-stage="'+key+'" '+(state.green||state.errors.length?'disabled':'')+'>'+(state.green?'Approved':groups[ui.group].checks.length>1?'Approve '+({stc:'STC',inventory:'Inventory',pricing:'Pricing',extras:'Extras'}[key]):'Approve Section')+'</button><p data-stage-hint="'+key+'">'+esc(state.green?'':state.errors[0]||'')+'</p></div>';}).join('')}</section><details class="or-tools"><summary>Document Tools</summary><details class="or-upload"><summary>Attach Supporting Document</summary><form id="or-upload"><label>Document Type<select name="label">${['Signed Contract','Grid + Meter File','Identification','Electricity Bill','Meter Pic','Site Legend','PV Design','Battery Location','Build Plan','Interval Data','Single Line Diagram (SLD)','Voltage Rise Calculation (VRC)','Strata Approval','Landlord Approval','Other'].map(v=>`<option>${v}</option>`).join('')}</select></label><label>File<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.txt" required></label><button class="sales-button">Attach File</button><small>PDF, PNG, JPG or TXT · Up to 8 MB · Real file required.</small></form></details><details class="or-contract-date"><summary>Record Signed Contract Date from Source</summary><p>This records missing source evidence, not Sales Date or crossover Submission Date.</p><form id="or-contract-date"><label>Signed Contract<select name="documentId">${r.documents.filter(d=>d.label==='Signed Contract').map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label><label>Signed Contract Date<input type="date" name="date" required></label><button class="sales-button">Record Verified Date</button></form></details></details><details class="or-audit"><summary>Revisions & Review History</summary><section class="or-revisions"><h3>Order Revisions</h3><p>Signed originals remain unchanged. Draft proposals can be shared for review; applying one requires a replacement signed contract and verified acceptance.</p>${r.changes.filter(c=>c.target==='review').map(change=>revisionCard(r,change)).join('')||'<p>No review revisions yet.</p>'}</section><section class="or-history"><h3>Review & Score History</h3>${r.documentReview?.rounds.map(v=>`<article><strong>Order V${v.version} · ${v.finalizedAt?(v.score==null?'Not rateable':v.score+'/100'):'In progress'}</strong><span>${esc(v.rep)} · ${esc(v.by)} · ${formatCrmDate(v.at)}</span><small>${v.finalizedAt?'Finalised '+formatCrmDate(v.finalizedAt):'Baseline not finalised'}</small></article>`).join('')||'<p>No assessment recorded.</p>'}${r.revisionShares?.map(s=>`<article><strong>${esc(s.audience)} · ${esc(s.status)}</strong><p>${esc(s.text)}</p><small>${esc(s.by)} · ${formatCrmDate(s.at)}</small></article>`).join('')||''}</section></details></aside></div><section id="or-corrections" class="rc-workspace"></section>`;
  const legacyProposals=r.changes.filter(c=>['product','price'].includes(c.target)&&c.status==='Pending');
  if(legacyProposals.length)panel.querySelector('.or-revisions').insertAdjacentHTML('beforeend',legacyProposals.map(c=>`<article class="or-revision"><strong>${esc(c.field)} · Legacy proposal</strong><p>${esc(value(c.old))} → ${esc(value(c.value))}</p><p>${esc(c.reason)}</p><p>Withdraw this proposal and create a new revision from the checklist if the change is still needed.</p><form data-withdraw="${esc(c.id)}"><label>Withdrawal Reason<input name="reason" required maxlength="2000"></label><button class="sales-button">Withdraw Proposal</button></form></article>`).join(''));
  function redraw(updated,message=''){if(location.hash!==route)return;ui.notice=message;mountOrderReview(panel,updated,operational,confirmSubmission);if(message.startsWith('Revision action raised'))panel.querySelector('#or-corrections').scrollIntoView({block:'start',behavior:'smooth'});}
  function highlightAttachment(){
    panel.querySelectorAll('[data-open-doc],[data-open-grid],[data-example-contract]').forEach(button=>{
      const id=button.hasAttribute('data-example-contract')?'example-contract':button.dataset.openGrid?'grid:'+button.dataset.openGrid:button.dataset.openDoc;
      const selected=id===ui.documentId;button.closest('.or-attachment-row').classList.toggle('is-open',selected);button.setAttribute('aria-pressed',String(selected));button.textContent=selected?'Viewing':'Open File';
    });
  }
  let saves=Promise.resolve();
  function drawBridge(){
    const host=panel.querySelector('.bridge-job-checks'),summary=bridgeSummary(r);
    const [key,title]=bridgeColumns.find(([k])=>route.endsWith('/check-'+k))||bridgeColumns[0];
    const state=summary.states[bridgeColumns.findIndex(([k])=>k===key)];
    const sources={
      order:[['Open approved project','order-board']],
      grid:[['Open Grid Management','grid-board'],['Review grid approval','grid','grid']],
      inventory:[['Review stock and packing slip','inventory','inventory']],
      extras:[['Review extra notes','pricing','extras']],pricing:[['Review pricing','pricing','pricing']],
      products:[['Review products','products','products']],design:[['Review PV design approval','grid','pv-design']],
      battery:[['Review battery location','grid','battery-location'],['Review battery match','products','battery-match']],
      site:[['Review inspection findings','site','inspection-done']]
    }[key]||[];
    const actions=sources.map(([label,group],i)=>group.endsWith('-board')
      ? `<a class="sales-button" href="#${group.split('-')[0]}-management/job/${encodeURIComponent(r.id)}?fromBridge=${encodeURIComponent(route.split('/').at(-1))}">${label}</a>`
      : `<button class="sales-button" data-source="${i}">${label}</button>`).join('');
    const call=r.crossover?.repCall;
    host.innerHTML=`<header><h3>Cross Bridge checks</h3><strong>${summary.status} · ${summary.percent===null?'Historical':summary.percent+'%'}</strong></header>
      <nav aria-label="Project checks">${bridgeColumns.map(([k,label],i)=>`<a href="#job-crossover-check/${encodeURIComponent(r.id)}/check-${k}" ${key===k?'aria-current="page"':''}><span>${i+1}. ${label}</span><small>${summary.states[i]}</small></a>`).join('')}</nav>
      <section><h3>${title}</h3><p>${state}</p>${actions}
      ${key==='call'?`${call?`<p>Last recorded call · ${esc(call.by)} · ${formatCrmDate(call.at)}</p><p>${esc(call.note)}</p>`:''}
      ${summary.percent===90&&state==='Pending'&&!summary.sent?'<form><label>Rep call outcome<textarea required name="note"></textarea></label><button class="sales-button primary">Confirm final rep call</button></form>':state==='Pending'||state==='Awaiting STC'?'<p>Complete the other nine checks and clear STC to record the call.</p>':''}`:''}</section>`;
    host.querySelectorAll('nav a').forEach(link=>link.onclick=async e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();await saves;if(location.hash===route)location.hash=link.hash;
    });
    host.querySelectorAll('[data-source]').forEach(button=>button.onclick=async()=>{
      await saves;if(location.hash!==route)return;
      const [,group,target]=sources[Number(button.dataset.source)];
      ui.group=group;ui.selectedItem=target;ui.operation=target;
      mountOrderReview(panel,r,operational,confirmSubmission);
      const row=panel.querySelector('[data-item="'+target+'"]')?.closest('details')||panel.querySelector('[data-stage="'+target+'"]');
      (row||panel.querySelector('.or-checklist')).scrollIntoView({block:'center'});
    });
    const form=host.querySelector('form');
    if(form)form.onsubmit=e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;act({action:'crossover-rep-call',confirmed:true,note:form.elements.note.value},'Final rep call saved.').finally(()=>button.disabled=false);};
  }
  drawBridge();
  const findingPanel=document.createElement('section');
  findingPanel.className='bridge-findings';
  panel.querySelector('.bridge-job-checks').after(findingPanel);
  const currentCheck=route.split('/').at(-1).replace(/^check-/,'');
  mountFindings(findingPanel,r,currentCheck,act);
  function refreshSavedState(){
    const current=activeReview(r)?.signature===reviewSignature(r);
    panel.querySelector('#or-start').disabled=current;
    panel.querySelector('#or-finalise').disabled=!current||!!activeReview(r)?.finalizedAt;
    if(!current)panel.querySelectorAll('[data-item] input,[data-item] select,[data-item] textarea').forEach(el=>el.disabled=true);
    drawBridge();
    panel.querySelectorAll('[data-section]').forEach(button=>{const state=sectionState(r,button.dataset.section);button.classList.toggle('complete',state.green);button.querySelector('small').textContent=state.green?'Approved':'Pending';button.title=state.green?'Approved':state.errors.join(' ')||'Awaiting approval';});
    panel.querySelectorAll('[data-stage]').forEach(button=>{const state=checkState(r,button.dataset.stage);button.disabled=state.green||!!state.errors.length;button.textContent=state.green?'Approved':groups[ui.group].checks.length>1?'Approve '+({stc:'STC',inventory:'Inventory',pricing:'Pricing',extras:'Extras'}[button.dataset.stage]):'Approve Section';panel.querySelector('[data-stage-hint="'+button.dataset.stage+'"]').textContent=state.green?'':state.errors[0]||'';});
    const score=reviewScore(activeReview(r));panel.querySelector('.or-score small').textContent=`${score.covered}/${score.total} assessed · Equal weighting`;
    if(!r.documentReview?.rounds.some(v=>v.finalizedAt))panel.querySelector('.or-score strong').textContent=score.score==null?'—':score.score+'/100';
    const pack=panel.querySelector('#cx-pack'),print=panel.querySelector('#cx-print');
    if(pack)pack.disabled=!!checkState(r,'inventory').errors.length;
    if(print)print.disabled=!r.crossover?.packingSlip||r.crossover.packingSlip.stamp!==stampFor(r,'inventory');
  }
  function act(body,message,quiet=false){
    const save=async()=>{if(location.hash!==route)return;const status=panel.querySelector('.or-notice');status.textContent='Saving…';try{r=await api(r,body);if(location.hash!==route)return;if(quiet){refreshSavedState();panel.querySelector('#or-error').textContent='';status.textContent='Saved';const item=panel.querySelector('[data-item="'+CSS.escape(body.itemId)+'"]')?.closest('.or-item'),answer=activeReview(r)?.answers[body.itemId]||{state:'Draft'};if(item){item.classList.toggle('checked',answer.state==='Checked');item.classList.toggle('issue',answer.state==='Needs Fix');item.querySelector('summary small').textContent=answer.state;item.querySelector('.or-item-marker').textContent=answer.state==='Checked'?'✓':answer.state==='Needs Fix'?'!':'○';}}else redraw(r,message);}catch(e){if(location.hash===route){status.textContent='Not saved';panel.querySelector('#or-error').textContent=e.message;if(body.itemId){const form=panel.querySelector('[data-item="'+CSS.escape(body.itemId)+'"]');if(form){form.querySelector('[name="checked"]').checked=['Checked','Not Applicable'].includes(activeReview(r)?.answers[body.itemId]?.state);form.querySelector('.or-check-message').textContent=e.message;}}}}};
    saves=saves.then(save);return saves;
  }
  async function viewer(){ui.documentPage=0;highlightAttachment();const d=r.documents.find(v=>v.id===ui.documentId),host=panel.querySelector('#or-viewer');if(ui.documentId==='example-contract'){host.innerHTML=exampleContract(r);return;}if(ui.documentId.startsWith('grid:')){panel.querySelector('[data-open-grid="'+CSS.escape(ui.documentId.slice(5))+'"]').click();return;}if(!d){host.innerHTML='<div class="or-empty"><h3>Attach the Source Document</h3><p>No source is assumed to be verified. Attach a signed contract or supporting file to begin the comparison.</p></div>';return;}const url=`/api/clients/${r.id}/documents/${d.id}`;host.innerHTML=`<div class="or-document-title"><strong>${esc(d.name)}</strong><a href="${url}" target="_blank" rel="noopener">Open File ↗</a></div>${d.type==='application/pdf'?'<div class="or-pdf-controls"><button class="sales-button" id="or-pdf-prev">Previous Page</button><span id="or-pdf-page">Loading PDF…</span><button class="sales-button" id="or-pdf-next">Next Page</button></div><div class="or-pdf-page"></div>':d.type.startsWith('image/')?`<img src="${url}" alt="${esc(d.label)} source document">`:`<iframe title="${esc(d.label)} source document" src="${url}" sandbox></iframe>`}<small>Sample attachments may contain placeholder text. Missing details must be flagged; nothing is checked automatically.</small>`;
    if(d.type==='application/pdf'){
      try{const response=await fetch(url+'?preview=info'),info=await response.json();if(!response.ok)throw Error(info.error);if(ui.documentId!==d.id||!host.isConnected)return;let page=1;
        const paint=()=>{ui.documentPage=page;host.querySelector('#or-pdf-page').textContent=`Page ${page} of ${info.pages}`;host.querySelector('.or-pdf-page').innerHTML=`<img src="${url}?preview=page&page=${page}" alt="PDF source page ${page}">`;host.querySelector('#or-pdf-prev').disabled=page===1;host.querySelector('#or-pdf-next').disabled=page===info.pages;};
        host.querySelector('#or-pdf-prev').onclick=()=>{page--;paint();};host.querySelector('#or-pdf-next').onclick=()=>{page++;paint();};paint();
      }catch(error){if(host.isConnected&&ui.documentId===d.id){host.querySelector('.or-pdf-page').textContent='Preview unavailable: '+error.message+'. Use Open File to view the source.';host.querySelector('#or-pdf-page').textContent='Preview unavailable';}}
    }
  }
  panel.querySelector('[data-example-contract]').onclick=()=>{ui.documentId='example-contract';viewer();};
  panel.querySelectorAll('[data-open-doc]').forEach(button=>button.onclick=async()=>{ui.documentId=button.dataset.openDoc;await viewer();panel.querySelector('#or-viewer').scrollIntoView({block:'start',behavior:'smooth'});});
  panel.querySelectorAll('[data-open-grid]').forEach(button=>button.onclick=async()=>{
    const file=r.gridReview.files.find(f=>f.id===button.dataset.openGrid),host=panel.querySelector('#or-viewer');
    if(file.sample){ui.documentId='grid:'+file.id;highlightAttachment();host.innerHTML=`<div class="or-document-title"><strong>${esc(file.name)}</strong><span>Example only</span></div><article class="or-grid-example"><h3>Grid Approval — Fictional Example</h3><p>This is a sample layout, not approval evidence. Attach the actual provider approval before checking it.</p>${['Client Name','Sale ID','Grid Provider','NMI','Grid Status','Approval Number','Approval Date'].map(k=>`<p><strong>${esc(k)}</strong><span>${esc(value(r.gridReview.fields[k]))}</span></p>`).join('')}</article>`;host.scrollIntoView({block:'start',behavior:'smooth'});return;}
    button.disabled=true;
    try{const existing=r.documents.find(d=>d.gridSourceFileId===file.id);if(existing){ui.documentId=existing.id;viewer();return;}
      const blob=await readGridAttachmentBlob(file.id);if(!blob)throw Error('Grid file contents are unavailable in this browser. Attach the original file to review it.');
      const bytes=new Uint8Array(await blob.arrayBuffer());if(bytes.length>8*1024*1024)throw Error('Attach a source file up to 8 MB.');let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
      const response=await fetch(`/api/clients/${r.id}/documents`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:r.revision,label:file.group==='grid'?'Grid + Meter File':'Other',name:file.name,gridFileId:file.id,content:btoa(binary)})}),result=await response.json();if(!response.ok)throw Error(result.error);
      ui.documentId=result.record.documents.at(-1).id;redraw(result.record,'Grid attachment opened in the shared review. Start a current assessment if the evidence changed.');
    }catch(error){panel.querySelector('#or-error').textContent=error.message;}finally{if(button.isConnected)button.disabled=false;}
  });
  viewer();
  panel.querySelectorAll('[data-section]').forEach(button=>button.onclick=async()=>{await saves;ui.group=button.dataset.section;mountOrderReview(panel,r,operational,confirmSubmission);});
  panel.querySelector('#or-start').onclick=()=>act({action:'review-start'},'Starting version saved. Compare every item against its source.');
  panel.querySelector('#or-finalise').onclick=()=>act({action:'review-finalise'},'Assessment finalised. Baseline score and findings are preserved.');
  panel.querySelectorAll('[data-item]').forEach(form=>{
    if(!current||round?.finalizedAt)form.querySelectorAll('input,select,textarea').forEach(input=>{if(input.name!=='revision'||!current)input.disabled=true;});
    form.onchange=async e=>{
      const item=items.find(i=>i.id===form.dataset.item);ui.selectedItem=item.id;
      if(e.target.name==='revision'){
        if(!e.target.checked)return;
        await saves;
        const checkbox=e.target,matched=form.querySelector('[name="checked"]'),wasMatched=['Checked','Not Applicable'].includes(activeReview(r)?.answers[item.id]?.state);
        correctionDialog(panel,r,item,act,()=>{checkbox.checked=false;matched.checked=wasMatched;});return;
      }
      if(e.target.name==='checked'){
        form.querySelector('.or-check-message').textContent='';
        if(!current||round?.finalizedAt)return;
        try{
          if(e.target.checked)await act(directMatchRequest(r,item,ui.documentId,ui.documentPage||0),'Matched saved.',true);
          else await act({action:'review-draft',itemId:item.id,note:'Match removed; current review required.'},'Match removed.',true);
        }catch(error){e.target.checked=['Checked','Not Applicable'].includes(activeReview(r)?.answers[item.id]?.state);form.querySelector('.or-check-message').textContent=error.message;}
      }
    };
    form.onsubmit=e=>e.preventDefault();
  });

  panel.querySelectorAll('[data-stage]').forEach(b=>b.onclick=()=>act({action:'crossover-check',key:b.dataset.stage},'Section approval recorded.'));
  panel.querySelector('#or-contract-date').onsubmit=e=>{e.preventDefault();act({action:'review-contract-date',...Object.fromEntries(new FormData(e.currentTarget))},'Signed Contract Date recorded from the attached source. Start a current review.');};
  panel.querySelector('#or-upload').onsubmit=async e=>{e.preventDefault();try{const data=new FormData(e.currentTarget),file=data.get('file');if(!file?.size||file.size>8*1024*1024)throw Error('Choose a non-empty file up to 8 MB.');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);const response=await fetch(`/api/clients/${r.id}/documents`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:r.revision,label:data.get('label'),name:file.name,content:btoa(binary)})}),dataResult=await response.json();if(!response.ok)throw Error(dataResult.error);ui.documentId=dataResult.record.documents.at(-1).id;redraw(dataResult.record,'File attached. Start a current review if the evidence changed.');}catch(error){panel.querySelector('#or-error').textContent=error.message;}};
  mountCorrections(panel.querySelector('#or-corrections'),r,act,item=>revisionDialog(panel,r,item,act));
  panel.querySelectorAll('[data-revision]').forEach(b=>b.onclick=()=>revisionDialog(panel,r,items.find(i=>i.id===b.dataset.revision),act));
  panel.querySelectorAll('[data-apply]').forEach(form=>form.onsubmit=e=>{e.preventDefault();const data=new FormData(form);act({action:'review-apply-change',changeId:form.dataset.apply,documentId:data.get('documentId'),acceptanceReference:data.get('acceptanceReference'),signedDate:data.get('signedDate'),acceptanceConfirmed:data.has('acceptanceConfirmed')},'New controlled order version approved. Recheck the updated source.');});
  panel.querySelectorAll('[data-withdraw]').forEach(form=>form.onsubmit=e=>{e.preventDefault();act({action:'review-withdraw-change',changeId:form.dataset.withdraw,reason:new FormData(form).get('reason')},'Proposal withdrawn. Signed values remain unchanged.');});
  panel.querySelectorAll('[data-share]').forEach(form=>form.onsubmit=e=>{e.preventDefault();act({action:'review-share-change',changeId:form.dataset.share,includeClient:new FormData(form).has('includeClient')},'Sharing drafts prepared. External delivery is not connected.');});
  const operations=groups[ui.group].operations;
  panel.querySelector('.or-completion').hidden=!operations.length;
  if(operations.length){
    if(!operations.includes(ui.operation))ui.operation=operations[0];
    if(operations.length>1){const select=document.createElement('select');select.id='or-operation';select.setAttribute('aria-label','Completion Details Section');select.innerHTML=operations.map(key=>'<option value="'+key+'" '+(key===ui.operation?'selected':'')+'>'+({stc:'STC',inventory:'Inventory'}[key])+'</option>').join('');panel.querySelector('.or-completion').insertBefore(select,panel.querySelector('#or-operational'));select.onchange=async()=>{await saves;ui.operation=select.value;mountOrderReview(panel,r,operational,confirmSubmission);};}
    const host=panel.querySelector('#or-operational');
    operational(host,r,ui.operation,'',updated=>redraw(updated,'Saved'));
    host.querySelectorAll('.mg-record-top,.mg-record-summary,.cx-tabs,.cx-release,.cx-status-editor,.cx-verification,.mg-message').forEach(el=>el.remove());
    const pack=host.querySelector('#cx-pack');if(pack){const fresh=pack.cloneNode(true);pack.replaceWith(fresh);fresh.onclick=()=>act({action:'crossover-pack'},'Packing slip saved.');}
    host.querySelectorAll('[data-evidence]').forEach(form=>{
      const button=form.querySelector('button[type="submit"],button');if(button)button.hidden=true;
      form.onsubmit=e=>e.preventDefault();
      form.onchange=()=>{
        const key=form.dataset.evidence,data=new FormData(form),evidence=Object.fromEntries(data);
        for(const name of ['completedAt','dueAt'])if(name in evidence)evidence[name]=evidence[name]?fromSydney(evidence[name]):'';
        if(key==='inventory')evidence.lines=(r.contracts.at(-1)?.products||[]).map((_,i)=>({quantity:Number(data.get('quantity-'+i)),packed:Number(data.get('packed-'+i)),matched:data.has('matched-'+i)}));
        if(key==='extras')evidence.items=(r.contracts.at(-1)?.extras||[]).map((_,i)=>({organised:data.has('organised-'+i),owner:data.get('owner-'+i),reference:data.get('reference-'+i),completedAt:data.get('completedAt-'+i)?fromSydney(data.get('completedAt-'+i)):'',dueAt:data.get('dueAt-'+i)?fromSydney(data.get('dueAt-'+i)):''}));
        act({action:'crossover-save',key,evidence},'Saved',true);
      };
    });
  }

}
function recorded(r){const c=r.contracts.at(-1);return `<div class="or-summary">${Object.entries(r.fields).filter(([k])=>['Preferred Name','Legal Name','Location','System Type','Site Type','Phase Type','Roof Type','NMI','Site Instructions / Rep Advice'].includes(k)).map(([k,v])=>`<p><strong>${esc(k)}</strong><span>${esc(value(v))}</span></p>`).join('')}${c?.products.map(p=>`<p><strong>${esc(p.group)}</strong><span>${esc(value(p.fields))}</span></p>`).join('')||''}${Object.entries(c?.price||{}).map(([k,v])=>`<p><strong>${esc(k)}</strong><span>${esc(value(v))}</span></p>`).join('')}</div>`;}
function revisionDialog(panel,r,item,act){const t=item.target,c=r.contracts.at(-1),fields=t.scope==='product'?Object.keys(c.products[t.index].fields):t.scope==='extra'?Object.keys(c.extras[t.index]):[];const dialog=document.createElement('dialog');dialog.className='grid-dialog';dialog.innerHTML=`<form><h2>Create Revision</h2><p>${esc(item.label)} · Signed values remain preserved.</p>${fields.length?`<label>Source Field<select name="field">${fields.map(f=>`<option>${esc(f)}</option>`).join('')}</select></label>`:''}<label>Proposed Value<input name="value" required maxlength="4000"></label><label>Reason<textarea name="reason" required maxlength="2000"></textarea></label><div class="or-row-actions"><button class="sales-button" type="button" id="or-cancel">Cancel</button><button class="sales-button primary">Save Revision Proposal</button></div></form>`;dialog.querySelector('#or-cancel').onclick=()=>dialog.remove();dialog.querySelector('form').onsubmit=e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));dialog.remove();act({action:'review-request-change',itemId:item.id,...data},'Revision proposal saved. Finalise the baseline assessment before applying the correction.');};panel.append(dialog);dialog.showModal();}
function revisionCard(r,c){return `<article class="or-revision"><strong>${esc(c.field)} · ${esc(c.status)} · From V${c.baseVersion}</strong><p>${esc(value(c.old))} → ${esc(value(c.value))}</p><p>${esc(c.reason)}</p><small>${esc(c.requestedBy)} · ${formatCrmDate(c.requestedAt)}</small><form data-share="${c.id}"><label class="or-checkbox"><input type="checkbox" name="includeClient">Include client in the sharing draft</label><button class="sales-button" ${c.status==='Rejected'?'disabled':''}>Prepare Rep / Client Sharing</button></form>${c.status==='Pending'?`<form data-apply="${c.id}"><label>Replacement Signed Contract<select name="documentId"><option value="">Attach/select the new signed file</option>${r.documents.filter(d=>d.label==='Signed Contract').map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label><label>Signed Contract Date<input name="signedDate" type="date" required></label><label>Acceptance Reference<input name="acceptanceReference" required></label><label class="or-checkbox"><input type="checkbox" name="acceptanceConfirmed" required>Client acceptance of all pending corrections for this version has been verified</label><p>Approval applies all pending corrections for V${c.baseVersion} together, using this replacement signed contract.</p><button class="sales-button">Approve Accepted Revision</button></form><form data-withdraw="${c.id}"><label>Withdrawal Reason<input name="reason" required maxlength="2000"></label><button class="sales-button">Withdraw Proposal</button></form>`:`<small>${esc(c.decidedBy)} · ${formatCrmDate(c.decidedAt)}</small>`}</article>`;}

function exampleContract(r){
  const c=r.contracts.at(-1),f=r.fields;
  const row=(label,v)=>`<div><strong>${esc(label)}</strong><span>${esc(value(v))}</span></div>`;
  return `<div class="or-document-title"><strong>Contract — Fictional Example</strong><span>Preview only</span></div><div class="or-contract-viewport"><article class="or-contract-example"><div class="or-example-banner">FICTIONAL EXAMPLE · NOT A SIGNED CONTRACT · NOT APPROVAL EVIDENCE</div><header><span class="eyebrow">YELLO ENERGY GROUP</span><h2>Solar & Battery Agreement</h2><p>Example order schedule · ${esc(f['Sale ID'])} · V${c?.version||'—'}</p></header><h3>Client Details</h3><section>${['Preferred Name','Legal Name','Location','Email 1','Contact 1'].map(k=>row(k,f[k])).join('')}</section><h3>Site Details</h3><section>${['Site Type','System Type','Phase Type','Roof Type','Height','NMI'].map(k=>row(k,f[k])).join('')}</section><h3>Products</h3>${(c?.products||[]).map(p=>`<h4>${esc(p.group)}</h4><section>${Object.entries(p.fields).map(([k,v])=>row(k,v)).join('')}</section>`).join('')}<h3>Pricing</h3><section>${Object.entries(c?.price||{}).map(([k,v])=>row(k,typeof v==='number'?new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(v):v)).join('')}</section><h3>Extras & Site Instructions</h3><section>${(c?.extras||[]).map(e=>row(e.name,`${e.quantity} × $${e.amount}`)).join('')||row('Extras','None shown in this example')}${row('Site Instructions / Rep Advice',f['Site Instructions / Rep Advice'])}</section><footer><strong>Signature: EXAMPLE ONLY — UNSIGNED</strong><p>Attach the genuine signed contract and supporting files to approve a review. This preview does not verify signatures, dates or any sale details.</p></footer></article></div>`;
}
