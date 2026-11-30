const labels = {
  'admin-management':'Admin Management', 'project-management':'Project Management',
  'rectification-workmode':'Rectification WorkMode', 'finance-management':'Finance Management',
  'sales-management':'Sales Management', 'activity-logs':'Activity Logs'
};
const owners = {
  'grid-management':'admin-management','job-crossover-check':'admin-management',
  'install-management':'project-management','inventory-management':'finance-management',
  'payment-management':'finance-management','completed-sales':'sales-management'
};

export function canOpen(session, section, tab) {
  if (section === 'permissions') return Boolean(session?.access?.superAdmin);
  if (section === 'dashboards' || section === 'reports') {
    const grants = session?.access?.grants || {};
    if (!tab) return Object.keys(grants).some(key => key.startsWith(section + '/'));
    const company = section === 'reports' ? 'company-reports' : 'company-view';
    return Boolean(grants[section+'/'+(tab===company?'company':tab)]);
  }
  if (session?.legacyReview) return true;
  return Boolean(session?.access?.grants[owners[section] || section]);
}

async function api(path,options) {
  const response = await fetch(path,options);
  const value = await response.json();
  if (!response.ok) throw Error(value.error || 'Request failed.');
  return value;
}

function element(tag,text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export async function showJobList(host,path,inventory=false) {
  try {
    const {jobs} = await api(path);
    host.append(element('h2',inventory ? 'Inventory readiness' : 'Jobs'));
    if (!jobs.length) { host.append(element('p','No jobs in this view.')); return; }
    const table = document.createElement('table');
    table.className='access-table';
    const header=table.createTHead().insertRow();
    const columns=inventory ? ['Client name','Sale ID','Packing slip'] : ['Client name','Sale ID','Register'];
    for (const title of columns) header.append(element('th',title));
    const body=table.createTBody();
    for (const job of jobs) {
      const row=body.insertRow();
      for (const value of [job.client, job.sale, inventory ? job.packingSlip : job.source || 'CRM orders']) row.insertCell().textContent=value || '—';
    }
    host.append(table);
  } catch(error) { host.textContent=error.message; }
}

function permissionLabel(key) {
  if (labels[key]) return labels[key];
  const [section,area]=key.split('/');
  return area[0].toUpperCase()+area.slice(1)+' '+(section==='reports'?'report':'dashboard');
}

export async function showPermissions(host,actor) {
  try {
    const {people,editable}=await api('/api/permissions');
    const picker=document.createElement('select');
    picker.setAttribute('aria-label','Staff member');
    for (const person of people.filter(p=>p.id!==actor)) picker.add(new Option(person.name,person.id));
    const label=element('label','Staff member ');
    label.append(picker);
    const form=document.createElement('form');
    const notice=element('p','');
    notice.setAttribute('role','status');
    host.replaceChildren(label,form,notice);
    function draw() {
      const person=people.find(p=>p.id===picker.value);
      form.replaceChildren();
      for (const key of person.choices) {
        const field=element('label',permissionLabel(key)+' ');
        const select=document.createElement('select');
        select.name=key;
        select.setAttribute('aria-label',permissionLabel(key));
        for (const [value,title] of [['','No access'],['view','View'],...(editable.includes(key)?[['edit','View and edit']]:[])]) select.add(new Option(title,value));
        select.value=person.grants[key] || '';
        field.append(select);
        form.append(field);
      }
      const superAdmin=document.createElement('input');
      superAdmin.type='checkbox';
      superAdmin.checked=person.superAdmin;
      const authority=element('label','Super Admin · manage other people’s permissions ');
      authority.append(superAdmin);
      const save=element('button','Save permissions');
      save.className='sales-button';
      form.append(authority,save);
      form.onsubmit=async event=>{
        event.preventDefault();
        save.disabled=true;
        picker.disabled=true;
        const grants=Object.fromEntries([...new FormData(form)].filter(([,value])=>value));
        try {
          Object.assign(person,await api('/api/permissions/'+person.id,{method:'PUT',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({grants,superAdmin:superAdmin.checked,version:person.version})}));
          notice.textContent='Saved permissions for '+person.name+'.';
        } catch(error) {notice.textContent=error.message;}
        finally {save.disabled=false;picker.disabled=false;}
      };
    }
    picker.onchange=()=>{notice.textContent='';draw();};
    draw();
  } catch(error) {host.textContent=error.message;}
}

// These forms mutate workflow records. Register searches, paging, tabs and document viewers stay interactive.
const writeForms = [
  '.grid-extra-form','#grid-detail-form','[data-evidence]','[data-install-job]','.pm-card form',
  '[data-item]','#or-upload','#or-contract-date','[data-withdraw]','[data-share]','[data-apply]',
  '[data-rc-response]','[data-rc-upload]','[data-rc-message]','[data-rc-assess]','form[data-action]'
];
const writeButtons = [
  '[data-rc-attention]','[data-rc-resolved]','[data-rc-update]','[data-rc-signed-change]',
  '[data-check]','[data-stage]','[data-submit]','#or-start','#or-finalise','#cx-pack',
  '#cx-save-status','#cx-work-status','#cx-submit'
];
export function protectReadOnlyControls(panel,session,section) {
  const level=session?.access?.grants[owners[section] || section];
  if(level!=='view') return;
  const selector=[...writeButtons, ':is('+writeForms.join(',')+') :is(input,select,textarea,button)'].join(',');
  const disable=()=>{for(const field of panel.querySelectorAll(selector)) field.disabled=true;};
  const observer=new MutationObserver(disable);
  observer.observe(panel,{childList:true,subtree:true});
  disable();
  return ()=>observer.disconnect();
}
