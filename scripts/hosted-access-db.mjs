import {Socket} from 'node:net';
import {checkServerIdentity} from 'node:tls';
import {unavailable} from './hosted-access-provider.mjs';
import {validAccessResult} from './hosted-access-result.mjs';
import {validFinanceBinding} from './finance-binding.mjs';
import {adminExchange} from './admin-exchange.mjs';

export const maxJsonReplyBytes=4*1024*1024;
const textOid=25,cleanupMs=25;
const signatures={
  readiness:[],accounts:['text','uuid','uuid','text'],
  archive:['text','uuid','uuid','text','text','text'],
  intake:['text','uuid','uuid','uuid','int4','int4'],
  reconciled:['text','uuid','uuid','uuid'],
  proposal:['text','uuid','uuid','uuid'],
  document:['text','uuid','uuid','text','text','int4'],
  open:['text','uuid','uuid','timestamptz','timestamptz','timestamptz','text'],
  read:['text','text','text'],
  retire:['text'],
  pending:[],
  finish:['text','bool']
};
const operations={
  wm_preview_app:['readiness','open','read','retire','finish','archive','document','proposal','reconciled','intake','accounts'],
  wm_preview_worker:['pending','finish']
};

const label='[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const poolerHost=new RegExp('^(?:'+label+'\\.)+pooler\\.supabase\\.com$(?![\\s\\S])');

export function databaseConfig(env,ref,worker){
  const host=env.WORK_CRM_DB_HOST,password=env.WORK_CRM_DB_PASSWORD,ca=env.WORK_CRM_DB_TLS_CA;
  const direct=host==='db.'+ref+'.supabase.co';
  if(typeof host!=='string'||host.length>253||(!direct&&!poolerHost.test(host))
    ||typeof password!=='string'||password.length===0
    ||(ca!==undefined&&(typeof ca!=='string'||ca.trim().length===0))){
    throw Error('Invalid hosted Work Management configuration.');
  }
  const role=worker?'wm_preview_worker':'wm_preview_app';
  return {host,port:direct?5432:6543,user:direct?role:role+'.'+ref,role,password,ca};
}

// No application function calls or row access. Return a single boolean only.
const readiness=`with expected(signature,body_hash,reader_role) as (values
  ('wm_access.wm_access_read(text,text,text)','bd5e948daed7b9c3de1a6266a5195cacde2c38e13c402b3740d7298a026d3565','wm_preview_app'),
  ('public.wm_records(text,uuid,integer,integer,jsonb)','a3f1b1312de8a5280bc0ca3cdcfee9182aad25b54d13aefd2c8063b95469aef5','authenticated')
)
select session_user='wm_preview_app' and current_user='wm_preview_app'
  and current_setting('transaction_read_only')='on'
  and count(*)=2 and bool_and(coalesce(
    p.proowner='postgres'::regrole and p.prosecdef and p.prorettype='jsonb'::regtype
    and not p.proretset and p.prolang=(select oid from pg_language where lanname='plpgsql')
    and p.proconfig=array[case when reader_role='wm_preview_app'
      then 'search_path=pg_catalog, pg_temp' else 'search_path=""' end]
    and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=body_hash
    and has_function_privilege(reader_role,p.oid,'EXECUTE')
    and has_function_privilege('wm_preview_app',p.oid,'EXECUTE')=(reader_role='wm_preview_app')
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('wm_preview_worker',p.oid,'EXECUTE')
    and (reader_role='authenticated' or (
      not has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('service_role',p.oid,'EXECUTE')))
    and p.proacl is not null and not exists (
      select from aclexplode(p.proacl) a where a.grantee<>p.proowner
        and (a.is_grantable or a.grantor<>p.proowner or
          (a.grantee<>reader_role::regrole and
            (reader_role<>'authenticated' or a.grantee<>'service_role'::regrole))))
  ,false)) as ready from expected join pg_proc p on p.oid=to_regprocedure(signature)`;

