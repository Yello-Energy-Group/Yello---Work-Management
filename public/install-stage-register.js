import {renderTeamPlanner} from './project-team-planner.js';
import {dailyRows,renderDaily} from './project-daily.js';
import {installSteps,installStep,focusedInstallId} from './install-steps.js';
import {formatCrmDate} from './crm-standards.js';
import {makePlan,releasedJob,sydneyToday} from './project-plan.js';
import {bindRegisterScroll} from './admin-board.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function mountInstallStep(panel,step){
  const root=document.createElement('section');
  root.className='adm project-schedule';panel.replaceChildren(root);root.textContent='Loading jobs…';
  try{
    const res=await fetch('/api/job-management'),data=await res.json();
    if(!res.ok)throw Error(data.error||'Could not load jobs.');
    if(!root.isConnected)return;
    const pick=step==='front-jobs-pick',team=step==='allocate-team';
    const plans=makePlan(data.records.filter(r=>!r.projectCompletion).map(releasedJob),sydneyToday(),data.rosterExceptions);
    const focused=focusedInstallId();
    const records=data.records.filter(r=>(!focused||r.id===focused)&&(installStep(r)===step||(step==='handover-install'&&installStep(r)==='handed-over')));
    const title=installSteps.find(([id])=>id===step)[1];
    const rows=records.map(r=>{
      const done=installStep(r)==='handed-over',f=r.fields;
      const date=pick?plans.find(v=>v.job.id===r.id)?.date:team?r.installBooking.date:r.projectCompletion.installDate;
      const control=pick?'<button>Pick for scheduling</button>':team?'<label>Final crew <input name="crew" required maxlength="200" value="'+esc(r.jobSchedule?.crew)+'"></label> <button>Confirm team</button>':done?esc(r.installHandover.by):'<label>Handover notes <input required maxlength="1000" name="note"></label> <button>Confirm handover</button>';
      return '<tr><td><a href="#job-management/'+encodeURIComponent(r.id)+'">'+esc(f['Client Name']||f['Preferred Name'])+'</a></td><td>'+esc(done?'Handed over':pick?'Ready to pick':team?'Client booked':'Install complete')+'</td><td>'+esc(formatCrmDate(date))+'</td><td>'+esc(f['Sale ID'])+'</td><td><form data-job="'+esc(r.id)+'" data-revision="'+r.revision+'">'+control+'<span role="status"></span></form></td></tr>';
    }).join('');
    root.innerHTML='<h2>'+title+'</h2><p>'+records.length+' jobs</p><div class="adm-top"><div></div></div><div class="adm-scroll ps-register"><table><thead><tr><th>Client Name</th><th>Status</th><th>'+(pick?'Allocated Date':team?'Booked Date':'Install Date')+'</th><th>Sale ID</th><th>'+title+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
    if(pick){
      const proposals=plans.flatMap(v=>{
        const job=data.records.find(r=>r.id===v.job.id);
        const original=job.projectPick?.submissionId===job.crossover.submission.id&&job.projectPick.proposal;
        if(!original)return [v];
        return plans.find(x=>x.job.id===job.id)===v?original.map(entry=>({...entry,job:v.job})):[];
      });
      const planner=()=>renderTeamPlanner(panel,root,data.records,proposals,()=>{
        renderDaily(panel,root,dailyRows(data.records,plans,sydneyToday()),planner);
      },false,data.rosterExceptions,null,data.dayReasons);
      planner();
    }
    else {bindRegisterScroll(root);panel._adminResize=root._adminResize;}
    root.onsubmit=async e=>{
      if(!e.target.matches('form[data-job]'))return;
      e.preventDefault();const form=e.target,b=form.querySelector('button');b.disabled=true;
      try{
        const response=await fetch('/api/job-workspace/'+encodeURIComponent(form.dataset.job),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),revision:Number(form.dataset.revision),action:step})});
        const result=await response.json();if(!response.ok)throw Error(result.error||'Could not save.');
        if(root.isConnected)await mountInstallStep(panel,step);
      }catch(error){form.querySelector('[role=status]').textContent=error.message;b.disabled=false;}
    };
  }catch(error){root.textContent=error.message;}
}
