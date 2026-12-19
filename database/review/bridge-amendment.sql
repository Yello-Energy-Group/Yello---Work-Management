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
   ('review-start','review-answer','review-draft','correction-create','correction-resolve','review-finalise','review-request-change')),
 recorded_at timestamptz not null check(isfinite(recorded_at)),
 journal_no bigint generated always as identity unique,
 primary key(batch_id,revision)
);
alter table wm_endpoint.amendment_step enable row level security;
revoke all on wm_endpoint.amendment_step from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_step before update or delete on wm_endpoint.amendment_step
 for each row execute function wm_endpoint.preserve_bridge_source();
-- One open request per checklist item. Revoking a reviewer or assigning a
-- new batch cannot close it. Each resolution points back to its own request.
create function wm_endpoint.amendment_items() returns text[]
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $items$
 select array['signed-status','field-Email 1','field-Contact 1','field-Site Type','field-System Type',
   'field-Phase Type','field-Roof Type','field-Height','field-Building Type',
   'pv-match','battery-match','racking-match','extra-product-match',
   'price-Total Price','price-OFP Balance','price-Extra Balance','price-Deposit','final-balance',
   'field-Site Instructions / Rep Advice']
$items$;
revoke all on function wm_endpoint.amendment_items()
 from public,anon,authenticated,service_role,wm_preview_app;
create table wm_endpoint.amendment_correction(
 root_id uuid not null references wm_endpoint.root(id),
 item_id text not null check(item_id=any(wm_endpoint.amendment_items())),
 prior_event uuid not null references wm_endpoint.signed_order(event_id),
 batch_id uuid not null,step_id uuid primary key references wm_endpoint.amendment_step(step_id),
 scope_id uuid not null,actor uuid not null,rep uuid not null references wm_endpoint.member(actor),
 request text not null check(length(request) between 1 and 1500),recorded_at timestamptz not null,
 check(actor<>rep),
 foreign key(batch_id,scope_id,prior_event,actor) references wm_endpoint.amendment_scope(batch_id,scope_id,prior_event,actor)
);
create index amendment_correction_root on wm_endpoint.amendment_correction(root_id);
alter table wm_endpoint.amendment_correction enable row level security;
revoke all on wm_endpoint.amendment_correction from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_correction before update or delete on wm_endpoint.amendment_correction
 for each row execute function wm_endpoint.preserve_bridge_source();
create table wm_endpoint.amendment_resolution(
 step_id uuid primary key references wm_endpoint.amendment_correction(step_id),
 resolution_step uuid not null unique references wm_endpoint.amendment_step(step_id),
 response_sequence integer not null check(response_sequence>0)
);
alter table wm_endpoint.amendment_resolution enable row level security;
create trigger keep_amendment_resolution before update or delete on wm_endpoint.amendment_resolution
 for each row execute function wm_endpoint.preserve_bridge_source();
create view wm_endpoint.amendment_open_correction with (security_invoker=true,security_barrier=true) as
 select c.* from wm_endpoint.amendment_correction c where not exists(
   select from wm_endpoint.amendment_resolution r where r.step_id=c.step_id);
