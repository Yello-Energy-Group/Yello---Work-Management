-- Review-only, yello-crm-test. Empty register. No users, grants or balances.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or to_regprocedure('wm_endpoint.preserve_bridge_source()') is null
 or not exists(select from pg_trigger where tgrelid='wm_endpoint.bridge_evidence'::regclass
   and tgname='bridge_withdraw' and tgenabled='O')
 then raise exception 'Review stock baseline';end if;
end$guard$;

-- Independent, expiring designations. No inference from invoice or Admin access.
create table wm_endpoint.stock_scope(
 id uuid primary key default gen_random_uuid(),actor uuid not null references wm_endpoint.member(actor),
 task text not null check(task in ('opening','reservation','packing')),
 sku text,event_id uuid references wm_endpoint.signed_order(event_id),
 starts_at timestamptz not null default clock_timestamp(),ends_at timestamptz not null,
 check(isfinite(starts_at) and isfinite(ends_at) and starts_at<ends_at),
 check((task='opening' and sku is not null and sku=btrim(sku) and length(sku) between 1 and 128 and event_id is null)
    or (task<>'opening' and event_id is not null and sku is null)),
 unique(id,actor)
);
create table wm_endpoint.stock_revocation(
 scope_id uuid primary key references wm_endpoint.stock_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
create table wm_endpoint.stock_action(
 id uuid primary key,scope_id uuid not null,actor uuid not null,
 foreign key(scope_id,actor) references wm_endpoint.stock_scope(id,actor),
 operation text not null check(operation in ('opening','confirm','withdraw','pack')),
 reference text not null check(length(btrim(reference)) between 1 and 256),
 happened_at timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 request_digest text not null check(request_digest ~ '^[0-9a-f]{64}$'),
 session_digest text not null check(session_digest ~ '^[0-9a-f]{64}$')
);
-- A SKU has one verified opening position. A missing row is unknown, never zero.
create table wm_endpoint.stock_product(
 id uuid primary key references wm_endpoint.stock_action,
 sku text not null unique check(sku=btrim(sku) and length(sku) between 1 and 128),
 model text not null check(length(btrim(model)) between 1 and 256),
 product_group text not null check(length(btrim(product_group)) between 1 and 128),
 capacity text check(length(btrim(capacity)) between 1 and 128),
 opening_units integer not null check(opening_units>=0)
);
create unique index stock_unique_sku on wm_endpoint.stock_product(lower(sku));
create table wm_endpoint.stock_reservation(
 id uuid primary key references wm_endpoint.stock_action,
 event_id uuid not null references wm_endpoint.signed_order(event_id),
 signed_digest text not null check(signed_digest ~ '^[0-9a-f]{64}$')
);
create index stock_reservation_event on wm_endpoint.stock_reservation(event_id);
create table wm_endpoint.stock_line(
 id uuid primary key default gen_random_uuid(),hold_id uuid not null references wm_endpoint.stock_reservation,
 position integer not null check(position>=0),product_id uuid not null references wm_endpoint.stock_product,
 units integer not null check(units>0),unique(hold_id,position)
);
create index stock_units_by_product on wm_endpoint.stock_line(product_id);
-- Packing does not return goods to available stock. Packed holds cannot be
-- released as cancellations. Physical returns require separate evidence.
create table wm_endpoint.stock_result(
 id uuid primary key references wm_endpoint.stock_action,
 hold_id uuid not null unique references wm_endpoint.stock_reservation,
 operation text not null check(operation in ('withdraw','pack')),
 packed jsonb,check((operation='withdraw' and packed is null) or
   (operation='pack' and packed is not null and jsonb_typeof(packed)='array' and jsonb_array_length(packed)>0))
);

do $secure$declare t text;begin
 foreach t in array array['stock_scope','stock_revocation','stock_action','stock_product','stock_reservation','stock_line','stock_result'] loop
   execute format('alter table wm_endpoint.%I enable row level security',t);
   execute format('revoke all on wm_endpoint.%I from public,anon,authenticated,service_role,wm_preview_app',t);
   execute format('create trigger retain_stock before update or delete on wm_endpoint.%I for each row execute function wm_endpoint.preserve_bridge_source()',t);
 end loop;
end$secure$;
commit;
