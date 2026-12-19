-- Remove future capture only. Preserve existing evidence and all access controls.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $check$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_trigger where tgrelid='sales_intake.receipt'::regclass and tgname='new_direct_origin'
   and tgfoid='wm_endpoint.capture_direct_origin()'::regprocedure)
 then raise exception 'Unexpected test target';end if;
end$check$;
drop trigger new_direct_origin on sales_intake.receipt;
drop function wm_endpoint.capture_direct_origin();
commit;
