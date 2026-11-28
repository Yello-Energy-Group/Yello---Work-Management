import {mountCrossover as mountJobCrossover,mountJobInbox} from './crossover.js';
import { mountGrid } from './grid.js';
import { mountManagement } from './management.js';
import {mountFullCompletion,mountPayments} from './payments.js';
import {mountActivityLogs,mountJobWorkspace} from './job-workspace.js';

const completedSales={id:'completed-sales',title:'Completed Sales',icon:'completion',description:'Search historical installations and completed orders.'};
const salesOrdersNav={id:'sales-management',title:'Current Sales Orders',icon:'sales'};
const completedOrdersNav={id:'completed-sales',title:'Completed Sales Orders',icon:'completion'};
const jobWorkspace={id:'job-management',title:'Job Management',icon:'activity',description:'Follow work progress, team conversations, instructions and client communications.'};
const inventoryWorkspace={id:'inventory-management',title:'Inventory Management',icon:'inventory',description:'Find the inventory readiness check and packing slip for each order.'};
const financeGroup={id:'finance-management',title:'Finance Management',icon:'payment',description:'Open the inventory and payment workspaces.',children:['inventory-management','payment-management']};
export const workflowGroups=[
  {id:'admin-management',title:'Admin Management',icon:'approvals',description:'Prepare and release jobs for Project Management.',children:['grid-management','job-crossover-check']},
  {id:'project-management',title:'Project Management',icon:'inventory',description:'Plan, book and complete installations.',children:['install-management','project-completion']},
  financeGroup
];

export const sections = [
  { id: 'sales-management', title: 'Sales Management', short: 'Sales', icon: 'sales', description: 'Your starting point for sales approved by the Sales Manager and AI.', label: 'APPROVED SALES', headline: 'Ready for the Next Step.', detail: 'Sales arrive here after approval. Your team can then move them through the work management journey.', area: 'Approved Sales', empty: 'No Approved Sales Yet', emptyDetail: 'Approved sales will appear here when the Sales CRM handover is connected.', noteTitle: 'Sales Already Approved', note: 'Sales checking and approval stay with the Sales Manager and AI. There is no second sales approval in this workspace.' },
  { id: 'grid-management', title: 'Grid Management', short: 'Grid', icon: 'grid', description: 'Keep grid applications and net meter applications in one place.', tabs: [
    { id: 'apply-grid-application', title: 'Apply Grid Application', label: 'GRID APPLICATION', headline: 'Prepare the Grid Connection.', detail: 'A dedicated workspace for the job’s grid application.', area: 'Grid Applications', empty: 'No Grid Applications Yet', emptyDetail: 'Application details will be added when the job data and required fields are agreed.', noteTitle: 'Application Workspace', note: 'The application fields, network requirements and submission process will be defined in the next stage.' },
    { id: 'apply-net-meter', title: 'Apply Net Meter', label: 'NET METER APPLICATION', headline: 'Organise the Net Meter.', detail: 'Keep the net meter application alongside the job’s grid information.', area: 'Net Meter Applications', empty: 'No Net Meter Applications Yet', emptyDetail: 'Job-linked net meter applications will appear here.', noteTitle: 'Net Meter Workspace', note: 'The required application details and process will be agreed before this section is connected.' }
  ] },
  { id: 'job-crossover-check', title: 'Job Crossover Check', short: 'Crossover', icon: 'offload', description: 'Confirm Grid, STC and Inventory readiness before releasing a job to Projects.', label: 'CHECK, APPROVE & RELEASE', headline: 'Three Checks. One Handover.', detail: 'Grid approval, Admin’s STC completion and Inventory readiness must all be checked and approved before allocation or installation booking.', area: 'Jobs Awaiting Crossover Check', empty: 'No Jobs Connected Yet', emptyDetail: 'Job-linked completion evidence and approvals will appear here when the source workflows are connected.', noteTitle: 'Release to Projects', note: 'Only an approved crossover releases a job for allocation. Projects then aligns the job with electricians, technicians and the roofing team before organising installation.' },
  { id: 'install-management', title: 'Install Management', short: 'Install', icon: 'calendar', description: 'Schedule a crew, then confirm the appointment with the client.', tabs: [
    { id: 'job-scheduling', title: 'Job Scheduling' },
    { id: 'job-booking', title: 'Job Booking' }
  ] },
  { id: 'project-completion', title: 'Project Completion', short: 'Completion', icon: 'completion', description: 'Track partial completion and full completion separately.', tabs: [
    { id: 'partial-completion', title: 'Partial Completion', label: 'PARTIAL COMPLETION', headline: 'Keep the Remaining Work Clear.', detail: 'A dedicated workspace for jobs that are partially complete.', area: 'Partially Completed Projects', empty: 'No Partially Completed Projects', emptyDetail: 'Partial completion details will appear here once the completion process is defined.', noteTitle: 'Partial Completion Workspace', note: 'The evidence and remaining-work requirements for partial completion are still to be agreed.' },
    { id: 'full-completion', title: 'Full Completion', label: 'FULL COMPLETION', headline: 'Record the Finished Installation.', detail: 'Bring the job’s full completion information together.', area: 'Fully Completed Projects', empty: 'No Fully Completed Projects', emptyDetail: 'Full completion records will appear here when connected to the job workflow.', noteTitle: 'Full Completion Workspace', note: 'The completion documents, evidence and required checks will be agreed before jobs can be marked fully complete.' }
  ] },
  { id: 'payment-management', title: 'Payment Management', short: 'Payments', icon: 'payment', description: 'Track payments and follow up from the day an installation is booked.', tabs: [
    { id: 'stc-payment', title: 'STC Payment', label: 'STC PAYMENT', headline: 'Keep STC Payments in View.', detail: 'A dedicated place for the job’s STC payment information.', area: 'STC Payments', empty: 'No STC Payment Records', emptyDetail: 'Payment records will appear once the payment source and tracking requirements are agreed.', noteTitle: 'STC Payment Workspace', note: 'Payment fields, reconciliation and status rules are pending. No payments are processed by this shell.' },
    { id: 'ofp-payments', title: 'OFP Payments', label: 'OFP PAYMENTS', headline: 'Keep OFP Payments Together.', detail: 'A separate workspace for the job’s OFP payment information.', area: 'OFP Payments', empty: 'No OFP Payment Records', emptyDetail: 'OFP payment records will appear here once the required process is defined.', noteTitle: 'OFP Payment Workspace', note: 'The OFP fields, payment source and tracking requirements will be agreed before this section is connected.' }
  ] }
];

