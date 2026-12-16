import {bridgeFindings} from './crossover-policy.js';
import {esc,bindRegisterScroll} from './admin-board.js';
import {formatCrmDate,crmYear} from './crm-standards.js';

let timer;
export function watchReviews(){
  clearInterval(timer);
  const nav=document.querySelector('#workspace-navigation');
  async function refresh(){
    if(document.hidden)return;
    try{
      const response=await fetch('/api/systems-inbox');
      if(!response.ok)return;
      const {count}=await response.json();
      let badge=nav.querySelector('.review-alert');
      if(!count){badge?.remove();return;}
      if(!badge){
        badge=document.createElement('a');
        badge.className='review-alert';
        badge.href='#dashboards/systems';
        badge.setAttribute('role','status');
        nav.querySelector('[href="#systems-management"]')?.after(badge);
      }
      badge.textContent=count+' awaiting Systems review';
    }catch{/* Keep the last known count if offline. */}
  }
  refresh();timer=setInterval(refresh,30000);
}
const month=()=>new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',month:'2-digit'}).format(new Date());
const options=values=>values.map(v=>'<option>'+esc(v)+'</option>').join('');
export async function mountTraining(panel){
  const route=location.hash;
  try{
    const res=await fetch('/api/clients'),{records}=await res.json();
    if(location.hash!==route)return;
    if(!res.ok)throw Error('Unable to load training records.');
    const rows=[],checks=[];
    for(const r of records){
      const findings=bridgeFindings(r).filter(f=>!f.revision);
      const training=r.crossover?.training||r.myTraining||[];
      for(const t of training)rows.push({...t,r,issue:findings.find(f=>f.id===t.id),trained:true});
      if(!r.canVerifyFindings)continue;
      for(const f of findings)if(!training.some(t=>t.id===f.id))rows.push({...f,r,issue:f});
      for(const c of r.crossover?.checkHistory||[]){
        if(checks.some(e=>e.r===r&&e.key===c.key))continue;
        checks.push({...c,r,failed:findings.some(f=>f.key===c.key&&f.at<=c.at)});
      }
    }
    rows.sort((a,b)=>a.at.localeCompare(b.at));
    const prior=new Map();
    for(const t of rows){
      const k=JSON.stringify([t.employee?.toLowerCase(),t.team,t.category?.toLowerCase()]);
      t.prior=prior.get(k);
      if(t.trained)prior.set(k,t);
    }
    const years=[...new Set([String(crmYear()),...rows.map(t=>new Intl.DateTimeFormat('en-AU',{year:'numeric',timeZone:'Australia/Sydney'}).format(new Date(t.at)))])];
    panel.innerHTML='<div class="adm"><section class="adm-kpis"></section><form class="adm-search"><label>Year<select name="year">'+options([...years,'All'])+'</select></label><label>Month<select name="month">'+options(['All',...Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))])+'</select></label><label>Employee, client or category<input type="search" name="query"></label><button class="sales-button">Clear</button></form><p role="alert"></p><div class="adm-top"><div></div></div><div class="adm-scroll"><table><thead><tr><th colspan="3">Assignment</th><th colspan="4">Follow-up</th></tr><tr>'+['Client','Status','Employee','Department','Category','Trained by','Date'].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody></tbody></table></div><section class="bridge-findings"></section><details><summary>Review performance · all dates</summary><div class="sys-evidence"></div></details></div>';
    const form=panel.querySelector('form'),detail=panel.querySelector('.bridge-findings');
    form.elements.month.value=month();
    function draw(){
      const {year,month,query}=Object.fromEntries(new FormData(form));
      const list=rows.filter(t=>{
        const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t.at));
        return (year==='All'||year===date.slice(0,4))&&(month==='All'||month===date.slice(5,7))&&
          [t.employee,t.r.fields['Preferred Name'],t.category,t.team].join(' ').toLowerCase().includes(query.trim().toLowerCase());
      }).reverse();
      const open=t=>t.issue&&t.issue.status!=='Verified';
      const cards=[['Training',list.filter(t=>t.trained)],['Awaiting acknowledgement',list.filter(t=>t.trained&&!t.ack)],['Open corrections',list.filter(open)],['Repeat after training',list.filter(t=>t.prior)]];
      panel.querySelector('.adm-kpis').innerHTML=cards.map(([label,items])=>'<button type="button"><span>'+label+'</span><strong>'+items.length+'</strong></button>').join('');
      function show(items){
        detail.replaceChildren();
        panel.querySelector('tbody').innerHTML=items.map(t=>'<tr><td><button data-id="'+esc(t.id)+'">'+esc(t.r.fields['Preferred Name'])+'</button></td><td>'+esc(open(t)?t.issue.status:t.ack?'Acknowledged':t.trained?'Training given':'Verified')+'</td><td>'+esc(t.employee)+'</td><td>'+esc(t.team)+'</td><td>'+esc(t.category||t.key)+'</td><td>'+esc(t.trained?t.by:'—')+'</td><td>'+formatCrmDate(t.at)+'</td></tr>').join('')||'<tr><td colspan="7">No records for this filter.</td></tr>';
        bindRegisterScroll(panel);
      }
      panel.querySelectorAll('.adm-kpis button').forEach((b,i)=>b.onclick=()=>show(cards[i][1]));
      show(list);
    }
    function openRow(t){
      detail.innerHTML='<h3>'+esc(t.employee)+' · '+esc(t.r.fields['Preferred Name'])+'</h3><p>'+esc(t.note)+'</p>'+
        (t.trained?'<p>Correct procedure · '+esc(t.procedure)+'</p><p>Training notes · '+esc(t.training)+'</p>':'')+
        (t.prior?'<button class="sales-button" data-original>Previous training · '+formatCrmDate(t.prior.at)+'</button>':'')+
        (t.ack?'<p>Acknowledged by '+esc(t.ack.by)+' · '+formatCrmDate(t.ack.at)+'</p>':t.r.myTraining?.some(v=>v.id===t.id)?'<button class="sales-button" data-ack>Acknowledge training</button>':'')+
        (t.r.canVerifyFindings?'<a class="sales-button" href="#job-crossover-check/'+encodeURIComponent(t.r.id)+'/check-'+t.key+'">Open check</a>':'');
      detail.querySelector('[data-original]')?.addEventListener('click',()=>openRow(t.prior));
      detail.querySelector('[data-ack]')?.addEventListener('click',async()=>{
        const res=await fetch('/api/clients/'+encodeURIComponent(t.r.id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'crossover-ack',id:t.id,revision:t.r.revision})});
        if(location.hash!==route)return;
        if(res.ok)mountTraining(panel);else panel.querySelector('[role=alert]').textContent=(await res.json()).error;
      });
      detail.scrollIntoView({block:'nearest'});
    }
    panel.querySelector('tbody').onclick=e=>{const t=rows.find(t=>t.id===e.target.dataset.id);if(t)openRow(t);};
    form.oninput=draw;form.onsubmit=e=>{e.preventDefault();form.reset();draw();};draw();
    const selected=rows.find(t=>t.id===route.split('/')[1]);
    if(selected){form.elements.year.value='All';form.elements.month.value='All';draw();openRow(selected);}
    const stats=panel.querySelector('.sys-evidence'),counts=new Map(),employees=new Map(),times=[];
    for(const t of rows){
      const k=t.team+' · '+(t.category||t.key);
      counts.set(k,(counts.get(k)||0)+1);
      const end=t.issue?.history?.find(h=>h.action==='Verified');
      if(end)times.push((Date.parse(end.at)-Date.parse(t.at))/3600000);
    }
    for(const c of checks){
      const user=c.employee||'Unassigned';
      const a=employees.get(user)||[0,0];a[0]+=Number(!c.failed);a[1]++;employees.set(user,a);
    }
    const acknowledged=rows.filter(t=>t.ack),repeated=acknowledged.filter(t=>rows.some(u=>u.prior===t&&u.at>t.ack.at));
    stats.textContent=['Acknowledged training with a later repeat · '+repeated.length+' of '+acknowledged.length,'Average time to verification · '+(times.length?(times.reduce((a,b)=>a+b)/times.length).toFixed(1)+' h':'—'),
      ...Array.from(employees,([name,[pass,total]])=>name+' · first pass '+Math.round(pass/total*100)+'% ('+total+' reviewed)'),
      ...Array.from(counts,([key,n])=>key+' · '+n)].join('\n');
  }catch(error){if(location.hash===route)panel.textContent=error.message;}
}
