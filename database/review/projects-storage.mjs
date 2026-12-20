// Private test schema only. Generate separately from Systems review.
// Install the missing view and release functions once, with no activation.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {dashboardSql} from './dashboard-sql.mjs';

function source(name,hash){
  const sql=readFileSync(new URL(name+'.sql',import.meta.url),'utf8').replaceAll('\r','');
  if(createHash('sha256').update(sql).digest('hex')!==hash)throw Error('Review '+name);
  return sql.split('\ncommit;')[0];
}

export function projectsStorage(){
  const bridge=source('cross-bridge-release','4b0ff112c978ac26e2d90151666c84d66c3fc58c18dae585536ef097789b04ce');
  const guarded=source('staff-projects','d9241bc86ed70e038dd5cb4b13c79b5897dd0a6e125a0f792c4fe2fab1a558c6');
  const view=bridge.slice(bridge.indexOf('create view wm_endpoint.bridge_recheck'));
  return `begin;
set local statement_timeout='15s';
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $start$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
   or not exists(select from pg_proc where oid=to_regprocedure('wm_access.wm_staff_systems(text,uuid,uuid,uuid,integer,bigint,uuid,text,text)')
     and proowner='postgres'::regrole and prosecdef and encode(sha256(convert_to(prosrc,'UTF8')),'hex')=
     '557d8d9a288bed2136ff39da414f52b6aafdfb9ab1ab64047c1ad6d7051fcf2c')
   or exists(select from pg_proc where pronamespace='wm_access'::regnamespace and proname in ('wm_access_bridge','wm_staff_projects','wm_staff_rechecks'))
 then raise exception 'Unexpected Projects baseline';end if;
end$start$;
${view}
${guarded.split('\nbegin;\n')[1]}
do $check$begin
 if exists(select from pg_proc p where p.pronamespace='wm_access'::regnamespace
      and p.proname in ('wm_access_bridge','wm_staff_projects','wm_staff_rechecks') and
      (p.proowner<>'postgres'::regrole or not p.prosecdef or p.proacl is null or
       exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner) or
       exists(select from pg_roles r where r.rolname in ('anon','authenticated','service_role','wm_preview_app','wm_preview_worker')
         and has_function_privilege(r.oid,p.oid,'execute'))))
   or exists(select from pg_roles where rolname in ('anon','authenticated','service_role','wm_preview_app','wm_preview_worker')
     and has_table_privilege(oid,'wm_endpoint.bridge_recheck','select'))
 then raise exception 'Unexpected Projects access';end if;
end$check$;
select 'Private Projects functions installed without activation' as result;
commit;`;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const sql=projectsStorage();
  console.log(process.argv.includes('--dashboard')?dashboardSql(sql,3):sql);
}
