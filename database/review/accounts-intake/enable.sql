begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $check$begin
 if current_user<>'postgres' or current_database()<>'postgres'
 or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or encode(sha256(convert_to(pg_get_viewdef('wm_endpoint.approved_intake'::regclass),'UTF8')),'hex') is distinct from 'cc226808cfe3e7455215cd8223df841d08f5928aaa77667742f8ca68e11c382c'
 or (select count(*) from (values
 ('wm_access.wm_access_read(text,text,text)','294de72b2e912cda4f3d3faf2726b95119d56a0d72a518918a5341f45950004d'),
 ('wm_access.wm_project_visits(text,uuid,uuid,uuid,integer,text,uuid,integer,text,text,text,text,text)','bf056a2d1fec9177d7784f05b940f2781187031239c9ef4290043ee20c59365a'),
 ('wm_endpoint.released_visit_guard(uuid,timestamptz)','53692e9f5a2c0ac454506051f29083a9d9be36c83dca4da51b9c9d461b8f3f61')) wanted(sig,pin)
 join pg_proc p on p.oid=to_regprocedure(sig) and p.proowner='postgres'::regrole
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=pin)<>3
 then raise exception 'Shared Work intake baseline changed';end if;
end $check$;
lock table wm_access.accounts_scope,wm_access.accounts_retirement in share row exclusive mode;
do $guard$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_access_accounts(text,uuid,uuid,text)'::regprocedure
  and p.proowner='postgres'::regrole and p.prosecdef and p.provolatile='s'
  and p.proconfig=array['search_path=pg_catalog, pg_temp']
  and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='f945a204044939232ad29cdecc8ec4dddde1b89ccf8cc5b769970c8f01530a77'
  and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner))
 or exists(select from pg_class c where c.oid in ('wm_access.accounts_scope'::regclass,'wm_access.accounts_retirement'::regclass)
  and (c.relowner<>'postgres'::regrole or not c.relrowsecurity or exists(select from aclexplode(c.relacl) a where a.grantee<>c.relowner)))
 or exists(select from wm_access.accounts_scope s where ends_at>clock_timestamp() and not exists(select from wm_access.accounts_retirement where scope=s.id))
 or exists(select from pg_auth_members where roleid='wm_preview_app'::regrole and member<>'postgres'::regrole)
 then raise exception 'Unexpected Accounts baseline or existing authority'; end if;
end $guard$;
grant execute on function wm_access.wm_access_accounts(text,uuid,uuid,text) to wm_preview_app;
do $verify$begin
 if not has_function_privilege('wm_preview_app','wm_access.wm_access_accounts(text,uuid,uuid,text)','execute')
 or exists(select from unnest(array['anon','authenticated','service_role','wm_preview_worker']) r
 where has_function_privilege(r,'wm_access.wm_access_accounts(text,uuid,uuid,text)','execute'))
 then raise exception 'Execution boundary failed';end if;
end $verify$;
commit;
