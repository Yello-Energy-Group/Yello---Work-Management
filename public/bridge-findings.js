import {bridgeColumns,bridgeFindings,bridgeApproval,findingTeams,submitted} from './crossover-policy.js';
import {esc} from './admin-board.js';
import {formatCrmDate} from './crm-standards.js';

function noteForm(step,label){
  return `<form data-step="${step}">
    <label>${step==='respond'?'Correction and evidence reference':'Review note'}
      <input name="note" required maxlength="1500">
    </label>
    <button class="sales-button primary" name="step" value="${step}">${label}</button>
    ${step==='verify'?'<button class="sales-button" name="step" value="return">Return for correction</button>':''}
  </form>`;
}

function findingRow(f,canVerify,active){
  const title=bridgeColumns.find(([key])=>key===f.key)[1];
  const waiting=f.status==='Awaiting verification';
  let controls='';
  if(active&&f.status!=='Verified'){
    if(f.revision)controls='<button type="button" class="sales-button" data-revision>Review correction thread</button>';
    else if(!waiting)controls=noteForm('respond','Record correction');
    if(waiting&&canVerify)controls+=noteForm(f.revision?'verify-revision':'verify','Verify and close');
  }
  return `<details data-finding="${esc(f.id)}">
    <summary><strong>${title}</strong><span>${esc(f.team)+(f.employee?" · "+esc(f.employee):"")}</span>
      <b data-state="${f.status}">${f.status}</b></summary>
    <div><p>${esc(f.note)}</p>
      <small>Order V${esc(f.version)} · ${esc(f.by)} · ${formatCrmDate(f.at)}</small>
      ${f.revision?`<p>${esc(f.sourceStatus)} · ${esc(f.resolution||'')}</p>`:''}
      <ol>${(f.history||[]).filter(h=>h.action!=='Raised').map(h=>
        `<li>${formatCrmDate(h.at)} · ${esc(h.by)} · ${esc(h.action)} ${esc(h.note||'')}</li>`).join('')}</ol>
      ${controls}
    </div></details>`;
}

export function mountFindings(host,r,key,act){
  const findings=bridgeFindings(r);
  const count=findings.filter(f=>f.status!=='Verified').length;
  const active=bridgeApproval(r)&&!submitted(r);
  const create=active&&r.canVerifyFindings;
  const checks=bridgeColumns.filter(([id])=>id!=='call');
  const approval=bridgeApproval(r);
  host.innerHTML=`<h3>Findings · ${count} open</h3>
    ${approval?`<p>Order approved · ${esc(approval.by||approval.actor||'Admin')} · ${formatCrmDate(approval.at)}
      <a href="#order-management/job/${encodeURIComponent(r.id)}?fromBridge=${encodeURIComponent(location.hash.split('/').at(-1))}">Review original order</a></p>`:''}
    ${create?`<details><summary>Raise finding</summary><form data-step="raise">
      <label>Project check<select name="key" required>${checks.map(([id,title])=>
        `<option value="${id}" ${id===key?'selected':''}>${title}</option>`).join('')}</select></label>
      <label>Assign to<select name="team" required><option value="">Department</option>
        ${findingTeams.map(t=>`<option>${t}</option>`).join('')}</select></label>
      <label>Action<select name="kind"><option>Correction Required</option><option>Correction + Training Required</option><option>Training Only</option></select></label>
      <label>Employee (account name)<input name="employee" required maxlength="120"></label>
      <label>Error category<input name="category" required maxlength="120"></label>
      <label>Finding or instructions<input name="note" required maxlength="1500"></label>
      <label hidden>Correct procedure<textarea name="procedure" maxlength="1500"></textarea></label>
      <label hidden>Training notes<textarea name="training" maxlength="1500"></textarea></label>
      <button class="sales-button primary">Save finding</button></form></details>`:''}
    <div class="bf-list">${findings.sort((a,b)=>Number(a.status==='Verified')-Number(b.status==='Verified'))
      .map(f=>findingRow(f,r.canVerifyFindings,active)).join('')}</div>`;
  for(const button of host.querySelectorAll('[data-revision]')){
    button.onclick=()=>{
      const id=button.closest('[data-finding]').dataset.finding;
      const corrections=document.getElementById('or-corrections');
      const tools=corrections.closest('details.or-tools');if(tools)tools.open=true;
      const thread=corrections.querySelector(`[data-rc-thread="${CSS.escape(id)}"]`);
      if(thread)thread.open=true;
      (thread||corrections).scrollIntoView({block:'center'});
    };
  }
  const kind=host.querySelector('[name=kind]');
  if(kind)kind.onchange=()=>host.querySelectorAll('textarea').forEach(el=>{
    el.required=kind.value!=='Correction Required';
    el.parentElement.hidden=!el.required;
  });
  host.onsubmit=async e=>{
    e.preventDefault();
    const form=e.target;
    if(!form.elements.note.value.trim())return form.elements.note.focus();
    const step=e.submitter?.value||form.dataset.step;
    const id=form.closest('[data-finding]')?.dataset.finding;
    const values=Object.fromEntries(new FormData(form));
    const buttons=form.querySelectorAll('button');
    buttons.forEach(b=>b.disabled=true);
    try{
      await act({...values,action:'crossover-finding',id,step:step==='verify-revision'?'verify':step},'Finding saved. Project readiness updated.');
    }finally{buttons.forEach(b=>b.disabled=false);}
  };
}
