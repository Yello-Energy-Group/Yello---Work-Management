-- Private input versions only. No release, staff authority or user grants.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or to_regclass('wm_endpoint.bridge_revision') is null or to_regclass('wm_endpoint.stock_result') is null
 or to_regclass('wm_endpoint.accounts_event') is null
 then raise exception 'Review bridge input baseline';end if;
end$guard$;
create table wm_endpoint.staff_bridge_input(
 event_id uuid not null references wm_endpoint.signed_order(event_id),
 revision bigint not null check(revision>0),
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 heads jsonb not null check(jsonb_typeof(heads)='object'),
 captured_at timestamptz not null default clock_timestamp(),
 primary key(event_id,revision)
);
alter table wm_endpoint.staff_bridge_input enable row level security;
revoke all on wm_endpoint.staff_bridge_input from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_input before update or delete on wm_endpoint.staff_bridge_input
 for each row execute function wm_endpoint.preserve_bridge_source();
commit;
