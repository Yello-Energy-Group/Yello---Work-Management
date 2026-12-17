import {esc} from './admin-board.js';
import {sydneyToday,dayPlus} from './project-plan.js';

const dateLabel=(date,options={day:'numeric',month:'short'})=>new Date(date+'T12:00:00Z').toLocaleDateString('en-AU',{...options,timeZone:'UTC'});
const options=(list,key)=>list.map(([v,label])=>'<option value="'+esc(v)+'" '+(v===key?'selected':'')+'>'+esc(label)+'</option>').join('');
const person=t=>t.r.fields['Preferred Name']||t.r.fields['Client Name']||t.r.fields['Sale ID'];
const button=(action,label,id='')=>'<button type="button" data-do="'+action+'" data-id="'+esc(id)+'">'+label+'</button>';
const boardLinks={admin:[['order-management','Orders'],['grid-management','Grid'],['stc-management','STC'],['meter-management','Meter']],
  systems:[['job-crossover-check','Cross Bridge'],['training','Training']],projects:[['install-management/front-jobs-pick','Front Jobpack'],['install-management/job-scheduling','Job Schedule']],
  finance:[['payment-management/client-ready','Client Ready'],['inventory-management','Inventory']]};

const categories=['General','Client follow-up','Internal','Meetings','Training','Important','Ideas'];
const categoryOf=item=>item?.category||'General';
const progress=[['Open','To do'],['In progress','Working on it'],['Waiting','Waiting'],['Completed','Completed']];
const progressLabel=status=>progress.find(([id])=>id===status)?.[1]||status;
const tag=(label,important=false)=>'<span class="pw-tag'+(important?' important':'')+'">'+esc(label)+'</span>';
const groupButton=(action,id,label,count,selected)=>'<button data-do="'+action+'" data-id="'+esc(id)+'" aria-pressed="'+(id===selected)+'">'+esc(label)+' '+count+'</button>';