const workflowSections = [...sections, inventoryWorkspace];
const workflowSection = id => workflowSections.find(item => item.id === id);

export const centralSections = [
  { id: 'dashboards', title: 'Dashboards', icon: 'dashboard', description: 'A central view across the Work Management CRM.', label: 'WORKSPACE OVERVIEW', headline: 'See the Work as a Whole.', detail: 'Bring the progress of jobs, bookings, completion and payments into one view.', area: 'Work Management Dashboards', empty: 'Your Dashboards Start Here', emptyDetail: 'Dashboard measures and views will be agreed as each module is defined. No live figures are connected yet.', noteTitle: 'Across the Whole CRM', note: 'This is the central dashboard workspace. The job stages remain separate from these shared views.' },
  { id: 'reports', title: 'Reports', icon: 'reports', description: 'One reporting workspace across all Work Management sections.', label: 'CENTRAL REPORTING', headline: 'Turn Progress into a Clear Picture.', detail: 'Bring the agreed operational reports together in one place.', area: 'Work Management Reports', empty: 'No Reports Configured Yet', emptyDetail: 'Report contents, filters and export requirements will be agreed as the workflow takes shape.', noteTitle: 'One Place for Reports', note: 'Reports will draw on the agreed CRM records. No figures or report results are generated by this shell.' },
  { id: 'activity-logs', title: 'Activity Logs', icon: 'activity', description: 'A central activity history across the Work Management CRM.', label: 'CENTRAL ACTIVITY HISTORY', headline: 'Keep the Story of Every Job.', detail: 'Bring job activity, updates and handovers together in one central log.', area: 'CRM Activity Logs', empty: 'No Activity Recorded Yet', emptyDetail: 'Activity will appear here when the job workflows are connected. Clicking around this shell does not create business activity records.', noteTitle: 'Central, with Job Context', note: 'The central log is intended to link activity back to its job and originating section. Event details, visibility and recording rules will be agreed before implementation.' }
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
  const legacyInstall={'book-jobs-with-client':'job-booking','book-job-with-teams':'job-scheduling'};
  if(sectionId==='job-management'&&Object.hasOwn(legacyInstall,tabId)){sectionId='install-management';tabId=legacyInstall[tabId];}
  const section = [...centralSections,...workflowSections,...workflowGroups,completedSales,jobWorkspace].find(item => item.id === sectionId) || sections[0];
  const tab = section.tabs?.find(item => item.id === tabId) || section.tabs?.[section.id==='payment-management'?1:0];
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
  const approvalsItem = `<span class="nav-item" role="link" aria-disabled="true">${icon('approvals')}<span>Approvals</span></span>`;
  const groupNav=group=>{
    const childItems=group.children.map(workflowSection);
    const expanded=group===section||childItems.includes(section);
    const children=childItems.map(item=>{
      if(item.id!=='install-management')return navItem(item,'');
      const installExpanded=item===section;
      return navItem(item,'',installExpanded,installExpanded)+submenu(item,installExpanded,item.tabs.map(entry=>
        `<a class="nav-item${installExpanded&&entry===tab?' active':''}" href="#${item.id}/${entry.id}">${icon('calendar')}<span>${entry.title}</span></a>`).join(''));
    }).join('');
    return navItem(group,'',group===section,expanded)+submenu(group,expanded,children);
  };
  const salesExpanded=[sections[0],completedSales].includes(section);
  const salesNav=navItem(sections[0],'01',false,salesExpanded)+submenu(sections[0],salesExpanded,
    navItem(salesOrdersNav,'',section===sections[0])+navItem(completedOrdersNav,'',section===completedSales));
  document.querySelector('#workspace-navigation').innerHTML = `<span class="nav-group-label">CENTRAL</span>${centralSections.map(item => navItem(item, '')).join('')}${approvalsItem}<span class="nav-group-label">JOB WORKFLOW</span>${salesNav}${workflowGroups.filter(group=>group!==financeGroup).map(groupNav).join('')}${navItem(jobWorkspace,'')}${groupNav(financeGroup)}`;
  document.querySelector('#page-eyebrow').textContent = section===completedSales?'WORK MANAGEMENT':isCentral?'CENTRAL / WORK MANAGEMENT':`${number} / WORK MANAGEMENT`;
  document.querySelector('#page-title').textContent = section.title;
  document.querySelector('#page-description').textContent = section.description;
  document.querySelector('#breadcrumb-current').textContent = section.title;
  document.querySelector('#section-number').textContent = number;
  document.querySelector('#journey-position').textContent = `Stage ${index + 1} of ${sections.length}`;
  document.querySelector('.journey').hidden = isCentral || section.id==='payment-management';
  document.querySelector('#journey-steps').innerHTML = sections.map((item, i) => `<a href="#${item.id}" class="journey-step${item === section ? ' current' : ''}"${item === section ? ' aria-current="step"' : ''} aria-label="${i + 1}. ${item.title}"><span>${String(i + 1).padStart(2, '0')}</span><strong>${item.short}</strong></a>`).join('');
  const tabList = document.querySelector('#module-tabs');
  tabList.hidden = !section.tabs;
  tabList.innerHTML = (section.tabs || []).map(item => `<button id="tab-${item.id}" class="module-tab" type="button" role="tab" aria-selected="${item === tab}" aria-controls="module-panel" tabindex="${item === tab ? '0' : '-1'}" data-route="${section.id}/${item.id}">${item.title}</button>`).join('');
  const panel = document.querySelector('#module-panel');
  if (tab) { panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', `tab-${tab.id}`); } else { panel.removeAttribute('role'); panel.removeAttribute('aria-labelledby'); }
  panel.innerHTML = content.headline?`<div class="module-banner"><div><span class="banner-label">${content.label}</span><h2>${content.headline}</h2><p>${content.detail}</p></div><div class="banner-icon">${icon(section.icon)}</div></div><div class="section-title"><h2>${content.area}</h2><span class="not-connected">Awaiting Setup</span></div><div class="empty-state"><div class="empty-icon">${icon(section.icon)}</div><h3>${content.empty}</h3><p>${content.emptyDetail}</p></div><aside class="context-note"><span class="note-mark" aria-hidden="true">i</span><div><h3>${content.noteTitle}</h3><p>${content.note}</p></div></aside>`:'';
  const next = isCentral ? null : sections[index + 1];
  const nextLink = document.querySelector('#next-section');
  nextLink.hidden = !next;
  if (next) { nextLink.href = `#${next.id}`; nextLink.innerHTML = `${next.title} <span aria-hidden="true">→</span>`; }
  // Invalidate any pending management response when navigation changes.
  panel._crossoverCleanup?.();panel._crossoverCleanup=null;
  delete panel.dataset.managementMount;
  delete panel.dataset.gridMount;
  delete panel.dataset.crossoverMount;
  if(section.id==='job-crossover-check') mountJobCrossover(panel,location.hash.slice(1));
  if(section.children)panel.innerHTML=`<div class="job-register">${section.children.map(workflowSection).map(item=>
    `<a href="#${item.id}">${icon(item.icon)}<strong>${item.title}</strong><span>${item.description}</span></a>`).join('')}</div>`;
  if(section===inventoryWorkspace)panel.innerHTML=`<div class="job-register"><a href="#job-crossover-check">${icon('offload')}<strong>Open Job Crossover Check</strong><span>Open an order and select Inventory to check quantities, record readiness or view its packing slip.</span></a></div>`;
  if(section.id==='install-management') mountJobInbox(panel,tab.id==='job-booking');
  if(section===jobWorkspace) mountJobWorkspace(panel,location.hash.split('/')[1]);
  if(section.id==='project-completion'&&tab.id==='full-completion') mountFullCompletion(panel);
  if(section.id==='payment-management') mountPayments(panel,tab.id,location.hash.split('/')[2]);
  if(section.id==='sales-management'||section===completedSales) mountManagement(panel,location.hash.slice(1));
  if(section.id==='grid-management') mountGrid(panel,location.hash.slice(1));
  if(section.id==='activity-logs') mountActivityLogs(panel,location.hash.split('/').slice(1));
}

if (typeof document !== 'undefined') {
  render();
  window.addEventListener('hashchange', render);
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
