import {bindRegisterScroll} from './admin-board.js';
import {clientCardFields,openClientCard} from './project-client-card.js';
import {sydneyToday,dayPlus,teams} from './project-plan.js';
import {installStep} from './install-steps.js';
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
    const groupNames=['Team A','Team B'];
    const assigned=['Matt','Shane','Scott'].map(p=>v.people.includes(p)?p:'');
    for(const members of Object.values(teams))assigned.push(v.people.filter(p=>members.includes(p)).join(', '));
    const technicians=new Set([...Object.values(teams).flat(),'Pritom']);
    const crewSize=v.people.filter(person=>technicians.has(person)).length;
    const load=draft['Load Type']||(crewSize===3?'3':crewSize>3&&crewSize<=6?'3+'+(crewSize-3):'');
    const requests=draft.requests|| (groupNames.includes(draft['Pull Team'])?[{team:draft['Pull Team'],work:''}]:[]);
    const client='<button class="ps-name" data-pick="'+esc(r.id)+'" title="Open Job Schedule">'+esc(name)+'</button>';
    const dateCell='<td>'+esc(formatCrmDate(v.date))+'</td>';
    const main='<tr data-key="'+esc(key)+'"><td>'+client+'</td><td><button data-client="'+esc(r.id)+'" title="'+esc(info)+'">Details</button></td><td>'+esc(v.work)+'</td>'+dateCell+assigned.map(tickCell).join('')+'<td>'+select('Pull Team',groupNames,'')+'</td><td>'+esc(load)+'</td></tr>';
    return main+requests.map((request,i)=>'<tr class="ps-team-request" data-key="'+esc(key)+'"><td>'+esc(name)+'</td><td>Team request</td><td><input data-work="'+i+'" aria-label="Requested type of work" placeholder="Type of work" maxlength="120" value="'+esc(request.work)+'"></td>'+dateCell+'<td></td>'.repeat(3)+groupNames.map(t=>tickCell(t===request.team?t:'')).join('')+'<td>'+esc(request.team)+'</td><td></td></tr>').join('');
  }
  function tickCell(label){
    return '<td>'+(label?'<span class="ps-assigned" role="img" aria-label="'+esc(label)+' assigned" title="'+esc(label)+'">&#10003;</span>':'')+'</td>';
  }
  function save(){
    try{localStorage.setItem(storageKey,JSON.stringify(drafts));}
    catch{root.querySelector('[role=status]').textContent='Browser storage unavailable. Requests are held in this session.';}
  }
  function draw(){
    const body=[];
    for(let date=month+'-01';date.startsWith(month);date=dayPlus(date,1)){
      const entries=visits.filter(v=>v.date===date&&clients.has(v.job.id));
      if(entries.length)body.push(...entries.map(visitRow));
      else body.push('<tr class="ps-open-day"><td>—</td><td></td><td></td><td>'+esc(formatCrmDate(date))+'</td>'+ '<td></td>'.repeat(7)+'</tr>');
    }
    root.innerHTML='<h2>Front Jobs Pick</h2><div class="ps-tools"><label>Month<input type="month" value="'+esc(month)+'"></label><button type="button" data-queue>Job queue</button></div><div class="adm-top"><div></div></div><div class="adm-scroll ps-register ps-month-sheet" tabindex="0"><table><thead><tr>'+columns.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table></div><p role="status">Select a client to open Job Schedule. Pull Team requests are drafts saved in this browser.</p>';
    root.querySelector('[type=month]').onchange=e=>{if(e.target.value){month=e.target.value;draw();}};
    root.querySelector('[data-queue]').onclick=onQueue;
    root.querySelectorAll('[data-client]').forEach(b=>b.onclick=()=>openClientCard(root,clients.get(b.dataset.client)));
    root.querySelectorAll('[data-pick]').forEach(button=>button.onclick=async()=>{
      const record=clients.get(button.dataset.pick);
      button.disabled=true;
      try{
        if(installStep(record)==='front-jobs-pick'){
          const response=await fetch('/api/job-workspace/'+encodeURIComponent(record.id),{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({action:'front-jobs-pick',revision:record.revision})
          });
          if(!response.ok)throw Error((await response.json()).error||'Could not move client to Job Schedule.');
        }
        location.hash='install-management/job-scheduling/client/'+encodeURIComponent(record.id);
      }catch(error){button.disabled=false;root.querySelector('[role=status]').textContent=error.message;}
    });
    function requestsFor(key){
      const draft=drafts[key]??={};
      return draft.requests??=draft['Pull Team']?[{team:draft['Pull Team'],work:''}]:[];
    }
    root.querySelectorAll('[data-choice]').forEach(s=>s.onchange=()=>{
      if(!s.value)return;
      const key=s.closest('tr').dataset.key;
      const scroll=root.querySelector('.adm-scroll');
      const {scrollTop,scrollLeft}=scroll;
      const requests=requestsFor(key);
      requests.push({team:s.value,work:''});
      draw();
      const updated=root.querySelector('.adm-scroll');
      updated.scrollTo(scrollLeft,scrollTop);
      [...updated.querySelectorAll('[data-work]')].find(input=>input.closest('tr').dataset.key===key&&Number(input.dataset.work)===requests.length-1)?.focus();
      save();
    });
    root.querySelectorAll('[data-work]').forEach(input=>input.oninput=()=>{
      requestsFor(input.closest('tr').dataset.key)[Number(input.dataset.work)].work=input.value;
      save();
    });
    bindRegisterScroll(root);panel._adminResize=root._adminResize;
  }
  draw();
}
