begin;
set local lock_timeout='2s';
 set local search_path=pg_catalog,pg_temp;
 do $pin$begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Unexpected stock target';end if;
 end$pin$;
 create role wm_stock_runner nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
 create schema wm_stock;
 revoke all on schema wm_stock from public,anon,authenticated,service_role,wm_preview_app;
 grant usage on schema wm_stock to wm_stock_runner;
 create function wm_stock.context() returns table(
   actor uuid,provider uuid,grant_version bigint,root_id uuid,event_id uuid,source_id uuid,source_version integer,
   op text,request_id uuid,sku text,skus jsonb,until_ms bigint)
 language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $ctx$
 begin return query
 with a as (select nullif(current_setting('wm.stock',true),'')::jsonb as v)
 select m.actor,h.id,t.grant_version::bigint,i.root_id,i.event_id,i.source_id,i.source_version::integer,
   a.v->>'op',(a.v->>'id')::uuid,a.v->>'sku',a.v->'skus',(a.v->>'until')::bigint
 from a join wm_access.session t on t.id=a.v->>'native'
 join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
 join wm_endpoint.member m on m.actor=t.user_id and m.department='management' and m.active
 join auth.sessions h on h.user_id=t.user_id and h.id=t.provider_id
 join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
 join wm_endpoint.record_grant j on j.actor=m.actor and j.kind='staff' and j.root_id=(a.v->>'root')::uuid
 join wm_endpoint.first_direct_intake i on i.root_id=j.root_id and i.approval_path='direct'
   and i.order_version=1 and i.source_version=(a.v->>'sv')::int
 where session_user='wm_stock_runner' and t.retired_at is null
 and a.v->>'native' ~ '^[0-9a-f]{64}$' and m.actor=(a.v->>'actor')::uuid and h.id=(a.v->>'provider')::uuid
 and t.grant_version::text=a.v->>'version'
 and clock_timestamp()<least(t.expires_at,t.provider_expires_at,h.not_after,to_timestamp((a.v->>'until')::bigint/1000.0))
 and (u.banned_until is null or u.banned_until<=clock_timestamp())
 and exists(select from pg_roles where rolname=session_user and rolcanlogin and rolvaliduntil>clock_timestamp()
   and not (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication))
 and not wm_endpoint.amendment_blocked(j.root_id,null)
 and not exists(select from wm_endpoint.job_fact f where f.root_id=j.root_id and f.verified and f.kind in ('completion','release','signoff'))
 and exists(select from wm_endpoint.stock_scope d where d.actor=m.actor
   and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.stock_revocation r where r.scope_id=d.id)
   and ((d.task='reservation' and d.event_id=i.event_id and a.v->>'op' in ('requirements','confirm'))
     or (d.task='opening' and ((a.v->>'op' in ('balance','opening') and d.sku=a.v->>'sku') or a.v->>'op'='requirements'))))
 ;end $ctx$;
 revoke all on function wm_stock.context() from public;
 grant execute on function wm_stock.context() to wm_stock_runner;
 create function wm_stock.read_first_direct_intake() returns setof wm_endpoint.first_direct_intake language sql security definer set search_path=pg_catalog,pg_temp as $body$select * from wm_endpoint.first_direct_intake where event_id=(select event_id from wm_stock.context())$body$;
   revoke all on function wm_stock.read_first_direct_intake from public;
   grant execute on function wm_stock.read_first_direct_intake to wm_stock_runner;
create view wm_stock.first_direct_intake with(security_barrier=true) as select * from wm_stock.read_first_direct_intake();
    grant select on wm_stock.first_direct_intake to wm_stock_runner;
create function wm_stock.read_approved_intake() returns setof wm_endpoint.approved_intake language sql security definer set search_path=pg_catalog,pg_temp as $body$select * from wm_endpoint.approved_intake where event_id=(select event_id from wm_stock.context())$body$;
   revoke all on function wm_stock.read_approved_intake from public;
   grant execute on function wm_stock.read_approved_intake to wm_stock_runner;
