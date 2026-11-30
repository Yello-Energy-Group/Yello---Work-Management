import {canOpen,showJobList,showPermissions,protectReadOnlyControls} from './work-permissions.js';
const permissionsPage={id:'permissions',title:'Permissions',icon:'approvals',description:'Manage staff access to Work Management.'};
let session;
const allowed=(id,tab)=>canOpen(session,id,tab) || (id==='project-management' && canOpen(session,'rectification-workmode'));
import {mountCrossover as mountJobCrossover,mountJobInbox} from './crossover.js';
import { mountGrid } from './grid.js';
import { mountManagement } from './management.js';
import {mountFullCompletion,mountPayments} from './payments.js';
import {activityLogViews,mountActivityLogs,mountJobWorkspace} from './job-workspace.js';

const completedSales={id:'completed-sales',title:'Completed Sales',icon:'completion',description:'Search historical installations and completed orders.'};
const salesOrdersNav={id:'sales-management',title:'Current Sales Orders',icon:'sales'};
const completedOrdersNav={id:'completed-sales',title:'Completed Sales Orders',icon:'completion'};
const jobWorkspace={id:'job-management',title:'Job Management',icon:'activity',description:'Follow work progress, team conversations, instructions and client communications.'};
const inventoryWorkspace={id:'inventory-management',title:'Inventory Management',icon:'inventory',description:'Find the inventory readiness check and packing slip for each order.'};
const rectificationWorkspace={id:'rectification-workmode',title:'Rectification WorkMode',icon:'completion',description:'Open the board for post-sale complaints and rectification work.'};
export const workflowGroups=[
  {id:'admin-management',title:'Admin Management',icon:'approvals',description:'Prepare and release jobs for Project Management.',children:['grid-management','job-crossover-check']},
  {id:'project-management',title:'Project Management',icon:'inventory',description:'Manage installations and rectification work.',children:['install-management','rectification-workmode']},
  {id:'finance-management',title:'Finance Management',icon:'payment',description:'Open the inventory and payment workspaces.',children:['inventory-management','payment-management']}
];

export const sections = [
  { id: 'sales-management', title: 'Sales Management', short: 'Sales', icon: 'sales', description: 'Your starting point for sales approved by the Sales Manager and AI.', label: 'APPROVED SALES', headline: 'Ready for the Next Step.', detail: 'Sales arrive here after approval. Your team can then move them through the work management journey.', area: 'Approved Sales', empty: 'No Approved Sales Yet', emptyDetail: 'Approved sales will appear here when the Sales CRM handover is connected.', noteTitle: 'Sales Already Approved', note: 'Sales checking and approval stay with the Sales Manager and AI. There is no second sales approval in this workspace.' },
  { id: 'grid-management', title: 'Grid Management', short: 'Grid', icon: 'grid', description: 'Keep grid applications and net meter applications in one place.', tabs: [
    { id: 'apply-grid-application', title: 'Apply Grid Application', label: 'GRID APPLICATION', headline: 'Prepare the Grid Connection.', detail: 'A dedicated workspace for the job’s grid application.', area: 'Grid Applications', empty: 'No Grid Applications Yet', emptyDetail: 'Application details will be added when the job data and required fields are agreed.', noteTitle: 'Application Workspace', note: 'The application fields, network requirements and submission process will be defined in the next stage.' },
    { id: 'apply-net-meter', title: 'Apply Net Meter', label: 'NET METER APPLICATION', headline: 'Organise the Net Meter.', detail: 'Keep the net meter application alongside the job’s grid information.', area: 'Net Meter Applications', empty: 'No Net Meter Applications Yet', emptyDetail: 'Job-linked net meter applications will appear here.', noteTitle: 'Net Meter Workspace', note: 'The required application details and process will be agreed before this section is connected.' }
  ] },
  { id: 'job-crossover-check', title: 'Job Crossover Check', short: 'Crossover', icon: 'offload', description: 'Confirm Grid, STC and Inventory readiness before releasing a job to Projects.', label: 'CHECK, APPROVE & RELEASE', headline: 'Three Checks. One Handover.', detail: 'Grid approval, Admin’s STC completion and Inventory readiness must all be checked and approved before allocation or installation booking.', area: 'Jobs Awaiting Crossover Check', empty: 'No Jobs Connected Yet', emptyDetail: 'Job-linked completion evidence and approvals will appear here when the source workflows are connected.', noteTitle: 'Release to Projects', note: 'Only an approved crossover releases a job for allocation. Projects then aligns the job with electricians, technicians and the roofing team before organising installation.' },
  { id: 'install-management', title: 'Install Management', short: 'Install', icon: 'calendar', description: 'Schedule the crew, confirm the client booking and record the finished installation.', tabs: [
    { id: 'job-scheduling', title: 'Job Scheduling' },
    { id: 'job-booking', title: 'Job Booking' },
    { id: 'installation', title: 'Installation' }
  ] },
  { id: 'payment-management', title: 'Payment Management', short: 'Payments', icon: 'payment', description: 'Track payments and follow up from the day an installation is booked.', tabs: [
    { id: 'stc-payment', title: 'STC Payment', label: 'STC PAYMENT', headline: 'Keep STC Payments in View.', detail: 'A dedicated place for the job’s STC payment information.', area: 'STC Payments', empty: 'No STC Payment Records', emptyDetail: 'Payment records will appear once the payment source and tracking requirements are agreed.', noteTitle: 'STC Payment Workspace', note: 'Payment fields, reconciliation and status rules are pending. No payments are processed by this shell.' },
    { id: 'ofp-payments', title: 'OFP Payments', label: 'OFP PAYMENTS', headline: 'Keep OFP Payments Together.', detail: 'A separate workspace for the job’s OFP payment information.', area: 'OFP Payments', empty: 'No OFP Payment Records', emptyDetail: 'OFP payment records will appear here once the required process is defined.', noteTitle: 'OFP Payment Workspace', note: 'The OFP fields, payment source and tracking requirements will be agreed before this section is connected.' }
  ] }
];

