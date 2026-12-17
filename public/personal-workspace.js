import {esc} from './admin-board.js';
import {sydneyToday,dayPlus} from './project-plan.js';

const dateLabel=(date,options={day:'numeric',month:'short'})=>new Date(date+'T12:00:00Z').toLocaleDateString('en-AU',{...options,timeZone:'UTC'});
const options=(list,key)=>list.map(([v,label])=>'<option value="'+esc(v)+'" '+(v===key?'selected':'')+'>'+esc(label)+'</option>').join('');
const person=t=>t.r.fields['Preferred Name']||t.r.fields['Client Name']||t.r.fields['Sale ID'];
const button=(action,label,id='')=>'<button type="button" data-do="'+action+'" data-id="'+esc(id)+'">'+label+'</button>';
const boardLinks={admin:[['order-management','Orders'],['grid-management','Grid'],['stc-management','STC'],['meter-management','Meter']],
  systems:[['job-crossover-check','Cross Bridge'],['training','Training']],projects:[['install-management/front-jobs-pick','Front Jobpack'],['install-management/job-scheduling','Job Schedule']],
  finance:[['payment-management/client-ready','Client Ready'],['inventory-management','Inventory']]};

const categoryOf=item=>item?.category||'General';
const progress=[['Open','To do'],['In progress','Working on it'],['Waiting','Waiting'],['Completed','Completed']];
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

