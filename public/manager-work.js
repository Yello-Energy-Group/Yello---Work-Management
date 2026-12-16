import {sold,work,soldDate,currentStatus} from './admin-model.js';
import {bridgeApproval,bridgeColumns,bridgeSummary,bridgeFindings,sourceBoard} from './crossover-policy.js';
import {dailyRows} from './project-daily.js';
import {releasedJob,makePlan,sydneyToday,dayPlus,rosterColumns,rosterFor,rosterOpen} from './project-plan.js';
import {registerRow} from './payments.js';

export const departments={systems:'Systems',admin:'Admin',projects:'Projects',finance:'Accounts'};
const names={order:'Order',grid:'Grid',stc:'STC',meter:'Meter',inventory:'Inventory'};
const checkName=key=>bridgeColumns.find(([k])=>k===key)?.[1]||key;
const dateOnly=v=>!v||!Number.isFinite(Date.parse(v))?'':String(v).length===10?v:new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
export function weekCoverage(visits,exceptions,today){
  return Array.from({length:7},(_,i)=>{
    const date=dayPlus(today,i);
    const day=visits.filter(v=>v.date===date);
    return {date,resources:rosterColumns.map(person=>{
      const matches=day.filter(v=>v.people.some(p=>rosterFor(p)===person));
      const open=rosterOpen(person,date,exceptions);
      if(!matches.length)return open?'Available':'Off';
      if(!open)return 'Check roster';
      return matches.every(v=>v.job.saved?.some(a=>a.date===date&&a.work===v.work))?'Booked':'Planned';
    })};
  });
}
export function managerWork(records,payments,rosterExceptions={},today=sydneyToday()){
  const rows=[],released=[],clients=new Map(records.map(r=>[r.id,r]));
  function task(r,dept,area,status,next,url,options={}){
    const date=dateOnly(options.date);
    rows.push({r,dept,area,status,next,url,owner:'',risk:false,notification:false,done:false,...options,date,today:date===today});
  }
  for(const r of records){
    if(!sold(r))continue;
    const w=work(r),id=encodeURIComponent(r.id),c=r.crossover||{},at=soldDate(r);
    const board=k=>'#'+k+'-management/job/'+id;
    const review=k=>'#job-crossover-check/'+id+'/check-'+k;
    const admin=(k,next,date,options={})=>task(r,'admin',names[k],currentStatus(r,k),next,board(k)+(k==='stc'?'?focus=check-stc':''),{date,...options});
    if(!bridgeApproval(r)){
      admin('order',w.review?'Complete project review':'Review the sold project',at,{owner:w.review?.actor,notification:true});
      continue;
    }
    admin('order','Project approved',w.approval.at,{owner:w.approval.actor,done:true});
    if(!w.welcome)admin('order',w.grid?.gridApplied||c.release?'Check missing welcome record':'Send welcome email and SMS',w.approval.at,{risk:!!(w.grid?.gridApplied||c.release)});
    if(!w.gridNotice&&(w.welcome||w.grid?.gridApplied))admin('grid',w.grid?.gridApproved?'Notify client of approval':w.grid?.gridApplied?'Follow up grid approval':'Submit grid application',w.grid?.gridApproved||w.grid?.gridApplied||w.welcome.at);
    else if(w.gridNotice)admin('grid','Client notified',w.gridNotice.at,{owner:w.gridNotice.actor,done:true});
    if(w.grid?.gridApplied&&(w.gridNotice||w.stc?.createdAt)){
      if(!w.stc?.lockedElectrician)admin('stc',w.stc?.reference?'Confirm electrician lock':'Prepare BridgeSelect record',w.gridNotice?.at||w.stc.createdAt);
      else admin('stc','Electrician locked',w.stc.lockedAt||w.stc.createdAt,{owner:w.stc.lockedBy,done:true});
      if(w.stc?.reference&&!w.stc.notified)admin('stc','Record client notification',w.stc.createdAt);
    }
    if(r.adminPaymentDate||r.paymentHandoff?.paymentDate){
      const closed=w.finished?.meter;
      admin('meter',closed?'Meter work approved':!r.projectCompletion?.installDate?'Await installation date':w.meter?.meterApplied?'Confirm meter outcome':'Review meter requirements',
        closed||r.adminPaymentDate||r.paymentHandoff.paymentDate,{done:!!closed,owner:w.meter?.adminCompletion?.actor});
    }
    const summary=bridgeSummary(r);
    if(c.accounts&&summary.states[2]!=='New')task(r,'finance','Price & Extras','Completed','Price and extras confirmed',board('order')+'?focus=check-pricing',{done:true,date:c.accounts.at,owner:c.accounts.by});
    if(summary.sent){
      released.push(r);
      task(r,'systems','Cross Bridge','Submitted','Released to Projects',review('submit'),{date:c.submission.at,done:true,owner:c.submission.by});
    }else{
      const pending=['Resubmitted','Pending'].flatMap(state=>bridgeColumns.filter((_,i)=>summary.states[i]===state));
      if(pending.length){
        const [key,label]=pending[0];
        task(r,'systems','Cross Bridge',summary.states.includes('Resubmitted')?'Resubmitted':'Pending',label+(pending.length>1?' + '+(pending.length-1)+' more':''),review(key),
          {date:r.fields['Last Activity']||w.approval.at,notification:true,detail:pending.map(v=>v[1]).join(' · ')});
      }else if(summary.percent===100){
        task(r,'systems','Cross Bridge','Ready','Submit to Projects',review('submit'),{notification:true,date:c.repCall.at});
      }
      if(summary.states[2]==='New'&&!r.changes.some(v=>v.status==='Pending')){
        task(r,'finance','Price & Extras','Pending','Confirm signed price and extras',board('order')+'?focus=check-pricing',{date:w.approval.at,notification:true});
      }
      if(['New','In Progress'].includes(summary.states[5])){
        task(r,'finance','Inventory',c.inventory?.status||'New','Check stock and quantities',board('inventory'),{date:w.approval.at,owner:c.inventory?.owner});
      }
    }
    for(const f of bridgeFindings(r)){
      if(f.status!=='Pending')continue;
      const dept=({Accounts:'finance',Inventory:'finance',Projects:'projects',Sales:'systems'})[f.team]||'admin';
      task(r,dept,'Correction','Correction Required',checkName(f.key)+' · '+f.team,
        f.revision||dept==='systems'?review(f.key):board(sourceBoard(f.key))+'?focus=check-'+f.key,
        {notification:true,risk:true,date:f.at,owner:f.employee,detail:f.note});
    }
    for(const t of c.training||[])if(!t.ack)task(r,'systems','Training','Awaiting acknowledgement',t.category,'#training/'+encodeURIComponent(t.id),{owner:t.employee,date:t.at,notification:true});
  }
  const visits=makePlan(released.filter(r=>!r.projectCompletion).map(releasedJob),today,rosterExceptions);
  for(const job of dailyRows(released,visits,today)){
    const {r,step,status,next,tags,date,crew}=job;
    const dest=step==='front-jobs-pick'?'job-scheduling':step;
    task(r,'projects','Installation',status,next,'#install-management/'+dest+'/client/'+encodeURIComponent(r.id),
      {date,owner:crew,risk:tags.includes('risk'),notification:tags.some(t=>['pick','calls','risk','crew','handover'].includes(t))});
  }
  for(const r of released)if(r.installHandover?.completionAt&&r.installHandover.completionAt===r.projectCompletion?.at)
    task(r,'projects','Installation','Completed','Installation handed over','#install-management/handover-install/client/'+encodeURIComponent(r.id),{date:r.installHandover.at,owner:r.installHandover.by,done:true});
  for(const p of payments){
    const r=clients.get(p.id);
    if(!r||!bridgeApproval(r))continue;
    const {status,balance,sent,registerTab,registerDate}=registerRow(p);
    if(registerTab==='new-clients')continue;
    const done=registerTab==='completed-clients';
    const due=p.invoice?.amounts?.dueDate||p.details?.dueDate;
    const overdue=!!(sent&&p.balance>0&&due&&due<today);
    const follow=p.followUps?.at(-1)?.nextDate;
    const risk=!done&&!!(p.stuck||overdue||p.missing?.length||['Escalate','Debt Collection'].includes(status));
    const next=done?'Payment confirmed':p.missing?.length?'Check missing invoice data':!sent?'Prepare invoice':balance>0?'Follow up payment':'Confirm payment received';
    task(r,'finance','Payments',overdue?'Overdue':p.missing?.length?'Missing Data':status,next,'#payment-management/'+registerTab+'/'+encodeURIComponent(p.id),
      {date:done?p.paidDate||registerDate:follow||due||registerDate,risk,done,notification:risk||!done&&!!(p.complete||p.completedDate||follow&&follow<=today),amount:balance,owner:p.sent?.by,detail:p.flags?.join(' · ')});
  }
  return {rows,week:weekCoverage(visits,rosterExceptions,today)};
}
