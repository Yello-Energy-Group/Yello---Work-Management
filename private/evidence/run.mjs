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
  and not exists(select from pg_namespace n where n.nspname in ('wm_endpoint','wm_access','sales_intake')
    and has_schema_privilege(current_user,n.oid,'usage'))
  and not has_schema_privilege(current_user,'wm_evidence','create')
  and not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='wm_evidence' and c.relkind='v' and (
      has_table_privilege(current_user,c.oid,'delete,truncate,update')
      or (has_any_column_privilege(current_user,c.oid,'insert') and c.relname not in
        ('bridge_source','bridge_revision','bridge_evidence','systems_packet','staff_bridge_input'))
      or exists(select from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
        and has_column_privilege(current_user,c.oid,a.attnum,'update')
        and a.attname<>'lock_only' and not (c.relname='bridge_evidence' and a.attname='withdrawn_at'))))
  and has_function_privilege(current_user,'wm_evidence.evidence_task(uuid,uuid)','execute')
  and clock_timestamp()<$1::timestamptz as ok from pg_roles r where rolname=current_user`;

// The evidence writer already serialises its JSON parameters. The PostgreSQL
// driver otherwise quotes that JSON again when it infers a jsonb parameter.
export const evidenceTypes={json:{to:114,from:[114,3802],
  serialize:value=>typeof value==='string'?value:JSON.stringify(value),parse:JSON.parse}};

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
    prepare:false,fetch_types:false,connect_timeout:8,debug:false,onnotice:()=>{},types:evidenceTypes,
    ssl:{rejectUnauthorized:true,checkServerIdentity:(_,cert)=>checkServerIdentity(host,cert),...(ca?{ca}:{})}});
  try{return await runTransaction(client,root,eventId,until)}
  finally{await client.end({timeout:2})}
}

export async function runTransaction(client,root,eventId,until){
    const end=Date.parse(until);
    need(uuid(root)&&uuid(eventId)&&end>Date.now()&&end<=Date.now()+86400000&&new Date(end).toISOString()===until);
    return processEvidence({transaction:fn=>client.begin(async sql=>{
      await sql.unsafe('set transaction isolation level read committed, read write');
      await sql.unsafe("set local search_path=pg_catalog,pg_temp");
      await sql.unsafe("set local statement_timeout='8s'");
      await sql.unsafe("set local lock_timeout='2s'");
      await sql.unsafe("set local idle_in_transaction_session_timeout='10s'");
      const allowed=async()=>need((await sql.unsafe(check,[until]))[0]?.ok===true&&Date.now()<end);
      await allowed();
      const result=await fn({query:async(text,params=[])=>{
        for(const v of params)if(Array.isArray(v))need(v.length>0&&v.every(uuid));
        // Only the fixed internal workflow statements reach this adapter. The
        // database grants no direct access to the original schemas. Keep the
        // STC file hash comparison in PostgreSQL without exposing its bytes.
        const scoped=text.replace(/\b(?:wm_endpoint|sales_intake)\./g,'wm_evidence.')
          .replace("encode(sha256(f.body),'hex')","f.calculated_digest");
        return {rows:await sql.unsafe(scoped,params)};
      }});
      await allowed();
      return result;
    })},root,eventId);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log('Private evidence:',await run(process.env))}
  catch{console.error('Private evidence unavailable. Check scope and current sources.');process.exitCode=1}
}
