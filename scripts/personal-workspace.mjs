import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {maxTaskAttachments,maxTaskLabels,taskAssigneeLabels,workspaceAttachmentLimit,workspaceAttachmentName} from '../public/task-workspace-policy.js';
// Only trusted directory entries and identities verified by the sign-in gate.
export function recipients(actor,scope,env=process.env,online=[]){
  const people=new Map([[actor,'Me']]);
  const add=(id,label)=>{if(id&&id!==actor)people.set(id,label||id);};
  for(const [role,title] of Object.entries({COMPANY:'Company',ADMIN:'Admin',PROJECTS:'Projects',ACCOUNTS_REVIEW:'Accounts',SYSTEMS:'Systems',SALES:'Sales',PORTAL:'Portal'})){
    for(const id of (env['WORK_CRM_'+role+'_USER_IDS']||'').split(',').map(v=>v.trim()).filter(Boolean))add(id,title+' · '+id);
  }
  add(env.WORK_CRM_OWNER_USER_ID,'Company');
  add(env.WORK_CRM_QA_MEMBER_ID,'Work CRM');
  for(const p of online)add(p.id,p.label);
  for(const [id,label] of Object.entries(JSON.parse(env.WORK_CRM_TASK_MEMBERS||'{}')))if(typeof label==='string')add(id,label);
  return Array.from(people,([id,label])=>({id,label}));
}

export function taskRecipients(actor,people){
  const options=[{id:actor,label:'Me'}];
  for(const label of taskAssigneeLabels){
    const matches=people.filter(person=>person.label.trim().toLowerCase()===label.toLowerCase());
    if(matches.length===1)options.push({id:matches[0].id,label});
  }
  return options;
}

function validDate(v){
  return /^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
}
function requireValue(ok,message){if(!ok)throw new Error(message,{cause:'workspace'});}

function taskUpload(input){
  const {name,base64}=input??{};
  const valid=typeof name==='string'&&name.length<=160&&workspaceAttachmentName.test(name)&&
    typeof base64==='string'&&base64.length<=Math.ceil(workspaceAttachmentLimit/3)*4&&/^[a-zA-Z0-9+/]+={0,2}$/.test(base64);
  const bytes=valid?Buffer.from(base64,'base64'):null;
  requireValue(bytes?.length&&bytes.length<=workspaceAttachmentLimit,'Attach a PDF, PNG, JPG or TXT up to 2 MB.');
  return {name,ref:randomUUID(),bytes};
}

function participants(task){
  if(task?.kind!=='task')return [];
  return task.members||[{id:task.assignee,status:task.status,completed:task.completed||null}];
}
function setReminder(item,input){
  const date=input.reminder||'',time=input.reminderTime||'';
  requireValue(!date||validDate(date),'Choose a valid reminder date.');
  requireValue(!time||date&&typeof time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'Choose a valid Sydney time.');
  requireValue(item.kind!=='task'||!date||date<=item.date,'Reminder must be on or before the due date.');
  item.reminder=date;item.reminderTime=time;
}

