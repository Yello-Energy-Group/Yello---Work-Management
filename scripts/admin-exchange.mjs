// Fixed server-only calls. No generic transaction, table or arbitrary query interface.
import {staffResult} from './review/staff-grid.mjs';
import {stcResult} from './review/staff-stc.mjs';
const orderText='select wm_access.wm_admin_order($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as result';
const spec={
 systemsDocument:['wm_systems_document','text,uuid,uuid,uuid,int4,uuid,int8,int4','plpgsql','off',16781312,'fe27332ce012eac3762542ffa225838d4763560c58283a4c97c253ccb65b03b6'],
 projectRoster:['wm_roster','text,uuid,uuid,uuid,int4,uuid,int4,text,text,jsonb,text,text','plpgsql','off',65536,'720ed4a5facc25acf153ca35d624c257c8c09f9c51fdb31f5d35dba4fc0fb1f2'],
 projectVisits:['wm_project_visits','text,uuid,uuid,uuid,int4,text,uuid,int4,text,text,text,text,text',
  'plpgsql','off',65536,'bf056a2d1fec9177d7784f05b940f2781187031239c9ef4290043ee20c59365a'],
 rechecks:['wm_staff_rechecks','text,uuid,uuid,uuid,int4','plpgsql','off',262144,'883919514fbea6c4155f5bdffb3bb0da0adea3233aee6e8f69fbe905e2ac863c'],
 projects:['wm_staff_projects','text,uuid,uuid,uuid,int4,int4,int8,text,uuid,bool',
  'plpgsql','off',256,'66b217f90cb169a35f4bdb1d70ea02b672ca71e482727564f56a0a7167ab2454'],
 systems:['wm_staff_systems','text,uuid,uuid,uuid,int4,int8,uuid,text,text',
  'plpgsql','off',131072,'557d8d9a288bed2136ff39da414f52b6aafdfb9ab1ab64047c1ad6d7051fcf2c'],
 jobInstruction:['wm_save_job_electrician','text,uuid,uuid,uuid,int4,uuid,uuid,text,text',
  'plpgsql','off',1024,'df1cf55f06e28b8dd920606ee2d8219b23580bf4ed8091851eeb3ae591841823'],
 amendmentStep:['wm_amendment_step','text,uuid,uuid,uuid,uuid,int4,uuid,int4,text,jsonb',
  'plpgsql','off',1048576,'2c828065055d1d8b35f1c293437a2724102390bee21e00e6812369c7dda61d08'],
 amendmentProgress:['wm_amendment_progress','text,uuid,uuid,uuid,uuid,int4',
  'plpgsql','off',1024,'5631b6dc38ada398c8b02a6e32e47a286fb739914381db8ef53ea5e935313a49'],
 staffAccounts:['wm_staff_accounts','text,uuid,uuid,uuid,uuid,int4,text,text,uuid,uuid,text',
  'plpgsql','off',1024,'34171377d465b1430ff030acb7723f32477b583dc18760f3ff5bf033cdbd3cee'],
 staffStc:['wm_staff_stc','text,uuid,uuid,uuid,uuid,int4,text,text,uuid,jsonb',
  'plpgsql','off',4300000,'0ca789937529243b446364c506e8f5f568c2fe1a1d4e36bc7976f63ff676072a'],
 staffFinal:['wm_staff_final','text,uuid,uuid,uuid,uuid,int4,int4,bool',
  'plpgsql','off',2048,'19f1f25d6ce7a031aa84ce37591f43a8d893389eba9cb997270186afb537afde'],
 staffGrid:['wm_staff_grid','text,uuid,uuid,uuid,uuid,int4,text,text,uuid,jsonb',
  'plpgsql','off',4300000,'691ef1511081b63149025575a7749daa050472371bd775d767994f5b373a3555'],
 qaGrid:['wm_qa_grid','text,uuid,uuid,uuid,uuid,int4,text,text,uuid',
  'plpgsql','off',1572864,'e1e43bdbcc617ce43e1c23c645ae899c0033d3bf5ed99cebc7577745e20ea777'],
 qaAccounts:['wm_qa_accounts','text,uuid,uuid,uuid,uuid,int4,text,text,uuid,uuid',
  'plpgsql','off',1024,'b0252c8429a001b998218815aac725e3caef073c73f59bf15033d2e54311b164'],
 final:['wm_admin_final','text,uuid,uuid,uuid,uuid,int4,int4,bool',
  'plpgsql','off',2048,'4d44d5a3d6601237aae738e296788cacaaa4b402f06a43fb0ad93127942ee6d6'],
 corrections:['wm_admin_corrections','text,uuid,uuid,uuid,uuid,int4,int4,text,text,text,bool',
  'plpgsql','off',4194304,'5808bda0917d0925b45487b68d4f66d72558f817b610fb9548b0f047769d3ee2'],
 exceptions:['wm_admin_exceptions','text,uuid,uuid,uuid,uuid,int4,int4,int4,text',
  'plpgsql','off',4194304,'7a9675712592c8c031b013e144b525d560c15a9936a650b93336027b257dda45'],
 adminOrder:['wm_admin_order','text,uuid,uuid,uuid,uuid,text,int4,uuid,text,text,text,text,int4,bool',
  'plpgsql','off',4194304,'e751e47f8c4de96dd686c48234b7af1dc59fcdd2cc92bdea534320c2256f8e0d'],
 adminDocument:['wm_access_admin_document','text,uuid,uuid,uuid,uuid,uuid,int4,int4,text,bool',
  'sql','on',16781312,'5ca40b7e2e2594edc3526b91cf9a46e272ca7f0ddcea67efad2f057afd0d716c']
};
function check(ok){if(!ok)throw Error('Private Admin service unavailable');}
function trusted([name,types,language,readonly,limit,hash]){
 return `exists(select from pg_proc p where p.oid=to_regprocedure('wm_access.${name}(${types})')
       and p.proowner='postgres'::regrole and p.prosecdef and p.provolatile='v'
       and p.prolang=(select oid from pg_language where lanname='${language}')
       and p.prorettype='jsonb'::regtype and not p.proretset
       and p.proconfig=array['search_path=pg_catalog, pg_temp']
     and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') in ('${hash}'${name==='wm_admin_order'?",'e90e52414cd7f98b37d7a0c66039bdb626e34631414dc14793dbaa131d2b4f93','dee8ce3b5dd6ea1c7d6909e2213a9a2edd12926ab8c6014a146e431d34938c5a'":
       name==='wm_amendment_progress'?",'2c361ef17b8492013c68a428aef8ea8493a6d1ff8b4d6118c97e2f2e157974f1'":
       name==='wm_amendment_step'?",'6e7b6cf0a6e1ea6ac3de666ff864cbfb61586e99abc3ddb3a8ae5521cdd2de42','669ac3216f8ebc25427c57d8f3d67aa81e9273c2f7ef55d08624c35c9707b326'":
       name==='wm_access_admin_document'?",'a855f1cf2b82014ec4fe80297524bd5470e4cff31024015256736fddf1f9cca2'":''})
       and has_function_privilege('wm_preview_app',p.oid,'EXECUTE')
       and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner
          and (a.grantee<>'wm_preview_app'::regrole or a.is_grantable or a.grantor<>p.proowner)))`;
}
function statement(entry){
 const [name,types,,readonly,limit]=entry;
 const args=types.split(',').map((t,i)=>'($'+(i+1)+'::pg_catalog.text)::pg_catalog.'+t);
 return `with result as materialized (
   select wm_access.${name}(${args.join(',')})::pg_catalog.text as payload
   where session_user='wm_preview_app' and current_user='wm_preview_app'
     and current_setting('transaction_read_only')='${readonly}' and ${trusted(entry)})
   select payload from result where octet_length(convert_to(payload,'UTF8'))<=${limit}`;
}
const queries=new Map(Object.entries(spec).map(([k,v])=>[k,statement(v)]));
// Probe alongside normal order resolution. An uninstalled or disabled reader
// adds no extra database round trip and cannot block an existing Admin page.
const resolveWithProgress=`select o.payload,${trusted(spec.amendmentProgress)} as amendment_enabled
  from (${queries.get('adminOrder')}) o`;
