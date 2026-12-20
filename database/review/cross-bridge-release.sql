-- Offline candidate. No role assignments, source rows, execution grants or hosted route.
-- Only a trusted workflow writer may supply current evidence. Never accept it from a request.
begin;
-- Test schema only. Requires admin-order-events.sql, admin-final-qa.sql
-- and cross-bridge-authority.sql. Never infer eligibility from a missing QA registry.
create function wm_endpoint.require_non_qa_order(target uuid) returns void
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $scope$
begin
 perform from wm_endpoint.root where id=target for update;
 -- The designation is permanent evidence that this was an isolated trial.
 -- Neither revocation, expiry nor a later version clears it.
 if not found or exists(select from wm_endpoint.admin_final_scope f
   join wm_endpoint.signed_order w on w.event_id=f.event_id where w.root_id=target)
 then raise insufficient_privilege;end if;
end$scope$;
revoke all on function wm_endpoint.require_non_qa_order(uuid) from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.exclude_test_approval() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $guard$
declare target uuid;
begin
 if tg_table_schema<>'wm_endpoint' or tg_op<>'INSERT' then raise insufficient_privilege;end if;
 if tg_table_name='accounts_event' then
   if new.operation='withdraw' then return new;end if;
   select w.root_id into target from wm_endpoint.signed_order w
    join wm_endpoint.admin_order_event a on a.event_id=w.event_id and a.operation='approve'
    where w.event_id=new.event_id and a.action_id=new.approval;
 elsif tg_table_name='bridge_evidence' then target:=new.root_id;
 else raise insufficient_privilege;end if;
 perform wm_endpoint.require_non_qa_order(target);
 return new;
end$guard$;
revoke all on function wm_endpoint.exclude_test_approval() from public,anon,authenticated,service_role,wm_preview_app;
create table wm_endpoint.bridge_evidence (
  stamp uuid primary key default gen_random_uuid(),
  root_id uuid not null, source_version integer not null, order_version integer not null,
  admin_approval uuid not null, stc_lock uuid not null, accounts_confirmation uuid not null,
  verification_ids jsonb not null,
  open_findings integer not null check(open_findings>=0),
  final_call uuid not null, call_outcome text not null check(call_outcome ~ '[^[:space:]]'),
  withdrawn_at timestamptz,
  foreign key(root_id,source_version,order_version) references wm_endpoint.signed_order,
  check(jsonb_typeof(verification_ids)='object')
);
create unique index bridge_current on wm_endpoint.bridge_evidence(root_id) where withdrawn_at is null;
create trigger exclude_test_approval before insert on wm_endpoint.bridge_evidence
 for each row execute function wm_endpoint.exclude_test_approval();
-- Private audit trail of source events. The signed event identifies one exact
-- root and both versions. Source digests cover the saved stamps, never file bytes.
create table wm_endpoint.bridge_source (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references wm_endpoint.signed_order(event_id),
  kind text not null check(kind in ('admin','accounts','electrician','order','products',
    'pricing','grid','stc','inventory','documents','notes','call')),
  actor uuid not null references auth.users(id),
  happened_at timestamptz not null check(isfinite(happened_at)),
  digest text not null check(digest ~ '^[a-f0-9]{64}$'),
  proof jsonb not null check(jsonb_typeof(proof)='object'),
  unique(event_id,kind,actor,happened_at)
);
create table wm_endpoint.bridge_revision (
  file_digest text not null check(file_digest ~ '^[a-f0-9]{64}$'),
  event_id uuid not null references wm_endpoint.signed_order(event_id),
  revision bigint not null check(revision>=0),
  digest text not null check(digest ~ '^[a-f0-9]{64}$'),
  sources jsonb not null check(jsonb_typeof(sources)='object'),
  stamp uuid references wm_endpoint.bridge_evidence(stamp),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(event_id,revision)
);
alter table wm_endpoint.bridge_source enable row level security;
alter table wm_endpoint.bridge_revision enable row level security;
revoke all on wm_endpoint.bridge_source,wm_endpoint.bridge_revision
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_source before update or delete on wm_endpoint.bridge_source
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger preserve_revision before update or delete on wm_endpoint.bridge_revision
 for each row execute function wm_endpoint.preserve_bridge_source();
