import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {sydneyToday,dayPlus,teams} from './project-plan.js';
import {formatCrmDate} from './crm-standards.js';

const columns=['Client Name','Client Details','Type of Work','Date for Month','Matt','Shane','Scott','Team A','Team B','Pull Team','Load Type'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='front-jobs-pick:team-drafts:v1';
function select(label,values,current){
  return '<select aria-label="'+label+'" data-choice="'+label+'"><option value="">Choose</option>'+values.map(v=>'<option'+(v===current?' selected':'')+'>'+v+'</option>').join('')+'</select>';
}
export function renderTeamPlanner(panel,root,records,visits,onQueue){
  let month=sydneyToday().slice(0,7);
  let drafts={};
  try{drafts=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}
  const clients=new Map(records.map(r=>[r.id,r]));
  function visitRow(v){
    const r=clients.get(v.job.id), name=r.fields['Client Name']||r.fields['Preferred Name'];
    const key=JSON.stringify([r.id,v.date,v.work]),draft=drafts[key]||{};
    const info=clientCardFields(r).map(([label,value])=>label+': '+(value||'Not recorded')).join('\n');
    const resources=['Matt','Shane','Scott'].map(p=>v.people.includes(p)?p:'—');
    for(const group of Object.values(teams))resources.push(v.people.filter(p=>group.includes(p)).join(', ')||'—');
    return '<tr data-key="'+esc(key)+'"><td><button class="ps-name" data-client="'+esc(r.id)+'">'+esc(name)+'</button></td><td><button data-client="'+esc(r.id)+'" title="'+esc(info)+'">Details</button></td><td>'+esc(v.work)+'</td><td>'+esc(formatCrmDate(v.date))+'</td>'+resources.map(value=>'<td>'+esc(value)+'</td>').join('')+'<td>'+select('Pull Team',['Team A','Team B'],draft['Pull Team'])+'</td><td>'+select('Load Type',['3','3+1','3+2','3+3'],draft['Load Type'])+'</td></tr>';
  }
  function draw(){
    const body=[];
    for(let date=month+'-01';date.startsWith(month);date=dayPlus(date,1)){
      const entries=visits.filter(v=>v.date===date&&clients.has(v.job.id));
      if(entries.length)body.push(...entries.map(visitRow));
      else body.push('<tr class="ps-open-day"><td>—</td><td></td><td></td><td>'+esc(formatCrmDate(date))+'</td>'+ '<td></td>'.repeat(7)+'</tr>');
    }
    root.innerHTML='<h2>Front Jobs Pick</h2><div class="ps-tools"><label>Month<input type="month" value="'+esc(month)+'"></label><button type="button" data-queue>Job queue</button></div><div class="adm-top"><div></div></div><div class="adm-scroll ps-register ps-month-sheet" tabindex="0"><table><thead><tr>'+columns.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table></div><p role="status">Pull Team and Load Type are planning drafts saved in this browser.</p>';
    root.querySelector('[type=month]').onchange=e=>{if(e.target.value){month=e.target.value;draw();}};
    root.querySelector('[data-queue]').onclick=onQueue;
    root.querySelectorAll('[data-client]').forEach(b=>b.onclick=()=>openClientCard(root,clients.get(b.dataset.client)));
    root.querySelectorAll('[data-choice]').forEach(s=>s.onchange=()=>{
      const key=s.closest('tr').dataset.key;
      drafts[key]={...drafts[key],[s.dataset.choice]:s.value};
      try{localStorage.setItem(storageKey,JSON.stringify(drafts));}catch{root.querySelector('[role=status]').textContent='Draft is visible for this session only.';}
    });
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
}