const workflowSections = [...sections, inventoryWorkspace, rectificationWorkspace];
const workflowSection = id => workflowSections.find(item => item.id === id);

export const centralSections = [
  { id: 'dashboards', title: 'Dashboards', icon: 'dashboard', description: 'Open the workspaces for each part of the business.', tabs: [
    { id: 'admin', title: 'Admin Dashboard', links: ['grid-management', 'job-crossover-check'] },
    { id: 'projects', title: 'Projects Dashboard', links: ['install-management', 'rectification-workmode'] },
    { id: 'finance', title: 'Finance Dashboard', links: ['inventory-management', 'payment-management'] },
    { id: 'company-view', title: 'Company View Dashboard', links: ['sales-management', 'job-management', 'admin-management', 'project-management', 'finance-management'] }
  ] },
  { id: 'reports', title: 'Reports', icon: 'reports', description: 'Find the registers that hold the records for each reporting area.', tabs: [
    { id: 'projects', title: 'Projects Report', links: ['install-management', 'rectification-workmode', 'job-management'] },
    { id: 'admin', title: 'Admin Report', links: ['grid-management', 'job-crossover-check', 'activity-logs'] },
    { id: 'finance', title: 'Finance Report', links: ['payment-management', 'inventory-management'] },
    { id: 'company-reports', title: 'Company Report', links: ['sales-management', 'completed-sales', 'job-management', 'payment-management'] }
  ] },
  { id: 'activity-logs', title: 'Activity Logs', icon: 'activity', description: 'Review system events and communication history.', tabs: activityLogViews }
];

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
function icon(name, className = '') { return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`; }
function routeFromHash() {
  let [sectionId, tabId] = location.hash.slice(1).split('/');
  if(sectionId==='close-job')sectionId='job-management';
  if (['stc-management','offload-job'].includes(sectionId)) { location.replace('#job-crossover-check'); sectionId='job-crossover-check'; }
  if (sectionId === 'project-completion') {
    sectionId = 'install-management';
    tabId = 'installation';
    location.replace('#install-management/installation');
  }
  const legacyInstall={'book-jobs-with-client':'job-booking','book-job-with-teams':'job-scheduling'};
  if(sectionId==='job-management'&&Object.hasOwn(legacyInstall,tabId)){sectionId='install-management';tabId=legacyInstall[tabId];}
  const section = [...centralSections,...workflowSections,...workflowGroups,completedSales,jobWorkspace,permissionsPage].find(item => item.id === sectionId) || (sectionId ? sections[0] : [...centralSections,...sections,permissionsPage].find(item=>allowed(item.id)) || sections[0]);
  const tab = section.tabs?.find(item => item.id === tabId) || (section.id==='payment-management' ? section.tabs[1] : section.tabs?.find(item=>allowed(section.id,item.id)));
  return { section, tab };
}
function render() {
  document.querySelector('main').classList.remove('sales-page','grid-page','management-page','crossover-page');
  document.querySelector('#module-panel')._gridCleanup?.();
  document.querySelector('#module-panel')._gridCleanup=null;
  document.querySelector('#module-panel')._gridAbort?.abort();
  document.querySelector('#module-panel')._salesCleanup?.();
  document.querySelector('#module-panel')._salesCleanup=null;
  const { section, tab } = routeFromHash();
  const index = sections.indexOf(section);
  const isCentral = index < 0;
  const number = isCentral ? '↗' : String(index + 1).padStart(2, '0');
  const content = tab || section;
  document.title = `${section.title} | Work Management`;
  const navItem = (item, number, active=item===section, expanded) => `<a href="#${item.id}" class="nav-item${active ? ' active' : ''}"${active ? ' aria-current="page"' : ''}${expanded===undefined?'':` aria-expanded="${expanded}" aria-controls="sidebar-${item.id}" data-sidebar-menu`}>${icon(item.icon)}<span>${item.title}</span>${number ? `<small>${number}</small>` : ''}</a>`;
  const submenu=(item,expanded,links)=>`<div id="sidebar-${item.id}" class="job-sidebar-children"${expanded?'':' hidden'}>${links}</div>`;
  const tabNav = item => {
    const expanded = item === section;
    if (!allowed(item.id)) return '';
    const links = item.tabs.filter(entry=>allowed(item.id,entry.id)).map(entry =>
      navItem({ id: `${item.id}/${entry.id}`, title: entry.title, icon: item.icon }, '', expanded && entry === tab)
    ).join('');
    return navItem(item, '', false, expanded) + submenu(item, expanded, links);
  };
  const approvalsItem = `<span class="nav-item" role="link" aria-disabled="true">${icon('approvals')}<span>Approvals</span></span>`;
  const groupNav=group=>{
    const childItems=group.children.filter(id=>allowed(id)).map(workflowSection);
    if (!allowed(group.id) && !childItems.length) return '';
    const expanded=group===section||childItems.includes(section);
    const children=childItems.map(item=>item.id==='install-management'?tabNav(item):navItem(item,'')).join('');
    return navItem(group,'',group===section,expanded)+submenu(group,expanded,children);
  };
  const salesExpanded=[sections[0],completedSales].includes(section);
  const salesNav=navItem(sections[0],'',false,salesExpanded)+submenu(sections[0],salesExpanded,
    navItem(salesOrdersNav,'',section===sections[0])+navItem(completedOrdersNav,'',section===completedSales));
  const jobExpanded=section===jobWorkspace;
  const jobNav=navItem(jobWorkspace,'',false,jobExpanded)+submenu(jobWorkspace,jobExpanded,
    navItem({...jobWorkspace,title:'Job Register'},'',jobExpanded)+approvalsItem);
  document.querySelector('#workspace-navigation').innerHTML = `
    <span class="nav-group-label">CENTRAL VIEW</span>
    ${centralSections.map(tabNav).join('')}
    <span class="nav-group-label">START MODE</span>
    ${allowed('sales-management') ? salesNav : ''}${allowed('job-management') ? jobNav : ''}
    <span class="nav-group-label">JOB WORKFLOW</span>
    ${workflowGroups.map(groupNav).join('')}
    ${allowed('permissions') ? navItem(permissionsPage,'') : ''}
  `;
  const panelNode=document.querySelector('#module-panel');
  panelNode._stopReadOnly?.();
  panelNode._crossoverCleanup?.();
  for (const key of ['managementMount','gridMount','crossoverMount']) delete panelNode.dataset[key];
  panelNode.replaceWith(panelNode.cloneNode(false));
  const rawTab=location.hash.slice(1).split('/')[1];
  const centralView=section.id==='reports'||section.id==='dashboards';
  if (!allowed(section.id,centralView ? rawTab || tab?.id : undefined)) {
    document.querySelector('#page-title').textContent='Page unavailable';
    document.querySelector('#breadcrumb-current').textContent='Work Management';
    document.querySelector('#page-description').textContent=session?.userId || session?.legacyReview ? 'You do not have access to this workspace.' : 'Choose a staff review identity on the local server.';
    document.querySelector('#page-eyebrow').textContent='';
    for (const selector of ['.journey','#module-tabs','#next-section']) document.querySelector(selector).hidden=true;
    return;
  }
  document.querySelector('#page-eyebrow').textContent = section===completedSales?'WORK MANAGEMENT':isCentral?'CENTRAL / WORK MANAGEMENT':`${number} / WORK MANAGEMENT`;
  document.querySelector('#page-title').textContent = section.title;
  document.querySelector('#page-description').textContent = section.description;
  document.querySelector('#breadcrumb-current').textContent = section.title;
  document.querySelector('#section-number').textContent = number;
  document.querySelector('#journey-position').textContent = `Stage ${index + 1} of ${sections.length}`;
  document.querySelector('.journey').hidden = isCentral || section.id==='payment-management';
  document.querySelector('#journey-steps').innerHTML = sections.filter(item=>allowed(item.id)).map(item => `<a href="#${item.id}" class="journey-step${item === section ? ' current' : ''}"${item === section ? ' aria-current="step"' : ''} aria-label="${sections.indexOf(item) + 1}. ${item.title}"><span>${String(sections.indexOf(item) + 1).padStart(2, '0')}</span><strong>${item.short}</strong></a>`).join('');
  const tabList = document.querySelector('#module-tabs');
  const showModuleTabs = Boolean(section.tabs) && section.id !== 'activity-logs';
  tabList.hidden = !showModuleTabs;
  tabList.innerHTML = showModuleTabs ? section.tabs.filter(item=>allowed(section.id,item.id)).map(item => `<button id="tab-${item.id}" class="module-tab" type="button" role="tab" aria-selected="${item === tab}" aria-controls="module-panel" tabindex="${item === tab ? '0' : '-1'}" data-route="${section.id}/${item.id}">${item.title}</button>`).join('') : '';
  const panel = document.querySelector('#module-panel');
  if (showModuleTabs) { panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', `tab-${tab.id}`); } else { panel.removeAttribute('role'); panel.removeAttribute('aria-labelledby'); }
  panel.innerHTML = content.headline?`<div class="module-banner"><div><span class="banner-label">${content.label}</span><h2>${content.headline}</h2><p>${content.detail}</p></div><div class="banner-icon">${icon(section.icon)}</div></div><div class="section-title"><h2>${content.area}</h2><span class="not-connected">Awaiting Setup</span></div><div class="empty-state"><div class="empty-icon">${icon(section.icon)}</div><h3>${content.empty}</h3><p>${content.emptyDetail}</p></div><aside class="context-note"><span class="note-mark" aria-hidden="true">i</span><div><h3>${content.noteTitle}</h3><p>${content.note}</p></div></aside>`:'';
  const next = isCentral ? null : sections[index + 1];
  const nextLink = document.querySelector('#next-section');
  nextLink.hidden = !next || !allowed(next.id);
  if (next) { nextLink.href = `#${next.id}`; nextLink.innerHTML = `${next.title} <span aria-hidden="true">→</span>`; }
  // Invalidate any pending management response when navigation changes.
  panel._crossoverCleanup?.();panel._crossoverCleanup=null;
  delete panel.dataset.managementMount;
  delete panel.dataset.gridMount;
  delete panel.dataset.crossoverMount;
  panel._stopReadOnly=protectReadOnlyControls(panel,session,section.id);
  if(section.id==='job-crossover-check') mountJobCrossover(panel,location.hash.slice(1));
  const workspaceIds = tab?.links || section.children;
  if (workspaceIds) {
    const destinations = [...workflowSections, ...centralSections, ...workflowGroups, completedSales, jobWorkspace];
    const links = workspaceIds.filter(id=>allowed(id)).map(id => destinations.find(item => item.id === id)).map(item =>
      `<a href="#${item.id}">${icon(item.icon)}<strong>${item.title}</strong><span>${item.description}</span></a>`);
    panel.innerHTML = `<div class="job-register">${links.join('')}</div>`;
  }
  if(section===inventoryWorkspace)panel.innerHTML=`<div class="job-register"><a href="#job-crossover-check">${icon('offload')}<strong>Open Job Crossover Check</strong><span>Open an order and select Inventory to check quantities, record readiness or view its packing slip.</span></a></div>`;
  if (centralView || (section===inventoryWorkspace && !session.legacyReview)) {
    const inventory=section===inventoryWorkspace;
    if (inventory) panel.replaceChildren();
    const host=document.createElement('section');
    panel.append(host);
    showJobList(host,inventory?'/api/inventory-summary':'/api/'+section.id+'/'+tab.id,inventory);
  }
  if(section===permissionsPage) {
    panel.classList.add('permission-editor');
    showPermissions(panel,session.userId);
  } else panel.classList.remove('permission-editor');
  if(section===rectificationWorkspace)panel.innerHTML=`<div class="job-register"><a href="https://yelloenergy.monday.com/boards/9328981859" target="_blank" rel="noopener noreferrer">${icon('completion')}<strong>Open Issue Rectification in Monday.com</strong><span>View and manage existing post-sale complaints and rectification jobs.</span></a></div>`;
  if(section.id==='install-management'){
    if(tab.id==='installation') mountFullCompletion(panel);
    else mountJobInbox(panel,tab.id==='job-booking');
  }
  if(section===jobWorkspace) mountJobWorkspace(panel,location.hash.split('/')[1]);
  if(section.id==='payment-management') mountPayments(panel,tab.id,location.hash.split('/')[2]);
  if(section.id==='sales-management'||section===completedSales) mountManagement(panel,location.hash.slice(1));
  if(section.id==='grid-management') mountGrid(panel,location.hash.slice(1));
  if(section.id==='activity-logs') mountActivityLogs(panel,location.hash.split('/').slice(1));
}

