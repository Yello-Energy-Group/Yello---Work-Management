const paths = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="11" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="18" width="7" height="3" rx="1"/>',
  reports: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 17v-4M12 17v-6M16 17v-3"/>',
  activity: '<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="19" r="2" fill="currentColor"/>',
  sales: '<path d="M3.5 4.5h7.9a2 2 0 0 1 1.4.6l7.1 7.1a2 2 0 0 1 0 2.8l-5.4 5.4a2 2 0 0 1-2.8 0l-7.6-7.6a2 2 0 0 1-.6-1.4z"/><circle cx="8" cy="9" r="1.25"/>',
  approvals: '<path d="M12 3 20 6v5c0 4.4-3 7.6-8 10-5-2.4-8-5.6-8-10V6l8-3Z"/><path d="m8.5 12 2.3 2.3 4.7-4.7"/>',
  grid: '<path d="m12 3-5 7h3l-3 11M12 3l5 7h-3l3 11M5 14h14M8 7h8"/>',
  document: '<path d="M14 3H5v18h14V8l-5-5Z"/><path d="M14 3v5h5M8 12h8M8 16h6"/>',
  inventory: '<path d="m12 3 9 5v9l-9 5-9-5V8l9-5Z"/><path d="m3 8 9 5 9-5M12 13v9M7 5.8l9 5"/>',
  offload: '<path d="M4 4h10v16H4zM8 8h3M8 12h3M8 16h3M15 12h7m-3-3 3 3-3 3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 11h18m-13 4 3 3 5-5"/>',
  completion: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 3h6v4H9zM8 14l3 3 5-6"/>',
  payment: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M7 15h4M16 15h1"/>',
  close: '<path d="M4 8h16v13H4zM3 3h18v5H3zM9 13l2 2 4-4"/>'
};
export function icon(name, className = '') { return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`; }

const groups=[
  ['CENTRAL VIEW',[
    ['dashboards','Dashboards','dashboard',[
      ['dashboards/admin','Admin Dashboard'],['dashboards/projects','Projects Dashboard'],
      ['dashboards/finance','Finance Dashboard'],['dashboards/company-view','Company View Dashboard']]],
    ['reports','Reports','reports',[
      ['reports/projects','Projects Report'],['reports/admin','Admin Report'],['reports/finance','Finance Report'],['reports/company-reports','Company Report']]],
    ['activity-logs','Activity Logs','activity',[
      ['activity-logs/all','All Logs'],['activity-logs/communication','2-Way Logs']]]
  ]],
  ['START MODE',[
    ['sales-management','Sales Management','sales',[
      ['sales-management','Current Sales Orders','sales'],['completed-sales','Completed Sales Orders','completion']]],
    ['job-management','Job Management','activity',[
      ['job-management','Job Register','activity'],['job-management/approvals','Approvals','approvals']]]
  ]],
  ['JOB WORKFLOW',[
    ['admin-management','Admin Management','approvals',[
      ['grid-management','Grid Management','grid'],['job-crossover-check','Job Crossover Check','offload']]],
    ['project-management','Project Management','inventory',[
      ['install-management','Install Management','calendar',[
        ['install-management/job-scheduling','Job Scheduling'],['install-management/job-booking','Job Booking'],['install-management/installation','Installation']]],
      ['rectification-workmode','Rectification WorkMode','completion']]],
    ['finance-management','Finance Management','payment',[
      ['inventory-management','Inventory Management','inventory'],['payment-management','Payment Management','payment']]]
  ]]
];

export function renderSidebar(navigation,{active, tab, destination}) {
  const contains=(item,id)=>item[0]===id||Boolean(item[3]?.some(child=>contains(child,id)));
  const row=(item,parentIcon)=>{
    const [id,title,iconName=parentIcon,children]=item;
    const href=id==='job-management/approvals'?null:destination(id,Boolean(children));
    const content=icon(iconName)+'<span>'+title+'</span>';
    const expanded=Boolean(children && contains(item,active));
    const workflowGroup=['admin-management','project-management','finance-management'].includes(id);
    const current=(!children || workflowGroup) && (id===active || id===active+'/'+tab);
    const cls='nav-item'+(current?' active':'');
    const currentAttr=current?' aria-current="page"':'';
    if(!children)return href
      ? '<a class="'+cls+'" href="'+href+'"'+currentAttr+'>'+content+'</a>'
      : '<span class="nav-item" role="link" aria-disabled="true">'+content+'</span>';
    const menuId='sidebar-'+id;
    const control=' aria-expanded="'+expanded+'" aria-controls="'+menuId+'" data-sidebar-menu';
    const controlHref=href||'#'+id;
    return '<a class="'+cls+'" href="'+controlHref+'"'+control+(href?'':' data-expand-only')+'>'+content+'</a>'+
      '<div id="'+menuId+'" class="job-sidebar-children"'+(expanded?'':' hidden')+'>'+
      children.map(child=>row(child,iconName)).join('')+'</div>';
  };
  navigation.innerHTML=groups.map(([title,items])=>'<span class="nav-group-label">'+title+'</span>'+
    items.map(item=>row(item)).join('')).join('');
}

export function toggleSidebar(event) {
  const link=event.target.closest('[data-sidebar-menu]');
  if(!link||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return false;
  const list=document.getElementById(link.getAttribute('aria-controls'));
  if(!link.hasAttribute('data-expand-only')&&link.dataset.opened!=='true'&&list.hidden&&location.hash!==link.hash)return false;
  event.preventDefault();
  list.hidden=!list.hidden;
  link.dataset.opened='true';
  link.setAttribute('aria-expanded',String(!list.hidden));
  return true;
}
