// One bounded invocation, externally scheduled on a private host only.
import {pathToFileURL} from 'node:url';
import {checkServerIdentity} from 'node:tls';
import {need,uuid} from '../../scripts/review/staff-systems.mjs';
import {processEvidence} from './process.mjs';

const host='db.bbkgwqoigmznxirztkii.supabase.co';
const user='wm_evidence_runner';
const check=`select current_database()='postgres' and current_user=session_user
  and current_user='wm_evidence_runner' and not (rolsuper or rolbypassrls or rolcreaterole
    or rolcreatedb or rolreplication) and not exists(select from pg_auth_members where member=r.oid)
  and rolvaliduntil is not null and clock_timestamp()<rolvaliduntil and rolvaliduntil<=$1::timestamptz
  and not exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='wm_access' and p.proname in ('wm_staff_projects','wm_staff_systems','wm_access_bridge')
      and has_function_privilege(current_user,p.oid,'execute'))
  and not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='wm_endpoint' and c.relname in ('staff_systems_event','stock_action','stock_product',
        'bridge_authority','record_grant','readiness','job_fact','bridge_confirmation')
      and (has_table_privilege(current_user,c.oid,'insert,update,delete,truncate')
        or has_any_column_privilege(current_user,c.oid,'insert')
        or exists(select from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
          and has_column_privilege(current_user,c.oid,a.attnum,'update')
          and not (c.relname='stock_product' and a.attname='id' and c.relrowsecurity
            and exists(select from pg_trigger t where t.tgrelid=c.oid and t.tgname='retain_stock' and t.tgenabled='O')))))
  and has_function_privilege(current_user,'wm_endpoint.evidence_task(uuid,uuid)','execute')
  and clock_timestamp()<$1::timestamptz as ok from pg_roles r where rolname=current_user`;

function parameter(v){
  // The stock queries use explicitly cast uuid[] parameters.
  if(!Array.isArray(v))return v;
  need(v.length>0&&v.every(uuid));
  return '{'+v.join(',')+'}';
}

export async function run(env){
  if(env.WM_EVIDENCE_TEST===undefined)return 'disabled';
  need(env.WM_EVIDENCE_TEST==='enabled');
  const {WM_EVIDENCE_ROOT:root,WM_EVIDENCE_EVENT:eventId,WM_EVIDENCE_UNTIL:until,
    WM_EVIDENCE_PASSWORD:password,WM_EVIDENCE_CA:ca}=env;
  const end=Date.parse(until);
  need(!env.VERCEL&&uuid(root)&&uuid(eventId)&&end>Date.now()&&end<=Date.now()+86400000&&
    new Date(end).toISOString()===until&&typeof password==='string'&&password.trim()&&
    (ca===undefined||ca.trim()));
  const postgres=(await import('postgres')).default;
  const client=postgres({host,user,port:5432,password,database:'postgres',max:1,
    prepare:false,fetch_types:false,connect_timeout:8,debug:false,onnotice:()=>{},
    ssl:{rejectUnauthorized:true,checkServerIdentity:(_,cert)=>checkServerIdentity(host,cert),...(ca?{ca}:{})}});
  try{
    return await processEvidence({transaction:fn=>client.begin(async sql=>{
      await sql.unsafe('set transaction isolation level read committed, read write');
      await sql.unsafe("set local search_path=pg_catalog,pg_temp");
      await sql.unsafe("set local statement_timeout='8s'");
      await sql.unsafe("set local lock_timeout='2s'");
      await sql.unsafe("set local idle_in_transaction_session_timeout='10s'");
      const allowed=async()=>need((await sql.unsafe(check,[until]))[0]?.ok===true&&Date.now()<end);
      await allowed();
      const result=await fn({query:async(text,params=[])=>({rows:await sql.unsafe(text,params.map(parameter))})});
      await allowed();
      return result;
    })},root,eventId);
  }finally{await client.end({timeout:2})}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log('Private evidence:',await run(process.env))}
  catch{console.error('Private evidence unavailable. Check scope and current sources.');process.exitCode=1}
}
