-- Private test workflow after staff-bridge-input. No users, grants or release.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or to_regclass('wm_endpoint.bridge_authority') is null
 or to_regprocedure('wm_endpoint.require_non_qa_order(uuid)') is null
 then raise exception 'Review Systems baseline';end if;
end$guard$;

-- Each action consumes precisely one reviewed version. A new input version
-- with the same source fingerprints preserves independent, unaffected checks.
create table wm_endpoint.staff_systems_event(
 id uuid primary key,event_id uuid not null,reviewed bigint not null,revision bigint not null,
 foreign key(event_id,reviewed) references wm_endpoint.staff_bridge_input(event_id,revision),
 foreign key(event_id,revision) references wm_endpoint.staff_bridge_input(event_id,revision),
 unique(event_id,reviewed),unique(event_id,revision),check(revision=reviewed+1),
 kind text not null check(kind in ('order','products','pricing','grid','stc','inventory','documents','notes','call')),
 actor uuid not null references wm_endpoint.member(actor),
 authority_version uuid not null,session_digest text not null check(session_digest ~ '^[0-9a-f]{64}$'),
 happened_at timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 binding text not null check(binding ~ '^[0-9a-f]{64}$'),
 outcome text,check((kind='call' and outcome is not null and length(btrim(outcome)) between 1 and 4000)
    or (kind<>'call' and outcome is null))
);
alter table wm_endpoint.staff_systems_event enable row level security;
revoke all on wm_endpoint.staff_systems_event from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_systems before update or delete on wm_endpoint.staff_systems_event
 for each row execute function wm_endpoint.preserve_bridge_source();
commit;