export const projectReadiness=`with expected(signature,body_hash,reader_role) as (values
  ('wm_access.wm_roster(text,uuid,uuid,uuid,int4,uuid,int4,text,text,jsonb,text,text)','720ed4a5facc25acf153ca35d624c257c8c09f9c51fdb31f5d35dba4fc0fb1f2','wm_preview_app'),
  ('wm_access.wm_project_visits(text,uuid,uuid,uuid,int4,text,uuid,int4,text,text,text,text,text)','bf056a2d1fec9177d7784f05b940f2781187031239c9ef4290043ee20c59365a','wm_preview_app'),
  ('wm_access.wm_access_open(text,uuid,uuid,timestamptz,timestamptz,timestamptz,text)','9e2f95212767ecd660af2600cae07e34705ba2da638f96060c2e6caa90cb3bc2','wm_preview_app'),
  ('wm_access.wm_access_read(text,text,text)','294de72b2e912cda4f3d3faf2726b95119d56a0d72a518918a5341f45950004d','wm_preview_app'),
  ('public.wm_records(text,uuid,integer,integer,jsonb)','acc4527e76803574d89ef3bf086d52ab78dc049a5de06247855adaf5ac246cfe','authenticated')
)
select session_user='wm_preview_app' and current_user='wm_preview_app'
  and current_setting('transaction_read_only')='on'
  and count(*)=5 and bool_and(coalesce(
    p.proowner='postgres'::regrole and p.prosecdef and p.prorettype=case when signature='wm_access.wm_access_open(text,uuid,uuid,timestamptz,timestamptz,timestamptz,text)' then 'text'::regtype else 'jsonb'::regtype end
    and not p.proretset and p.prolang=(select oid from pg_language where lanname=case when signature='wm_access.wm_access_open(text,uuid,uuid,timestamptz,timestamptz,timestamptz,text)' then 'sql' else 'plpgsql' end)
    and p.proconfig=array[case when reader_role='wm_preview_app'
      then 'search_path=pg_catalog, pg_temp' else 'search_path=""' end]
    and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=body_hash
    and has_function_privilege(reader_role,p.oid,'EXECUTE')
    and has_function_privilege('wm_preview_app',p.oid,'EXECUTE')=(reader_role='wm_preview_app')
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('wm_preview_worker',p.oid,'EXECUTE')
    and (reader_role='authenticated' or (
      not has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('service_role',p.oid,'EXECUTE')))
    and p.proacl is not null and not exists (
      select from aclexplode(p.proacl) a where a.grantee<>p.proowner
        and (a.is_grantable or a.grantor<>p.proowner or
          (a.grantee<>reader_role::regrole and
            (reader_role<>'authenticated' or a.grantee<>'service_role'::regrole))))
  ,false)) as ready from expected join pg_proc p on p.oid=to_regprocedure(signature)`;

const replyLimit=name=>name==='proposal'?16781312:name==='document'?6800000:maxJsonReplyBytes;
function statement(role,name){
  if(name==='readiness')return readiness;
  const args=signatures[name].map((type,index)=>'($'+(index+1)+'::pg_catalog.text)::pg_catalog.'+type);
  const call='wm_access.wm_access_'+name+'('+args.join(',')+')';
  const identity="session_user = '"+role+"' and current_user = '"+role+"'";
  const doc=name==='accounts'||name==='document'||name==='proposal'||name==='reconciled'||name==='intake';
  const fingerprints=name==='accounts'?['f945a204044939232ad29cdecc8ec4dddde1b89ccf8cc5b769970c8f01530a77']:name==='proposal'?[
    '68c3b5d4106f29d71f76e0d347d480e8bb4056e3d03936610aca758815cfdc97',
    '6c30fe0b49f23fb345b41904017e52831b7881e5a1a70d671a2f557dca493106'
  ]:name==='intake'?[
    '32bb274bdb128acb2ae12490494fd68e2b0dd729b9e0430d057a2f6e2cbe6f42',
    '563551c6816adfda35d30237cbb4a2241de07744f15ef24790ecd15bce40fc38'
  ]:name==='reconciled'?[
    '1ed46d88efd10878dd51cd8dfdfd47469e7a92ca46cf6bd230cbe4a05d809119',
    '5eba240e092042da06f625b1570af7024a3fb764d1726f1bbaf6535a35ffba22'
  ]:[doc?'3b1f18eacfee32c9f77490bc5c177fac31048136e18ceed9e1cc14e0058bf12b':'2b7465bd462ca674dfa1bd03231fada7fb440b0bea290ff8b3fd80bc55b1a45b'];
  const gate=name==='archive'||doc?identity+` and current_setting('transaction_read_only')='on'
    and exists(select from pg_proc p where p.oid=to_regprocedure('wm_access.wm_access_${name}(${signatures[name].join(',')})')
    and p.proowner='postgres'::regrole and p.prosecdef and p.provolatile='s'
    and p.proconfig=array['search_path=pg_catalog, pg_temp']
    and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') in (${fingerprints.map(pin=>"'"+pin+"'").join(',')})
    and p.proacl is not null and not exists(select from aclexplode(p.proacl) a
      where a.grantee<>p.proowner and (a.grantee<>'wm_preview_app'::regrole or a.is_grantable)))`:identity;
  if(name==='finish'){
    return `with result as materialized (select ${call} where ${identity})
      select true as acknowledged from result`;
  }
  return `with result as materialized (
      select coalesce(pg_catalog.to_json(${call})::pg_catalog.text,'null') as payload where ${gate}
    ), sized as (
      select payload,pg_catalog.octet_length(pg_catalog.convert_to(payload,'UTF8'))>${replyLimit(name)} as overflow
      from result
    )
    select overflow,case when overflow then null else payload end as payload from sized`;
}

