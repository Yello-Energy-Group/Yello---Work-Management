import {managerWork} from '../public/manager-work.js';
import {sydneyToday} from '../public/project-plan.js';

export function dashboardScope(identity,env=process.env){
  if(identity.role==='finance')return 'finance';
  if(identity.role!=='management')return null;
  const member=key=>!!identity.actor&&env[key]?.split(',').some(id=>id.trim()===identity.actor);
  if(identity.companyPreview||member('WORK_CRM_COMPANY_USER_IDS')||identity.actor&&identity.actor===env.WORK_CRM_OWNER_USER_ID)return 'company';
  if(identity.systemsReview)return 'systems';
  const roles=[
    ['admin',member('WORK_CRM_ADMIN_USER_IDS')],
    ['projects',member('WORK_CRM_PROJECTS_USER_IDS')],
    ['finance',identity.accountsCheck||member('WORK_CRM_ACCOUNTS_REVIEW_USER_IDS')]
  ].filter(([,allowed])=>allowed);
  return roles.length===1?roles[0][0]:null;
}

// Project only the fields required for links, contact shortcuts and totals.
export function dashboardData(scope,records,payments,exceptions){
  if(!['company','systems','admin','finance','projects'].includes(scope))throw Error('No dashboard assignment.');
  const {rows,week}=managerWork(records,payments,exceptions);
  const visible=rows.filter(t=>scope==='company'||scope==='systems'||t.dept===scope).map(({r,...item})=>{
    const fields=Object.fromEntries(['Preferred Name','Client Name','Sale ID','Contact 1','Email 1','Location'].map(k=>[k,r.fields[k]]));
    return {...item,r:{id:r.id,fields}};
  });
  const result={scope,rows:visible,week:['projects','systems','company'].includes(scope)?week:[]};
  if(scope==='company')result.performance=managerPerformance(records);
  return result;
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

// Count recorded decisions once per job and check, including older records without history arrays.
export function managerPerformance(records,today=sydneyToday()){
  const month=today.slice(0,7),dates=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'});
  const current=e=>!!e?.by&&Number.isFinite(Date.parse(e.at))&&dates.format(new Date(e.at)).startsWith(month);
  let checks=0,corrections=0,releases=0,reviewed=0;
  for(const r of records){
    const c=r.crossover;
    if(!c)continue;
    const keys=new Set((c.checkHistory||[]).filter(current).map(e=>e.key));
    for(const [key,e] of Object.entries(c.systemsChecks||{}))if(current(e))keys.add(key);
    if(keys.size)reviewed++;
    checks+=keys.size;
    corrections+=(c.findings||[]).filter(f=>f.history?.some(h=>h.action==='Verified'&&current(h))).length;
    corrections+=(r.reviewCorrections||[]).filter(f=>current(f.bridgeVerification)).length;
    if([...(c.submissions||[]),c.submission].some(s=>s?.workflow==='cross-bridge'&&!s.invalidatedAt&&current(s)))releases++;
  }
  return {month,checks,corrections,releases,reviewed};
}

const logSources={
  admin:['Order Management','Grid Management','STC Management','Meter Management','Grid & Meter'],
  projects:['Job Scheduling','Job Booking','Project Completion','Install Management','Project Management','Team Allocation','Installation Handover'],
  finance:['Payment Management','Inventory Management','Accounts']
};
export function dashboardActivity(scope,key,events){
  const permitted=scope==='company'?['company','systems',...Object.keys(logSources)]:
    scope==='systems'?['systems',...Object.keys(logSources)]:Object.keys(logSources).includes(scope)?[scope]:[];
  if(!permitted.includes(key))return null;
  return events.filter(e=>!logSources[key]||logSources[key].includes(e.source))
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
    .map(({at,person,source,action,client,type})=>({at,person,source,action,client,type}));
}
