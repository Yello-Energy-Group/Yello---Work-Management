import {bridgeColumns,bridgeSummary,bridgeFindings,bridgeCheck,bridgeApproval,sourceBoard,checkEvidence,submitted} from './crossover-policy.js';
import {formatCrmDate} from './crm-standards.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const title=k=>bridgeColumns.find(([id])=>id===k)?.[1];
const link=(r,k)=>'#'+sourceBoard(k)+'-management/job/'+encodeURIComponent(r.id)+'?fromBridge=check-'+k;
function evidence(value){
  if(value==null||value==='')return '—';
  if(typeof value!=='object')return esc(value);
  if(Array.isArray(value))return value.map(evidence).join('<hr>')||'None recorded';
  return Object.entries(value).map(([k,v])=>'<div><b>'+esc(k)+'</b> '+evidence(v)+'</div>').join('');
}
export function drawSystems(host,r,act,submit){
  const summary=bridgeSummary(r),can=r.canVerifyFindings&&!summary.sent;
  const steps=[...bridgeColumns,['submit','Submit to Projects']];
  const key=steps.find(([k])=>location.hash.endsWith('/check-'+k))?.[0]||'order';
  const states=[...summary.states,summary.sent?'Submitted':summary.percent===100?'Ready':'Locked'];
  const state=states[steps.findIndex(([id])=>id===key)];
  const open=bridgeFindings(r).filter(f=>f.key===key&&f.status!=='Verified');
  const call=r.crossover?.repCall;
  let body='';
  if(key==='submit'){
    body=summary.sent?'Released to Projects.':summary.percent!==100?'Complete all eight reviews and Final Rep Voice first.':
      can?'<button class="sales-button primary" data-submit>Submit to Projects</button>':'Awaiting Systems approval.';
  }else if(key==='call'){
    body=(call?'<p>'+esc(call.by)+' · '+formatCrmDate(call.at)+' · '+esc(call.note)+'</p>':'')+
      (state==='New'?'Verify the first eight checks before calling the rep.':state==='Pending'&&can?
      '<form><label>Rep call outcome<textarea name="note" required maxlength="500"></textarea></label><button class="sales-button primary">Confirm final rep call</button></form>':'');
  }else{
    const last=r.crossover?.systemsChecks?.[key];
    const board=sourceBoard(key);
    const label=board==='order'?'Order':board==='grid'?'Grid':board==='inventory'?'Inventory':'STC';
    if(key==='stc'&&!r.adminWork?.grid?.gridApplied){
      body='STC Management opens when the grid application is recorded.';
    }else body='<a class="sales-button" href="'+link(r,key)+'">Open '+label+' Management</a>'+
      (key==='pricing'&&state==='New'?'<p>Waiting for Accounts to confirm the signed price and extras in Order Management.</p>':'')+
      '<div class="sys-evidence">'+(evidence(checkEvidence(r,key))||'No details recorded')+'</div>'+
      (last?'<p>Last verified by '+esc(last.by)+' · '+formatCrmDate(last.at)+'</p>':'')+
      (open.length?'<p>Resolve the findings below before verification.</p>':can&&['Pending','Resubmitted'].includes(state)?
      '<button class="sales-button primary" data-verify>Verify '+title(key)+'</button>':state==='New'?'<p>Waiting for the department to complete this work.</p>':'');
  }
  host.innerHTML='<header><h3>Cross Bridge checks</h3><strong>'+summary.status+' · '+(summary.percent===null?'Historical':summary.percent+'%')+'</strong></header>'+
    '<nav aria-label="Project checks">'+steps.map(([k,label],i)=>'<a href="#job-crossover-check/'+encodeURIComponent(r.id)+'/check-'+k+'" '+(key===k?'aria-current="page"':'')+'><span>'+(i+1)+'. '+label+'</span><small data-state="'+states[i]+'">'+states[i]+'</small></a>').join('')+'</nav>'+
    '<section><h3>'+steps.find(([id])=>id===key)[1]+'</h3><p>'+state+'</p>'+body+'</section>';
  host.querySelector('[data-verify]')?.addEventListener('click',()=>act({action:'crossover-verify',key},'Systems verification saved.'));
  host.querySelector('[data-submit]')?.addEventListener('click',submit);
  host.querySelector('form')?.addEventListener('submit',e=>{
    e.preventDefault();act({action:'crossover-rep-call',confirmed:true,note:e.target.elements.note.value},'Final rep call saved.');
  });
}

// Work and corrections use the same record as the Systems register.
export function sourcePanel(panel,r,board,save){
  if(!bridgeApproval(r)||submitted(r)||board==='meter')return;
  const host=document.createElement('section');
  host.className='bridge-findings';
  const params=new URLSearchParams(location.hash.split('?')[1]);
  const chosen=(params.get('focus')||params.get('fromBridge'))?.replace(/^check-/,'');
  const checks=bridgeColumns.filter(([k])=>k!=='call'&&sourceBoard(k)===board);
  const issues=bridgeFindings(r).filter(f=>sourceBoard(f.key)===board&&f.status!=='Verified');
  host.innerHTML='<h3>Systems review</h3>'+checks.map(([k,name])=>
    '<details '+(chosen===k?'open':'')+'><summary>'+name+' · '+bridgeCheck(r,k)+'</summary><div class="sys-evidence">'+evidence(checkEvidence(r,k))+'</div>'+
    (r.canVerifyFindings&&['Pending','Resubmitted'].includes(bridgeCheck(r,k))&&!issues.some(f=>f.key===k)?
      '<button class="sales-button" data-verify="'+k+'">Verify '+name+' for Systems</button>':'')+
    (k==='pricing'&&r.canConfirmAccounts&&bridgeCheck(r,k)==='New'?'<button class="sales-button" data-accounts>Confirm price and extras for Accounts</button>':'')+'</details>').join('')+
    issues.map(f=>'<p>'+esc(f.team)+' · '+esc(f.note)+'</p>'+(f.revision?'<a href="#job-crossover-check/'+encodeURIComponent(r.id)+'/check-'+f.key+'">Open correction thread</a>':
      f.status==='Pending'?'<form data-id="'+esc(f.id)+'"><label>Correction and evidence<input name="note" required maxlength="1500"></label><button class="sales-button">Resubmit to Systems</button></form>':'Awaiting verification')).join('')+'<p role="alert"></p>';
  const target=panel.querySelector('.order-review-details')||panel.querySelector('.adm-detail article,#cx-tab')||panel;
  if(chosen||issues.length)target.prepend(host);else (target.querySelector(':scope > section')||null)?.before(host);
  if(!target.contains(host))target.append(host);
  async function send(body){
    try{await save({...body,revision:r.revision});}catch(error){host.querySelector('[role=alert]').textContent=error.message;}
  }
  for(const button of host.querySelectorAll('[data-verify]'))button.onclick=()=>send({action:'crossover-verify',key:button.dataset.verify});
  host.querySelector('[data-accounts]')?.addEventListener('click',()=>send({action:'crossover-accounts'}));
  host.onsubmit=e=>{e.preventDefault();send({action:'crossover-finding',step:'respond',id:e.target.dataset.id,note:e.target.elements.note.value});};
}