create view wm_stock.approved_intake with(security_barrier=true) as select * from wm_stock.read_approved_intake();
    grant select on wm_stock.approved_intake to wm_stock_runner;
create function wm_stock.read_bridge_sales_documents() returns setof wm_endpoint.bridge_sales_documents language sql security definer set search_path=pg_catalog,pg_temp as $body$select * from wm_endpoint.bridge_sales_documents where event_id=(select event_id from wm_stock.context())$body$;
   revoke all on function wm_stock.read_bridge_sales_documents from public;
   grant execute on function wm_stock.read_bridge_sales_documents to wm_stock_runner;
create view wm_stock.bridge_sales_documents with(security_barrier=true) as select * from wm_stock.read_bridge_sales_documents();
    grant select on wm_stock.bridge_sales_documents to wm_stock_runner;
create function wm_stock.require_non_qa_order(uuid) returns void language sql security definer set search_path=pg_catalog,pg_temp as $body$select wm_endpoint.require_non_qa_order($1) where $1=(select root_id from wm_stock.context())$body$;
   revoke all on function wm_stock.require_non_qa_order from public;
   grant execute on function wm_stock.require_non_qa_order to wm_stock_runner;
create function wm_stock.systems_guard(uuid) returns text language sql security definer set search_path=pg_catalog,pg_temp as $body$select wm_endpoint.systems_guard($1) where $1=(select event_id from wm_stock.context())$body$;
   revoke all on function wm_stock.systems_guard from public;
   grant execute on function wm_stock.systems_guard to wm_stock_runner;
create function wm_stock.locked_instruction(uuid,uuid) returns jsonb language sql security definer set search_path=pg_catalog,pg_temp as $body$select wm_endpoint.locked_instruction($1,$2) where $1=(select event_id from wm_stock.context())$body$;
   revoke all on function wm_stock.locked_instruction from public;
   grant execute on function wm_stock.locked_instruction to wm_stock_runner;
create function wm_stock.amendment_blocked(uuid,uuid) returns boolean language sql security definer set search_path=pg_catalog,pg_temp as $body$select wm_endpoint.amendment_blocked($1,null) where $1=(select root_id from wm_stock.context()) and $2 is null$body$;
   revoke all on function wm_stock.amendment_blocked from public;
   grant execute on function wm_stock.amendment_blocked to wm_stock_runner;