export async function adminExchange(tx,name,values,requireTime){
 check(queries.has(name));
 const doc=name==='adminDocument';
 let closed=false,resolved=null,progressEnabled=false;
 const call=async (args,method=name)=>{
   requireTime();
   check(!closed&&Array.isArray(args)&&args.length===spec[method][1].split(',').length);
   const params=args.map(x=>{
     check(x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x));
     return tx.typed(x===null?null:String(x),25);
   });
   if(['qaAccounts','qaGrid','staffFinal','staffGrid','staffStc','staffAccounts'].includes(method)){
     // Keep Admin readable before installation and after removing test execution rights.
     const [proc,types]=spec[method];
     const [present]=await tx.unsafe(`select coalesce(has_function_privilege(current_user,
       to_regprocedure('wm_access.${proc}(${types})'),'EXECUTE'),false) as enabled`);
     if(present?.enabled===false||present?.enabled==='f'){
       check(method==='staffFinal'?args[7]===false:args[6]==='read');
       // Distinguish a retired capability from a live reader returning no assignment.
       return method==='staffFinal'?undefined:null;
     }
     requireTime();
   }
   if(method==='systemsDocument'){
     const [available]=await tx.unsafe(`select ${trusted(spec.systemsDocument)} as enabled`);
     requireTime();
     if(available?.enabled!==true&&available?.enabled!=='t')return null;
   }
   const resolving=method==='adminOrder'&&args[5]==='resolve';
   if(method==='amendmentProgress'||method==='amendmentStep'){
     check(resolved&&resolved.every((v,i)=>v===args[i])&&Number.isSafeInteger(args[5])&&args[5]>=0);
     if(!progressEnabled){check(method==='amendmentProgress');return null;}
     if(method==='amendmentStep'&&args.slice(6).every(v=>v===null)){
       const [cap]=await tx.unsafe(`select ${trusted(spec.amendmentStep)} as enabled`);
       requireTime();
       if(cap?.enabled===false||cap?.enabled==='f')return null;
       check(cap?.enabled===true||cap?.enabled==='t');
     }
   }
   const rows=await tx.unsafe(resolving?resolveWithProgress:queries.get(method),params,{simple:false});
   requireTime();
   if(method==='systemsDocument'&&rows?.length===0)return null;
   check(rows?.length===1&&Object.keys(rows[0]).length===(resolving?2:1)&&typeof rows[0].payload==='string'&&
     Buffer.byteLength(rows[0].payload,'utf8')<=spec[method][4]);
   const result=JSON.parse(rows[0].payload);
   if(['systemsDocument','systems','projects','rechecks','projectRoster','projectVisits'].includes(method))return result; // Validated inside the same transaction by systems-interface.
   if(method==='jobInstruction'){
     const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
     check(result&&Object.keys(result).sort().join(',')==='event,head,scope,until'&&
       uuid(result.event)&&uuid(result.scope)&&(result.head===null||uuid(result.head))&&
       (args[5]===null||args[5]===result.head)&&Number.isSafeInteger(result.until)&&result.until>Date.now());
     return result;
   }
   if(method==='amendmentStep'){
     if(result===null){check(args.slice(6).every(v=>v===null));return null;}
     check(result&&Object.keys(result).sort().join(',')==='acceptedOn,adminRevision,available,batch,event,files,grid,history,scope,stc,steps,strata,threads,until'&&
       [null,'Yes','No'].includes(result.strata)&&Array.isArray(result.available)&&
       result.available.includes('field-Strata Managed')===(result.strata!==null)&&
       result.event===args[4]&&result.adminRevision===args[5]&&Number.isSafeInteger(result.until)&&result.until>Date.now()&&
       Array.isArray(result.steps)&&result.steps.length<=256&&Array.isArray(result.files)&&result.files.length<=8&&
       (args[6]===null||result.batch===args[6]&&result.steps.length===args[7]+1));
     return result;
   }
   if(method==='amendmentProgress'){
     if(result===null)return null;
     check(result&&Object.keys(result).sort().join(',')==='adminRevision,answered,event,finalized,proposed,revision,scope,stage,until'&&
       result.event===args[4]&&result.adminRevision===args[5]&&Number.isSafeInteger(result.until)&&result.until>Date.now());
     return result;
   }
   if(method==='staffGrid')return staffResult(result,args);
   if(method==='staffStc')return stcResult(result,args);
   if(method==='staffFinal'&&result===null){check(args[7]===false);return null;}
   if(method==='qaGrid'){
     if(result===null){check(args[6]==='read');return null;}
     const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
     const file=f=>['application','approval'].includes(f.kind)&&digest(f.digest)&&
       typeof f.filename==='string'&&/^QA[-A-Za-z0-9_. ]+\.pdf$/.test(f.filename);
     check(digest(result.source));
     if(args[6].startsWith('file-')){
       check(Object.keys(result).sort().join(',')==='content,digest,filename,kind,source'&&
         file(result)&&args[6]==='file-'+result.kind&&result.source===args[7]&&typeof result.content==='string');
     }else{
       const steps=['email','sms','application','approval'];
       check(Object.keys(result).sort().join(',')==='files,history,number,source,stage'&&
         Number.isInteger(result.stage)&&result.stage>=0&&result.stage<=4&&
         Array.isArray(result.history)&&result.history.length===result.stage&&
         result.history.every((e,i)=>Object.keys(e).sort().join(',')==='at,id,operation'&&
           e.operation===steps[i]&&typeof e.at==='string'&&Number.isFinite(Date.parse(e.at))&&
           typeof e.id==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.id))&&
         new Set(result.history.map(h=>h.id)).size===result.stage&&
         Array.isArray(result.files)&&result.files.length===2&&result.files.every(f=>
           Object.keys(f).sort().join(',')==='digest,filename,kind'&&file(f))&&
         result.files[0].kind!==result.files[1].kind&&result.files[0].digest!==result.files[1].digest&&
         (result.stage===4?typeof result.number==='string'&&result.number.startsWith('QA-'):result.number===null)&&
         (args[6]==='read'||result.history.at(-1)?.id===args[8]&&result.history.at(-1).operation===args[6]));
     }
     return result;
   }
   if(method==='qaAccounts'||method==='staffAccounts'){
     if(result===null){check(args[6]==='read');return null;}
     check(Object.keys(result).sort().join(',')==='at,confirmed,prior,source'&&
       typeof result.source==='string'&&/^[a-f0-9]{64}$/.test(result.source)&&typeof result.confirmed==='boolean'&&
       (result.prior===null?result.at===null&&!result.confirmed:
         typeof result.prior==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(result.prior)&&
         typeof result.at==='string'&&Number.isFinite(Date.parse(result.at)))&&
       (args[6]==='read'||result.source===args[7]&&result.prior===args[9]&&result.confirmed===(args[6]==='confirm')));
     return result;
   }
   check(result&&typeof result==='object'&&!Array.isArray(result));
   if(method==='final'||method==='staffFinal'){
     check(result.event===args[4]&&result.revision===args[5]+Number(args[7])&&
       typeof result.available==='boolean'&&typeof result.approved==='boolean'&&
       Number.isSafeInteger(result.sequence)&&result.sequence>=0&&
       (result.approved?!result.available&&typeof result.at==='string'&&Number.isFinite(Date.parse(result.at)):result.at===null)&&
       (!args[7]||result.approved&&result.sequence===args[6]));
   }else if(method==='corrections'){
     check(result.event===args[4]&&result.revision===args[5]&&Array.isArray(result.history));
   }else if(method==='exceptions'){
     check(result.event===args[4]&&result.revision===args[5]&&Array.isArray(result.items));
   }else if(doc){
     check(['native','actor','provider','root','event','submission','sourceVersion','orderVersion','document']
       .every((key,i)=>result[key]===args[i])&&
       (args[9]===true?typeof result.content==='string':args[9]===false&&result.content===null));
   }else if(args[5]==='resolve'){
     check(args[4]===null&&result.order?.root_id===args[3]&&result.order.source_version===args[6]&&
       result.order.order_version===1&&typeof result.order.event_id==='string');
     resolved=[...args.slice(0,4),result.order.event_id];
     progressEnabled=rows[0].amendment_enabled===true||rows[0].amendment_enabled==='t';
   }else check(result.order?.root_id===args[3]&&result.order?.event_id===args[4]);
   return result;
 };
 try{
   if(doc)return await call(values);
   return await values[0](Object.freeze({qaAccounts:args=>call(args,'qaAccounts'),qaGrid:args=>call(args,'qaGrid'),
    staffFinal:args=>call(args,'staffFinal'),staffGrid:args=>call(args,'staffGrid'),
    staffStc:args=>call(args,'staffStc'),
    jobInstruction:args=>call(args,'jobInstruction'),
    projectVisits:args=>call(args,'projectVisits'),projectRoster:args=>call(args,'projectRoster'),
    systemsDocument:args=>call(args,'systemsDocument'),
    systems:args=>call(args,'systems'),projects:args=>call(args,'projects'),rechecks:args=>call(args,'rechecks'),
    staffAccounts:args=>call(args,'staffAccounts'),amendmentProgress:args=>call(args,'amendmentProgress'),
    amendmentStep:args=>call(args,'amendmentStep'),
    final:args=>call(args,'final'),corrections:args=>call(args,'corrections'),exceptions:args=>call(args,'exceptions'),query:async(sql,args)=>{
     check(sql===orderText);
     return {rows:[{result:await call(args)}]};
   }}));
 }finally{closed=true;}
}
