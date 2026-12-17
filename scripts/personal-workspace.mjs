import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {dashboardScope} from './manager-dashboard.mjs';
import {journeyShortcuts} from './journey-access.mjs';

export function recipients(actor,scope,env=process.env){
  const people=[{id:actor,label:'Me'}];
  const labels={admin:'Admin',projects:'Projects',finance:'Accounts',systems:'Systems'};
  const ids=['ADMIN','PROJECTS','ACCOUNTS_REVIEW','SYSTEMS'].flatMap(k=>
    (env['WORK_CRM_'+k+'_USER_IDS']||'').split(',').map(v=>v.trim()).filter(Boolean));
  const allowed=scope==='company'?Object.keys(labels):scope==='systems'?['admin','projects','finance']:[];
  for(const id of new Set(ids)){
    const role=dashboardScope({role:'management',actor:id,systemsReview:journeyShortcuts(id,env)},env);
    if(id!==actor&&allowed.includes(role))people.push({id,label:labels[role]+' · '+id});
  }
  return people;
}

function validDate(v){
  return /^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
}
function requireValue(ok,message){if(!ok)throw new Error(message,{cause:'workspace'});}

// One synchronous read/modify/rename per request in the single-process CRM server.
export function workspace(directory,actor,people,input,links=[]){
  const file=join(directory,'workspace.json');
  let items=[];
  try{items=JSON.parse(readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const visible=x=>x.creator===actor||x.assignee===actor;
  if(input!==undefined){
    requireValue(input&&typeof input.id==='string'&&/^[a-f0-9-]{36}$/.test(input.id),'Invalid item.');
    const old=items.find(x=>x.id===input.id);
    requireValue(!old||visible(old),'Item unavailable.');
    requireValue((old?.version||0)===input.version,'Item changed. Refresh before saving.');
    const now=new Date().toISOString();
    const item={id:input.id,creator:actor,version:input.version+1,updated:now};
    if(input.action==='star'){
      requireValue(old?.kind==='task'&&old.assignee===actor&&!old.completed,'Only the assignee can star an open task.');
      Object.assign(item,old,{priority:old.priority==='High'?'Normal':'High',version:old.version+1,updated:now});
    }else if(input.action==='status'){
      requireValue(old?.kind==='task'&&old.assignee===actor&&['Open','In progress','Waiting','Completed'].includes(input.status),'Only the assigned person can update this task.');
      Object.assign(item,old,{status:input.status,updated:now,version:old.version+1,completed:input.status==='Completed'?now:null,ack:false});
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
        requireValue(item.text.length<=32&&!items.some(i=>i.creator===actor&&i.kind===item.kind&&i.text.toLowerCase()===item.text.toLowerCase()),'Use a unique name up to 32 characters.');
      }else if(item.kind==='note'){
        requireValue(!input.title||typeof input.title==='string'&&input.title.length<=140,'Title too long.');
        requireValue(!input.reminder||validDate(input.reminder),'Invalid reminder.');
        Object.assign(item,{title:input.title||'',pinned:!!input.pinned,archived:!!input.archived,
          reminder:input.reminder||'',color:['white','lemon','mint','sky','peach','lilac','rose'].includes(input.color)?input.color:'white'});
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
        item.url=input.url||'';
        if(item.kind==='event'){
          requireValue(/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time),'Choose a valid time.');
          item.time=input.time;
        }else{
          requireValue(!input.description||typeof input.description==='string'&&input.description.length<=5000,'Description too long.');
          item.description=input.description||'';
          requireValue(people.some(p=>p.id===input.assignee),'Choose an authorised assignee.');
          requireValue(['Normal','High','Low'].includes(input.priority),'Choose a priority.');
          requireValue(!input.reminder||validDate(input.reminder)&&input.reminder<=item.date,'Reminder must be on or before the due date.');
          requireValue(!old?.completed,'Reopen the task before editing.');
          Object.assign(item,{assignee:input.assignee,priority:input.priority,reminder:input.reminder||'',
            status:old?.assignee===input.assignee?old.status:'Open'});
        }
      }
    }
    if(old)items[items.indexOf(old)]=item;
    else items.push(item);
    mkdirSync(directory,{recursive:true});
    const temp=file+'.'+randomUUID();
    writeFileSync(temp,JSON.stringify(items),{mode:0o600});
    renameSync(temp,file);
    if(old?.attachment&&old.attachment.ref!==item.attachment?.ref){
      try{unlinkSync(join(directory,'note-'+old.attachment.ref));}catch(e){if(e.code!=='ENOENT')console.warn('Could not clean up a replaced note attachment.');}
    }
  }
  return {actor,people,items:items.filter(visible)};
}
