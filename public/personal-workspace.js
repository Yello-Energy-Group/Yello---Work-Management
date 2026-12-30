import {esc} from './admin-board.js';
import {sydneyToday,dayPlus} from './project-plan.js';
import {maxTaskAttachments,maxTaskLabels,workspaceAttachmentLimit,workspaceAttachmentName} from './task-workspace-policy.js';
import {googleCalendar} from './google-calendar.js';

const dateLabel=(date,options={day:'numeric',month:'short'})=>new Date(date+'T12:00:00Z').toLocaleDateString('en-AU',{...options,timeZone:'UTC'});
const options=(list,key)=>list.map(([v,label])=>'<option value="'+esc(v)+'" '+(v===key?'selected':'')+'>'+esc(label)+'</option>').join('');
const person=t=>t.r.fields['Preferred Name']||t.r.fields['Client Name']||t.r.fields['Sale ID'];
const button=(action,label,id='')=>'<button type="button" data-do="'+action+'" data-id="'+esc(id)+'">'+label+'</button>';
const boardLinks={admin:[['order-management','Orders'],['grid-management','Grid'],['stc-management','STC'],['meter-management','Meter']],
  systems:[['job-crossover-check','Cross Bridge'],['training','Training']],projects:[['install-management/front-jobs-pick','System Job Schedule'],['install-management/job-scheduling','Project Job Schedule']],
  finance:[['payment-management/client-ready','Client Ready'],['inventory-management','Inventory']]};

const categoryOf=item=>item?.category||'General';
const taskLabelOf=item=>item?.taskLabel||categoryOf(item);
const attachmentLink=attachment=>'<a href="/api/personal-workspace?attachment='+encodeURIComponent(attachment.ref)+'">'+esc(attachment.name)+'</a>';
const progress=[['Open','To do'],['In progress','Working on it'],['Waiting','Waiting'],['Partial complete','Partial complete'],['Completed','Completed']];
const progressLabel=status=>progress.find(([id])=>id===status)?.[1]||status;
const icons={
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 star:'M12 3l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 date:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
 send:'M3 4l18 8-18 8 3-8zM6 12h15',
 board:'M3 4h18v16H3zM9 4v16M15 4v16',
 done:'M20 11a9 9 0 1 1-5-7M8 11l4 4 9-10',
 folder:'M3 5h7l2 3h9v12H3z',
 note:'M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8M8 12h5',
 archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
 pin:'M8 3h8l-1 7 4 5H5l4-5zM12 15v7',
 list:'M7 6h14M7 12h14M7 18h14M3 6h.1M3 12h.1M3 18h.1'
};
const icon=name=>'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>';
const colors=['white','lemon','mint','sky','peach','lilac','rose'];
const format=text=>esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/_([^_\n]+)_/g,'<em>$1</em>');
const menu=(action,id,label,symbol,count,selected)=>'<button type="button" data-do="'+action+'" data-id="'+esc(id)+'" aria-pressed="'+(selected===id)+'">'+icon(symbol)+'<span>'+esc(label)+'</span><small>'+count+'</small></button>';
const scenery='<svg class="land" viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true"><circle cx="405" cy="45" r="26" fill="#ffe7a5"/><path fill="#ffffff30" d="M100 100L310 46 365 68 460 37 500 53V100Z"/><path fill="#ffffff42" d="M180 100L320 72 383 83 500 51V100Z"/><path fill="#12276244" d="M230 100Q380 45 500 86V100Z"/></svg>';
const panel=(kind)=>'<section class="pw-'+kind+'-panel desk"><div class="rail"></div><div class="canvas"><div class="desk-head"></div><div class="desk-search"><input type="search" aria-label="Search '+kind+'s" placeholder="Search '+kind+'s…"></div><div class="desk-list"></div></div></section>';

