import {boards,work,currentStatus,eligible,inPeriod,value} from './admin-model.js';
import {crmYears,formatCrmDate} from './crm-standards.js';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const display=v=>Array.isArray(v)?v.join(', '):v??'';
export const field=(label,v)=>'<div class="adm-field"><small>'+esc(label)+'</small><strong>'+esc(display(v)||'Not given')+'</strong></div>';
export const select=(name,items,chosen)=>'<select name="'+esc(name)+'">'+items.map(v=>'<option '+(v===chosen?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>';
export const action=(operation,label,inputs='')=>'<form data-op="'+operation+'">'+inputs+'<button>'+esc(label)+'</button></form>';
export const confirmBox=text=>'<label><input required name="confirmed" type="checkbox" value="yes"> '+esc(text)+'</label>';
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
        }else content=b.detail(record,section);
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
