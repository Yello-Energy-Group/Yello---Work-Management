import {sourcePanel} from './systems-review.js';
import {stcSummary,stcPeriod,stcRegisterGroups,stcKpis} from './admin-stc-register.js';
import {boards,work,currentStatus,eligible,inPeriod,value} from './admin-model.js';
import {complexGridDocuments,gridApprovalFile,gridMilestones} from './admin-grid.js';
import {crmYears,formatCrmDate} from './crm-standards.js';
import {mountAdminOrderEvidence} from './admin-order-evidence.js';
import {adminOrderChecks,savedOrderCheck} from './admin-order-checklist.js';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const display=v=>Array.isArray(v)?v.join(', '):v??'';
export const field=(label,v)=>'<div class="adm-field"><small>'+esc(label)+'</small><strong>'+esc(display(v)||'Not given')+'</strong></div>';
export function select(name,items,chosen){
  return '<select name="'+esc(name)+'">'+items.map(v=>{
    const label=name==='month'&&v!=='All'?new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2000,Number(v)-1))):v;
    return '<option value="'+esc(v)+'" '+(v===chosen?'selected':'')+'>'+esc(label)+'</option>';
  }).join('')+'</select>';
}
export const action=(operation,label,inputs='')=>'<form data-op="'+operation+'">'+inputs+'<button>'+esc(label)+'</button></form>';
function confirmGridChange(form,current,next){
  const dialog=document.createElement('dialog');
  dialog.className='adm-confirm';
  dialog.setAttribute('aria-label','Review Grid status change');
  dialog.innerHTML='<h3>Review Grid status change</h3><p>'+esc(current)+' → <strong>'+esc(next)+'</strong></p><form method="dialog"><button value="cancel" autofocus>Cancel</button><button value="confirm">Confirm change</button></form>';
  form.after(dialog);
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{const ok=dialog.returnValue==='confirm';dialog.remove();resolve(ok);},{once:true});
    dialog.showModal();
  });
}
export const confirmBox=text=>'<label><input required name="confirmed" type="checkbox" value="yes"> '+esc(text)+'</label>';
import {stcGroups,stcSources,stcReady} from './admin-stc.js';
import {meterReasons,meterApplicationSources,meterRequestTypes,confirmationSources,meterRequired,meterAcknowledgement} from './grid-completion.js';
import {meterGroups,meterSummary,meterKpis,meterRequirements} from './admin-meter-register.js';
import {meterDates} from './admin-meter.js';
const registerGroups={
  order:[['Project details',['Project Status','System Type','Sales Rep']],['Project dates',['Sale Date','Start Work Date','Approval Date','Creation Date']]],
  grid:[['Grid application',['Grid Status','Work Type','Approval Number','NMI','Grid Provider']],['Submission and approval',['Grid Applied Date','Grid Approval Date','Approval File']]],
  stc:stcRegisterGroups,
  meter:meterGroups
};
function registerTable(key,board,rows,archive){
  const groups=registerGroups[key];
  const cols=groups.flatMap(([,columns])=>columns);
  const headers=groups.map(([label,columns])=>'<th scope="colgroup" colspan="'+columns.length+'">'+esc(label)+'</th>').join('');
  const body=rows.map(r=>{
    const name=nameOf(r),summary=key==='stc'?stcSummary(r):key==='meter'?meterSummary(r):null;
    const cells=cols.map(c=>{
      if(c==='Approval File'||c==='STC File'||c==='Meter File'){
        const doc=summary?summary.doc:gridApprovalFile(r);
        const file=doc?'<a href="/api/clients/'+encodeURIComponent(r.id)+'/documents/'+encodeURIComponent(doc.id)+'" target="_blank" rel="noopener">'+esc(doc.name)+'</a>':'Not given';
        return '<td><span>'+file+'</span></td>';
      }
      let v=summary?summary[c]:(c==='Status'||c==='Grid Status'||c==='Project Status')?currentStatus(r,key):board.value?board.value(r,c):value(r,c);
      if(v&&c.endsWith('Date'))v=formatCrmDate(v);
      const label=String(display(v))||'Not given';
      return '<td><span title="'+esc(label)+'">'+esc(label)+'</span></td>';
    });
    return '<tr><td><div><a href="'+(link(key,r.id)+((archive||(key==='grid'&&work(r).finished?.grid))?(key==='order'?'/completed-projects':key==='stc'?'/completed-stcs':key==='meter'?'/completed-meters':'/completed-orders'):''))+'" title="'+esc(name)+'">'+esc(name)+(key==='order'?'<small class="adm-sale-id">'+esc(r.fields['Sale ID']||'Sale ID not given')+'</small>':'')+'</a><span>'+contacts(r)+'</span></div></td>'+cells.join('')+'</tr>';
  }).join('');
  return '<table><colgroup><col></colgroup>'+groups.map(([,c])=>'<colgroup span="'+c.length+'"></colgroup>').join('')+
    '<thead><tr><th scope="colgroup">Client details</th>'+headers+'</tr><tr><th scope="col">Client Name'+(key==='order'?' / Sale ID':'')+'</th>'+cols.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
}
const multiValues=v=>Array.isArray(v)?v:[v];
const allFilterLabels={retailer:'All retailers',required:'All requirements',system:'All system types',rep:'All reps',provider:'All providers',status:'All statuses',year:'All years',month:'All months'};
function filterMenu(name,label,options,selected){
  const chosen=multiValues(selected),all=chosen.includes('All');
  const text=v=>name==='month' && v!=='All'?new Intl.DateTimeFormat('en-AU',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2000,Number(v)-1))):v;
  const allLabel=allFilterLabels[name];
  const caption=all?allLabel:chosen.map(text).join(', ');
  const items=options.map(v=>'<label><input type="checkbox" value="'+esc(v)+'" '+(v==='All'?all?'checked':'':all||chosen.includes(v)?'checked':'')+'> '+esc(v==='All'?'Select All':text(v))+'</label>').join('');
  return '<div class="adm-filter" data-filter="'+name+'"><span>'+label+'</span><button type="button" aria-label="'+label+': '+esc(caption)+'" popovertarget="adm-'+name+'">'+esc(caption)+'</button><div class="adm-menu" id="adm-'+name+'" popover>'+items+'</div></div>';
}
function bindMenus(form){
  const filters={};
  for(const group of form.querySelectorAll('[data-filter]')){
    const btn=group.querySelector('button'),menu=group.querySelector('[popover]'),[all,...items]=menu.querySelectorAll('input');
    const name=group.dataset.filter,label=group.firstElementChild.textContent;
    const values=()=>all.checked?['All']:items.filter(i=>i.checked).map(i=>i.value);
    filters[name]=values;
    function sync(){
      all.indeterminate=!all.checked&&items.some(i=>i.checked);
      const caption=all.checked?(allFilterLabels[name]):items.filter(i=>i.checked).map(i=>i.parentNode.textContent.trim()).join(', ')||'Choose '+label.toLowerCase();
      btn.textContent=caption;btn.setAttribute('aria-label',label+': '+caption);
    }
    menu.onchange=e=>{if(e.target===all)items.forEach(i=>i.checked=all.checked);else all.checked=items.every(i=>i.checked);sync();};
    menu.addEventListener('toggle',()=>{if(menu.matches(':popover-open')){
      const rect=btn.getBoundingClientRect(),space=window.innerHeight-rect.bottom;
      menu.style.left=Math.max(4,Math.min(rect.left,window.innerWidth-menu.offsetWidth-4))+'px';
      menu.style.top=(space>=menu.offsetHeight?rect.bottom+2:Math.max(4,rect.top-menu.offsetHeight-2))+'px';
    }});
    sync();
  }
  return ()=>Object.fromEntries(Object.entries(filters).map(([k,get])=>[k,get()]));
}
const filters=new Map();
const nameOf=r=>r.fields['Preferred Name']||r.fields['Client Name']||r.fields['Legal Name'];
const clientFields=r=>[['Name',nameOf(r)],['Contact',r.fields['Contact 1']],['Email',r.fields['Email 1']],['Address',r.fields.Location]];
const period=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'Australia/Sydney'}).formatToParts(new Date());
const defaults=()=>({year:period().find(p=>p.type==='year').value,month:period().find(p=>p.type==='month').value,status:'All',search:''});
const link=(k,id)=>'#'+k+'-management'+(id?'/job/'+encodeURIComponent(id):'');
export function contacts(r){
  const [,phone,email,address]=clientFields(r);
  return [[phone,'tel:','☎'],[email,'mailto:','✉'],[address,'https://maps.google.com/?q=','⌖']].map(([[label,v],url,icon])=>v?'<a class="adm-contact" aria-label="'+label+'" title="'+esc(v)+'" href="'+url+encodeURIComponent(v)+'">'+icon+'</a>':'').join('');
}
async function api(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Could not load the job.');return result;
}
export function bindRegisterScroll(panel){
  panel._adminResize?.disconnect();
  const top=panel.querySelector('.adm-top'),scroll=panel.querySelector('.adm-scroll');
  function sizeScroll(){
    const overflow=scroll.scrollWidth-scroll.clientWidth;
    top.hidden=overflow<=1;
    if(!top.hidden){
      top.style.setProperty('--register-scroll-width',scroll.clientWidth+'px');
      top.firstChild.style.width=(top.clientWidth+overflow)+'px';
      top.scrollLeft=scroll.scrollLeft;
    }
  }
  sizeScroll();
  panel._adminResize=new ResizeObserver(sizeScroll);
  panel._adminResize.observe(scroll);panel._adminResize.observe(scroll.firstElementChild);
  top.onscroll=()=>{if(scroll.scrollLeft!==top.scrollLeft)scroll.scrollLeft=top.scrollLeft;};
  scroll.onscroll=()=>{if(top.scrollLeft!==scroll.scrollLeft)top.scrollLeft=scroll.scrollLeft;};
}

