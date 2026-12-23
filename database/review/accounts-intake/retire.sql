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
revoke execute on function wm_access.wm_access_accounts(text,uuid,uuid,text) from wm_preview_app;
commit;