export function personalWorkspace(root,selectPane){
  const side=root.querySelector('.personal'),find=s=>side.querySelector(s);
  let data,rows=[],scope,key,day=sydneyToday(),filter='day',noteGroup='all',serial=0;
  let timer,draft,dirty=false,writing=Promise.resolve(),reading=Promise.resolve();
  let queue=Promise.resolve();
  side.innerHTML=`
    <div class="pw-title"><strong>My workspace</strong><small></small></div>
    <small class="pw-preview" hidden>Shared preview account · Use sample notes only</small>
    <p role="status" hidden></p>
    <section class="pw-alerts" hidden></section>
    <section><header><h3>Calendar</h3>${button('event','+ Event')}</header>
      <div class="pw-month">${button('prev','‹')}<b></b>${button('today','Today')}${button('next','›')}</div>
      <div class="pw-days"></div><div class="pw-list pw-agenda"></div></section>
    ${panel("task")}${panel("note")}
    <section hidden><header><h3>Upcoming deadlines</h3></header><div class="pw-list pw-deadlines"></div></section>
    <section><header><h3>Quick links</h3></header><nav></nav></section>
    <dialog aria-label="Workspace editor"></dialog>`;
  const msg=find('[role=status]'),dialog=find('dialog'),tasksPanel=find('.pw-task-panel'),notesPanel=find('.pw-note-panel');
  const feedback=text=>{msg.hidden=!text;msg.textContent=text;};
  const items=kind=>data.items.filter(i=>i.kind===kind);
  const mine=t=>t.assignee===data.actor;
  const linked=url=>rows.some(r=>r.url===url);
  const taskLink=t=>t.url&&linked(t.url)?'<a href="'+esc(t.url)+'">Open record ↗</a>':'';
  const cats=kind=>[...new Set([...(kind==='note'?['General','Client notes','Meetings','Training','Ideas']:['General']),...items(kind==='note'?'folder':'list').map(x=>x.text),...items(kind).map(categoryOf)])];
  const matches=(panel,text)=>text.toLowerCase().includes(panel.querySelector('input').value.trim().toLowerCase());
  const source=t=>'<a class="pw-source" href="'+esc(t.url)+'">'+row(person(t),t.next+' · '+t.area,'↗',t.risk?'late':'')+'</a>';
  function counts(){
    if(!data)return;
    root.querySelectorAll('[data-personal-count]').forEach(el=>{
      el.textContent=el.dataset.personalCount==='notes'?items('note').filter(n=>!n.archived).length:items('task').filter(t=>mine(t)&&!t.completed).length;
    });
  }
  function drawTasks(){
    const today=sydneyToday(),tasks=items('task'),open=tasks.filter(t=>!t.completed),own=open.filter(mine);
    const board=rows.filter(t=>!t.done&&(t.notification||t.risk||t.today));
    const groups=[
      ['day','My Day','sun',own.filter(t=>t.date<=today||t.reminder&&t.reminder<=today)],
      ['star','Important','star',own.filter(t=>t.priority==='High')],
      ['late','Overdue','clock',own.filter(t=>t.date<today)],
      ['next','Upcoming','date',own.filter(t=>t.date>today)],
      ['Mine','Assigned to me','user',own],
      ['Sent','Assigned by me','send',open.filter(t=>!mine(t))],
      ['Board','System tasks','board',board],
      ['Done','Completed','done',tasks.filter(t=>t.completed)],
      ...cats('task').map(c=>['cat:'+c,c,'list',own.filter(t=>categoryOf(t)===c)])
    ];
    const group=groups.find(g=>g[0]===filter)||groups[0];
    tasksPanel.querySelector('.rail').innerHTML='<b>Tasks</b>'+groups.map(([id,label,symbol,list],i)=>(i===8?'<hr><small>MY LISTS</small>':'')+menu('filter',id,label,symbol,list.length,group[0])).join('')+button('list','＋ New list');
    tasksPanel.querySelector('.desk-head').innerHTML=scenery+'<h2>'+esc(group[1])+'</h2><span>'+dateLabel(today,{weekday:'long',day:'numeric',month:'long'})+'</span>';
    const list=tasksPanel.querySelector('.desk-list');
    const visible=group[3].filter(t=>matches(tasksPanel,t.r?person(t)+' '+t.next+' '+t.area:[t.text,t.description,t.category,t.status,t.assignee].join(' ')));
    const pending=list.querySelector('.quick input')?.value||'';
    const add=filter==='Board'?'':'<form class="quick"><input name="title" required maxlength="250" placeholder="＋  Add a task" aria-label="Task title"><button>Details →</button></form>';
    const taskRow=t=>{
      const id=t.id,star=t.priority==='High';
      return '<div class="todo '+(t.completed?'finished':'')+'">'+(mine(t)?'<input type="checkbox" data-complete="'+id+'" aria-label="Complete '+esc(t.text)+'" '+(t.completed?'checked':'')+'>':icon('send'))+
        '<button data-do="edit" data-id="'+id+'"><b>'+esc(t.text)+'</b><small><span class="'+(!t.completed&&t.date<today?'late':'')+'">'+dateLabel(t.date)+'</span> · '+esc(categoryOf(t))+(t.creator!==data.actor?' · From '+esc(t.creator):!mine(t)?' · To '+esc(t.assignee):'')+(t.url?' · Linked record':'')+'</small></button>'+
        '<span class="stage">'+progressLabel(t.status)+'</span>'+
        (mine(t)&&!t.completed?'<button data-do="star" data-id="'+id+'" aria-label="Mark important" aria-pressed="'+star+'">'+icon('star')+'</button>':star?icon('star'):'')+'</div>';
    };
    visible.sort((a,b)=>filter==='Done'?b.completed.localeCompare(a.completed):Number(b.priority==='High')-Number(a.priority==='High')||a.date.localeCompare(b.date));
    let html='';
    if(filter==='Board')html=visible.map(source).join('');
    else if(filter==='Done')html=visible.map(taskRow).join('');
    else for(const [id,name] of progress.slice(0,3)){
      const part=visible.filter(t=>t.status===id);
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
      '<footer>'+esc(categoryOf(n))+(n.reminder?' · '+dateLabel(n.reminder):'')+(n.attachment?' · Attachment':'')+'</footer></article>';
    notesPanel.querySelector('.desk-list').innerHTML='<button class="capture" data-do="new">Take a note… '+icon('note')+'</button>'+
      ([true,false].map(flag=>{const part=visible.filter(n=>!!n.pinned===flag);return part.length?'<h4>'+(flag?'Pinned':'Notes')+' · '+part.length+'</h4><div class="papers">'+part.map(card).join('')+'</div>':'';}).join('')||
      '<div class="desk-empty">'+icon('note')+'<b>'+(notesPanel.querySelector('input').value?'No matches':'No notes here yet')+'</b></div>');
  }
  tasksPanel.querySelector('input').oninput=drawTasks;
  notesPanel.querySelector('input').oninput=drawNotes;
  async function request(input){
    const res=await fetch('/api/personal-workspace',input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),keepalive:!input.upload}:{cache:'no-store'});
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
  function row(title,sub,controls='',cls='',labels=''){
    return '<div class="pw-row '+cls+'"><div><b>'+esc(title)+'</b><small>'+esc(sub)+'</small>'+labels+'</div>'+controls+'</div>';
  }
  function draw(){
    const today=sydneyToday(),tasks=items('task'),active=tasks.filter(t=>!t.completed),own=active.filter(mine);
    const reminders=items('note').filter(n=>!n.archived&&n.reminder&&n.reminder<=today);
    const alerts=tasks.filter(t=>t.creator===data.actor&&!mine(t)&&t.completed&&!t.ack);
    const due=own.filter(t=>t.date<=today||t.reminder&&t.reminder<=today||t.creator!==data.actor&&t.status==='Open');
    const notifications=find('.pw-alerts');
    notifications.hidden=!reminders.length&&!alerts.length&&!due.length;
    notifications.innerHTML='<header><h3>Reminders</h3></header><div class="pw-list">'+
      reminders.map(n=>row(n.title||n.text.slice(0,60),'Note reminder',button('note','View',n.id))).join('')+
      alerts.map(t=>row(t.text,'Completed by '+t.assignee,button('ack','Dismiss',t.id))).join('')+
      due.map(t=>row(t.text,t.date<today?'Overdue · '+dateLabel(t.date):(t.creator!==data.actor?'Assigned · ':'')+'Due '+dateLabel(t.date),button('show','View',t.id),t.date<today?'late':'')).join('')+'</div>';
    find('.pw-title small').textContent=dateLabel(today,{weekday:'short',day:'numeric',month:'short'});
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
    show('<form>'+head('New '+kind)+field('text','Name','','text','required maxlength="32"')+'<p role="alert"></p><button type="submit">Create '+kind+'</button></form>');
    submit(async input=>{
      const name=input.text.trim();
      if(cats(kind==='list'?'task':'note').some(c=>c.toLowerCase()===name.toLowerCase()))throw Error('That name is already in use.');
      await save({id:crypto.randomUUID(),kind,version:0,text:name});
      if(kind==='list')filter='cat:'+name;else noteGroup='cat:'+name;
    });
  }
  function editor(item,initial='',event=false,from=null){
    const records=new Map(rows.map(t=>[t.url,person(t)+' · '+t.area]));
    if(item?.url&&!records.has(item.url))records.set(item.url,'Previous record');
    const edit=!item||item.creator===data.actor&&!item.completed;
    const dayValue=item?.date||(event?day:dayPlus(sydneyToday(),filter==='next'?1:0));
    const group=from?.category||item?.category||(filter.startsWith('cat:')?filter.slice(4):'General');
    const assignees=data.people.map(p=>[p.id,p.label]);
    if(item?.assignee&&!assignees.some(([id])=>id===item.assignee))assignees.push([item.assignee,item.assignee]);
    show('<form>'+head(event?'Calendar event':item?'Task details':'New task')+
      (item?taskLink(item):'')+
      (item&&!event&&mine(item)?select('status','Status',progress,item.status):'')+
      '<fieldset '+(edit?'':'disabled')+'>'+field('text','Title',item?.text||initial.slice(0,250),'text','required maxlength="250"')+
      field('date',event?'Date':'Due date',dayValue,'date','required')+
      (event?field('time','Sydney time',item?.time||'09:00','time','required'):
        select('category','List',[...new Set([...cats('task'),group])].map(c=>[c,c]),group)+
        select('assignee','Assign to',assignees,item?.assignee||data.actor)+
        select('priority','Priority',[['Normal','Normal'],['High','Important'],['Low','Low']],item?.priority||(filter==='star'?'High':'Normal'))+
        field('reminder','Reminder',item?.reminder,'date')+
        '<label>Details<textarea name="description" maxlength="5000">'+esc(item?.description||from?.text||'')+'</textarea></label>')+
      select('url','Client and board',[['','No link'],...records],item?.url)+'</fieldset>'+
      '<p role="alert"></p>'+((edit||mine(item))?'<button type="submit">Save '+(event?'event':'task')+'</button>':'')+'</form>',!event);
    submit(async values=>{
      const input={id:item?.id||crypto.randomUUID(),kind:event?'event':'task',version:item?.version||0,...values};
      if(edit)await save(input);
      if(item&&!event&&mine(item)&&values.status!==item.status&&(!edit||mine(input))){
        const current=data.items.find(t=>t.id===item.id);
        await save({...current,action:'status',status:values.status});
      }
      if(event)day=input.date;
      else{
        if(!item&&!from){const quick=tasksPanel.querySelector('.quick input');if(quick)quick.value='';}
        filter=values.status==='Completed'?'Done':edit&&!mine(input)?'Sent':'Mine';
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
      '<div class="note-fields">'+select('category','Folder',cats('note').map(c=>[c,c]),category)+field('reminder','Remind me',item?.reminder,'date')+'</div>'+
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
    }else if(el.type==='file'&&el.files[0]){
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
    if(action==='show'){filter='Mine';selectPane('tasks');editor(item);}
    draw();
  };
  const leave=()=>{if(dirty)flush().catch(()=>{});};
  window.addEventListener('pagehide',leave);
  return {
    hide(){side.hidden=true;delete root.dataset.personal;},
    close(){leave();window.removeEventListener('pagehide',leave);},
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
          dialog.close();draft=null;dirty=false;noteGroup='all';filter='day';
        }
        if(restore){day=restore.day;filter=restore.filter;noteGroup=restore.noteGroup||'all';}
        data=result;scope=payload.scope;rows=view.rows;key=view.key;
        find('.pw-preview').hidden=!data.preview;
        side.hidden=false;root.dataset.personal='ready';feedback('');draw();
      }catch(err){side.hidden=true;root.querySelector('header [role=status]').textContent='Workspace unavailable. Refresh to try again.';}
    }
  };
}