const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Australia/Sydney',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function reminderDue(item,today=sydneyToday(),time=clock.format(new Date())){
  return !!item.reminder&&!item.completed&&!item.archived&&
    (item.reminder<today||item.reminder===today&&(item.reminderTime||'00:00')<=time);
}
const reminderLabel=i=>dateLabel(i.reminder)+(i.reminderTime?' · '+i.reminderTime:'');
export function personalWorkspace(root,selectPane){
  const side=root.querySelector('.personal'),find=s=>side.querySelector(s);
  let data,rows=[],scope,key,day=sydneyToday(),filter='day',noteGroup='all',serial=0;
  let timer,draft,dirty=false,writing=Promise.resolve(),reading=Promise.resolve();
  let queue=Promise.resolve(),noticeSearch='',noticeFilter='';
  const display=id=>data.people.find(p=>p.id===id)?.label||id;
  side.innerHTML=`
    <div class="pw-title"><strong>My workspace</strong><small></small></div>
    <small class="pw-preview" hidden>Shared preview account · Use sample notes only</small>
    <p role="status" hidden></p>
    <section class="pw-alerts" hidden></section>
    <section><header><h3>Calendar</h3>${button('event','+ Event')}</header>
      <div class="pw-calendar-links"><a href="https://calendar.google.com/calendar/" target="_blank" rel="noopener noreferrer">Open Google Calendar ↗</a>
        <button type="button" data-google-connect disabled>Connect Google Calendar</button><button type="button" data-google-sync hidden>Sync now</button>
        <button type="button" data-google-disconnect hidden>Disconnect</button><small data-google-status aria-live="polite"></small></div>
      <div class="pw-month">${button('prev','‹')}<b></b>${button('today','Today')}${button('next','›')}</div>
      <div class="pw-days"></div><div class="pw-list pw-agenda"></div></section>
    ${panel("task")}${panel("note")}
    <section hidden><header><h3>Upcoming deadlines</h3></header><div class="pw-list pw-deadlines"></div></section>
    <section><header><h3>Quick links</h3></header><nav></nav></section>
    <dialog aria-label="Workspace editor"></dialog>`;
  const msg=find('[role=status]'),dialog=find('dialog'),tasksPanel=find('.pw-task-panel'),notesPanel=find('.pw-note-panel');
  const calendar=googleCalendar(find('[data-google-connect]'),find('[data-google-sync]'),find('[data-google-disconnect]'),find('[data-google-status]'),()=>{
    if(root.isConnected&&data)draw();
  });
  const feedback=text=>{msg.hidden=!text;msg.textContent=text;};
  const items=kind=>data.items.filter(i=>i.kind===kind);
  const members=t=>t.members||[{id:t.assignee,status:t.status}];
  const mine=t=>members(t).some(m=>m.id===data.actor);
  const creator=t=>t.creator===data.actor;
  const delegated=t=>creator(t)&&members(t).some(m=>m.id!==data.actor);
  const names=t=>members(t).map(m=>display(m.id)).join(', ');
  const linked=url=>rows.some(r=>r.url===url);
  const taskLink=t=>t.url&&linked(t.url)?'<a href="'+esc(t.url)+'">Open record ↗</a>':'';
  const cats=kind=>[...new Set(kind==='note'?['General','Client notes','Meetings','Training','Ideas',...items('folder').map(x=>x.text),...items('note').map(categoryOf)]:['General',...items('list').map(x=>x.text)])];
  const matches=(panel,text)=>text.toLowerCase().includes(panel.querySelector('input').value.trim().toLowerCase());
  const source=t=>'<a class="pw-source" href="'+esc(t.url)+'">'+row(person(t),t.next+' · '+t.area,'↗',t.risk?'late':'')+'</a>';
  function counts(){
    if(!data)return;
    notices();
    root.querySelectorAll('[data-personal-count]').forEach(el=>{
      el.textContent=el.dataset.personalCount==='notes'?items('note').filter(n=>!n.archived).length:items('task').filter(t=>mine(t)&&!t.completed).length;
    });
  }
  function drawTasks(){
    const today=sydneyToday(),tasks=items('task'),open=tasks.filter(t=>!t.completed),own=open.filter(mine);
    const board=rows.filter(t=>!t.done&&(t.notification||t.risk||t.today));
    const rowStatus=task=>task.completed||creator(task)?task.status:members(task).find(member=>member.id===data.actor)?.status||task.status;
    const groups=[
      ['day','My Day','sun',own.filter(t=>t.date<=today||reminderDue(t,today))],
      ['star','Important','star',own.filter(t=>t.priority==='High')],
      ['late','Overdue','clock',own.filter(t=>t.date<today)],
      ['next','Upcoming','date',own.filter(t=>t.date>today)],
      ['Mine','Assigned to me','user',own],
      ['Sent','Assigned by me','send',open.filter(delegated)],
      ['partial','Partial complete','clock',open.filter(t=>t.status==='Partial complete'||members(t).some(m=>m.status==='Partial complete'))],
      ['Board','System tasks','board',board],
      ['Done','Completed','done',tasks.filter(t=>t.completed)],
      ...cats('task').map(c=>['cat:'+c,c,'list',open.filter(t=>taskLabelOf(t)===c)])
    ];
    const group=groups.find(g=>g[0]===filter)||groups[0];
    const labelCount=items('list').length;
    const createLabel=labelCount<maxTaskLabels?button('list','＋ New label'):'<small>Five custom labels used</small>';
    tasksPanel.querySelector('.rail').innerHTML='<b>Tasks</b>'+groups.map(([id,label,symbol,list],i)=>(i===9?'<hr><small>MY LABELS</small>':'')+menu('filter',id,label,symbol,list.length,group[0])).join('')+createLabel;
    tasksPanel.querySelector('.desk-head').innerHTML=scenery+'<h2>'+esc(group[1])+'</h2><span>'+dateLabel(today,{weekday:'long',day:'numeric',month:'long'})+'</span>';
    const list=tasksPanel.querySelector('.desk-list');
    const visible=group[3].filter(t=>matches(tasksPanel,t.r?person(t)+' '+t.next+' '+t.area:[t.text,t.description,taskLabelOf(t),t.category,rowStatus(t),names(t)].join(' ')));
    const pending=list.querySelector('.quick input')?.value||'';
    const add=filter==='Board'?'':'<form class="quick"><input name="title" required maxlength="250" placeholder="＋  Add a task" aria-label="Task title"><button>Details →</button></form>';
    const taskRow=t=>{
      const id=t.id,star=t.priority==='High';
      return '<div class="todo '+(t.completed?'finished':'')+'">'+(creator(t)?'<input type="checkbox" data-complete="'+id+'" aria-label="Complete '+esc(t.text)+'" '+(t.completed?'checked':'')+'>':icon('send'))+
        '<button data-do="edit" data-id="'+id+'"><b>'+esc(t.text)+'</b><small><span class="'+(!t.completed&&t.date<today?'late':'')+'">'+dateLabel(t.date)+'</span> · '+esc(taskLabelOf(t))+(creator(t)?'':' · From '+esc(display(t.creator)))+(members(t).length>1||delegated(t)?' · '+esc(names(t)):'')+(t.attachments?.length?' · '+t.attachments.length+' '+(t.attachments.length===1?'attachment':'attachments'):'')+(t.url?' · Linked record':'')+(t.reminder&&!t.completed?' · Reminder '+reminderLabel(t):'')+'</small></button>'+
        '<span class="stage">'+progressLabel(rowStatus(t))+'</span>'+
        (mine(t)&&!t.completed?'<button data-do="star" data-id="'+id+'" aria-label="Mark important" aria-pressed="'+star+'">'+icon('star')+'</button>':star?icon('star'):'')+'</div>';
    };
    visible.sort((a,b)=>filter==='Done'?b.completed.localeCompare(a.completed):Number(b.priority==='High')-Number(a.priority==='High')||a.date.localeCompare(b.date));
    let html='';
    if(filter==='Board')html=visible.map(source).join('');
    else if(filter==='Done')html=visible.map(taskRow).join('');
    else for(const [id,name] of progress.slice(0,-1)){
      const part=visible.filter(t=>rowStatus(t)===id);
      if(part.length)html+='<h4>'+name+' · '+part.length+'</h4>'+part.map(taskRow).join('');
    }
    list.innerHTML=add+(html||'<div class="desk-empty">'+icon(group[2])+'<b>'+(tasksPanel.querySelector('input').value?'No matches':filter==='day'?'You’re up to date':'No tasks here')+'</b>'+(filter==='day'?'Tasks due today and overdue work appear here.':'')+'</div>');
    if(add){
      list.querySelector('.quick input').value=pending;
      list.querySelector('form').onsubmit=e=>{e.preventDefault();editor(null,e.target.elements.title.value);};
    }
  }
  function drawNotes(){
    const notes=items('note'),active=notes.filter(n=>!n.archived);
    const groups=[['all','All notes','note',active],['pinned','Pinned','pin',active.filter(n=>n.pinned)],
      ...cats('note').map(c=>['cat:'+c,c,'folder',active.filter(n=>categoryOf(n)===c)]),
      ['archive','Archived','archive',notes.filter(n=>n.archived)]];
    const group=groups.find(g=>g[0]===noteGroup)||groups[0];
    notesPanel.querySelector('.rail').innerHTML='<b>Notes</b>'+groups.map(([id,label,symbol,list],i)=>(i===2?'<hr><small>FOLDERS</small>':'')+menu('group',id,label,symbol,list.length,group[0])).join('')+button('folder','＋ New folder');
    notesPanel.querySelector('.desk-head').innerHTML='<h2>'+esc(group[1])+'</h2>'+button('new','＋ New note');
    const visible=group[3].filter(n=>matches(notesPanel,[n.text,n.title,n.category,n.attachment?.name].join(' '))).sort((a,b)=>b.updated.localeCompare(a.updated));
    const card=n=>'<article class="paper '+(n.color||'white')+'"><header>'+button('pin',n.pinned?'Unpin':icon('pin')+' Pin',n.id)+button('archive',n.archived?'Restore':'Archive',n.id)+'</header>'+
      '<button class="paper-body" data-do="note" data-id="'+n.id+'"><b>'+esc(n.title||n.text.split('\n')[0].slice(0,45))+'</b><span>'+format(n.text).replace(/^\[ \] /gm,'☐ ').replace(/^\[x\] /gm,'☑ ')+'</span></button>'+
      '<footer>'+esc(categoryOf(n))+(n.reminder?' · Reminder '+reminderLabel(n):'')+(n.attachment?' · Attachment':'')+'</footer></article>';
    notesPanel.querySelector('.desk-list').innerHTML='<button class="capture" data-do="new">Take a note… '+icon('note')+'</button>'+
      ([true,false].map(flag=>{const part=visible.filter(n=>!!n.pinned===flag);return part.length?'<h4>'+(flag?'Pinned':'Notes')+' · '+part.length+'</h4><div class="papers">'+part.map(card).join('')+'</div>':'';}).join('')||
      '<div class="desk-empty">'+icon('note')+'<b>'+(notesPanel.querySelector('input').value?'No matches':'No notes here yet')+'</b></div>');
  }
  tasksPanel.querySelector('input').oninput=drawTasks;
  notesPanel.querySelector('input').oninput=drawNotes;
  async function request(input){
    const res=await fetch('/api/personal-workspace',input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),keepalive:!input.upload&&!input.uploads?.length}:{cache:'no-store'});
    if([401,403].includes(res.status)&&!input){calendar.reset();side.hidden=true;delete root.dataset.personal;return;}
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
  function row(title,sub,controls='',cls='',labels=''){
    return '<div class="pw-row '+cls+'"><div><b>'+esc(title)+'</b><small>'+esc(sub)+'</small>'+labels+'</div>'+controls+'</div>';
  }
  function noticeList(){
    const dept=key==='company'?'systems':key;
    return items('notice').filter(n=>n.status!=='Completed'&&(!n.dept||n.dept===dept))
      .sort((a,b)=>b.updated.localeCompare(a.updated));
  }
  function noticeAction(n){
    const target=data.items.find(i=>i.id===n.source);
    const task=data.items.find(i=>i.id===n.taskId);
    return '<div class="notice-actions">'+(target?button(target.kind==='note'?'note':'show','Open '+target.kind,target.id):n.url&&linked(n.url)?'<a href="'+esc(n.url)+'">Open record ↗</a>':'')+
      (n.status==='New'?button('acknowledge','Acknowledge',n.id):'')+
      (task?button('show','Linked task',task.id):button('follow','Create task',n.id))+
      button('resolve','Mark completed',n.id)+'</div>';
  }
  function notices(){
    if(!data)return;
    const all=noticeList(),q=noticeSearch.trim().toLowerCase();
    const visible=all.filter(n=>(!noticeFilter||n.status===noticeFilter)&&[n.text,n.reason,n.area].join(' ').toLowerCase().includes(q));
    const box=find('.pw-alerts');
    box.hidden=false;
    if(!box.firstChild){
      box.innerHTML='<header><h3>Notifications</h3></header><div class="pw-tools"><input type="search" placeholder="Search notifications" aria-label="Search notifications"><select aria-label="Filter notifications"><option value="">All active</option><option>New</option><option>Acknowledged</option></select></div><div class="pw-list"></div>';
      box.querySelector('input').oninput=e=>{noticeSearch=e.target.value;notices();};
      box.querySelector('select').onchange=e=>{noticeFilter=e.target.value;notices();};
    }
    box.querySelector('.pw-list').innerHTML=visible.map(n=>row(n.text,n.reason+' · '+dateLabel(n.date||n.updated.slice(0,10)),noticeAction(n),'','<span class="notice-state" data-state="'+esc(n.status)+'">'+esc(n.status)+'</span>')).join('')||'<small>No matching notifications.</small>';
    const counter=root.querySelector('.workspace-kpis [data-mode=alerts] strong');
    if(counter)counter.textContent=all.length;
    const badge=root.querySelector('[data-inbox] [data-count]');
    if(badge)badge.textContent=all.length;
    const feed=root.querySelector('.mo-grid .mo-feed');
    if(feed){
      feed.innerHTML=all.slice(0,4).map(n=>'<button class="mo-event" data-mode="alerts"><i></i><span><b>'+esc(n.text)+'</b><small>'+esc(n.status+' · '+n.reason)+'</small></span><time>'+dateLabel(n.date||n.updated.slice(0,10))+'</time><b>›</b></button>').join('')||'<p>You’re up to date.</p>';
    }
  }
  function conversation(item){
    return '<div class="thread"><b>Conversation</b><div class="replies">'+((item.messages||[]).map(m=>'<article><small>'+esc(display(m.by))+' · '+esc(new Date(m.at).toLocaleString('en-AU',{timeZone:'Australia/Sydney'}))+'</small>'+esc(m.text)+'</article>').join('')||'<small>Only participants can see replies.</small>')+'</div>'+
      (!item.completed?'<textarea aria-label="Reply" placeholder="Write a reply…" maxlength="2000"></textarea>'+button('reply','Send reply',item.id):'')+'</div>';
  }
  function draw(){
    const today=sydneyToday(),tasks=items('task'),active=tasks.filter(t=>!t.completed),own=active.filter(mine);
    find('.pw-title small').textContent=dateLabel(today,{weekday:'short',day:'numeric',month:'short'});
    const start=day.slice(0,7)+'-01',offset=(new Date(start).getUTCDay()+6)%7;
    calendar.load(day);
    const agenda=[...items('event'),...own,...rows.filter(t=>!t.done&&t.date),...calendar.events()];
    const dates=new Set(agenda.map(i=>i.date));
    find('.pw-month b').textContent=dateLabel(day,{month:'long',year:'numeric'});
    find('.pw-days').innerHTML=['M','T','W','T','F','S','S'].map(v=>'<small>'+v+'</small>').join('')+'<i></i>'.repeat(offset)+
      Array.from({length:31},(_,i)=>dayPlus(start,i)).filter(d=>d.slice(0,7)===start.slice(0,7)).map(d=>
        '<button data-do="day" data-id="'+d+'" aria-label="'+d+'" aria-pressed="'+(day===d)+'" class="'+(dates.has(d)?'marked ':'')+(d===today?'today':'')+'">'+Number(d.slice(-2))+'</button>').join('');
    find('.pw-agenda').innerHTML='<small>'+dateLabel(day,{weekday:'long',day:'numeric',month:'short'})+' · Sydney</small>'+
      (agenda.filter(i=>i.date===day).sort((a,b)=>(a.time||'99').localeCompare(b.time||'99')).map(i=>i.google?row(i.text,i.hint+' · Google Calendar'):i.r?source(i):
        row(i.text,i.time||'Task due',taskLink(i)+button(i.time?'edit':'show',i.time?'Edit':'View',i.id))).join('')||'<small>Nothing scheduled</small>');
    find('.pw-deadlines').innerHTML=own.filter(t=>t.date>today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5)
      .map(t=>row(t.text,dateLabel(t.date)+' · '+t.priority,button('show','View',t.id))).join('');
    find('.pw-deadlines').parentElement.hidden=!find('.pw-deadlines').childElementCount;
    find('nav').innerHTML=(boardLinks[key]||Object.values(boardLinks).flat()).map(([url,label])=>'<a href="#'+url+'">'+label+'</a>').join('');
    counts();drawTasks();drawNotes();
  }
  function show(html,drawer=false){
    dialog.className=drawer?'drawer':'';
    dialog.innerHTML=html;
    dialog.showModal();
    dialog.oncancel=null;
    dialog.onsubmit=null;
    dialog.oninput=null;
  }
  const field=(name,label,value='',type='text',attrs='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
  const select=(name,label,values,value)=>'<label>'+label+'<select name="'+name+'">'+options(values,value)+'</select></label>';
  const head=title=>'<div class="dialog-title"><b>'+title+'</b>'+button('cancel','Close')+'</div>';
  function submit(fn){
    dialog.onsubmit=async e=>{
      e.preventDefault();
      const btn=e.submitter;btn.disabled=true;
      try{await fn(Object.fromEntries(new FormData(e.target)));dialog.close();draw();}
      catch(err){dialog.querySelector('[role=alert]').textContent=err.message;}
      finally{btn.disabled=false;}
    };
  }
  function createGroup(kind){
    const label=kind==='list'?'label':kind;
    show('<form>'+head('New '+label)+field('text','Name','','text','required maxlength="32"')+'<p role="alert"></p><button type="submit">Create '+label+'</button></form>');
    submit(async input=>{
      const name=input.text.trim();
      if(cats(kind==='list'?'task':'note').some(c=>c.toLowerCase()===name.toLowerCase()))throw Error('That name is already in use.');
      await save({id:crypto.randomUUID(),kind,version:0,text:name});
      if(kind==='list')filter='cat:'+name;else noteGroup='cat:'+name;
    });
  }
  function reminderFields(item){
    return '<div class="pw-reminder"><button type="button" data-do="reminder">'+(item?.reminder?'Remove reminder':'+ Set reminder')+'</button>'+
      '<div class="note-fields" '+(item?.reminder?'':'hidden')+'>'+field('reminder','Reminder date',item?.reminder,'date')+
      field('reminderTime','Sydney time',item?.reminderTime,'time')+'</div></div>';
  }
  function taskFiles(item,edit){
    const files=item?.attachments??[];
    if(!edit&&!files.length)return '';
    return '<fieldset class="pw-task-files"><legend>Attachments</legend>'+files.map(file=>'<div>'+attachmentLink(file)+(edit?
      '<label><input name="removeAttachments" type="checkbox" value="'+esc(file.ref)+'" aria-label="Remove '+esc(file.name)+'">Remove</label>':'')+'</div>').join('')+
      (edit?'<label>Attach files or screenshots<input name="taskFiles" type="file" multiple accept=".txt,.pdf,.jpg,.jpeg,.png"></label><small>Up to four PDF, PNG, JPG or TXT files per task. 2 MB per file.</small>':'')+'</fieldset>';
  }

  function encodeTaskFile(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve({name:file.name,base64:reader.result.split(',')[1]});
      reader.onerror=()=>reject(Error('Could not read '+file.name+'.'));
      reader.readAsDataURL(file);
    });
  }

  function editor(item,initial='',event=false,from=null){
    const records=new Map(rows.map(t=>[t.url,person(t)+' · '+t.area]));
    if(item?.url&&!records.has(item.url))records.set(item.url,'Previous record');
    const edit=!item||item.creator===data.actor&&!item.completed;
    const dayValue=item?.date||(event?day:dayPlus(sydneyToday(),filter==='next'?1:0));
    const labels=cats('task');
    const group=item?taskLabelOf(item):labels.includes(from?.category)?from.category:filter.startsWith('cat:')?filter.slice(4):'General';
    const labelField=select('taskLabel','My label',[...new Set([...labels,group])].map(c=>[c,c]),group);
    const selected=item&&!event?members(item).map(m=>m.id):[data.actor];
    const assignees=(data.assignees??data.people).map(p=>[p.id,p.label]);
    for(const id of selected)if(!assignees.some(([v])=>v===id))assignees.push([id,display(id)]);
    const canUpdate=item&&!event&&(!item.completed||creator(item));
    const statusValue=canUpdate&&!creator(item)?members(item).find(m=>m.id===data.actor)?.status:item?.status;
    const progressList=item&&!event?'<div class="pw-progress"><b>Raised by '+esc(display(item.creator))+'</b>'+members(item).map(m=>'<div><span>'+esc(display(m.id))+'</span> '+progressLabel(m.status)+'</div>').join('')+'</div>':'';
    show('<form>'+head(event?'Calendar event':item?'Task details':'New task')+
      (item?taskLink(item):'')+(item&&!event?conversation(item):'')+
      progressList+(canUpdate?select('status',creator(item)?'Task status':'My progress',creator(item)?progress:progress.slice(0,-1),statusValue):'')+
      (!event&&!edit?labelField:'')+
      '<fieldset '+(edit?'':'disabled')+'>'+field('text','Title',item?.text||initial.slice(0,250),'text','required maxlength="250"')+
      field('date',event?'Date':'Due date',dayValue,'date','required')+
      (event?field('time','Sydney time',item?.time||'09:00','time','required'):
        (edit?labelField:'')+
        '<div class="pw-people"><b>Assign to</b>'+assignees.map(([id,label])=>'<label><input type="checkbox" name="assignees" value="'+esc(id)+'" '+(selected.includes(id)?'checked':'')+'>'+esc(label)+'</label>').join('')+'</div>'+
        select('priority','Priority',[['Normal','Normal'],['High','Important'],['Low','Low']],item?.priority||(filter==='star'?'High':'Normal'))+
        reminderFields(item)+
        '<label>Details<textarea name="description" maxlength="5000">'+esc(item?.description||from?.text||'')+'</textarea></label>')+
      select('url','Client and board',[['','No link'],...records],item?.url||from?.url)+'</fieldset>'+(event?'':taskFiles(item,edit))+
      '<p role="alert"></p>'+((edit||!event)?'<button type="submit">Save '+(event?'event':'task')+'</button>':'')+'</form>',!event);
    submit(async values=>{
      const {taskFiles:unusedFiles,removeAttachments:unusedRemovals,...details}=values;
      const input={id:item?.id||crypto.randomUUID(),kind:event?'event':'task',version:item?.version||0,...details};
      if(edit&&!event){
        if(from?.noticeId)input.noticeId=from.noticeId;
        input.category=from?.category||item?.category||'General';
        const form=dialog.querySelector('form');
        const fields=new FormData(form);
        input.assignees=fields.getAll('assignees');
        if(!input.assignees.length)throw Error('Select at least one person.');
        const files=Array.from(form.elements.taskFiles.files);
        input.removeAttachments=fields.getAll('removeAttachments');
        if(files.length+(item?.attachments?.length||0)-input.removeAttachments.length>maxTaskAttachments)throw Error('A task can have up to four attachments.');
        if(files.some(file=>!file.size||file.size>workspaceAttachmentLimit||!workspaceAttachmentName.test(file.name)))throw Error('Choose a PDF, PNG, JPG or TXT up to 2 MB.');
        input.uploads=await Promise.all(files.map(encodeTaskFile));
      }
      if(edit)await save(input);
      else if(!event&&values.taskLabel!==group)await save({id:item.id,kind:'task',action:'label',version:item.version,taskLabel:values.taskLabel});
      if(canUpdate&&values.status!==statusValue){
        const current=data.items.find(t=>t.id===item.id);
        await save({...current,action:'status',status:values.status});
      }
      if(event)day=input.date;
      else{
        if(!item&&!from){const quick=tasksPanel.querySelector('.quick input');if(quick)quick.value='';}
        const saved=data.items.find(t=>t.id===input.id);
        if(values.status==='Completed')filter='Done';
        else if(values.status==='Partial complete')filter='partial';
        else if(!mine(saved))filter='Sent';
        else if(!item){
          const today=sydneyToday();
          filter=filter==='cat:'+taskLabelOf(saved)?filter:saved.date<=today||reminderDue(saved,today)?'day':'next';
        }
        selectPane('tasks');
      }
    });
  }

  function openNote(item){
    const category=item?.category||(noteGroup.startsWith('cat:')?noteGroup.slice(4):'General');
    draft=item?{...item}:{id:crypto.randomUUID(),kind:'note',version:0,pinned:noteGroup==='pinned',color:'white'};
    dirty=false;
    show('<form class="note-edit">'+head('Private note')+
      '<input name="title" placeholder="Title" maxlength="140" aria-label="Title" value="'+esc(item?.title)+'">'+
      '<div class="pw-tools">'+button('bold','<b>B</b>')+button('italic','<i>Italic</i>')+button('check','☐ Checklist')+button('preview','Preview')+button('pin',draft.pinned?'Unpin':'Pin')+'</div>'+
      '<textarea aria-label="Note body" maxlength="5000" placeholder="Write a note…" name="text">'+esc(item?.text)+'</textarea><div class="preview" hidden></div>'+
      '<div class="swatches">'+colors.map(c=>'<button type="button" aria-label="'+c+'" data-do="color" data-id="'+c+'" class="'+c+'" aria-pressed="'+((draft.color||'white')===c)+'"></button>').join('')+'</div>'+
      '<div class="note-fields">'+select('category','Folder',cats('note').map(c=>[c,c]),category)+reminderFields(item)+'</div>'+
      '<div class="file-link"></div><label>Attach a file · up to 2 MB<input type="file" accept=".txt,.pdf,.jpg,.jpeg,.png"></label>'+
      '<small aria-live="polite">Autosave on</small><p role="alert"></p><div class="pw-tools">'+button('convert','Create task')+button('archive',draft.archived?'Restore':'Archive')+'<button type="submit">Done</button></div></form>');
    const form=dialog.querySelector('form');
    form.classList.add(draft.color||'white');
    fileLink();
    dialog.oninput=e=>{if(e.target.type!=='file')schedule();};
    dialog.oncancel=e=>{e.preventDefault();closeNote();};
    dialog.onsubmit=e=>{e.preventDefault();closeNote();};
    form.elements.title.focus();
  }
  function fileLink(){
    dialog.querySelector('.file-link').innerHTML=draft.attachment?'<a href="/api/personal-workspace?attachment='+esc(draft.attachment.ref)+'">'+esc(draft.attachment.name)+'</a> '+button('detach','Remove'):'';
  }
  function schedule(){
    dirty=true;clearTimeout(timer);
    dialog.querySelector('small').textContent='Saving…';
    timer=setTimeout(()=>flush().catch(()=>{}),450);
  }
  function flush(){
    clearTimeout(timer);
    if(!draft||!dirty)return writing;
    const current=draft,values=Object.fromEntries(new FormData(dialog.querySelector('form')));
    if(!values.title.trim()&&!values.text.trim()){
      if(current.version||current.upload){dialog.querySelector('[role=alert]').textContent='Give this note a title or some text.';return Promise.reject(Error('Empty note'));}
      dirty=false;return writing;
    }
    const snapshot={...current,...values};
    dirty=false;
    writing=writing.catch(()=>{}).then(async()=>{
      await save({...snapshot,version:current.version});
      const saved=data.items.find(i=>i.id===current.id);
      current.version=saved.version;current.attachment=saved.attachment;
      if(snapshot.upload===current.upload)delete current.upload;
      if(current===draft){
        fileLink();
        dialog.querySelector('[role=alert]').textContent='';
        if(!dirty)dialog.querySelector('small').textContent='Saved';
      }
    }).catch(err=>{
      if(current===draft){dirty=true;dialog.querySelector('small').textContent='Unsaved';dialog.querySelector('[role=alert]').textContent=err.message;}
      throw err;
    });
    return writing;
  }
  async function closeNote(convert=false){
    try{await reading;await flush();}catch{return;}
    const saved=data.items.find(i=>i.id===draft?.id);
    if(convert&&!saved)return;
    dialog.close();draft=null;writing=Promise.resolve();
    if(convert)editor(null,saved.title||saved.text,false,saved);
  }
  function preview(){
    const text=dialog.querySelector('textarea'),out=dialog.querySelector('.preview');
    text.hidden=!text.hidden;out.hidden=!text.hidden;
    dialog.querySelector('[data-do=preview]').textContent=text.hidden?'Edit':'Preview';
    out.innerHTML=text.value.split('\n').map((line,i)=>/^\[[ x]\] /.test(line)?
      '<label><input type="checkbox" data-line="'+i+'" '+(line[1]==='x'?'checked':'')+'>'+format(line.slice(4))+'</label>':format(line)).join('\n');
  }
  side.onchange=async e=>{
    const el=e.target;
    if(el.dataset.complete){
      const t=data.items.find(i=>i.id===el.dataset.complete);
      el.disabled=true;
      try{await save({...t,action:'status',status:el.checked?'Completed':'Open'});}catch{draw();}
    }else if(draft&&el.type==='file'&&el.files[0]){
      const f=el.files[0],current=draft;
      if(f.size>2097152||! /\.(pdf|png|jpe?g|txt)$/i.test(f.name)){el.value='';dialog.querySelector('[role=alert]').textContent='Choose a PDF, PNG, JPG or TXT under 2 MB.';return;}
      const reader=new FileReader();
      reading=new Promise(resolve=>{
        reader.onload=()=>{if(current===draft){draft.removeFile=false;draft.upload={name:f.name,base64:reader.result.split(',')[1]};schedule();}resolve();};
        reader.onerror=()=>{feedback('Attachment could not be read.');resolve();};
      });
      reader.readAsDataURL(f);
    }else if(el.dataset.line){
      const text=dialog.querySelector('textarea'),lines=text.value.split('\n'),i=el.dataset.line;
      lines[i]=(el.checked?'[x] ':'[ ] ')+lines[i].slice(4);text.value=lines.join('\n');schedule();
    }
  };
  side.onclick=async e=>{
    const b=e.target.closest('[data-do]');if(!b)return;
    const {do:action,id}=b.dataset,item=data.items.find(i=>i.id===id);
    if(action==='reply'){
      const field=dialog.querySelector('.thread textarea');
      if(!field.value.trim())return field.focus();
      b.disabled=true;
      try{
        await save({id,kind:'task',version:item.version,action:'message',message:field.value});
        const current=data.items.find(i=>i.id===id);
        Object.assign(item,current);
        dialog.querySelector('.thread').outerHTML=conversation(current);
        dialog.querySelector('.replies').scrollTop=1e6;
      }catch(err){dialog.querySelector('[role=alert]').textContent=err.message;b.disabled=false;}
      return;
    }
    if(action==='acknowledge'||action==='resolve'){
      await save({id,kind:'notice',version:item.version,action:'notice',status:action==='resolve'?'Completed':'Acknowledged'}).catch(()=>{});
      return;
    }
    if(action==='follow')return editor(null,item.text,false,{noticeId:id,text:item.reason,url:linked(item.url)?item.url:''});
    if(action==='reminder'){
      const fields=b.nextElementSibling,form=b.form.elements,enable=fields.hidden;
      fields.hidden=!enable;
      b.textContent=enable?'Remove reminder':'+ Set reminder';
      const next=new Date(Date.now()+3600000);
      const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(next);
      form.reminder.value=enable?(form.date?.value&&form.date.value<date?form.date.value:date):'';
      form.reminderTime.value=enable?clock.format(next):'';
      form.reminder.required=form.reminderTime.required=enable;
      if(draft)schedule();
      return;
    }
    if(action==='cancel')return draft?closeNote():dialog.close();
    if(action==='event')return editor(null,'',true);
    if(action==='edit')return editor(item,'',item.kind==='event');
    if(action==='new'||action==='note')return openNote(item);
    if(action==='convert')return closeNote(true);
    if(action==='list'||action==='folder')return createGroup(action);
    if(action==='preview')return preview();
    if(action==='detach'){draft.removeFile=true;delete draft.upload;delete draft.attachment;fileLink();schedule();return;}
    if(['bold','italic','check'].includes(action)){
      const t=dialog.querySelector('textarea');
      if(t.hidden)preview();
      const mark=action==='bold'?'**':action==='italic'?'_':'';
      const value=t.value.slice(t.selectionStart,t.selectionEnd)||(mark?'text':'');
      const start=t.selectionStart;
      t.setRangeText(mark?mark+value+mark:(start&&t.value[start-1]!=='\n'?'\n':'')+'[ ] '+value,start,t.selectionEnd,'end');
      if(mark)t.setSelectionRange(start+mark.length,start+mark.length+value.length);
      t.focus();schedule();return;
    }
    if(action==='color'){
      const form=dialog.querySelector('form');form.classList.remove(...colors);form.classList.add(id);
      form.querySelectorAll('[data-do=color]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
      draft.color=id;schedule();return;
    }
    if(action==='pin'||action==='archive'){
      const prop=action==='pin'?'pinned':'archived';
      if(item){await save({...item,[prop]:!item[prop]}).catch(()=>{});return;}
      draft[prop]=!draft[prop];schedule();
      if(action==='archive')return closeNote();
      b.textContent=draft.pinned?'Unpin':'Pin';return;
    }
    if(action==='ack'||action==='star'){await save({...item,action}).catch(()=>{});return;}
    if(action==='day')day=id;
    if(action==='today')day=sydneyToday();
    if(action==='next'||action==='prev'){
      const start=day.slice(0,7)+'-01';
      day=dayPlus(start,action==='prev'?-1:32).slice(0,7)+'-01';
    }
    if(action==='group'){noteGroup=id;notesPanel.querySelector('input').value='';drawNotes();return;}
    if(action==='filter'){filter=id;tasksPanel.querySelector('input').value='';drawTasks();return;}
    if(action==='show'){filter=item.completed?'Done':mine(item)?'Mine':'Sent';selectPane('tasks');editor(item);}
    draw();
  };
  const leave=()=>{if(dirty)flush().catch(()=>{});};
  window.addEventListener('pagehide',leave);
  return {
    hide(){side.hidden=true;delete root.dataset.personal;},
    close(){leave();calendar.close();window.removeEventListener('pagehide',leave);},
    counts,
    day(){filter='day';tasksPanel.querySelector('input').value='';if(data)draw();},
    mine(){filter='Mine';tasksPanel.querySelector('input').value='';if(data)draw();},
    selection(){return {day,filter,noteGroup,pane:root.dataset.pane};},
    async refresh(payload,view,restore){
      const token=++serial;
      try{
        await queue;
        if(!root.isConnected||token!==serial)return;
        const result=await request();
        if(!result||!root.isConnected||token!==serial)return;
        if(!data||data.actor!==result.actor||scope!==payload.scope){
          if(data&&data.actor!==result.actor)calendar.reset();
          dialog.close();draft=null;dirty=false;noteGroup='all';filter='day';
        }
        if(restore){day=restore.day;filter=restore.filter;noteGroup=restore.noteGroup||'all';}
        if(!data&&payload.scope!=='tasks')calendar.activate(()=>day);
        data=result;scope=payload.scope;rows=view.rows;key=view.key;
        find('.pw-preview').hidden=!data.preview;
        side.hidden=false;root.dataset.personal='ready';feedback('');draw();
      }catch(err){side.hidden=true;root.querySelector('header [role=status]').textContent='Workspace unavailable. Refresh to try again.';}
    }
  };
}