const localTime=new Intl.DateTimeFormat('sv-SE',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function syncNotices(items,actor,boards,now){
  const known=new Set(items.filter(n=>n.kind==='notice'&&n.creator===actor).map(n=>n.key));
  const add=(key,text,reason,extra)=>{
    if(known.has(key))return;
    known.add(key);
    items.push({id:randomUUID(),kind:'notice',creator:actor,key,text,reason,updated:now,version:1,status:'New',...extra});
  };
  for(const row of boards){
    if(!row.notification||row.done)continue;
    const key=JSON.stringify([row.dept,row.r.id,row.area,row.url,row.status,row.next,row.date,row.detail]);
    add(key,row.r.fields['Preferred Name']||row.r.fields['Client Name']||row.r.id,row.next,
      {dept:row.dept,url:row.url,area:row.area,date:row.date});
  }
  const time=localTime.format(new Date(now));
  for(const t of items.filter(i=>['task','note'].includes(i.kind))){
    const assigned=participants(t).some(m=>m.id===actor);
    if(t.creator!==actor&&!assigned)continue;
    const text=t.title||t.text.slice(0,140);
    if(t.kind==='task'){
      if(assigned&&t.creator!==actor&&!t.completed)add('assign:'+t.id,text,'Assigned by '+t.creator,{source:t.id});
      for(const post of t.messages||[]){
        if(post.by!==actor)add('message:'+t.id+post.at,text,'Reply from '+post.by+' · '+post.text.slice(0,160),{source:t.id});
      }
      for(const change of t.changes||[]){
        if(change.by!==actor)add('progress:'+t.id+change.at,text,change.status+' · '+change.by,{source:t.id});
      }
    }
    if((assigned||t.kind==='note')&&t.reminder&&!t.archived&&!t.completed&&t.reminder+' '+(t.reminderTime||'00:00')<=time){
      add('remind:'+t.id+t.reminder+t.reminderTime,text,(assigned?'Task':'Note')+' reminder · '+t.reminder+' '+(t.reminderTime||''),{source:t.id});
    }
  }
}

// One synchronous read/modify/rename per request in the single-process CRM server.
export function workspace(directory,actor,people,input,links=[],inbox=null){
  const file=join(directory,'workspace.json');
  let items=[];
  try{items=JSON.parse(readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const visible=x=>x.creator===actor||participants(x).some(m=>m.id===actor);
  const labelFor=task=>Object.hasOwn(task.labels??{},actor)?task.labels[actor]:task.creator===actor?task.category||'General':'General';
  function setLabel(task,label){
    requireValue(label==='General'||items.some(i=>i.kind==='list'&&i.creator===actor&&i.text===label),'Choose one of your My Day labels.');
    task.labels={...task.labels,[actor]:label};
  }
  const persist=()=>{
    mkdirSync(directory,{recursive:true});
    const temp=file+'.'+randomUUID();
    writeFileSync(temp,JSON.stringify(items),{mode:0o600});
    renameSync(temp,file);
  };
  if(input!==undefined){
    requireValue(input&&typeof input.id==='string'&&/^[a-f0-9-]{36}$/.test(input.id),'Invalid item.');
    const old=items.find(x=>x.id===input.id);
    requireValue(!old||visible(old),'Item unavailable.');
    requireValue((old?.version||0)===input.version,'Item changed. Refresh before saving.');
    const now=new Date().toISOString();
    const item={id:input.id,creator:actor,version:input.version+1,updated:now};
    let newTaskAttachments=[],removedTaskAttachments=[];
    if(input.action==='notice'){
      requireValue(old?.kind==='notice'&&old.status!=='Completed'&&old.creator===actor&&['Acknowledged','Completed'].includes(input.status),'Invalid notification.');
      Object.assign(item,old,{status:input.status,version:old.version+1,actionAt:now});
    }else if(input.action==='label'){
      requireValue(old?.kind==='task','Task unavailable.');
      Object.assign(item,old,{version:old.version+1});
      setLabel(item,input.taskLabel);
    }else if(input.action==='message'){
      requireValue(old?.kind==='task'&&!old.completed,'Reopen the task to reply.');
      requireValue(typeof input.message==='string'&&input.message.trim()&&input.message.length<=2000,'Enter a reply up to 2,000 characters.');
      Object.assign(item,old,{messages:[...(old.messages||[]),{by:actor,at:now,text:input.message.trim()}],updated:now,version:old.version+1});
    }else if(input.action==='star'){
      requireValue(participants(old).some(m=>m.id===actor)&&!old.completed,'Only the assignee can star an open task.');
      Object.assign(item,old,{priority:old.priority==='High'?'Normal':'High',version:old.version+1,updated:now});
    }else if(input.action==='status'){
      const owner=old?.creator===actor;
      const closing=input.status==='Completed';
      requireValue(old?.kind==='task'&&['Open','In progress','Waiting','Partial complete','Completed'].includes(input.status),'Invalid task status.');
      requireValue(owner||(!closing&&!old.completed&&participants(old).some(m=>m.id===actor)),'Only the task creator may complete or reopen this task.');
      const members=participants(old).map(m=>m.id!==actor||closing?m:{...m,status:input.status,at:now});
      Object.assign(item,old,{members,changes:[...(old.changes||[]),{by:actor,status:input.status,at:now}],status:input.status,completed:closing?now:null,updated:now,version:old.version+1,ack:false});
    }else if(input.action==='ack'){
      requireValue(old?.creator===actor&&old.kind==='task'&&old.completed,'Completion unavailable.');
      Object.assign(item,old,{ack:true,version:old.version+1});
    }else{
      requireValue(!old||old.creator===actor,'Only the creator can edit this item.');
      requireValue(['task','event','note','folder','list'].includes(input.kind)&&(!old||old.kind===input.kind),'Invalid type.');
      item.kind=input.kind;
      requireValue(typeof input.text==='string'&&(input.text.trim()||item.kind==='note'&&typeof input.title==='string'&&input.title.trim())&&input.text.length<=(item.kind==='note'?5000:250),'Enter a title or note within the length limit.');
      item.text=input.text.trim();
      if(item.kind!=='event'){
        const category=input.category??old?.category??'General';
        requireValue(typeof category==='string'&&category.trim()&&category.length<=32,'Choose a category of up to 32 characters.');
        item.category=category.trim();
      }
      if(item.kind==='folder'||item.kind==='list'){
        const groups=items.filter(i=>i.creator===actor&&i.kind===item.kind);
        requireValue(item.text.length<=32&&!groups.some(i=>i.id!==item.id&&i.text.toLowerCase()===item.text.toLowerCase()),'Use a unique name up to 32 characters.');
        if(item.kind==='list'){
          requireValue(item.text.toLowerCase()!=='general','General is already available.');
          requireValue(old||groups.length<maxTaskLabels,'My Day allows up to five custom labels.');
        }
      }else if(item.kind==='note'){
        requireValue(!input.title||typeof input.title==='string'&&input.title.length<=140,'Title too long.');
        setReminder(item,input);
        Object.assign(item,{title:input.title||'',pinned:!!input.pinned,archived:!!input.archived,
          color:['white','lemon','mint','sky','peach','lilac','rose'].includes(input.color)?input.color:'white'});
        if(old?.attachment&&!input.removeFile)item.attachment=old.attachment;
        if(input.upload){
          const {name,base64}=input.upload;
          requireValue(typeof name==='string'&&name.length<=160&&/\.(pdf|png|jpe?g|txt)$/i.test(name)&&
            typeof base64==='string'&&base64.length<=2796204&&/^[a-zA-Z0-9+/]+=*$/.test(base64),'Attach a PDF, PNG, JPG or TXT up to 2 MB.');
          const ref=randomUUID();
          mkdirSync(directory,{recursive:true});
          writeFileSync(join(directory,'note-'+ref),Buffer.from(base64,'base64'),{mode:0o600,flag:'wx'});
          item.attachment={name,ref};
        }
      }else{
        requireValue(validDate(input.date),'Choose a valid date.');
        item.date=input.date;
        requireValue(!input.url||links.includes(input.url)||old?.url===input.url,'Select an available record.');
        item.url=old?.url&&!links.includes(old.url)?old.url:input.url||'';
        if(item.kind==='event'){
          requireValue(/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time),'Choose a valid time.');
          item.time=input.time;
        }else{
          requireValue(!input.description||typeof input.description==='string'&&input.description.length<=5000,'Description too long.');
          item.description=input.description||'';
          const ids=input.assignees??[input.assignee];
          const assignable=inbox?.assignees??people;
          requireValue(Array.isArray(ids)&&ids.length&&ids.every(id=>assignable.some(p=>p.id===id)||participants(old).some(m=>m.id===id)),'Select at least one authorised assignee.');
          const previous=participants(old);
          item.messages=old?.messages||[];
          item.changes=old?.changes||[];
          item.labels=old?.labels||{};
          if(input.taskLabel!==undefined&&(!old||input.taskLabel!==labelFor(old)))setLabel(item,input.taskLabel);
          item.noticeId=old?.noticeId||'';
          if(!old&&input.noticeId){
            const notice=items.find(i=>i.kind==='notice'&&i.creator===actor&&i.id===input.noticeId);
            requireValue(notice&&!notice.taskId&&notice.status!=='Completed','This notification has already been handled.');
            notice.taskId=item.id;notice.status='Acknowledged';notice.version++;notice.actionAt=now;
            item.noticeId=notice.id;
          }
          item.members=[...new Set(ids)].map(id=>previous.find(m=>m.id===id)||{id,status:'Open',completed:null});
          requireValue(['Normal','High','Low'].includes(input.priority),'Choose a priority.');
          setReminder(item,input);
          requireValue(!old?.completed,'Reopen the task before editing.');
          const uploads=input.uploads??[], removals=input.removeAttachments??[];
          const previousFiles=old?.attachments??[];
          requireValue(Array.isArray(uploads)&&uploads.length<=maxTaskAttachments&&Array.isArray(removals)&&
            removals.every(ref=>previousFiles.some(file=>file.ref===ref)),'Choose valid task attachments.');
          const kept=previousFiles.filter(file=>!removals.includes(file.ref));
          requireValue(kept.length+uploads.length<=maxTaskAttachments,'A task can have up to four attachments.');
          newTaskAttachments=uploads.map(taskUpload);
          removedTaskAttachments=previousFiles.filter(file=>removals.includes(file.ref));
          item.attachments=[...kept,...newTaskAttachments.map(({name,ref})=>({name,ref}))];
          Object.assign(item,{assignee:item.members[0].id,priority:input.priority,status:old?.status||'Open'});
        }
      }
    }
    if(old)items[items.indexOf(old)]=item;
    else items.push(item);
    const written=[];
    try{
      if(newTaskAttachments.length)mkdirSync(directory,{recursive:true});
      for(const {ref,bytes} of newTaskAttachments){
        const path=join(directory,'task-'+ref);
        writeFileSync(path,bytes,{mode:0o600,flag:'wx'});
        written.push(path);
      }
      persist();
    }catch(error){
      for(const path of written){try{unlinkSync(path);}catch{}}
      throw error;
    }
    for(const {ref} of removedTaskAttachments){
      try{unlinkSync(join(directory,'task-'+ref));}catch(e){if(e.code!=='ENOENT')console.warn('Could not clean up a removed task attachment.');}
    }
    if(old?.attachment&&old.attachment.ref!==item.attachment?.ref){
      try{unlinkSync(join(directory,'note-'+old.attachment.ref));}catch(e){if(e.code!=='ENOENT')console.warn('Could not clean up a replaced note attachment.');}
    }
  }
  if(inbox){
    const count=items.length;
    syncNotices(items,actor,inbox.rows,new Date().toISOString());
    if(count!==items.length)persist();
  }
  const ids=new Set(items.filter(visible).map(i=>i.id));
  const accessible=items.filter(i=>visible(i)&&(i.kind!=='notice'||(
    (!i.source||ids.has(i.source))&&(!i.dept||inbox?.scope===i.dept||['company','systems'].includes(inbox?.scope)))));
  return {actor,people,items:accessible.map(item=>{
    if(item.kind!=='task')return item;
    const {labels,...shared}=item;
    return {...shared,taskLabel:labelFor(item)};
  })};
}
