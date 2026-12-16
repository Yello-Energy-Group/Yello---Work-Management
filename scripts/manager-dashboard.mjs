import {managerWork} from '../public/manager-work.js';
import {sydneyToday} from '../public/project-plan.js';

export function dashboardScope(identity,env=process.env){
  if(identity.role==='finance')return 'finance';
  if(identity.role!=='management')return null;
  if(identity.systemsReview)return 'systems';
  const member=key=>!!identity.actor&&env[key]?.split(',').some(id=>id.trim()===identity.actor);
  if(member('WORK_CRM_COMPANY_USER_IDS'))return 'systems';
  const roles=[
    ['admin',member('WORK_CRM_ADMIN_USER_IDS')],
    ['projects',member('WORK_CRM_PROJECTS_USER_IDS')],
    ['finance',identity.accountsCheck||member('WORK_CRM_ACCOUNTS_REVIEW_USER_IDS')]
  ].filter(([,allowed])=>allowed);
  return roles.length===1?roles[0][0]:null;
}

// Project only the fields required for links, contact shortcuts and totals.
export function dashboardData(scope,records,payments,exceptions){
  if(!['systems','admin','finance','projects'].includes(scope))throw Error('No dashboard assignment.');
  const {rows,week}=managerWork(records,payments,exceptions);
  const visible=rows.filter(t=>scope==='systems'||t.dept===scope).map(({r,...item})=>{
    const fields=Object.fromEntries(['Preferred Name','Client Name','Sale ID','Contact 1','Email 1','Location'].map(k=>[k,r.fields[k]]));
    return {...item,r:{id:r.id,fields}};
  });
  return {scope,rows:visible,week:['projects','systems'].includes(scope)?week:[]};
}

// Signed Finance QA is limited to the existing assigned, read-only payment view.
export function financeDashboard(records,today=sydneyToday()){
  return {scope:'finance',week:[],rows:records.map(p=>{
    const amount=p.invoice_cents-p.paid_cents,done=amount<=0,date=p.due_date||p.completed_date||p.booked_date||'';
    const risk=!done&&!!p.due_date&&date<today;
    return {r:{id:p.sale_id,fields:{'Client Name':p.client_name,'Sale ID':p.sale_id}},dept:'finance',area:'Payments',
      date,today:date===today,owner:'',risk,done,amount,notification:risk||!done&&date===today,
      status:done?'Paid':risk?'Overdue':'Invoice on file',next:done?'Payment recorded':'Review invoice',
      url:'#payment-management/'+(done?'completed-clients':'client-ready')+'/'+encodeURIComponent(p.sale_id)};
  })};
}