revoke all on wm_endpoint.amendment_resolution,wm_endpoint.amendment_open_correction
 from public,anon,authenticated,service_role,wm_preview_app;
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
-- Only a fresh check on the same item can clear its hold. Never recycle a
-- previously prepared batch or use a new check to close a Rep correction.
create function wm_endpoint.amendment_blocked(k uuid,b uuid) returns boolean
 language sql volatile security invoker set search_path=pg_catalog,pg_temp as $blocked$
 select exists(select from wm_endpoint.amendment_open_correction c where c.root_id=k)
 or exists(
  select from wm_endpoint.signed_order w join wm_endpoint.amendment_scope a on a.prior_event=w.event_id
  join wm_endpoint.amendment_step d using(batch_id)
  where w.root_id=k and d.command->>'action' in ('review-draft','correction-resolve') and not exists(
   select from wm_endpoint.amendment_scope f join wm_endpoint.amendment_step t using(batch_id)
   where f.prior_event=a.prior_event and (b is null or f.batch_id=b) and t.journal_no>d.journal_no
     and t.command->>'action'='review-answer' and t.command->>'itemId'=d.command->>'itemId'
     and t.command->>'state'='Checked' and t.command->>'referenceMethod'='source-reference'
     and t.command->>'documentId'=w.source_id::text
     and t.command->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'))
$blocked$;
revoke all on function wm_endpoint.amendment_blocked(uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;

create function wm_endpoint.capture_amendment_step() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $capture$
declare
 a record;previous jsonb;op text:=new.command->>'action';assignee uuid;expiry timestamptz;
 original uuid;latest integer;item text:=new.command->>'itemId';
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 select s.*,w.root_id into strict a from wm_endpoint.amendment_scope s
 join wm_endpoint.signed_order w on w.event_id=s.prior_event
 join wm_endpoint.root r on r.id=w.root_id where s.batch_id=new.batch_id for update of r;
 if exists(select from wm_endpoint.amendment_open_correction c where c.root_id=a.root_id
     and (c.batch_id<>new.batch_id or (op<>'correction-resolve' and c.item_id=item)))
   or (op in ('review-finalise','review-request-change') and wm_endpoint.amendment_blocked(a.root_id,new.batch_id))
 then raise insufficient_privilege;end if;
 if op not in ('review-draft','correction-create','correction-resolve') then return null;end if;
 if (item=any(wm_endpoint.amendment_items())) is not true
    or new.revision<2 or new.command->'revision' is distinct from to_jsonb(new.revision-1)
    or exists(select from wm_endpoint.amendment_step t where t.batch_id=a.batch_id
      and (t.revision>new.revision or t.command->>'action'='review-finalise'))
    or exists(select from wm_endpoint.amendment_document d where d.batch_id=a.batch_id)
    or exists(select from wm_endpoint.job_fact j where j.root_id=a.root_id and j.verified
      and j.kind in ('booking','schedule','completion','signoff','release'))
    or exists(select from wm_endpoint.signed_order w where w.root_id=a.root_id and w.event_id<>a.prior_event)
 then raise insufficient_privilege;end if;
 select t.command into previous from wm_endpoint.amendment_step t where t.batch_id=a.batch_id
   and t.revision<new.revision and t.command->>'itemId'=item order by t.revision desc limit 1;
 if op='review-draft' then
   if previous->>'action' is distinct from 'review-answer' or previous->>'state' is distinct from 'Checked'
     or new.command<>jsonb_build_object('action',op,'revision',new.revision-1,'itemId',item,
       'note','Match removed; current review required.')
   then raise insufficient_privilege;end if;
 else
   if op='correction-create' and ((previous is not null and (previous->>'action' in ('review-draft','correction-resolve')
       or (previous->>'action'='review-answer' and previous->>'state'='Checked')) is not true)
     or jsonb_typeof(new.command->'request') is distinct from 'string'
     or new.command<>jsonb_build_object('action',op,'revision',new.revision-1,'itemId',item,
       'request',btrim(new.command->>'request',whitespace),'confirmed',true,'assignedTo','Rep'))
   then raise insufficient_privilege;end if;
   -- Assignment must cover both the original receipt and this request. Never
   -- infer ownership from a display name or mint a referral to make it fit.
   select u.rep,g.expires into strict assignee,expiry
   from wm_endpoint.first_direct_intake i
   join sales_intake.sale s on s.sale_id=i.sale_id and s.root_id=i.root_id and s.client_id=i.client_id
   join sales_intake.signed_submission u on u.id=i.source_id and u.revision=i.source_version and u.sale_id=s.sale_id
   join sales_intake.assignment g on g.sale_id=s.sale_id and g.actor=u.rep and g.revoked is null
     and g.starts<=i.received_at and i.received_at<g.expires and g.starts<=clock_timestamp() and g.expires>clock_timestamp()
   join public.yello_rep_leads l on l.lead_id=s.lead_id and l.assigned_rep_id=u.rep
   join public.yello_rep_memberships m on m.user_id=u.rep and m.active
   join wm_endpoint.member p on p.actor=u.rep and p.active and p.department='rep'
   where i.event_id=a.prior_event and i.root_id=a.root_id and i.order_version=1 and i.approval_path='direct'
   for share of s,u,g,l,m,p;
   if not exists(select from wm_endpoint.root r where r.id=a.root_id and r.owner_id=assignee) then
     perform 1 from wm_endpoint.record_grant h where h.root_id=a.root_id and h.actor=assignee
       and h.kind='referral' for share;
     if not found then raise insufficient_privilege;end if;
   end if;
   if op='correction-create' then
     insert into wm_endpoint.amendment_correction(root_id,item_id,prior_event,batch_id,step_id,scope_id,actor,rep,request,recorded_at)
     values(a.root_id,item,a.prior_event,a.batch_id,new.step_id,a.scope_id,a.actor,assignee,new.command->>'request',new.recorded_at);
   else
     -- The step RPC holds the same root lock as the reply RPC. Bind the
     -- decision to the last contiguous reply from this request's rep.
     select c.step_id,max(r.sequence) into original,latest
     from wm_endpoint.amendment_open_correction c join wm_endpoint.amendment_response r using(step_id)
     where c.root_id=a.root_id and c.prior_event=a.prior_event and c.batch_id=a.batch_id
       and c.scope_id=a.scope_id and c.actor=a.actor and c.rep=assignee and c.item_id=item
     group by c.step_id having count(*)=max(r.sequence) and bool_and(r.actor=c.rep);
     if session_user<>'wm_preview_app' or original is null or previous->>'action' is distinct from 'correction-create'
       or jsonb_typeof(new.command->'resolution') is distinct from 'string'
       or length(new.command->>'resolution') not between 1 and 1500
       or new.command<>jsonb_build_object('action',op,'revision',new.revision-1,'itemId',item,
         'correctionId',original,'responseSequence',latest,'resolution',btrim(new.command->>'resolution',whitespace),'confirmed',true)
     then raise insufficient_privilege;end if;
     insert into wm_endpoint.amendment_resolution(step_id,resolution_step,response_sequence)
     values(original,new.step_id,latest);
   end if;
 end if;
 -- bridge_withdraw cancels the matching pending confirmation in this transaction.
 update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp() where root_id=a.root_id and withdrawn_at is null;
 update wm_endpoint.readiness set ready=false where root_id=a.root_id and ready;
 if expiry<=clock_timestamp() then raise insufficient_privilege;end if;
 return null;
end$capture$;
revoke all on function wm_endpoint.capture_amendment_step()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger capture_amendment_step after insert on wm_endpoint.amendment_step
 for each row execute function wm_endpoint.capture_amendment_step();

create function wm_endpoint.guard_amendment_hold() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $hold$
declare k uuid;b uuid;
begin
 if tg_table_name in ('amendment_document','amendment_evidence','amendment_receipt') then
   b:=new.batch_id;
   select w.root_id into strict k from wm_endpoint.amendment_scope s
    join wm_endpoint.signed_order w on w.event_id=s.prior_event where s.batch_id=b;
 else k:=new.root_id;end if;
 perform 1 from wm_endpoint.root r where r.id=k for update;
 if not found or wm_endpoint.amendment_blocked(k,b) then raise insufficient_privilege;end if;
 return new;
end$hold$;
revoke all on function wm_endpoint.guard_amendment_hold()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger hold_amendment_document before insert on wm_endpoint.amendment_document
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_evidence before insert on wm_endpoint.amendment_evidence
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_receipt before insert on wm_endpoint.amendment_receipt
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amended_order before insert on wm_endpoint.signed_order
 for each row when (new.order_version>1) execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_bridge before insert on wm_endpoint.bridge_evidence
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_ready before insert or update on wm_endpoint.readiness
 for each row when (new.ready) execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_release before insert or update on wm_endpoint.job_fact
 for each row when (new.verified and new.kind='release') execute function wm_endpoint.guard_amendment_hold();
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
-- Roll back access first. Pause intake, revoke execution of the scoped step
-- and progress functions and retain the journal, withdrawal and hold triggers.
-- Never remove a hold to revert a build, restore readiness or replay a confirmation.