create table wm_endpoint.bridge_confirmation (
  token uuid primary key default gen_random_uuid(),
  stamp uuid not null references wm_endpoint.bridge_evidence,
  actor uuid not null references wm_endpoint.member(actor),
  provider_id uuid not null, native_id text not null, authority_version uuid not null,
  designation text not null, grant_version bigint not null,
  expires_at timestamptz not null, cancelled_at timestamptz,
  release_id uuid unique references wm_endpoint.job_fact(id), confirmed_at timestamptz,
  check((release_id is null)=(confirmed_at is null))
);
create unique index bridge_once on wm_endpoint.bridge_confirmation(stamp) where release_id is not null;
alter table wm_endpoint.bridge_evidence enable row level security;
alter table wm_endpoint.bridge_confirmation enable row level security;
revoke all on wm_endpoint.bridge_authority,wm_endpoint.bridge_evidence,wm_endpoint.bridge_confirmation
 from public,anon,authenticated,service_role,wm_preview_app;

-- Changing a source must withdraw its snapshot in the very same transaction.
-- Recorded handovers remain intact. No replacement inherits the old call or stamp.
create unique index bridge_distinct_call on wm_endpoint.bridge_evidence(final_call);
create function wm_endpoint.withdraw_bridge() returns trigger
 language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op<>'UPDATE' or old.withdrawn_at is not null or new.withdrawn_at is null
    or (to_jsonb(new)-'withdrawn_at') is distinct from (to_jsonb(old)-'withdrawn_at')
 then raise exception 'Withdraw and reverify the affected evidence'; end if;
 new.withdrawn_at:=clock_timestamp();
 update wm_endpoint.readiness set ready=false where root_id=old.root_id and stamp=old.stamp;
 update wm_endpoint.bridge_confirmation set cancelled_at=new.withdrawn_at
 where stamp=old.stamp and release_id is null and cancelled_at is null;
 return new;
end $$;
create trigger bridge_withdraw before update or delete on wm_endpoint.bridge_evidence
 for each row execute function wm_endpoint.withdraw_bridge();
revoke all on function wm_endpoint.withdraw_bridge() from public,anon,authenticated,service_role,wm_preview_app;

-- Returned reviews remain separate from New Orders. Internal only, no client grants.
create view wm_endpoint.bridge_recheck with (security_invoker=true,security_barrier=true) as
 select i.root_id,i.source_version,i.order_version,b.release_id,e.withdrawn_at
 from wm_endpoint.approved_intake i
 join wm_endpoint.readiness r using(root_id,source_version,order_version)
 join wm_endpoint.bridge_evidence e on e.stamp=r.stamp and e.root_id=r.root_id
  and e.source_version=r.source_version and e.order_version=r.order_version
 join wm_endpoint.bridge_confirmation b on b.stamp=e.stamp and b.confirmed_at is not null
 join wm_endpoint.job_fact f on f.id=b.release_id and f.root_id=r.root_id and f.verified
  and f.kind='release' and f.readiness_stamp=r.stamp and f.source_version=r.source_version
  and f.order_version=r.order_version
 where not r.ready and e.withdrawn_at is not null
 and not exists(select from wm_endpoint.signed_order w where w.root_id=i.root_id and w.event_id<>i.event_id)
 and not exists(select from wm_endpoint.job_fact j where j.root_id=i.root_id and j.verified
  and j.kind in ('completion','signoff'));
revoke all on wm_endpoint.bridge_recheck from public,anon,authenticated,service_role,wm_preview_app;

