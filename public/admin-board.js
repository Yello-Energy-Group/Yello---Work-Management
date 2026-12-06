import {boards,work,currentStatus,eligible,inPeriod,value} from './admin-model.js';
import {crmYears,formatCrmDate} from './crm-standards.js';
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
export const confirmBox=text=>'<label><input required name="confirmed" type="checkbox" value="yes"> '+esc(text)+'</label>';
import {stcGroups,stcSources,stcReady} from './admin-stc.js';
import {meterReasons,meterApplicationSources,meterRequestTypes,confirmationSources,meterRequired,meterAcknowledgement} from './grid-completion.js';
import {meterDates} from './admin-meter.js';
const filters=new Map();
const nameOf=r=>r.fields['Preferred Name']||r.fields['Client Name']||r.fields['Legal Name'];
const clientFields=r=>[['Name',nameOf(r)],['Contact',r.fields['Contact 1']],['Email',r.fields['Email 1']],['Address',r.fields.Location]];
const period=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'Australia/Sydney'}).formatToParts(new Date());
const defaults=()=>({year:period().find(p=>p.type==='year').value,month:period().find(p=>p.type==='month').value,status:'All',search:''});
const link=(k,id)=>'#'+k+'-management'+(id?'/job/'+encodeURIComponent(id):'');
function contacts(r){
  const [,phone,email,address]=clientFields(r);
  return [[phone,'tel:','☎'],[email,'mailto:','✉'],[address,'https://maps.google.com/?q=','⌖']].map(([[label,v],url,icon])=>v?'<a class="adm-contact" aria-label="'+label+'" title="'+esc(v)+'" href="'+url+encodeURIComponent(v)+'">'+icon+'</a>':'').join('');
}
async function api(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Could not load the job.');return result;
}
export async function mountAdmin(panel,key,id){
  const route=location.hash,b=boards[key],alive=()=>location.hash===route;
  panel.innerHTML='<p>Loading '+b.title+'…</p>';
  try{
    if(id){
      let {record}=await api('/api/clients/'+encodeURIComponent(id));if(!alive())return;
      if(!eligible(record,key))throw Error('The current order is awaiting approval.');
      let section=b.sections[0];
      function detail(){
        const w=work(record),endpoint='/api/clients/'+encodeURIComponent(id);
        let content;
        if(section==='Documents')content=record.documents.map(d=>'<p><a href="'+endpoint+'/documents/'+encodeURIComponent(d.id)+'">'+esc(d.label)+' · '+esc(d.name)+'</a></p>').join('')||'No documents saved.';
        else if(section==='Activity')content=record.events.filter(e=>e.source===b.title).reverse().map(e=>'<p>'+esc(formatCrmDate(e.at))+' · '+esc(e.person)+' · '+esc(e.action)+'</p>').join('')||'No board activity yet.';
        else if(key==='order')content='<div class="adm-fields">'+['Sale ID','System Type','Sale Date','Grid Provider','NMI'].map(k=>field(k,value(record,k))).join('')+'</div><a href="#sales-management/'+encodeURIComponent(id)+'">Open Sales record</a>'+(!w.approval?action('approve','Approve order',confirmBox('I have reviewed this sold order and its supporting documents.')):!w.welcome?action('welcome','Record welcome sent',confirmBox('The welcome email and SMS have been sent.')):'Welcome communication recorded.');
        else if(key==='grid'){
          const proof='<label>Attach proof<input required name="proof" type="file" accept=".pdf,.jpg,.jpeg,.png"></label>';
          content='<div class="adm-fields">'+b.columns.map(c=>field(c,b.value(record,c))).join('')+'</div>';
          if(!w.welcome)content+='<p>Waiting for the welcome email and SMS to be recorded in Order Management.</p>';
          else if(!w.grid?.gridApplied)content+=action('gridApplied','Record submitted application','<label>Work Type'+select('workType',['Standard','Complex'])+'</label>'+(/endeavour/i.test(record.fields['Grid Provider'])?'<label><input type="checkbox" name="australia" value="yes" required> Lodged from Australia</label>':'')+proof);
          else if(!w.grid.gridApproved)content+=action('gridApproved','Confirm Grid approval','<label>Approval Number<input name="number" maxlength="120"></label>'+proof.replace('Attach proof','Grid Approval Letter'));
          else if(!w.gridNotice)content+=action('notifyGrid','Record confirmation sent',confirmBox('The client’s Grid confirmation email and SMS have been sent.'));
        }else if(key==='stc'){
          content='<div class="adm-fields">'+stcGroups[section].map(label=>{
            const v=b.value(record,label),source=stcSources[label];
            return '<div>'+field(label,v)+'<small>'+esc(source==='What is this one?'?'Source to confirm':source)+'</small> '+(v?'<button data-copy="'+esc(display(v))+'">Copy</button>':'')+'</div>';
          }).join('')+'</div>';
          if(!stcReady(w))content+='<p>Waiting for Grid approval and the sent client confirmation.</p>';
          else if(section==='Designer & Installer')content+=action('electrician','Save allocation','<label>Allocated electrician'+select('electrician',['Matthew','Shane','Scott','Other'],w.stc?.electrician)+'</label><label>Other name<input name="other" maxlength="100"></label>'+(w.stc?.reference?'<label>Proof of BridgeSelect update<input required type="file" name="proof"></label>':''));
          else if(section==='STC Check'&&record.canEditStcAccounts&&w.stc?.reference){
            const dates=['STC Sign Date','STC Submission Date','STC Approved Date'].map(k=>'<label>'+k+'<input type="date" name="'+k+'" value="'+esc(w.stc[k])+'"></label>').join('');
            content+=action('accountsSTC','Save Accounts update',dates+'<label>Follow-up notes<textarea name="followUp">'+esc(w.stc.followUp)+'</textarea></label><label><input type="checkbox" name="traded" value="yes"> Confirm STC traded</label>');
          }else if(section==='STC Progress'){
            content+=action('createSTC','Save BridgeSelect record','<label>Application reference<input required name="reference" maxlength="150" value="'+esc(w.stc?.reference)+'"></label><label>Supporting evidence<input required type="file" name="proof" accept=".jpg,.jpeg,.png,.pdf"></label>');
            if(w.stc?.reference&&!w.stc.notified)content+=action('notifySTC','Record client notification',confirmBox('The third client notification and SMS have been sent.'));
          }
        }else if(key==='meter'){
          const d=meterDates(record),m=w.meter||{};
          content='<div class="adm-fields">'+b.columns.map(c=>field(c,b.value(record,c))).join('')+'</div>';
          if(!d.installDate||!d.paymentDate||!w.grid?.gridApproved)content+='<p>Waiting for Grid approval, installation completion from Projects and payment confirmation from Accounts.</p>';
          else if(section==='Confirmation'&&!m.installConfirmed)content+=action('confirmMeter','Save acknowledgement','<label>Existing PV'+select('existingPV',['Choose','yes','no'])+'</label>'+meterReasons.map((reason,i)=>'<label><input type="checkbox" name="'+(i?'phase':'analog')+'" value="'+esc(reason)+'"> '+esc(reason)+'</label>').join('')+confirmBox(meterAcknowledgement));
          else if(section==='Meter application'&&!m.installConfirmed)content+='<p>Complete Confirmation before recording meter work.</p>';
          else if(section==='Meter application'&&!m.closed){
            if(meterRequired(m)&&!m.meterApplied)content+=action('applyMeter','Record submission','<label>Meter apply date<input required type="date" name="appliedDate"></label><label>Application source'+select('applicationSource',meterApplicationSources)+'</label><label>Type of request'+select('requestType',meterRequestTypes)+'</label><label>Meter install date<input type="date" name="meterInstallDate"></label><label>Meter Work Proof<input required type="file" name="proof" accept=".png,.jpg,.jpeg,.pdf"></label>');
            else content+=action('finishMeter','Confirm completion','<label>Confirmation source'+select('source',confirmationSources)+'</label>'+(m.meterApplied?'<label>Confirmed meter install date<input required type="date" name="meterDate"></label>':'<p>Existing PV exemption · confirm with retailer or platform.</p>')+'<label>Confirmation details<input required name="details" maxlength="1000"></label>');
          }
        }
        const notes=(w.notes||[]).filter(n=>n.board===key&&n.section===section).reverse();
        panel.innerHTML='<div class="adm"><a href="'+link(key)+'">← '+b.title+'</a><header class="adm-hero"><strong>'+esc(nameOf(record))+'</strong><span>'+contacts(record)+'</span></header><div class="adm-detail"><aside><nav>'+b.sections.map((s,i)=>'<button data-section="'+i+'" aria-pressed="'+(s===section)+'">'+(i+1)+'　'+esc(s)+'</button>').join('')+'</nav><h3>Job details</h3>'+field('Status',currentStatus(record,key))+clientFields(record).map(([k,v])=>field(k,v)).join('')+'</aside><article><h3>'+esc(section)+'</h3>'+content+'<section><h3>Notes</h3>'+action('note','Save note','<textarea name="note" aria-label="Section note" maxlength="3000" required></textarea>')+'<h4>Saved notes</h4>'+ (notes.map(n=>'<p>'+esc(n.note)+'<br><small>'+esc(n.actor)+' · '+esc(formatCrmDate(n.at))+'</small></p>').join('')||'No saved notes yet.')+'</section><p role="status"></p></article></div></div>';
        panel.querySelectorAll('[data-section]').forEach(btn=>btn.onclick=()=>{section=b.sections[Number(btn.dataset.section)];detail();});
        panel.querySelectorAll('[data-op]').forEach(form=>form.onsubmit=async e=>{
          e.preventDefault();const button=form.querySelector('button');button.disabled=true;
          try{
            const data=Object.fromEntries(new FormData(form));
            if(data.proof instanceof File && data.proof.size){
              if(data.proof.size>5*1024*1024)throw Error('Choose a file smaller than 5 MB.');
              const file=data.proof;const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
              const upload=await api(endpoint+'/documents',{name:file.name,label:'Other',content,revision:record.revision});
              record=upload.record;data.proof=record.documents.at(-1).id;
            }else delete data.proof;
            const result=await api(endpoint,{...data,action:'admin-work',board:key,operation:form.dataset.op,section,revision:record.revision});
            if(alive()){record=result.record;detail();panel.querySelector('[role=status]').textContent='Saved.';}
          }catch(err){if(alive()){panel.querySelector('[role=status]').textContent=err.message;button.disabled=false;}}
        });
        panel.querySelectorAll('[data-copy]').forEach(btn=>btn.onclick=async()=>{try{await navigator.clipboard.writeText(btn.dataset.copy);btn.textContent='Copied';}catch{panel.querySelector('[role=status]').textContent='Select and copy the displayed value.';}});
      }
      detail();return;
    }
    const {records}=await api('/api/clients');if(!alive())return;
    const rows=records.filter(r=>eligible(r,key));
    function register(){
      const f=filters.get(key)||defaults(),options=['All',...b.statuses];
      const matches=rows.filter(r=>inPeriod(r,key,f.year,f.month)&&[nameOf(r),r.fields['Sale ID'],r.fields['Email 1']].some(v=>String(v||'').toLowerCase().includes(f.search.toLowerCase())));
      const visible=matches.filter(r=>f.status==='All'||currentStatus(r,key)===f.status);
      const cols=b.columns,cell=(r,c)=>b.value?b.value(r,c):value(r,c);
      panel.innerHTML='<div class="adm"><header class="adm-hero"><strong>'+b.title+'</strong></header><section class="adm-kpis">'+b.statuses.map(s=>'<button data-status="'+esc(s)+'"><span>'+esc(s)+'</span><strong>'+matches.filter(r=>currentStatus(r,key)===s).length+'</strong></button>').join('')+'</section><form class="adm-search"><label>Year'+select('year',['All',...crmYears(rows.map(r=>String(value(r,'Sale Date')).slice(0,4)))],f.year)+'</label><label>Month'+select('month',['All',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))],f.month)+'</label><label>Status'+select('status',options,f.status)+'</label><label>Client name, email or sale ID<input name="search" value="'+esc(f.search)+'"></label><button>Submit</button><button type="button" data-clear>Clear</button></form><p>'+visible.length+' jobs</p><div class="adm-top" aria-label="Scroll register horizontally" tabindex="0"><div></div></div><div class="adm-scroll" tabindex="0"><table><thead><tr><th>Client details</th><th colspan="'+(cols.length+1)+'">'+b.title+'</th></tr><tr>'+['Client Name','Status',...cols].map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+visible.map(r=>'<tr><td><div><a href="'+link(key,r.id)+'" title="'+esc(nameOf(r))+'">'+esc(nameOf(r))+'</a><span>'+contacts(r)+'</span></div></td>'+[currentStatus(r,key),...cols.map(c=>cell(r,c))].map(v=>'<td><span>'+esc(display(v)||'Not given')+'</span></td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(!visible.length?'<p>No jobs match these filters.</p>':'')+'</div>';
      const form=panel.querySelector('.adm-search');
      form.onsubmit=e=>{e.preventDefault();filters.set(key,Object.fromEntries(new FormData(form)));register();};
      form.querySelector('[data-clear]').onclick=()=>{filters.delete(key);register();};
      panel.querySelectorAll('[data-status]').forEach(btn=>btn.onclick=()=>{filters.set(key,{...f,status:f.status===btn.dataset.status?'All':btn.dataset.status});register();});
      const top=panel.querySelector('.adm-top'),scroll=panel.querySelector('.adm-scroll');top.firstChild.style.width=scroll.scrollWidth+'px';top.onscroll=()=>scroll.scrollLeft=top.scrollLeft;scroll.onscroll=()=>top.scrollLeft=scroll.scrollLeft;
    }
    register();
  }catch(err){if(alive())panel.textContent=err.message;}
}
