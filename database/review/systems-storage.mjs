// Generate a single guarded installation for the private test schema.
// No connections, assignments, release procedures or execution grants.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {dashboardSql} from './dashboard-sql.mjs';

const sources={
  'staff-stock':'d996ace8dca46824ac3a33d0ae1aa64fb1aef6a15f67b02e0854739f80fd3f90',
  'staff-bridge-input':'c0f11da573be546b398c4ffe6ce0d8888e09d95ed0b3d4833f0d99984f49d385',
  'staff-systems':'7cb438efed89bc471769be1ed16361330818f712534e8e4efeb5bbfc1b9b12bd',
  'staff-systems-interface':'02fd567ca199f77658dd05d52cf12b58d6bd375e289bb0f4c1e55c7f0155048e'
};

export function systemsStorage(){
  const sql=Object.entries(sources).map(([file,hash])=>{
    const body=readFileSync(new URL(file+'.sql',import.meta.url),'utf8').replaceAll('\r','');
    if(createHash('sha256').update(body).digest('hex')!==hash||
       body.match(/^begin;$/gm)?.length!==1||body.match(/^commit;$/gm)?.length!==1)
      throw Error('Review '+file+' before installation');
    return body.split('\nbegin;\n')[1].split('\ncommit;')[0];
  }).join('\n');
  return `-- yello-crm-test only. Install empty private storage and an inaccessible writer.
begin;
set local statement_timeout='15s';
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $baseline$begin
 if exists(select from pg_proc where pronamespace='wm_access'::regnamespace
      and proname in ('wm_staff_systems','wm_access_bridge'))
   or to_regclass('wm_endpoint.bridge_recheck') is not null
 then raise exception 'Unexpected Systems or release baseline';end if;
end$baseline$;
${sql}
do $audit$declare item text; t regclass; f regprocedure;
begin
 foreach item in array array['stock_scope','stock_revocation','stock_action','stock_product','stock_reservation',
    'stock_line','stock_result','staff_bridge_input','staff_systems_event','systems_packet'] loop
   t:=('wm_endpoint.'||item)::regclass;
   if not exists(select from pg_class where oid=t and relrowsecurity and relowner='postgres'::regrole)
    or exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app','wm_preview_worker')
      and has_table_privilege(oid,t,'select,insert,update,delete,truncate,references,trigger'))
    or not exists(select from pg_trigger where tgrelid=t and tgenabled='O'
      and tgfoid='wm_endpoint.preserve_bridge_source()'::regprocedure)
   then raise exception 'Unexpected private storage permissions or retention';end if;
 end loop;
 foreach f in array array['wm_endpoint.systems_guard(uuid)'::regprocedure,
    'wm_access.wm_staff_systems(text,uuid,uuid,uuid,integer,bigint,uuid,text,text)'::regprocedure] loop
   if exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app','wm_preview_worker')
      and has_function_privilege(oid,f,'execute'))
    or not exists(select from pg_proc where oid=f and proowner='postgres'::regrole and
       proacl is not null and not exists(select from aclexplode(proacl) a where a.grantee<>proowner) and
       ((proname='systems_guard' and not prosecdef) or (proname='wm_staff_systems' and prosecdef
        and proconfig=array['search_path=pg_catalog, pg_temp'] and encode(sha256(convert_to(prosrc,'UTF8')),'hex')=
       '557d8d9a288bed2136ff39da414f52b6aafdfb9ab1ab64047c1ad6d7051fcf2c')))
   then raise exception 'Unexpected function or execution rights';end if;
 end loop;
end$audit$;
select 'Private stock and Systems installed without activation' as result;
commit;`;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const sql=systemsStorage();
  console.log(process.argv.includes('--dashboard')?dashboardSql(sql,2):sql);
}