export async function mountAdmin(panel,key,id,archive=false){
  const route=location.hash,b=boards[key],alive=()=>location.hash===route;
  const project=key==='order',split=project||key==='grid';
  const archiveLabel=project?'Completed Projects':key==='stc'?'Completed STCs':key==='meter'?'Completed Meters':'Completed Orders';
  const archiveLink=link(key)+(project?'/completed-projects':key==='stc'?'/completed-stcs':key==='meter'?'/completed-meters':'/completed-orders');
  const endDate=r=>project?work(r).approval?.at:work(r).finished?.grid;
  const sectionLabel=s=>project&&s==='Order review'?'Project review':s;
  panel.innerHTML='<p>Loading '+b.title+'…</p>';
  try{
    if(id){
      let {record}=await api('/api/clients/'+encodeURIComponent(id));if(!alive())return;
      if(key==='meter'&&!meterDates(record).paymentDate)throw Error('This project appears after Accounts confirms full payment in Invoicing.');
      if(!eligible(record,key)||(key==='stc'&&!stcSummary(record).entry))throw Error('The current order is awaiting approval.');
      const params=new URLSearchParams(location.hash.split('?')[1]);
      const from=(params.get('focus')||params.get('fromBridge'));
      let section=from==='check-notes'&&key==='order'?'Install Notes':from==='check-documents'&&b.sections.includes('Documents')?'Documents':from==='check-stc'&&b.sections.includes('STC Progress')?'STC Progress':b.sections[0];
      const sourceView={id:null,page:1};
      function detail(){
        const w=work(record),endpoint='/api/clients/'+encodeURIComponent(id);
        const showEvidence=project&&section!=='Activity';
        const projectReview=project&&section===b.sections[0];
        let content;
        if(section==='Documents')content=project?'':record.documents.map(d=>'<p><a href="'+endpoint+'/documents/'+encodeURIComponent(d.id)+'">'+esc(d.label)+' · '+esc(d.name)+'</a></p>').join('')||'No documents saved.';
        else if(section==='Activity')content=record.events.filter(e=>e.source===b.title).reverse().map(e=>'<p>'+esc(formatCrmDate(e.at))+' · '+esc(e.person)+' · '+esc(e.action)+'</p>').join('')||'No board activity yet.';
        else if(section==='Install Notes')content=field('Site instructions',record.fields['Site Instructions / Rep Advice'])+field('Site visit notes',record.fields['Site Visit Notes']);
        else if(key==='order'){
          const ready=adminOrderChecks(record).every(item=>savedOrderCheck(record,item));
          const projectDetails=['Sale ID',...b.columns].map(label=>{
            const value=b.value(record,label);
            return field(label,label.endsWith(' Date')&&value?formatCrmDate(value):value);
          }).join('');
          content='<div class="order-selected-check"></div>'+
            '<details><summary>Project details</summary><div class="adm-fields">'+projectDetails+'</div></details>'+
            '<a href="#sales-management/'+encodeURIComponent(id)+'">Open Sales record</a>'+
            (!w.approval&&!w.review?action('review','Start project review'):!w.approval?ready?action('approve','Approve project',confirmBox('I confirm the current order is ready for approval.')):'<p>Confirm the full checklist before approving.</p>':!w.welcome?action('welcome','Record welcome sent',confirmBox('The welcome email and SMS have been sent.')):'Welcome communication recorded.');
        }
        else if(key==='grid'){
          const proof='<label>Attach proof<input required name="proof" type="file" accept=".pdf,.jpg,.jpeg,.png"></label>';
          content='<div class="adm-fields">'+b.columns.map(c=>field(c,b.value(record,c))).join('')+'</div>';
          if(!w.welcome)content+='<p>Waiting for the welcome email and SMS to be recorded in Order Management.</p>';
          else if(!w.grid?.gridApplied)content+=action('gridApplied','Record submitted application','<label>Work Type'+select('workType',['Standard','Complex'])+'</label><div data-complex-files hidden>'+complexGridDocuments.map(label=>{
            const saved=record.documents.find(d=>d.label===label);
            return saved?field(label,saved.name):'<label>'+esc(label)+'<input type="file" data-project-file="'+esc(label)+'" accept=".pdf,.jpg,.jpeg,.png"></label>';
          }).join('')+'</div>'+(/endeavour/i.test(record.fields['Grid Provider'])?'<label><input type="checkbox" name="australia" value="yes" required> Lodged from Australia</label>':'')+proof);
          else if(!w.grid.gridApproved)content+=action('gridApproved','Confirm Grid approval','<label>Approval Number<input name="number" maxlength="120"></label>'+proof.replace('Attach proof','Grid Approval Letter'));
          else if(!w.gridNotice)content+=action('notifyGrid','Record confirmation sent',confirmBox('The client’s Grid confirmation email and SMS have been sent.'));
        }else if(key==='stc'){
          content='<div class="adm-fields">'+stcGroups[section].map(label=>{
            const v=label==='STC Status'?stcSummary(record).status:b.value(record,label),source=stcSources[label];
            return '<div>'+field(label,v)+'<small>'+esc(source==='What is this one?'?'Source to confirm':source)+'</small> '+(v?'<button data-copy="'+esc(display(v))+'">Copy</button>':'')+'</div>';
          }).join('')+'</div>';
          if(!stcReady(w))content+='<p>Waiting for Grid approval and the sent client confirmation.</p>';
          else if(section==='Designer & Installer')content+=action('electrician','Save allocation','<label>Allocated electrician'+select('electrician',['Matthew','Shane','Scott','Other'],w.stc?.electrician)+'</label><label>Other name<input name="other" maxlength="100"></label>'+(w.stc?.reference?'<label>Proof of BridgeSelect update<input required type="file" name="proof"></label>':''));
          else if(section==='STC Check'&&record.canEditStcAccounts&&w.stc?.reference){
            const dates=['STC Sign Date','STC Submission Date','STC Approved Date'].map(k=>'<label>'+k+'<input type="date" name="'+k+'" value="'+esc(w.stc[k])+'"></label>').join('');
            content+=action('accountsSTC','Save Accounts update',dates+'<label>Follow-up notes<textarea name="followUp">'+esc(w.stc.followUp)+'</textarea></label><label><input type="checkbox" name="traded" value="yes"> Confirm STC traded</label>');
          }else if(section==='STC Progress'){
            content+=action('createSTC','Save BridgeSelect record','<label>Application reference<input required name="reference" maxlength="150" value="'+esc(w.stc?.reference)+'"></label><label>Supporting evidence<input required type="file" name="proof" accept=".jpg,.jpeg,.png,.pdf"></label>');
            if(w.stc?.reference&&w.stc.proof&&w.stc.electricianName&&!w.stc.lockedElectrician){
              content+=action('lockElectrician','Lock electrician',confirmBox('I have checked the BridgeSelect record and confirmed '+w.stc.electricianName+' as the electrician.'));
            }
            if(w.stc?.lockedElectrician)content+='<p>Electrician locked · '+esc(w.stc.lockedElectrician)+'</p>';
            if(w.stc?.reference&&!w.stc.notified)content+=action('notifySTC','Record client notification',confirmBox('The third client notification and SMS have been sent.'));
          }
        }else if(key==='meter'){
          const d=meterDates(record),m=w.meter||{};
          content='<div class="adm-fields">'+b.columns.map(c=>field(c,b.value(record,c))).join('')+'</div>';
          if(w.finished?.meter)content+=field('Completion approved',formatCrmDate(w.finished.meter))+'<a href="'+archiveLink+'">View Completed Meters</a>';
          else if(!d.installDate||!d.paymentDate||!w.grid?.gridApproved)content+='<p>Waiting for Grid approval, installation completion from Projects and payment confirmation from Accounts.</p>';
          else if(section==='Confirmation'&&!m.installConfirmed)content+=action('confirmMeter','Save acknowledgement','<label>Existing PV'+select('existingPV',['Choose','yes','no'],record.fields['Existing PV'])+'</label><label>New DC system'+select('dcSystem',['Choose','yes','no'])+'</label>'+meterReasons.map((reason,i)=>'<label><input type="checkbox" name="'+(i?'phase':'analog')+'" value="'+esc(reason)+'"> '+esc(reason)+'</label>').join('')+confirmBox(meterAcknowledgement));
          else if(section==='Meter application'&&!m.installConfirmed)content+='<p>Complete Confirmation before recording meter work.</p>';
          else if(section==='Meter application'&&!m.closed){
            if(meterRequired(m)&&!m.meterApplied)content+=action('applyMeter','Record submission','<label>Meter apply date<input required type="date" name="appliedDate"></label><label>Application source'+select('applicationSource',meterApplicationSources)+'</label><label>Type of request'+select('requestType',meterRequestTypes)+'</label><label>Meter install date<input type="date" name="meterInstallDate"></label><label>Meter Work Proof<input required type="file" name="proof" accept=".png,.jpg,.jpeg,.pdf"></label>');
            else content+=action('finishMeter','Record retailer or platform outcome','<label>Confirmation source'+select('source',confirmationSources)+'</label>'+(m.meterApplied?'<label>Confirmed meter install date<input required type="date" name="meterDate"></label>':'<p>Meter application exempt · confirm with retailer or platform.</p>')+'<label>Confirmation details<input required name="details" maxlength="1000"></label>');
          }
        }
        if(key==='meter'&&section==='Confirmation'&&!w.finished?.meter){
          content+=action('approveMeterCompletion','Approve completion',confirmBox('I approve moving this project to Completed Meters at its current meter status.'));
        }
        const notes=(w.notes||[]).filter(n=>n.board===key&&n.section===section).reverse();
        const noteSection='<section><h3>Notes</h3>'+action('note','Save note','<textarea name="note" aria-label="Section note" maxlength="3000" required></textarea>')+'<h4>Saved notes</h4>'+ (notes.map(n=>'<p>'+esc(n.note)+'<br><small>'+esc(n.actor)+' · '+esc(formatCrmDate(n.at))+'</small></p>').join('')||'No saved notes yet.')+'</section>';
        const detailContent=showEvidence?'<div class="order-checklist"'+(projectReview?'':' hidden')+'></div><section class="order-evidence-files" aria-label="Source documents"></section><div class="order-evidence-layout"><div class="order-evidence-viewer" aria-label="Open source document"></div><div class="order-review-details">'+content+noteSection+'</div></div>':content+noteSection;
        panel.innerHTML='<div class="adm"><a href="'+(archive?archiveLink:link(key))+'">← '+(archive?archiveLabel:b.title)+'</a><header class="adm-hero"><strong>'+esc(nameOf(record))+'</strong><span>'+contacts(record)+'</span></header>'+ (key==='grid'?'<div class="adm-statusbar"><strong>Grid Status</strong> '+esc(currentStatus(record,key))+'</div>':'')+'<div class="adm-detail"><aside><nav>'+b.sections.map((s,i)=>'<button data-section="'+i+'" aria-pressed="'+(s===section)+'">'+(i+1)+'　'+esc(sectionLabel(s))+'</button>').join('')+'</nav><h3>Job details</h3>'+field('Status',key==='stc'?stcSummary(record).status:key==='meter'?meterSummary(record).status:currentStatus(record,key))+(key==='grid'?field('Work Type',b.value(record,'Work Type')):'')+'<h3>Client details</h3>'+clientFields(record).map(([k,v])=>field(k,v)).join('')+'</aside><article><h3>'+esc(sectionLabel(section))+'</h3>'+detailContent+'<p role="status"></p></article></div></div>';
        if(showEvidence){
          const article=panel.querySelector('.adm-detail article');
          mountAdminOrderEvidence(article,record,sourceView,{review:projectReview,save:async(item,confirmed,button)=>{
            button.disabled=true;
            try{
              const result=await api(endpoint,{action:'admin-work',board:key,section,operation:'confirmOrderCheck',item,confirmed,
                documentId:sourceView.id,page:sourceView.page,revision:record.revision});
              if(!alive())return;
              record=result.record;detail();
              panel.querySelector('.adm-detail article > [role=status]').textContent=confirmed?'Check confirmed.':'Confirmation removed.';
            }catch(error){
              if(!alive())return;
              button.disabled=false;
              if(button.isConnected)article.querySelector(':scope > [role=status]').textContent=error.message;
            }
          }});
        }
        panel.querySelectorAll('[data-section]').forEach(btn=>btn.onclick=()=>{section=b.sections[Number(btn.dataset.section)];detail();});
        sourcePanel(panel,record,key,async body=>{
          const result=await api(endpoint,body);
          if(alive()){record=result.record;detail();}
        });
        const application=panel.querySelector('[data-op="gridApplied"]');
        if(application){
          const files=application.querySelector('[data-complex-files]');
          const sync=()=>{
            const complex=application.elements.workType.value==='Complex';
            files.hidden=!complex;
            for(const input of files.querySelectorAll('input')){input.disabled=!complex;input.required=complex;}
          };
          application.elements.workType.onchange=sync;
          sync();
        }
        const nextStatus={gridApplied:'Grid Applied',gridApproved:'Grid Approved',notifyGrid:'Client notified'};
        for(const form of panel.querySelectorAll('[data-op]')){
          if(key==='grid'&&nextStatus[form.dataset.op])form.querySelector('button').textContent='Review status change';
        }
        panel.querySelectorAll('[data-op]').forEach(form=>form.onsubmit=async e=>{
          e.preventDefault();const button=form.querySelector('button');
          const target=key==='grid'&&nextStatus[form.dataset.op];
          if(target&&!await confirmGridChange(form,currentStatus(record,key),target))return;
          button.disabled=true;
          try{
            const data=Object.fromEntries(new FormData(form));
            async function uploadFile(file,label){
              if(file.size>5*1024*1024)throw Error('Choose a file smaller than 5 MB.');
              const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
              const upload=await api(endpoint+'/documents',{name:file.name,label,content,revision:record.revision});
              record=upload.record;
              return record.documents.at(-1).id;
            }
            for(const input of form.querySelectorAll('[data-project-file]:enabled')){
              if(!record.documents.some(d=>d.label===input.dataset.projectFile))await uploadFile(input.files[0],input.dataset.projectFile);
            }
            if(data.proof instanceof File && data.proof.size){
              data.proof=await uploadFile(data.proof,'Other');
            }else delete data.proof;
            const result=await api(endpoint,{...data,action:'admin-work',board:key,operation:form.dataset.op,section,revision:record.revision});
            if(alive()){record=result.record;detail();panel.querySelector('.adm-detail article > [role=status]').textContent='Saved.';}
          }catch(err){if(alive()){panel.querySelector('.adm-detail article > [role=status]').textContent=err.message;button.disabled=false;}}
        });
        panel.querySelectorAll('[data-copy]').forEach(btn=>btn.onclick=async()=>{try{await navigator.clipboard.writeText(btn.dataset.copy);btn.textContent='Copied';}catch{panel.querySelector('[role=status]').textContent='Select and copy the displayed value.';}});
      }
      detail();return;
    }
    const {records}=await api('/api/clients');if(!alive())return;
    if(key==='stc'||key==='meter'){mountApplicationRegister(panel,key,records,archive);return;}
    const rows=records.filter(r=>eligible(r,key)&&(!archive||endDate(r)));
    const viewKey=archive?key+'-completed':key;
    function register(){
      const f=filters.get(viewKey)||defaults(),options=['All',...b.statuses];
      const providerValues=multiValues(f.provider||'All');
      const matches=rows.filter(r=>{
        const end=endDate(r);
        const periodMatches=multiValues(f.year).some(y=>multiValues(f.month).some(m=>{
          if(!archive)return inPeriod(r,key,y,m);
          const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit'}).formatToParts(new Date(end));
          return (y==='All'||parts.find(p=>p.type==='year').value===y)&&(m==='All'||parts.find(p=>p.type==='month').value===m);
        }));
        const searchFields=key==='grid'?[nameOf(r)]:[nameOf(r),r.fields['Sale ID'],r.fields['Email 1'],...(project?[r.fields['Contact 1'],r.fields['Contact 2']]:[])];
        const clientMatches=searchFields.some(v=>String(v||'').toLowerCase().includes(f.search.toLowerCase()));
        const provider=String(r.fields['Grid Provider']||'').replace(/^Endeavour$/i,'Endeavour Energy').replace(/^Essential$/i,'Essential Energy');
        const reps=multiValues(f.rep||'All');
        return (!project||reps.includes('All')||reps.includes(b.value(r,'Sales Rep')))&&periodMatches&&clientMatches&&(key!=='grid'||((providerValues.includes('All')||providerValues.includes(provider))&&String(r.fields.NMI||'').includes(f.nmi||'')));
      });
      const statuses=multiValues(f.status);
      const filtered=matches.filter(r=>statuses.includes('All')||statuses.includes(currentStatus(r,key)));
      const projectCards=project?[['Total Projects','All'],['New Projects','New Project'],['Under Review','Under Review'],['Project Approved','Project Approved']].map(([label,status])=>'<button type="button" data-project-status="'+status+'" aria-pressed="'+(f.card===status)+'"><span>'+label+'</span><strong>'+matches.filter(r=>status==='All'||currentStatus(r,key)===status).length+'</strong></button>').join(''):'';
      const visible=filtered.filter(r=>project?(archive||f.card||!statuses.includes('All')||!endDate(r)):key!=='grid'||archive||(f.milestone?gridMilestones[f.milestone](work(r)):!work(r).finished?.grid));
      const gridCards=key==='grid'&&!archive?Object.entries(gridMilestones).map(([label,reached])=>'<button type="button" data-milestone="'+label+'" aria-pressed="'+(f.milestone===label)+'"><span>'+label+'</span><strong>'+filtered.filter(r=>reached(work(r))).length+'</strong></button>').join(''):'';
      const kpis=b.statuses.map(s=>'<button type="button" data-status="'+esc(s)+'" aria-pressed="'+((!statuses.includes('All')&&statuses.includes(s)))+'"><span>'+esc(s)+'</span><strong>'+matches.filter(r=>currentStatus(r,key)===s).length+'</strong></button>').join('');
      const outstanding=matches.filter(r=>currentStatus(r,key)!==b.statuses.at(-1)).length;
      const awaitingContact=filtered.filter(r=>work(r).grid?.gridApproved&&!work(r).gridNotice).length;
      const contactNote=awaitingContact?'<p class="adm-contact-gap">'+awaitingContact+' approved '+(awaitingContact===1?'job awaits':'jobs await')+' client contact.</p>':'';
      const tabs=split?'<nav class="adm-register-tabs" aria-label="'+esc(b.title)+' registers"><a href="'+link(key)+'"  '+(!archive?'aria-current="page"':'')+'>Current Year</a><a href="'+archiveLink+'"  '+(archive?'aria-current="page"':'')+'>'+archiveLabel+'</a></nav>':'';
      const years=rows.map(r=>archive?endDate(r).slice(0,4):String(value(r,'Sale Date')).slice(0,4));
      const yearMenu=filterMenu('year','Year',['All',...crmYears(years)],f.year);
      const monthMenu=filterMenu('month','Month',['All',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))],f.month);
      const statusMenu=filterMenu('status',project?'Project Status':key==='grid'&&!archive?'Grid Status':'Status',options,f.status);
      const providers=['All',...new Set(['Ausgrid','Endeavour Energy','Essential Energy',...rows.map(r=>String(r.fields['Grid Provider']||'').replace(/^Endeavour$/i,'Endeavour Energy').replace(/^Essential$/i,'Essential Energy')).filter(Boolean)])];
      panel.innerHTML='<div class="adm">'+tabs+(archive?'':project?'<section class="adm-kpis" aria-label="Project totals">'+projectCards+'</section>':key==='grid'?'<section class="adm-kpis" aria-label="Grid milestones">'+gridCards+'</section>'+contactNote:'<section class="adm-kpis" aria-label="Status totals"><div class="adm-total"><span>Total outstanding</span><strong>'+outstanding+'</strong></div>'+kpis+'</section>')+
        '<form class="adm-search"><div class="adm-search-actions"><button>Submit</button><button type="button" data-clear>Clear</button></div>'+
        (split?statusMenu+(archive?yearMenu:'')+monthMenu:yearMenu+monthMenu+statusMenu)+
        (project?filterMenu('rep','Sales Rep',['All',...new Set(rows.map(r=>b.value(r,'Sales Rep')).filter(Boolean).sort())],f.rep||'All'):'')+
        '<label>'+(project?'Client name, phone, email or Sale ID':key==='grid'?'Client Name':'Client name, email or sale ID')+'<input type="search" name="search" value="'+esc(f.search)+'"></label>'+
        (key==='grid'?filterMenu('provider','Grid Provider',providers,providerValues)+'<label>NMI<input type="text" name="nmi" value="'+esc(f.nmi)+'"></label>':'')+'</form>'+
        '<p>'+visible.length+' jobs</p><div class="adm-top" aria-label="Scroll register horizontally" tabindex="0"><div></div></div>'+
        '<div class="adm-scroll'+(project?' adm-project-register':key==='grid'?' adm-grid-register':'')+'" aria-label="'+esc(b.title)+' job register" tabindex="0">'+registerTable(key,b,visible,archive)+'</div>'+
        (!visible.length?'<p>No jobs match these filters.</p>':'')+'</div>';
      const form=panel.querySelector('.adm-search');
      const readFilters=bindMenus(form);
      form.onsubmit=e=>{e.preventDefault();filters.set(viewKey,{...defaults(),...readFilters(),search:form.elements.search.value.trim(),nmi:form.elements.nmi?.value.trim()||''});register();};
      form.querySelector('[data-clear]').onclick=()=>{filters.delete(viewKey);register();};
      panel.querySelectorAll('[data-project-status]').forEach(btn=>btn.onclick=()=>{
        const card=f.card===btn.dataset.projectStatus?'':btn.dataset.projectStatus;
        filters.set(viewKey,{...f,card,status:card||'All'});register();
      });
      panel.querySelectorAll('[data-status]').forEach(btn=>btn.onclick=()=>{filters.set(viewKey,{...f,status:statuses.length===1&&statuses[0]===btn.dataset.status?'All':btn.dataset.status});register();});
      panel.querySelectorAll('[data-milestone]').forEach(btn=>btn.onclick=()=>{
        const milestone=btn.dataset.milestone;
        filters.set(viewKey,{...f,milestone:f.milestone===milestone?'':milestone});
        register();
      });
      bindRegisterScroll(panel);
    }
    register();
  }catch(err){if(alive())panel.textContent=err.message;}
}