export function personalWorkspace(root,selectPane){
  const side=root.querySelector('.personal'),find=s=>side.querySelector(s);
  let data,rows=[],scope,key,day=sydneyToday(),filter='Mine',noteGroup='',note,timer,serial=0;
  let queue=Promise.resolve();
  side.innerHTML=`
    <div class="pw-title"><strong>My workspace</strong><small></small></div>
    <small class="pw-preview" hidden>Shared preview account · Use sample notes only</small>
    <p role="status" hidden></p>
    <section class="pw-alerts" hidden></section>
    <section><header><h3>Calendar</h3>${button('event','+ Event')}</header>
      <div class="pw-month">${button('prev','‹')}<b></b>${button('today','Today')}${button('next','›')}</div>
      <div class="pw-days"></div><div class="pw-list pw-agenda"></div></section>
    <section class="pw-task-panel"><header><h3>My tasks</h3>${button('task','+ Task')}</header>
      <div class="pw-tabs"></div><div class="pw-list pw-tasks"></div></section>
    <section class="pw-note-panel"><header><h3>Private notepad</h3>${button('new','+ Note')}</header>
      <div class="pw-pad"><div class="pw-tools"><label>Category <input data-category list="pw-categories" maxlength="32" placeholder="Choose or type"></label><datalist id="pw-categories"></datalist></div><textarea maxlength="5000" aria-label="Private note" placeholder="Write a note…"></textarea>
      <div class="pw-tools"><small aria-live="polite">Auto-save</small>${button('pin','Pin')}${button('convert','Create task')}</div>
      <input type="search" aria-label="Search notes" placeholder="Search notes"></div><div class="pw-tabs pw-groups"></div><div class="pw-list pw-notes"></div></section>
    <section hidden><header><h3>Upcoming deadlines</h3></header><div class="pw-list pw-deadlines"></div></section>
    <section><header><h3>Quick links</h3></header><nav></nav></section>
    <dialog aria-label="Workspace editor"></dialog>`;
  const pad=find('textarea'),msg=find('[role=status]'),dialog=find('dialog'),search=find('[type=search]');
  const category=find('[data-category]');
  category.onfocus=()=>category.select();
  category.oninput=()=>{if(pad.value.trim())pad.oninput();};
  const feedback=text=>{msg.hidden=!text;msg.textContent=text;};
  const summary=text=>find('.pw-tools small').textContent=text;
  const items=kind=>data.items.filter(i=>i.kind===kind);
  const mine=t=>t.assignee===data.actor;
  const linked=url=>rows.some(r=>r.url===url);
  const taskLink=t=>t.url&&linked(t.url)?'<a href="'+esc(t.url)+'">Open record ↗</a>':'';
  async function request(input){
    const res=await fetch('/api/personal-workspace',input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),keepalive:true}:{cache:'no-store'});
    if(res.status===403&&!input){side.hidden=true;delete root.dataset.personal;return;}
    const result=await res.json();
    if(!res.ok)throw Error(result.error||'Could not load workspace.');
    return result;
  }
  function save(input){
    ++serial;
    const op=queue.then(async()=>{
      const result=await request(input);
      data=result;
      if(!root.isConnected)return;
      feedback('');draw();
    });
    queue=op.catch(e=>feedback(e.message));
    return op;
  }
  function openNote(item){
    note=item?{...item,savedPin:item.pinned}:{kind:'note',id:crypto.randomUUID(),version:0,pinned:false,text:''};
    category.value=item?categoryOf(item):noteGroup||'General';
    pad.value=note.text;
    find('[data-do=pin]').textContent=note.pinned?'Unpin':'Pin';
    summary(item?'Saved':'Auto-save');
  }
  function flush(){
    clearTimeout(timer);timer=null;
    if(!note||!pad.value.trim())return Promise.resolve();
    const draft=note,text=pad.value.trim(),pinned=note.pinned,group=category.value.trim()||'General';
    if(group===categoryOf(draft)&&text===draft.text&&pinned===draft.savedPin&&draft.version)return Promise.resolve();
    summary('Saving…');
    const op=queue.then(async()=>{
      const result=await request({...draft,text,pinned,category:group});
      draft.version=result.items.find(i=>i.id===draft.id).version;
      draft.text=text;draft.savedPin=pinned;draft.category=group;
      if(note===draft&&noteGroup)noteGroup=group;
      data=result;
      if(root.isConnected){if(note===draft&&!timer)summary('Saved');drawNotes();}
    });
    ++serial;
    queue=op.catch(e=>{summary('Unsaved');feedback(e.message);});
    return op;
  }
  pad.oninput=()=>{
    clearTimeout(timer);
    summary(pad.value.trim()?'Saving…':note.version?'Saved copy kept':'Auto-save');
    timer=setTimeout(()=>flush().catch(()=>{}),500);
  };
  function counts(){
    if(!data)return;
    root.querySelectorAll('[data-personal-count]').forEach(el=>{
      el.textContent=el.dataset.personalCount==='notes'?items('note').length:items('task').filter(t=>mine(t)&&!t.completed).length;
    });
  }
  function drawNotes(){
    counts();
    const notes=items('note'),q=search.value.trim().toLowerCase();
    const labels=[...new Set([...categories,...data.items.filter(i=>i.category).map(categoryOf)])];
    find('#pw-categories').innerHTML=options(labels.map(c=>[c,c]),'');
    const matching=notes.filter(n=>(categoryOf(n)+' '+n.text).toLowerCase().includes(q));
    find('.pw-groups').innerHTML=groupButton('group','','All notes',matching.length,noteGroup)+
      labels.filter(c=>notes.some(n=>categoryOf(n)===c)).map(c=>groupButton('group',c,c,matching.filter(n=>categoryOf(n)===c).length,noteGroup)).join('');
    find('.pw-notes').innerHTML=matching.filter(n=>!noteGroup||categoryOf(n)===noteGroup)
      .sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updated.localeCompare(a.updated))
      .map(n=>button('note',tag(categoryOf(n),categoryOf(n)==='Important')+'<span class="pw-summary">'+(n.pinned?'★ ':'')+esc(n.text.slice(0,100))+'</span>',n.id)).join('')||'<small>'+(q?'No matching notes':'Your saved notes will appear here.')+'</small>';
  }
  search.oninput=drawNotes;
  function row(title,sub,controls='',cls='',labels=''){
    return '<div class="pw-row '+cls+'"><div><b>'+esc(title)+'</b><small>'+esc(sub)+'</small>'+labels+'</div>'+controls+'</div>';
  }
  function draw(){
    const today=sydneyToday(),tasks=items('task'),active=tasks.filter(t=>!t.completed),own=active.filter(mine);
    const auto=rows.filter(t=>!t.done&&(t.notification||t.risk||t.today));
    const alerts=tasks.filter(t=>t.creator===data.actor&&!mine(t)&&t.completed&&!t.ack);
    const due=own.filter(t=>t.date<=today||t.reminder&&t.reminder<=today||t.creator!==data.actor&&t.status==='Open');
    const notifications=find('.pw-alerts');
    notifications.hidden=!alerts.length&&!due.length;
    notifications.innerHTML='<header><h3>Reminders</h3></header><div class="pw-list">'+
      alerts.map(t=>row(t.text,'Completed by '+t.assignee,button('ack','Dismiss',t.id))).join('')+
      due.map(t=>row(t.text,t.date<today?'Overdue · '+dateLabel(t.date):(t.creator!==data.actor?'Assigned · ':'')+'Due '+dateLabel(t.date),button('show','View',t.id),t.date<today?'late':'')).join('')+'</div>';
    find('.pw-title small').textContent=dateLabel(today,{weekday:'short',day:'numeric',month:'short'});
    const groups=[
      ['Mine','My tasks',own],
      ...progress.slice(0,3).map(([id,label])=>[id,label,own.filter(t=>t.status===id)]),
      ['Important','Important',own.filter(t=>t.priority==='High')],
      ['Board','Board',auto],['Sent','Sent',active.filter(t=>!mine(t))],
      ['Done','Completed',tasks.filter(t=>t.completed)]
    ];
    find('.pw-task-panel .pw-tabs').innerHTML=groups.map(([id,label,list])=>groupButton('filter',id,label,list.length,filter)).join('');
    const taskRows=(groups.find(([id])=>id===filter)?.[2]||own).slice()
      .sort((a,b)=>a.date.localeCompare(b.date)||['High','Normal','Low'].indexOf(a.priority)-['High','Normal','Low'].indexOf(b.priority));
    const source=t=>'<a class="pw-source" href="'+esc(t.url)+'">'+row(person(t),t.next+' · '+t.area,'↗',t.risk?'late':'')+'</a>';
    find('.pw-tasks').innerHTML=(filter==='Board'?auto.map(source):taskRows.map(t=>
      row(t.text,[progressLabel(t.status),!t.completed&&t.date<today?'Overdue':'',dateLabel(t.date),t.priority==='High'?'Important':t.priority,
        !mine(t)?'To '+t.assignee:t.creator!==data.actor?'From '+t.creator:''].filter(Boolean).join(' · '),
        '<div class="pw-controls">'+taskLink(t)+(t.creator===data.actor&&!t.completed?button('edit','Edit',t.id):'')+
        (mine(t)?'<select aria-label="Status for '+esc(t.text)+'" data-task="'+t.id+'">'+options(progress,t.status)+'</select>':'')+'</div>',
        !t.completed&&t.date<today?'late':'',tag(categoryOf(t),categoryOf(t)==='Important')))).join('')||'<small>No tasks in this list.</small>';
    const start=day.slice(0,7)+'-01',offset=(new Date(start).getUTCDay()+6)%7;
    const agenda=[...items('event'),...own,...rows.filter(t=>!t.done&&t.date)];
    const dates=new Set(agenda.map(i=>i.date));
    find('.pw-month b').textContent=dateLabel(day,{month:'long',year:'numeric'});
    find('.pw-days').innerHTML=['M','T','W','T','F','S','S'].map(v=>'<small>'+v+'</small>').join('')+'<i></i>'.repeat(offset)+
      Array.from({length:31},(_,i)=>dayPlus(start,i)).filter(d=>d.slice(0,7)===start.slice(0,7)).map(d=>
        '<button data-do="day" data-id="'+d+'" aria-label="'+d+'" aria-pressed="'+(day===d)+'" class="'+(dates.has(d)?'marked ':'')+(d===today?'today':'')+'">'+Number(d.slice(-2))+'</button>').join('');
    find('.pw-agenda').innerHTML='<small>'+dateLabel(day,{weekday:'long',day:'numeric',month:'short'})+' · Sydney</small>'+
      (agenda.filter(i=>i.date===day).sort((a,b)=>(a.time||'99').localeCompare(b.time||'99')).map(i=>i.r?source(i):
        row(i.text,i.time||'Task due',taskLink(i)+button(i.time?'edit':'show',i.time?'Edit':'View',i.id))).join('')||'<small>Nothing scheduled</small>');
    find('.pw-deadlines').innerHTML=own.filter(t=>t.date>today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5)
      .map(t=>row(t.text,dateLabel(t.date)+' · '+t.priority,button('show','View',t.id))).join('');
    find('.pw-deadlines').parentElement.hidden=!find('.pw-deadlines').childElementCount;
    find('nav').innerHTML=(boardLinks[key]||Object.values(boardLinks).flat()).map(([url,label])=>'<a href="#'+url+'">'+label+'</a>').join('');
    drawNotes();
  }
  function editor(kind,item,initial=''){
    const event=kind==='event';
    const records=new Map(rows.map(t=>[t.url,person(t)+' · '+t.area]));
    if(item?.url&&!records.has(item.url))records.set(item.url,'Previous record');
    dialog.innerHTML='<form><h3>'+(item?'Edit ':'New ')+(event?'event':'task')+'</h3>'+
      '<label>Title<input name="text" required maxlength="250" value="'+esc(item?.text||initial.slice(0,250))+'"></label>'+
      '<label>'+(event?'Date':'Due date')+'<input type="date" name="date" required value="'+(item?.date||day)+'"></label>'+
      (event?'<label>Time in Sydney<input type="time" name="time" required value="'+(item?.time||'09:00')+'"></label>':
        '<label>Category<input list="pw-categories" name="category" required maxlength="32" value="'+esc(initial?category.value.trim()||'General':categoryOf(item))+'"></label>'+
        '<label>Assign to<select name="assignee">'+options(data.people.map(p=>[p.id,p.label]),item?.assignee||data.actor)+'</select></label>'+
        '<label>Priority<select name="priority">'+options([['Normal','Normal'],['High','Important'],['Low','Low']],item?.priority)+'</select></label>'+
        '<label>Remind assignee on<input type="date" name="reminder" value="'+(item?.reminder||'')+'"></label>')+
      '<label>Linked client and board<select name="url">'+options([['','No link'],...records],item?.url)+'</select></label>'+
      '<p role="alert"></p><div>'+button('cancel','Cancel')+' <button type="submit">Save '+(event?'event':'task')+'</button></div></form>';
    dialog.showModal();
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();
      const input={id:item?.id||crypto.randomUUID(),version:item?.version||0,kind,...Object.fromEntries(new FormData(e.target))};
      e.submitter.disabled=true;
      try{
        await save(input);
        day=input.date;
        if(!event){filter=mine(input)?'Mine':'Sent';selectPane('tasks');}
        dialog.close();draw();
      }catch(err){dialog.querySelector('p').textContent=err.message;}
      finally{e.submitter.disabled=false;}
    };
  }
  side.onchange=async e=>{
    if(!e.target.dataset.task)return;
    const task=data.items.find(i=>i.id===e.target.dataset.task);
    e.target.disabled=true;
    try{await save({...task,action:'status',status:e.target.value});}catch{draw();}
  };
  side.onclick=async e=>{
    const b=e.target.closest('[data-do]');if(!b)return;
    const {do:action,id}=b.dataset,item=data.items.find(i=>i.id===id);
    if(action==='cancel')return dialog.close();
    if(action==='task'||action==='event')return editor(action);
    if(action==='edit')return editor(item.kind,item);
    if(action==='convert'){
      if(!pad.value.trim())return pad.focus();
      return editor('task',null,pad.value.trim());
    }
    if(action==='pin'){
      if(!pad.value.trim())return pad.focus();
      note.pinned=!note.pinned;
      b.textContent=note.pinned?'Unpin':'Pin';
      await flush().catch(()=>{});return;
    }
    if(action==='note'||action==='new'){
      try{await flush();}catch{return;}
      openNote(data.items.find(i=>i.id===id));pad.focus();return;
    }
    if(action==='ack'){await save({...item,action:'ack'}).catch(()=>{});return;}
    if(action==='day')day=id;
    if(action==='today')day=sydneyToday();
    if(action==='next'||action==='prev'){
      const start=day.slice(0,7)+'-01';
      day=dayPlus(start,action==='prev'?-1:32).slice(0,7)+'-01';
    }
    if(action==='group'){
      try{await flush();}catch{return;}
      noteGroup=id;if(!note.version&&!pad.value.trim())category.value=id||'General';drawNotes();return;
    }
    if(action==='filter')filter=id;
    if(action==='show'){filter='Mine';selectPane('tasks');}
    draw();
    if(action==='show')find('[data-task="'+id+'"]')?.focus();
  };
  const leave=()=>{if(timer)flush().catch(()=>{});};
  window.addEventListener('pagehide',leave);
  return {
    hide(){side.hidden=true;delete root.dataset.personal;},
    close(){leave();window.removeEventListener('pagehide',leave);},
    counts,
    mine(){filter='Mine';if(data)draw();},
    selection(){return {day,filter,noteGroup,pane:root.dataset.pane};},
    async refresh(payload,view,restore){
      const token=++serial;
      try{
        await queue;
        if(!root.isConnected||token!==serial)return;
        const result=await request();
        if(!result||!root.isConnected||token!==serial)return;
        if(!data||data.actor!==result.actor||scope!==payload.scope){
          dialog.close();search.value='';noteGroup='';openNote();filter='Mine';
        }
        if(restore){day=restore.day;filter=restore.filter;noteGroup=restore.noteGroup||'';}
        data=result;scope=payload.scope;rows=view.rows;key=view.key;
        find('.pw-preview').hidden=!data.preview;
        side.hidden=false;root.dataset.personal='ready';feedback('');draw();
      }catch(err){side.hidden=true;root.querySelector('header [role=status]').textContent='Workspace unavailable. Refresh to try again.';}
    }
  };
}
