// Generate review SQL only. No connection, activation, role or release command.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

function checked(name, digest) {
  const sql = readFileSync(new URL('./'+name+'.sql', import.meta.url), 'utf8').replaceAll('\r','');
  if (createHash('sha256').update(sql).digest('hex') !== digest)
    throw Error('Re-review the storage boundary in '+name);
  if (sql.match(/^begin;$/gm)?.length !== 1 || sql.match(/^commit;$/gm)?.length !== 1)
    throw Error('Unexpected transaction boundaries');
  return sql.split('\nbegin;\n').at(-1).replace(/^begin;\n/,'').split('\ncommit;')[0];
}

export function staffStorage() {
  const source = checked('cross-bridge-release','4b0ff112c978ac26e2d90151666c84d66c3fc58c18dae585536ef097789b04ce');
  // Retain withdrawal and historical QA exclusions. Leave the existing
  // authority table untouched and omit both the recheck view and release RPC.
  const storage = source.split('-- Returned reviews remain separate')[0]
    .replace('revoke all on wm_endpoint.bridge_authority,','revoke all on ');
  const accounts = checked('bridge-accounts','81c91eaba0a0f420e61f4e622573e6531393e871849b6b069479e6e109f83d26');
  const price = checked('staff-accounts','4fe6e34c764f00b80bd1a9bb8baa1f2a7768a3bcce432766eb1b5a26bee475dd');
  const stc = checked('staff-stc','b22a9c4ce42a10d4d382de04506b3595ecde2a37f26442d748d75276b1d6fd32');
  const body = [storage,accounts,price,stc].join('\n');
  if (/^(begin;|commit;|grant\s)|wm_access_bridge|wm_endpoint\.bridge_authority|insert into wm_endpoint\.job_fact/im.test(body))
    throw Error('Unexpected activation or release capability');
  return `-- Private staff storage only for yello-crm-test.
begin;
set local search_path=pg_catalog,pg_temp;
set local statement_timeout='15s';
set local lock_timeout='2s';
do $target$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or to_regclass('wm_endpoint.admin_final_scope') is null or to_regclass('wm_endpoint.readiness') is null
 or to_regclass('wm_endpoint.bridge_authority') is null or to_regclass('wm_endpoint.bridge_evidence') is not null
 or exists(select from pg_proc where pronamespace='wm_access'::regnamespace and proname='wm_access_bridge')
 then raise exception 'Unexpected storage baseline';end if;
end$target$;
${body}
do $verify$declare t regclass; name text;
begin
 foreach name in array array['bridge_source','bridge_revision','bridge_confirmation','bridge_evidence',
   'accounts_event','staff_accounts_scope','staff_accounts_revocation','staff_stc_scope',
   'staff_stc_revocation','staff_stc_event','staff_stc_file'] loop
   t:=('wm_endpoint.'||name)::regclass;
   if not exists(select from pg_class where oid=t and relrowsecurity and relowner='postgres'::regrole)
   or exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app','wm_preview_worker')
     and has_table_privilege(oid,t,'select,insert,update,delete,truncate'))
   then raise exception 'Unexpected storage privileges';end if;
 end loop;
 if exists(select from pg_proc where pronamespace='wm_access'::regnamespace and proname='wm_access_bridge')
 or exists(select from wm_endpoint.bridge_evidence) or exists(select from wm_endpoint.accounts_event)
 or exists(select from wm_endpoint.staff_accounts_scope) or exists(select from wm_endpoint.staff_stc_scope)
 then raise exception 'Unexpected authority or records';end if;
end$verify$;
select count(*) installed,count(*) filter(where has_function_privilege('wm_preview_app',oid,'execute')) executable
from pg_proc where pronamespace='wm_access'::regnamespace and proname in ('wm_staff_accounts','wm_staff_stc');
commit;`;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  process.stdout.write(staffStorage());