create view wm_stock.root with(security_barrier=true) as
   select id,sale_id,client_id,null::int as lock_only from wm_endpoint.root t where (t.id=(select root_id from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.root to wm_stock_runner;
create view wm_stock.readiness with(security_barrier=true) as
   select root_id,ready from wm_endpoint.readiness t where (t.root_id=(select root_id from wm_stock.context())) ;
   grant select on wm_stock.readiness to wm_stock_runner;
create view wm_stock.job_fact with(security_barrier=true) as
   select root_id,kind,verified from wm_endpoint.job_fact t where (t.root_id=(select root_id from wm_stock.context())) ;
   grant select on wm_stock.job_fact to wm_stock_runner;
create view wm_stock.signed_order with(security_barrier=true) as
   select t.* from wm_endpoint.signed_order t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.signed_order to wm_stock_runner;
create view wm_stock.accounts_event with(security_barrier=true) as
   select t.* from wm_endpoint.accounts_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.accounts_event to wm_stock_runner;
create view wm_stock.admin_correction_event with(security_barrier=true) as
   select t.* from wm_endpoint.admin_correction_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.admin_correction_event to wm_stock_runner;
create view wm_stock.admin_correction_origin with(security_barrier=true) as
   select t.* from wm_endpoint.admin_correction_origin t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.admin_correction_origin to wm_stock_runner;
create view wm_stock.admin_order_event with(security_barrier=true) as
   select t.* from wm_endpoint.admin_order_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.admin_order_event to wm_stock_runner;
create view wm_stock.admin_final_scope with(security_barrier=true) as
   select t.* from wm_endpoint.admin_final_scope t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.admin_final_scope to wm_stock_runner;
create view wm_stock.staff_grid_event with(security_barrier=true) as
   select t.* from wm_endpoint.staff_grid_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.staff_grid_event to wm_stock_runner;
create view wm_stock.staff_stc_event with(security_barrier=true) as
   select t.* from wm_endpoint.staff_stc_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.staff_stc_event to wm_stock_runner;
create view wm_stock.staff_systems_event with(security_barrier=true) as
   select t.* from wm_endpoint.staff_systems_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.staff_systems_event to wm_stock_runner;
create view wm_stock.sales_exception_event with(security_barrier=true) as
   select t.* from wm_endpoint.sales_exception_event t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.sales_exception_event to wm_stock_runner;
create view wm_stock.bridge_revision with(security_barrier=true) as
   select t.* from wm_endpoint.bridge_revision t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.bridge_revision to wm_stock_runner;
create view wm_stock.bridge_source with(security_barrier=true) as
   select t.* from wm_endpoint.bridge_source t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.bridge_source to wm_stock_runner;
create view wm_stock.admin_order_scope with(security_barrier=true) as
   select t.* from wm_endpoint.admin_order_scope t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.admin_order_scope to wm_stock_runner;
create view wm_stock.admin_order_revocation with(security_barrier=true) as
   select t.* from wm_endpoint.admin_order_revocation t where (t.scope_id in (select id from wm_endpoint.admin_order_scope where event_id=(select event_id from wm_stock.context()))) ;
   grant select on wm_stock.admin_order_revocation to wm_stock_runner;
create view wm_stock.staff_stc_scope with(security_barrier=true) as
   select t.*,null::int as lock_only from wm_endpoint.staff_stc_scope t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.staff_stc_scope to wm_stock_runner;
create view wm_stock.staff_stc_revocation with(security_barrier=true) as
   select t.* from wm_endpoint.staff_stc_revocation t where (t.scope_id in (select id from wm_endpoint.staff_stc_scope where event_id=(select event_id from wm_stock.context()))) ;
   grant select on wm_stock.staff_stc_revocation to wm_stock_runner;
create view wm_stock.staff_grid_scope with(security_barrier=true) as
   select t.* from wm_endpoint.staff_grid_scope t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.staff_grid_scope to wm_stock_runner;
create view wm_stock.staff_grid_revocation with(security_barrier=true) as
   select t.* from wm_endpoint.staff_grid_revocation t where (t.scope_id in (select id from wm_endpoint.staff_grid_scope where event_id=(select event_id from wm_stock.context()))) ;
   grant select on wm_stock.staff_grid_revocation to wm_stock_runner;
create view wm_stock.staff_final_scope with(security_barrier=true) as
   select t.*,null::int as lock_only from wm_endpoint.staff_final_scope t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.staff_final_scope to wm_stock_runner;
create view wm_stock.staff_final_revocation with(security_barrier=true) as
   select t.* from wm_endpoint.staff_final_revocation t where (t.scope_id in (select scope_id from wm_endpoint.staff_final_scope where event_id=(select event_id from wm_stock.context()))) ;
   grant select on wm_stock.staff_final_revocation to wm_stock_runner;
create view wm_stock.staff_accounts_scope with(security_barrier=true) as
   select t.*,null::int as lock_only from wm_endpoint.staff_accounts_scope t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.staff_accounts_scope to wm_stock_runner;
create view wm_stock.staff_accounts_revocation with(security_barrier=true) as
   select t.* from wm_endpoint.staff_accounts_revocation t where (t.scope_id in (select id from wm_endpoint.staff_accounts_scope where event_id=(select event_id from wm_stock.context()))) ;
   grant select on wm_stock.staff_accounts_revocation to wm_stock_runner;
create view wm_stock.staff_grid_file with(security_barrier=true) as
   select event_id,kind,request_id,filename,digest from wm_endpoint.staff_grid_file t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.staff_grid_file to wm_stock_runner;
create view wm_stock.staff_stc_file with(security_barrier=true) as
   select event_id,id,filename,digest,encode(sha256(body),'hex') as calculated_digest from wm_endpoint.staff_stc_file t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select on wm_stock.staff_stc_file to wm_stock_runner;
create view wm_stock.rep_verification with(security_barrier=true) as
   select t.* from sales_intake.rep_verification t where (t.submission=(select source_id from wm_stock.context())) ;
   grant select on wm_stock.rep_verification to wm_stock_runner;
create view wm_stock.rep_contract with(security_barrier=true) as
   select id,actor,session_id from sales_intake.rep_contract t where (t.id=(select source_id from wm_stock.context())) ;
   grant select on wm_stock.rep_contract to wm_stock_runner;
create view wm_stock.support_review with(security_barrier=true) as
   select submission,label,filename,digest from sales_intake.support_review t where (t.submission=(select source_id from wm_stock.context())) ;
   grant select on wm_stock.support_review to wm_stock_runner;
create view wm_stock.session with(security_barrier=true) as
   select id,user_id,provider_id,grant_version,retired_at,expires_at,provider_expires_at,null::int as lock_only from wm_access.session t where (t.user_id=(select actor from wm_stock.context()) and t.provider_id=(select provider from wm_stock.context()) and t.id=current_setting('wm.stock',true)::jsonb->>'native') ;
   grant select,update(lock_only) on wm_stock.session to wm_stock_runner;
create view wm_stock.reviewer with(security_barrier=true) as
   select user_id,active,role,version,null::int as lock_only from wm_access.reviewer t where (t.user_id=(select actor from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.reviewer to wm_stock_runner;
create view wm_stock.sessions with(security_barrier=true) as
   select id,user_id,not_after,null::int as lock_only from auth.sessions t where (t.user_id=(select actor from wm_stock.context()) and t.id=(select provider from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.sessions to wm_stock_runner;
create view wm_stock.users with(security_barrier=true) as
   select id,deleted_at,email_confirmed_at,banned_until,null::int as lock_only from auth.users t where (t.id=(select actor from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.users to wm_stock_runner;
create view wm_stock.member with(security_barrier=true) as
   select actor,active,department,null::int as lock_only from wm_endpoint.member t where (t.actor=(select actor from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.member to wm_stock_runner;
create view wm_stock.record_grant with(security_barrier=true) as
   select actor,root_id,kind,null::int as lock_only from wm_endpoint.record_grant t where (t.actor=(select actor from wm_stock.context()) and t.root_id=(select root_id from wm_stock.context()) and t.kind='staff') ;
   grant select,update(lock_only) on wm_stock.record_grant to wm_stock_runner;
create view wm_stock.stock_scope with(security_barrier=true) as
   select t.*,null::int as lock_only from wm_endpoint.stock_scope t where (t.actor=(select actor from wm_stock.context()) and ((t.task='opening' and (t.sku=(select sku from wm_stock.context()) or (select op from wm_stock.context())='requirements')) or
  (t.task='reservation' and t.event_id=(select event_id from wm_stock.context())))) ;
   grant select,update(lock_only) on wm_stock.stock_scope to wm_stock_runner;
create view wm_stock.stock_revocation with(security_barrier=true) as
   select t.* from wm_endpoint.stock_revocation t where (t.scope_id in (select id from wm_stock.stock_scope)) ;
   grant select on wm_stock.stock_revocation to wm_stock_runner;
create view wm_stock.stock_action with(security_barrier=true) as
   select t.* from wm_endpoint.stock_action t where (t.id in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context())) or t.id in (select t.id from wm_endpoint.stock_product t where t.id in (select product_id from wm_endpoint.stock_line where hold_id in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context()))) or (t.sku=(select sku from wm_stock.context()) and (select op from wm_stock.context()) in ('opening','balance')) or ((select op from wm_stock.context())='confirm' and (select skus from wm_stock.context()) ? t.sku))
   or (t.id=(select request_id from wm_stock.context()) and t.actor=(select actor from wm_stock.context()) and t.operation=(select op from wm_stock.context()) and t.scope_id in (select id from wm_stock.stock_scope where
     (task='opening' and (select op from wm_stock.context())='opening' and sku=(select sku from wm_stock.context())) or (task='reservation' and (select op from wm_stock.context())='confirm')))) ;
   grant select on wm_stock.stock_action to wm_stock_runner;
create view wm_stock.stock_product with(security_barrier=true) as
   select t.*,null::int as lock_only from wm_endpoint.stock_product t where (t.id in (select product_id from wm_endpoint.stock_line where hold_id in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context()))) or (t.sku=(select sku from wm_stock.context()) and (select op from wm_stock.context()) in ('opening','balance')) or ((select op from wm_stock.context())='confirm' and (select skus from wm_stock.context()) ? t.sku)) ;
   grant select,update(lock_only) on wm_stock.stock_product to wm_stock_runner;
create view wm_stock.stock_reservation with(security_barrier=true) as
   select t.*,null::int as lock_only from wm_endpoint.stock_reservation t where (t.event_id=(select event_id from wm_stock.context())) ;
   grant select,update(lock_only) on wm_stock.stock_reservation to wm_stock_runner;
create view wm_stock.stock_result with(security_barrier=true) as
   select id,hold_id,operation from wm_endpoint.stock_result t where (t.hold_id in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context()))) ;
   grant select on wm_stock.stock_result to wm_stock_runner;
create view wm_stock.stock_line with(security_barrier=true) as
 select id,hold_id,position,product_id,units from wm_endpoint.stock_line where hold_id in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context()))
 union all select null::uuid,null::uuid,null::integer,l.product_id,sum(l.units)::integer
 from wm_endpoint.stock_line l where l.product_id in (select t.id from wm_endpoint.stock_product t where t.id in (select product_id from wm_endpoint.stock_line where hold_id in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context()))) or (t.sku=(select sku from wm_stock.context()) and (select op from wm_stock.context()) in ('opening','balance')) or ((select op from wm_stock.context())='confirm' and (select skus from wm_stock.context()) ? t.sku))
 and l.hold_id not in (select id from wm_endpoint.stock_reservation where event_id=(select event_id from wm_stock.context())) and not exists(select from wm_endpoint.stock_result z
 where z.hold_id=l.hold_id and z.operation='withdraw') group by l.product_id;
 grant select on wm_stock.stock_line to wm_stock_runner;
