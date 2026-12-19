begin;
-- Inert review migration following admin-order-events.sql and cross-bridge-release.sql.
create table wm_endpoint.accounts_event(
 id uuid primary key,
 event_id uuid not null references wm_endpoint.signed_order(event_id),
 approval uuid not null references wm_endpoint.admin_order_event(action_id),
 revision bigint not null check(revision>0),
 actor uuid not null references wm_endpoint.member(actor),
 designation uuid not null,
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$'),
 at_time timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 pricing_digest text not null check(pricing_digest ~ '^[a-f0-9]{64}$'),
 operation text not null check(operation in ('confirm','withdraw')),
 unique(event_id,revision)
);
alter table wm_endpoint.accounts_event enable row level security;
revoke all on wm_endpoint.accounts_event from public,anon,authenticated,service_role,wm_preview_app;
create trigger immutable_accounts before update or delete on wm_endpoint.accounts_event
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger exclude_test_approval before insert on wm_endpoint.accounts_event
 for each row execute function wm_endpoint.exclude_test_approval();

commit;