function parseResult(name,values,rows){
  if(!Array.isArray(rows)||rows.length!==1)throw unavailable();
  const [row]=rows;
  if(name==='readiness'){
    if(row?.ready!==true||Object.keys(row).length!==1)throw unavailable();
    return true;
  }
  if(name==='finish'){
    if(row?.acknowledged!==true||Object.keys(row).length!==1)throw unavailable();
    return;
  }
  if(row?.overflow!==false||typeof row.payload!=='string'||Object.keys(row).length!==2
    ||Buffer.byteLength(row.payload,'utf8')>replyLimit(name))throw unavailable();
  const value=JSON.parse(row.payload);
  if(name==='accounts')return value;
  if((name==='intake'||name==='reconciled')&&value===null)return null;
  if(name==='intake'||name==='proposal'||name==='reconciled'){
    if(!value||value.nativeSessionId!==values[0]||value.actorId!==values[1]||
      value.providerSessionId!==values[2]||value.root!==values[3])throw unavailable();
    return value;
  }
  if(name==='archive'||name==='document'){
    if(!value||value.nativeSessionId!==values[0]||value.actorId!==values[1]||
      value.providerSessionId!==values[2]||value.boardId!==values[3])throw unavailable();
    return value;
  }
  const finance=name==='read'&&values[1]==='finance-binding';
  if(!(finance?validFinanceBinding(values,value):validAccessResult(name,values,value)))throw unavailable();
  return value;
}

function socketFor(host,port,sockets,requireTime){
  let allocated=false;
  return (_options,targetHost,targetPort)=>new Promise((resolve,reject)=>{
    requireTime();
    if(allocated||targetHost!==host||targetPort!==port)throw unavailable();
    allocated=true; // The driver may try to reconnect after a startup disconnect.
    const socket=new Socket();
    sockets.add(socket);
    function settle(error){
      socket.off('connect',connected);
      socket.off('error',settle);
      socket.off('close',closed);
      if(error)reject(error);
      else resolve(socket);
    }
    function closed(){settle(unavailable());}
    function connected(){
      try{requireTime();socket.setNoDelay(true);settle();}
      catch(error){settle(error);}
    }
    socket.once('error',settle);
    socket.once('close',closed);
    socket.once('connect',connected);
    try{socket.connect({host,port});}
    catch(error){settle(error);}
  });
}

async function endClient(client){
  let timer;
  try{
    await Promise.race([
      new Promise(resolve=>{timer=setTimeout(resolve,cleanupMs);}),
      Promise.resolve().then(()=>client.end({timeout:0})).catch(()=>{})
    ]);
  }finally{clearTimeout(timer);}
}

// Apply all three transaction-local settings in one round trip. Keep the
// read-only declaration first, and execute the reader only after setup succeeds.
const setupTransaction=`select pg_catalog.set_config('search_path','pg_catalog, pg_temp',true),
  pg_catalog.set_config('statement_timeout',$1::pg_catalog.text,true),
  pg_catalog.set_config('idle_in_transaction_session_timeout',$1::pg_catalog.text,true)`;