if (typeof document !== 'undefined') {
  let requestNumber=0;
  let renderedHash;
  async function refreshAccess(event) {
    const number=++requestNumber;
    let current=null;
    try {
      const response=await fetch('/api/session',{cache:'no-store'});
      if(response.ok) current=await response.json();
    } catch {}
    if(number!==requestNumber) return;
    if(event?.type==='focus' && renderedHash===location.hash && JSON.stringify(current)===JSON.stringify(session)) return;
    session=current;
    renderedHash=location.hash;
    render();
  }
  refreshAccess();
  window.addEventListener('hashchange',refreshAccess);
  window.addEventListener('focus',refreshAccess);
  document.querySelector('#workspace-navigation').addEventListener('click',event=>{
    const link=event.target.closest('[data-sidebar-menu]');
    if(!link||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const list=document.getElementById(link.getAttribute('aria-controls'));
    const alreadyOnGroup=link.dataset.opened==='true'||!list.hidden;
    if(!alreadyOnGroup&&location.hash!==link.hash)return;
    event.preventDefault();
    list.hidden=!list.hidden;
    link.dataset.opened='true';
    link.setAttribute('aria-expanded',String(!list.hidden));
  });
  document.querySelector('.skip-link').addEventListener('click', event => {
    event.preventDefault();
    document.querySelector('#main').focus();
  });
  const tabs = document.querySelector('#module-tabs');
  tabs.addEventListener('click', event => { const button = event.target.closest('[data-route]'); if (button) location.hash = button.dataset.route; });
  tabs.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...tabs.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    location.hash = buttons[next].dataset.route;
    // Hash changes rerender the tablist; restore focus after that render.
    setTimeout(() => tabs.querySelector('[aria-selected="true"]')?.focus(), 0);
  });
  document.querySelector('#menu-toggle').addEventListener('click', event => {
    const button = event.currentTarget;
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(expanded));
    document.querySelector('.sidebar').classList.toggle('menu-open', expanded);
  });
}
