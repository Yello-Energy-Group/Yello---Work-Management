-- Review only. Install after cross-bridge-release.sql, before allowing a
-- trusted writer to append amendments. No acceptance, release or access grant.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
-- An Admin assignment alone cannot authorise an amendment. No rows are
-- created by this migration. A revoked batch can never be recycled.
create table wm_endpoint.amendment_scope(
 batch_id uuid primary key, scope_id uuid not null, prior_event uuid not null, actor uuid not null,
 starts_at timestamptz not null, ends_at timestamptz not null,
 check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(batch_id,scope_id,prior_event,actor),
 foreign key(scope_id,prior_event,actor) references wm_endpoint.admin_order_scope(id,event_id,actor)
);
create table wm_endpoint.amendment_revocation(
 batch_id uuid primary key references wm_endpoint.amendment_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
create table wm_endpoint.amendment_step(
 batch_id uuid not null references wm_endpoint.amendment_scope,
 revision integer not null check(revision>0), step_id uuid not null unique,
 source_sha text not null check(source_sha ~ '^[a-f0-9]{64}$'),
 command jsonb not null check(jsonb_typeof(command)='object' and command->>'action' in
   ('review-start','review-answer','review-finalise','review-request-change')),
 recorded_at timestamptz not null check(isfinite(recorded_at)),
 primary key(batch_id,revision)
);
alter table wm_endpoint.amendment_step enable row level security;
revoke all on wm_endpoint.amendment_step from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_step before update or delete on wm_endpoint.amendment_step
 for each row execute function wm_endpoint.preserve_bridge_source();
create table wm_endpoint.amendment_document(
 batch_id uuid primary key, revision integer not null, file_id uuid not null unique,
 pdf bytea not null check(octet_length(pdf) between 100 and 8388608 and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
 file_sha text not null check(file_sha=encode(sha256(pdf),'hex')),
 stored_at timestamptz not null default clock_timestamp(),
 foreign key(batch_id,revision) references wm_endpoint.amendment_step,
 unique(batch_id,file_id,file_sha)
);
create table wm_endpoint.amendment_view(
 view_id uuid primary key, batch_id uuid not null references wm_endpoint.amendment_document,
 session_digest text not null check(session_digest ~ '^[0-9a-f]{64}$'),
 page integer not null check(page between 1 and 500),
 viewed_at timestamptz not null default clock_timestamp(),
 unique(view_id,batch_id)
);
alter table wm_endpoint.amendment_document enable row level security;
alter table wm_endpoint.amendment_view enable row level security;
revoke all on wm_endpoint.amendment_document,wm_endpoint.amendment_view
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_document before update or delete on wm_endpoint.amendment_document
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger keep_amendment_view before update or delete on wm_endpoint.amendment_view
 for each row execute function wm_endpoint.preserve_bridge_source();
-- JSON retains key order for the existing review signature. Never store
-- session credentials, source blobs or unfiltered HTTP inputs in this packet.
create table wm_endpoint.amendment_evidence(
 batch_id uuid primary key, scope_id uuid not null, prior_event uuid not null, actor uuid not null,
 review_id uuid not null, file_id uuid not null unique, acceptance_id uuid not null unique,
 assessment json not null check(json_typeof(assessment)='object'),
 fingerprint text not null check(fingerprint=encode(sha256(convert_to(assessment::text,'UTF8')),'hex')),
 file_sha text not null,view_id uuid not null,
 foreign key(batch_id,file_id,file_sha) references wm_endpoint.amendment_document(batch_id,file_id,file_sha),
 foreign key(view_id,batch_id) references wm_endpoint.amendment_view(view_id,batch_id),
 saved_at timestamptz not null default clock_timestamp(),
 foreign key(batch_id,scope_id,prior_event,actor) references wm_endpoint.amendment_scope(batch_id,scope_id,prior_event,actor),
 unique(batch_id,scope_id,prior_event,actor,review_id,file_id,file_sha,acceptance_id)
);
alter table wm_endpoint.amendment_scope enable row level security;
alter table wm_endpoint.amendment_revocation enable row level security;
alter table wm_endpoint.amendment_evidence enable row level security;
revoke all on wm_endpoint.amendment_scope,wm_endpoint.amendment_revocation,wm_endpoint.amendment_evidence
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_scope before update or delete on wm_endpoint.amendment_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger keep_amendment_revocation before update or delete on wm_endpoint.amendment_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger keep_amendment_evidence before update or delete on wm_endpoint.amendment_evidence
 for each row execute function wm_endpoint.preserve_bridge_source();
-- The private writer records an immutable link to the verified file and the
-- existing review history. No raw document, session token or browser grant.
create table wm_endpoint.amendment_receipt(
 event_id uuid primary key references wm_endpoint.signed_order(event_id),
 prior_event uuid unique not null references wm_endpoint.signed_order(event_id),
 scope_id uuid not null, actor uuid not null references wm_endpoint.member(actor),
 review_id uuid not null, batch_id uuid unique not null,
 change_ids uuid[] not null check(cardinality(change_ids) between 1 and 2
   and array_position(change_ids,null) is null and (cardinality(change_ids)=1 or change_ids[1]<>change_ids[2])),
 file_id uuid unique not null,
 file_sha text not null check(file_sha ~ '^[a-f0-9]{64}$'),
 acceptance_id uuid unique not null, signed_on date not null check(isfinite(signed_on)),
 recorded_at timestamptz not null default clock_timestamp(),
 check(event_id<>prior_event),
 foreign key(batch_id,scope_id,prior_event,actor,review_id,file_id,file_sha,acceptance_id)
   references wm_endpoint.amendment_evidence(batch_id,scope_id,prior_event,actor,review_id,file_id,file_sha,acceptance_id)
);
alter table wm_endpoint.amendment_receipt enable row level security;
revoke all on wm_endpoint.amendment_receipt from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_receipt before update or delete on wm_endpoint.amendment_receipt
 for each row execute function wm_endpoint.preserve_bridge_source();
create function wm_endpoint.withdraw_amended_bridge() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
  -- The existing ingest function locks this root before appending a version.
  -- Reuse bridge_withdraw for the matching readiness stamp and pending YES.
  update wm_endpoint.bridge_evidence e set withdrawn_at=clock_timestamp()
   where e.root_id=new.root_id and e.source_version=new.source_version
     and e.order_version<new.order_version and e.withdrawn_at is null;
  return new;
end $$;
revoke all on function wm_endpoint.withdraw_amended_bridge()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger withdraw_amended_bridge after insert on wm_endpoint.signed_order
 for each row when (new.order_version>1)
 execute function wm_endpoint.withdraw_amended_bridge();
-- Never silently accept a pre-existing stale stamp during installation.
do $$begin
  if exists(select from wm_endpoint.bridge_evidence e join wm_endpoint.signed_order w
    on w.root_id=e.root_id and w.source_version=e.source_version and w.order_version>e.order_version
    where e.withdrawn_at is null)
  then raise exception 'Reconcile prior amendment evidence before installation';end if;
end$$;
commit;
-- Rollback only with amendment intake paused. Drop trigger withdraw_amended_bridge
-- on wm_endpoint.signed_order, then drop function wm_endpoint.withdraw_amended_bridge().
-- Never restore old readiness or reactivate confirmations.
