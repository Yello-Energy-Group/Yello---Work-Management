begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $pin$begin
 if current_user<>'postgres' or current_database()<>'postgres' or
  (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
  or to_regprocedure('wm_stock.context()') is null
 then raise exception 'Wrong stock target';end if;
end$pin$;
alter role wm_stock_runner nologin password null;
revoke usage on schema wm_stock from wm_stock_runner;
commit;
