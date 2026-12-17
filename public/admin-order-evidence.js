import {showSourceDocument} from './source-document.js';
import {adminOrderChecks,currentSignedFile,orderCheckEvidence,savedOrderCheck} from './admin-order-checklist.js';
import {supplied} from './sale-submission-policy.js';
import {formatCrmDate} from './crm-standards.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const aud=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});

function facts(entries,pricing){
  const visible=entries.filter(([,value])=>supplied(value));
  return visible.length?'<dl class="order-review-facts">'+visible.map(([label,value])=>{
    const display=Array.isArray(value)?value.join(' · '):label.endsWith(' Date')?formatCrmDate(value):
      pricing&&typeof value==='number'&&label!=='Quantity'?aud.format(value):value;
    return '<div><dt>'+esc(label)+'</dt><dd>'+esc(display)+'</dd></div>';
  }).join('')+'</dl>':'<p>No details supplied.</p>';
}

export function mountAdminOrderEvidence(host,record,view,{review,save}){
  const documents=record.documents??[],current=currentSignedFile(record);
  const ordered=current?[current,...documents.filter(file=>file.id!==current.id)]:documents;
  if(!documents.some(file=>file.id===view.id)){view.id=current?.id||ordered[0]?.id;view.page=1;}
  const version=record.contracts.at(-1).version;
  const checks=review?adminOrderChecks(record):[];
  const state=record.adminWork?.version===version?record.adminWork:{};
  let selected=checks.find(item=>item.id===view.item)||checks[0];
  const completed=checks.filter(item=>savedOrderCheck(record,item)).length;
  const details=host.querySelector('.order-review-details');
  const checklist=host.querySelector('.order-checklist'),files=host.querySelector('.order-evidence-files'),viewer=host.querySelector('.order-evidence-viewer');
  if(review){
    const progress=state.approval&&!completed?'Previously approved':completed+' of '+checks.length+' confirmed';
    checklist.innerHTML='<div class="order-checklist-heading"><h4>Order checklist</h4><span>'+progress+' · Order V'+version+'</span></div>'+
      '<div class="order-checklist-items" role="group" aria-label="Order checklist">'+checks.map(item=>
        '<button type="button" data-order-item="'+item.id+'" aria-pressed="'+(item===selected)+'"><strong>'+esc(item.label)+'</strong><small>'+ (savedOrderCheck(record,item)?'Confirmed':'To check')+'</small></button>').join('')+'</div>';
  }
  files.innerHTML='<h4>Attached documents</h4>'+(ordered.length?'<div class="order-file-row" role="group" aria-label="Attached order documents">'+ordered.map(file=>
    '<button type="button" data-source-file="'+esc(file.id)+'" aria-pressed="'+(file.id===view.id)+'"><strong>'+esc(file.label)+(file===current?' · Current V'+version:file.orderVersion?' · V'+esc(file.orderVersion):'')+'</strong><small>'+esc(file.name)+'</small></button>').join('')+'</div>':'<p>No documents are attached to this order.</p>')+
    (!current?'<small>No signed contract is linked to Order V'+version+'.</small>':'');

  function drawCheck(){
    if(!selected)return;
    const saved=savedOrderCheck(record,selected);
    const canConfirm=!!orderCheckEvidence(record,selected,view.id);
    const pricing=selected.id==='price';
    const explanation=!state.review?'Start project review to confirm checks.':!canConfirm?selected.id==='contract'?'Open the current signed contract to confirm this check.':'Open the evidence for this check.':'';
    const actions=state.approval?'':saved?'<button type="button" data-undo-check>Undo confirmation</button>':
      '<button type="button" data-confirm-check '+(!state.review||!canConfirm?'disabled':'')+'>Confirm check</button>';
    const item=details.querySelector('.order-selected-check');
    item.innerHTML='<h4>'+esc(selected.label)+'</h4>'+facts(selected.values,pricing)+
      (selected.sections??[]).map(section=>'<h5>'+esc(section.label)+'</h5>'+facts(section.values,pricing)).join('')+
      (saved?'<p>Confirmed by '+esc(saved.actor)+' · '+esc(formatCrmDate(saved.at))+'</p>':!state.approval&&explanation?'<p>'+esc(explanation)+'</p>':'')+actions;
    item.querySelector('[data-confirm-check]')?.addEventListener('click',()=>save(selected.id,true,item.querySelector('[data-confirm-check]')));
    item.querySelector('[data-undo-check]')?.addEventListener('click',()=>save(selected.id,false,item.querySelector('[data-undo-check]')));
  }

  function open(){
    const file=documents.find(document=>document.id===view.id);
    if(file)showSourceDocument(viewer,file,'/api/clients/'+encodeURIComponent(record.id)+'/documents/'+encodeURIComponent(file.id),{
      page:view.page,onPage:page=>{view.page=page;},
      hint:record.workflowSample?'Sample order · preview evidence only.':file.label==='Signed Contract'&&file!==current?'This file is not linked as the current signed contract.':''
    });
    else viewer.innerHTML='<p class="order-evidence-empty">Open an attached document to view it here.</p>';
    drawCheck();
  }

  const choices=checklist.querySelectorAll('[data-order-item]');
  for(const button of choices)button.onclick=()=>{
    selected=checks.find(item=>item.id===button.dataset.orderItem);view.item=selected.id;
    for(const choice of choices)choice.setAttribute('aria-pressed',String(choice===button));
    drawCheck();
  };
  const buttons=files.querySelectorAll('[data-source-file]');
  for(const button of buttons)button.onclick=()=>{
    if(view.id===button.dataset.sourceFile)return;
    view.id=button.dataset.sourceFile;view.page=1;
    for(const choice of buttons)choice.setAttribute('aria-pressed',String(choice===button));
    open();
  };
  open();
}
