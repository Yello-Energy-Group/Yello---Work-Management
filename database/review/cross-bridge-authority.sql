-- Explicit test designation only. No release function or account assignments.
begin;
create table wm_endpoint.bridge_authority (
  actor uuid primary key references wm_endpoint.member(actor),
  designation text not null check(designation in ('systems','owner')),
  authority_version uuid unique not null default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(isfinite(starts_at) and ends_at>starts_at and ends_at<=starts_at+interval '24 hours'),
  revoked_at timestamptz
);
-- A replacement designation must never revive a previous confirmation.
create function wm_endpoint.rotate_bridge_authority() returns trigger
 language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 new.authority_version:=gen_random_uuid();
 return new;
end $$;
create trigger bridge_rotate before insert or update on wm_endpoint.bridge_authority
 for each row execute function wm_endpoint.rotate_bridge_authority();
revoke all on function wm_endpoint.rotate_bridge_authority() from public,anon,authenticated,service_role,wm_preview_app;
alter table wm_endpoint.bridge_authority enable row level security;
revoke all on wm_endpoint.bridge_authority from public,anon,authenticated,service_role,wm_preview_app;
commit;