-- The server supplies n, x and y from the authenticated session only.
-- Initial intake only. Later signed amendments must use their own approved version path.
create function wm_access.wm_access_bridge(n text,x uuid,y uuid,z uuid,sv integer,ov integer,
 expected uuid,operation text,challenge uuid,confirmed boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 a wm_endpoint.bridge_authority%rowtype;
 e wm_endpoint.bridge_evidence%rowtype;
 c wm_endpoint.bridge_confirmation%rowtype;
 cutoff timestamptz; version_id bigint; result uuid; at_time timestamptz;
 keys constant text[]:=array['order','products','pricing','grid','stc','inventory','documents','notes'];
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_read_only')<>'off'
    or n is null or n !~ '^[a-f0-9]{64}$'
    or operation is null or operation not in ('prepare','cancel','submit')
    or (operation='prepare') is distinct from (challenge is null)
    or confirmed is distinct from (operation='submit') then raise insufficient_privilege; end if;
 perform 1 from wm_endpoint.root where id=z for update;
 if not found then raise insufficient_privilege; end if;
 if operation<>'cancel' then
   -- Staff pilots can have a normal receipt without a QA final designation.
   -- The original root survives expiry, reassignment and signed amendments.
   if exists(select from wm_endpoint.root r
       cross join lateral unnest(array[r.sale_id::text,r.client_id::text]) as ids(ident)
       where r.id=z and btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG-|CID-)?0*900(0[0-9]{3}|100[0-9])$)')
   then raise insufficient_privilege;end if;
   perform wm_endpoint.require_non_qa_order(z);
 end if;
 select * into a from wm_endpoint.bridge_authority where actor=x and revoked_at is null and starts_at<=clock_timestamp() and ends_at>clock_timestamp() for share;
 if not found then raise insufficient_privilege; end if;
 select * into e from wm_endpoint.bridge_evidence
 where root_id=z and source_version=sv and order_version=ov and stamp=expected
 and withdrawn_at is null and open_findings=0 for update;
 if not found or not (e.verification_ids ?& keys) or e.verification_ids-keys<>'{}'::jsonb
    or (select count(distinct value) from jsonb_each_text(e.verification_ids)
        where value ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')<>8
 then raise insufficient_privilege; end if;
 if not exists(select from wm_endpoint.approved_intake i where i.root_id=z and i.source_version=sv and i.order_version=ov)
    or exists(select from wm_endpoint.signed_order w where w.root_id=z and (w.source_version,w.order_version)<>(sv,ov))
 then raise insufficient_privilege; end if;
 -- A shape-valid snapshot alone is never sufficient. All twelve events must
 -- still belong to the latest trusted revision of this exact signed order.
 if not exists(
   select from wm_endpoint.signed_order w join wm_endpoint.bridge_revision r using(event_id)
   join wm_endpoint.bridge_sales_documents doc on doc.event_id=w.event_id and doc.submission=w.source_id
   join wm_endpoint.bridge_source approval on approval.event_id=w.event_id and approval.id=e.admin_approval
   join wm_endpoint.admin_order_event decision on decision.event_id=w.event_id and decision.operation='approve'
    and decision.action_id::text=approval.proof->>'actionId' and decision.actor=approval.actor
    and decision.happened_at=approval.happened_at
   join wm_endpoint.bridge_source pricing on pricing.event_id=w.event_id and pricing.id=e.accounts_confirmation
   join wm_endpoint.accounts_event payment_check on payment_check.event_id=w.event_id
    and payment_check.approval=decision.action_id and payment_check.operation='confirm'
    and payment_check.actor=pricing.actor and payment_check.at_time=pricing.happened_at
    and payment_check.pricing_digest=pricing.proof->>'stamp' and payment_check.revision<=r.revision
   join wm_endpoint.bridge_source voice on voice.event_id=w.event_id and voice.id=e.final_call
   where w.root_id=z and w.source_version=sv and w.order_version=ov and r.stamp=e.stamp
   and approval.proof->'supporting'=doc.supporting
   and not exists(select from wm_endpoint.accounts_event later where later.event_id=w.event_id
      and later.revision>payment_check.revision)
   and not exists(select from wm_endpoint.admin_order_event later where later.event_id=w.event_id
      and later.revision>decision.revision)
   and approval.proof->>'signedDigest'=doc.contract_sha256
   and jsonb_typeof(w.snapshot->'outstanding')='array'
   and jsonb_array_length(voice.proof->'resolutions')=jsonb_array_length(w.snapshot->'outstanding')
   and (select count(distinct ref) from jsonb_array_elements_text(voice.proof->'resolutions') as refs(ref))
       =jsonb_array_length(w.snapshot->'outstanding')
   and not exists(select from wm_endpoint.bridge_revision newer where newer.event_id=r.event_id and newer.revision>r.revision)
   and r.sources=e.verification_ids || jsonb_build_object('admin',e.admin_approval,
     'accounts',e.accounts_confirmation,'electrician',e.stc_lock,'call',e.final_call)
   and (select count(*) from jsonb_each_text(r.sources) s join wm_endpoint.bridge_source v
      on v.event_id=w.event_id and v.kind=s.key and v.id::text=s.value
      where v.happened_at<=clock_timestamp() and (v.kind<>'call' or v.proof->>'outcome'=e.call_outcome))=12
 ) then raise insufficient_privilege; end if;
 select least(t.expires_at,t.provider_expires_at,h.not_after),g.version into cutoff,version_id
 from wm_access.session t
 join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
 join wm_endpoint.member m on m.actor=t.user_id and m.active and m.department='management'
 join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
  and (u.banned_until is null or u.banned_until<=clock_timestamp())
 join auth.sessions h on h.id=t.provider_id and h.user_id=t.user_id
 where t.id=n and t.user_id=x and t.provider_id=y and t.retired_at is null
 and t.expires_at is not null and t.provider_expires_at is not null
 for share of t,g,m,u,h;
 at_time:=clock_timestamp();
 cutoff:=least(cutoff,a.ends_at);
 if not found or cutoff<=at_time then raise insufficient_privilege; end if;
 if operation<>'prepare' then
   select * into c from wm_endpoint.bridge_confirmation where token=challenge and stamp=expected
   and actor=x and native_id=n and provider_id=y and authority_version=a.authority_version
   and designation=a.designation and grant_version=version_id and cancelled_at is null for update;
   if not found then raise insufficient_privilege; end if;
   if clock_timestamp()>=cutoff then raise insufficient_privilege; end if;
   if c.release_id is not null then
     if operation='submit' and exists(select from wm_endpoint.readiness r where r.root_id=z and r.ready and r.stamp=expected)
     then return c.release_id; end if;
     raise insufficient_privilege;
   end if;
   if c.expires_at<=clock_timestamp() then raise insufficient_privilege; end if;
   if operation='cancel' then
     update wm_endpoint.bridge_confirmation set cancelled_at=at_time where token=challenge;
     if clock_timestamp()>=least(cutoff,c.expires_at) then raise insufficient_privilege; end if;
     return null;
   end if;
 end if;
 if exists(select from wm_endpoint.job_fact j where j.root_id=z and j.verified and j.kind in ('completion','signoff'))
    or exists(select from wm_endpoint.readiness r where r.root_id=z and r.ready)
    or (exists(select from wm_endpoint.readiness r where r.root_id=z)
        and not exists(select from wm_endpoint.bridge_recheck v where v.root_id=z
           and v.source_version=sv and v.order_version=ov))
    or exists(select from wm_endpoint.job_fact f where f.root_id=z and f.verified and f.kind='release'
      and not exists(select from wm_endpoint.bridge_confirmation b join wm_endpoint.bridge_evidence old
      on old.stamp=b.stamp where b.release_id=f.id and old.withdrawn_at is not null))
 then raise insufficient_privilege; end if;
 if operation='prepare' then
   update wm_endpoint.bridge_confirmation set cancelled_at=at_time
    where stamp=expected and actor=x and release_id is null and cancelled_at is null;
   insert into wm_endpoint.bridge_confirmation(stamp,actor,provider_id,native_id,authority_version,designation,grant_version,expires_at)
    values(expected,x,y,n,a.authority_version,a.designation,version_id,least(cutoff,at_time+interval '5 minutes'))
    returning token into result;
   if clock_timestamp()>=least(cutoff,at_time+interval '5 minutes') then raise insufficient_privilege; end if;
   return result;
 end if;
 insert into wm_endpoint.readiness(root_id,source_version,order_version,stamp,ready)
 values(z,sv,ov,expected,true)
 on conflict(root_id) do update set stamp=excluded.stamp,ready=true
 where not wm_endpoint.readiness.ready and wm_endpoint.readiness.source_version=sv
   and wm_endpoint.readiness.order_version=ov and exists(select from wm_endpoint.bridge_evidence prior
    where prior.root_id=z and prior.stamp=wm_endpoint.readiness.stamp and prior.withdrawn_at is not null);
 if not found then raise insufficient_privilege; end if;
 result:=gen_random_uuid();
 insert into wm_endpoint.job_fact(id,root_id,source_version,order_version,kind,verified,recorded_at,signer,readiness_stamp,source_kind,audience)
 values(result,z,sv,ov,'release',true,at_time,x::text,expected,'workflow','staff');
 update wm_endpoint.bridge_confirmation set release_id=result,confirmed_at=at_time where token=challenge;
 if clock_timestamp()>=least(cutoff,c.expires_at) then raise insufficient_privilege; end if;
 return result;
end $$;
revoke all on function wm_access.wm_access_bridge(text,uuid,uuid,uuid,integer,integer,uuid,text,uuid,boolean)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