function mountApplicationRegister(panel,board,records,archive){
  const meter=board==='meter',title=meter?'Meter':'STC',summaryFor=meter?meterSummary:stcSummary,kpis=meter?meterKpis:stcKpis;
  const key=board+(archive?'-completed':'-current');
  const entries=records.filter(r=>eligible(r,board)).map(record=>({record,summary:summaryFor(record)}))
    .filter(({summary})=>summary.entry&&Boolean(summary.end)===archive);
  const years=[...new Set(entries.map(({summary})=>stcPeriod(summary.end).slice(0,4)).filter(Boolean))].sort().reverse();
  const retailers=[...new Set(entries.map(({summary})=>summary.Retailer).filter(Boolean))].sort();
  const systemTypes=[...new Set(entries.map(({summary})=>summary['System Type']).filter(Boolean))].sort();
  const initial=()=>({...defaults(),year:archive?(years[0]||defaults().year):defaults().year,system:'All'});
  const includes=(selected,value)=>multiValues(selected).includes('All')||multiValues(selected).includes(value);
  function render(){
    const f=filters.get(key)||initial();
    const matches=entries.filter(({record:r,summary:s})=>{
      const [year,month]=stcPeriod(archive?s.end:s.entry).split('-');
      const inRange=archive?includes(f.year,year):year<f.year||year===f.year&&includes(f.month,month);
      const fields=[nameOf(r),r.fields['Client Name'],r.fields.Location,r.fields['Contact 1'],r.fields['Contact 2']];
      const search=f.search.toLowerCase();
      const digits=search.replace(/\D/g,'');
      const phoneMatch=digits&&/^[+\d\s()-]+$/.test(search)&&[r.fields['Contact 1'],r.fields['Contact 2']].some(v=>String(v||'').replace(/\D/g,'').includes(digits));
      const criteria=meter?includes(f.retailer||'All',s.Retailer)&&(archive||includes(f.required||'All',s['Meter Required'])):includes(f.system,s['System Type']);
      return inRange&&criteria&&(phoneMatch||fields.some(v=>String(v||'').toLowerCase().includes(search)));
    });
    const visible=matches.filter(({summary})=>!f.card||kpis[f.card](summary));
    const cards=Object.entries(kpis).map(([label,test])=>{
      const clients=matches.filter(({summary})=>test(summary));
      const rows=clients.map(({record})=>{
        const name=esc(nameOf(record));
        return '<li><a href="'+link(board,record.id)+'" title="'+name+'">'+name+'</a></li>';
      }).join('');
      return '<div class="stc-kpi-card"><button type="button" data-kpi="'+esc(label)+'" aria-label="'+esc(label)+', '+clients.length+' projects" aria-pressed="'+(f.card===label)+'"><span>'+esc(label)+'</span><strong>'+clients.length+'</strong></button>'+
        '<div class="stc-kpi-list" tabindex="0" role="region" aria-label="'+esc(label)+' clients">'+(rows?'<ul>'+rows+'</ul>':'<p>No clients</p>')+'</div></div>';
    }).join('');
    const tabs='<nav class="adm-register-tabs" aria-label="'+title+' registers"><a href="'+link(board)+'" '+(archive?'':'aria-current="page"')+'>Current Year</a><a href="'+link(board)+(meter?'/completed-meters':'/completed-stcs')+'" '+(archive?'aria-current="page"':'')+'>Completed '+(meter?'Meters':'STCs')+'</a></nav>';
    const periodMenu=archive?filterMenu('year','Year',['All',...(years.length?years:[f.year])],f.year):filterMenu('month','Month',['All',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))],f.month);
    panel.innerHTML='<div class="adm">'+tabs+(archive?'':'<section class="stc-kpi-cards" aria-label="'+title+' totals">'+cards+'</section>')+
      '<form class="adm-search"><div class="adm-search-actions"><button>Submit</button><button type="button" data-clear>Clear</button></div>'+(meter?periodMenu+filterMenu('retailer','Retailer',['All',...retailers],f.retailer||'All'):'')+'<label>Client name, address or phone<input type="search" name="search" value="'+esc(f.search)+'"></label>'+
      (meter?(archive?'':filterMenu('required','Meter Required',['All',...meterRequirements],f.required||'All')):filterMenu('system','System Type',['All',...systemTypes],f.system)+periodMenu)+'</form><p>'+visible.length+' jobs</p>'+
      '<div class="adm-top" aria-label="Scroll register horizontally" tabindex="0"><div></div></div><div class="adm-scroll adm-stc-register" role="region" aria-label="'+title+' job register" tabindex="0">'+
      registerTable(board,boards[board],visible.map(e=>e.record),archive)+'</div>'+(!visible.length?'<p>No jobs match these filters.</p>':'')+'</div>';
    const form=panel.querySelector('form'),readFilters=bindMenus(form);
    form.onsubmit=e=>{e.preventDefault();filters.set(key,{...initial(),...readFilters(),search:form.elements.search.value.trim()});render();};
    form.querySelector('[data-clear]').onclick=()=>{filters.delete(key);render();};
    panel.querySelectorAll('[data-kpi]').forEach(button=>button.onclick=()=>{
      const label=button.dataset.kpi,strip=panel.querySelector('.stc-kpi-cards');
      const left=strip.scrollLeft,tops=Array.from(strip.querySelectorAll('.stc-kpi-list'),list=>list.scrollTop);
      filters.set(key,{...f,card:f.card===label?'':label});
      render();
      const cards=panel.querySelector('.stc-kpi-cards');
      cards.scrollLeft=left;
      cards.querySelectorAll('.stc-kpi-list').forEach((list,i)=>{list.scrollTop=tops[i];});
      cards.querySelector('[data-kpi="'+label+'"]').focus({preventScroll:true});
    });
    bindRegisterScroll(panel);
  }
  render();
}