create view wm_stock.systems_packet with(security_barrier=true) as
   select t.* from wm_endpoint.systems_packet t where (t.event_id=(select event_id from wm_stock.context()) and (select op from wm_stock.context())='confirm') with local check option;
   grant select,insert on wm_stock.systems_packet to wm_stock_runner;
create view wm_stock.staff_bridge_input with(security_barrier=true) as
   select t.* from wm_endpoint.staff_bridge_input t where (t.event_id=(select event_id from wm_stock.context()) and (select op from wm_stock.context())='confirm') with local check option;
   grant select,insert on wm_stock.staff_bridge_input to wm_stock_runner;
create view wm_stock.bridge_evidence with(security_barrier=true) as
   select root_id,withdrawn_at from wm_endpoint.bridge_evidence t where (t.root_id=(select root_id from wm_stock.context()) and (select op from wm_stock.context())='confirm') ;
   grant select on wm_stock.bridge_evidence to wm_stock_runner;
create function wm_stock.save() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $save$
 declare c record;
 begin
 select * into strict c from wm_stock.context();
 if tg_table_name='bridge_evidence' then
  if (c.op='confirm' and old.root_id=c.root_id) is not true then raise insufficient_privilege;end if;
  update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp() where root_id=c.root_id and withdrawn_at is null;
 elsif tg_table_name='stock_action' then
  if (new.id=c.request_id and new.actor=c.actor and new.operation=c.op
 and exists(select from wm_stock.stock_scope d where d.id=new.scope_id and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
    and not exists(select from wm_endpoint.stock_revocation v where v.scope_id=d.id)
    and ((c.op='opening' and d.task='opening' and d.sku=c.sku) or (c.op='confirm' and d.task='reservation' and d.event_id=c.event_id)))) is not true then raise insufficient_privilege;end if;
  insert into wm_endpoint.stock_action(id,scope_id,actor,operation,reference,request_digest,session_digest)
   values(new.id,new.scope_id,new.actor,new.operation,new.reference,new.request_digest,new.session_digest);
 elsif tg_table_name='stock_product' then
  if (c.op='opening' and new.id=c.request_id and new.sku=c.sku
   and exists(select from wm_stock.stock_action where id=new.id and actor=c.actor and operation='opening')) is not true then raise insufficient_privilege;end if;
  insert into wm_endpoint.stock_product(id,sku,model,product_group,capacity,opening_units)
   values(new.id,new.sku,new.model,new.product_group,new.capacity,new.opening_units);
 elsif tg_table_name='stock_reservation' then
  if (c.op='confirm' and new.id=c.request_id and new.event_id=c.event_id
   and exists(select from wm_stock.stock_action where id=new.id and actor=c.actor and operation='confirm')) is not true then raise insufficient_privilege;end if;
  insert into wm_endpoint.stock_reservation(id,event_id,signed_digest) values(new.id,new.event_id,new.signed_digest);
 elsif tg_table_name='stock_line' then
  if (c.op='confirm' and new.hold_id=c.request_id
   and exists(select from wm_stock.stock_reservation where id=new.hold_id)
   and exists(select from wm_stock.stock_product where id=new.product_id and sku=c.skus->>new.position)) is not true then raise insufficient_privilege;end if;
  insert into wm_endpoint.stock_line(hold_id,position,product_id,units) values(new.hold_id,new.position,new.product_id,new.units);
 else raise insufficient_privilege;end if;
 return new;
 end$save$;
 revoke all on function wm_stock.save() from public;
 create trigger save instead of insert on wm_stock.stock_action for each row execute function wm_stock.save();
   grant insert on wm_stock.stock_action to wm_stock_runner;