function denyOfflineSocket(){
  throw Error('Offline Work Management cannot open database sockets.');
}

export function createDatabaseRpc(config,options={}){
  return transport(config,options,false);
}

// Keep this transport private to the server's Admin store and document renderer.
// It is never exposed through createDatabaseRpc or the worker.
export function createAdminTransport(config,{enabled=false,...options}={}){
  if(enabled!==true)return null;
  if(config.role!=='wm_preview_app')throw unavailable();
  const exchange=transport(config,options,true);
  return Object.freeze({
    db:Object.freeze({transaction:fn=>exchange('adminOrder',[fn])}),
    read:args=>exchange('adminDocument',args)
  });
}

function transport(config,{createClient,timeoutMs=8000,offline=false,projectPlanning=false},adminOnly){
  const {host,port,user,role,password,ca}=config;
  if(!Object.hasOwn(operations,role)||((offline||createClient!==undefined)&&typeof createClient!=='function')||
    !Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>8000){
    throw Error('Invalid hosted Work Management transport.');
  }
  const statements=new Map(operations[role].map(name=>[name,projectPlanning===true&&name==='readiness'?projectReadiness:statement(role,name)]));
  const limit=role==='wm_preview_worker'?8:4;
  let active=0;
  return async (name,values)=>{
    if(active>=limit||!Array.isArray(values)||(adminOnly
      ? (name==='adminOrder'?values.length!==1||typeof values[0]!=='function':name!=='adminDocument'||values.length!==10)
      : !statements.has(name)||values.length!==signatures[name].length)){
      throw unavailable();
    }
    const expires=performance.now()+timeoutMs;
    active++;
    const sockets=new Set();
    let client,timer,closed=false;
    function closeSockets(){
      closed=true;
      for(const socket of sockets)socket.destroy();
      sockets.clear();
    }
    function requireTime(){
      const remaining=expires-performance.now();
      if(closed||remaining<=0){
        closeSockets();
        throw unavailable();
      }
      return remaining;
    }
    async function exchange(){
      requireTime();
      const connect=createClient??(await import('postgres')).default;
      requireTime();
      client=connect({host,port,user,password,database:offline?'wm-native-rehearsal':'postgres',
        max:1,min:0,prepare:false,fetch_types:false,
        connect_timeout:8,query_timeout:0,debug:false,onnotice:()=>{},sslnegotiation:'postgres',
        ssl:{rejectUnauthorized:true,checkServerIdentity:(_name,cert)=>checkServerIdentity(host,cert),
          ...(ca===undefined?{}:{ca})},
        socket:offline?denyOfflineSocket:socketFor(host,port,sockets,requireTime)});
      requireTime();
      const result=await client.begin(async tx=>{
        requireTime();
        if(name==='adminOrder')await tx.unsafe('set transaction isolation level read committed, read write');
        if(name==='accounts'||name==='adminDocument'||name==='intake'||name==='reconciled'||name==='proposal'||name==='document'||name==='archive'||name==='readiness'||(name==='read'&&['native-active-read','finance-binding'].includes(values[1])))
          await tx.unsafe('set transaction read only');
        if(name==='accounts')await tx.unsafe("select pg_catalog.set_config('join_collapse_limit','1',true),pg_catalog.set_config('from_collapse_limit','1',true)");
        const remaining=Math.ceil(requireTime());
        await tx.unsafe(setupTransaction,[tx.typed(String(remaining),textOid)]);
        requireTime();
        if(adminOnly){
          const value=await adminExchange(tx,name,values,requireTime);
          requireTime();
          return value;
        }
        const args=values.map(value=>tx.typed(value===null?null:String(value),textOid));
        requireTime();
        const rows=await tx.unsafe(statements.get(name),args,{simple:false});
        requireTime();
        const value=parseResult(name,values,rows);
        requireTime();
        return value;
      });
      requireTime();
      return result;
    }
    try{
      const deadline=new Promise((_,reject)=>{
        timer=setTimeout(()=>{
          closeSockets();
          reject(unavailable());
        },timeoutMs);
      });
      const result=await Promise.race([deadline,exchange()]);
      requireTime();
      return result;
    }catch{throw unavailable();}
    finally{
      clearTimeout(timer);
      closeSockets();
      if(client)await endClient(client);
      active--;
    }
  };
}
