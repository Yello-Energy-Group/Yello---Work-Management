-- Private initial-order actions. No application grants or public RPC.
begin;
-- Only original rep uploads. Never join names or project filenames or bytes.
create view wm_endpoint.bridge_sales_documents with (security_invoker=true,security_barrier=true) as
 select i.event_id,s.id as submission,s.contract_sha256,
   coalesce((select jsonb_object_agg(d.label,d.digest) from sales_intake.support_review d
     where d.submission=s.id),'{}'::jsonb) as supporting
 from wm_endpoint.approved_intake i
 join sales_intake.signed_submission s on s.id=i.source_id and s.sale_id=i.sale_id and s.revision=i.source_version
 join sales_intake.pdf_candidate c on c.id=s.id and c.sale_id=s.sale_id and c.rep=s.rep
   and c.revision=s.revision and c.digest=s.contract_sha256 and c.document_ref='rep-upload:'||s.id::text
 join sales_intake.rep_contract f on f.id=s.id and f.actor=s.rep
 join sales_intake.pdf_attestation p on p.submission=s.id and p.reviewer=s.rep
   and p.session_id=f.session_id and p.accepted_on=s.accepted_on
 where s.signature_ref='manual-pdf:'||s.id::text and encode(sha256(f.pdf),'hex')=s.contract_sha256
   and not exists(select from sales_intake.support_review d where d.submission=s.id
      and (d.actor<>f.actor or d.session_id<>f.session_id or d.digest=s.contract_sha256));
revoke all on wm_endpoint.bridge_sales_documents from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.preserve_bridge_source() returns trigger
 language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 raise exception 'Append a new bridge revision';
end $$;
revoke all on function wm_endpoint.preserve_bridge_source() from public,anon,authenticated,service_role,wm_preview_app;
-- A Management read or Systems designation never implies Admin edit rights.
create table wm_endpoint.admin_order_scope(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references wm_endpoint.signed_order(event_id),
  actor uuid not null references wm_endpoint.member(actor),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
  unique(id,event_id,actor)
);
create table wm_endpoint.admin_order_revocation(
  scope_id uuid primary key references wm_endpoint.admin_order_scope(id),
  revoked_at timestamptz not null default clock_timestamp()
);
alter table wm_endpoint.admin_order_scope enable row level security;
alter table wm_endpoint.admin_order_revocation enable row level security;
revoke all on wm_endpoint.admin_order_scope,wm_endpoint.admin_order_revocation
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_admin_scope before update or delete on wm_endpoint.admin_order_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger preserve_admin_revocation before update or delete on wm_endpoint.admin_order_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create table wm_endpoint.admin_order_event(
  event_id uuid not null references wm_endpoint.signed_order(event_id),
  revision integer not null check(revision>0),
  action_id uuid unique not null,
  actor uuid not null references auth.users(id),
  scope_id uuid not null,
  foreign key(scope_id,event_id,actor) references wm_endpoint.admin_order_scope(id,event_id,actor),
  happened_at timestamptz not null check(isfinite(happened_at)),
  session_digest text not null check(session_digest ~ '^[0-9a-f]{64}$'),
  evidence_digest text not null check(evidence_digest ~ '^[0-9a-f]{64}$'),
  operation text not null check(operation in ('review','check','remove','approve')),
  item text check(item in ('contract','client','grid','equipment','price','instructions')),
  document_id text check(length(document_id) between 1 and 180),
  page integer check(page>0),
  primary key(event_id,revision),
  check((operation in ('check','remove'))=(item is not null)),
  check((operation='check')=(document_id is not null)),
  check(page is null or operation='check')
);
alter table wm_endpoint.admin_order_event enable row level security;
revoke all on wm_endpoint.admin_order_event from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_admin_order_event before update or delete on wm_endpoint.admin_order_event
 for each row execute function wm_endpoint.preserve_bridge_source();
commit;