create trigger save instead of insert on wm_stock.stock_product for each row execute function wm_stock.save();
   grant insert on wm_stock.stock_product to wm_stock_runner;
create trigger save instead of insert on wm_stock.stock_reservation for each row execute function wm_stock.save();
   grant insert on wm_stock.stock_reservation to wm_stock_runner;
create trigger save instead of insert on wm_stock.stock_line for each row execute function wm_stock.save();
   grant insert on wm_stock.stock_line to wm_stock_runner;
create trigger save instead of update on wm_stock.bridge_evidence for each row execute function wm_stock.save();
   grant update(withdrawn_at) on wm_stock.bridge_evidence to wm_stock_runner;

 do $verify$begin
 if exists(select from pg_roles r where r.rolname in ('anon','authenticated','service_role','wm_preview_app','wm_preview_worker')
  and has_schema_privilege(r.oid,'wm_stock','usage'))
 or exists(select from pg_namespace n where n.nspname in ('wm_access','wm_endpoint','sales_intake','auth')
  and has_schema_privilege('wm_stock_runner',n.oid,'usage'))
 or exists(select from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
   where p.pronamespace='wm_stock'::regnamespace and a.grantee=0 and a.privilege_type='EXECUTE')
 or exists(select from pg_roles where rolname='wm_stock_runner' and rolcanlogin)
 then raise exception 'Unexpected stock permissions';end if;
 end$verify$;
commit;
