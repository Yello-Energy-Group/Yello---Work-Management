-- Staff signed-price check only. Install after staff-final.sql, cross-bridge-release.sql
-- and bridge-accounts.sql. No grants, assignments, payments, settlement or release.
-- Withdraw access by revoking the designation. Keep the original ledger intact.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or (select count(*) from pg_proc p where p.proowner='postgres'::regrole and p.prosecdef
   and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and (p.oid,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')) in (
    ('wm_access.wm_admin_order(text,uuid,uuid,uuid,uuid,text,integer,uuid,text,text,text,text,integer,boolean)'::regprocedure,'e90e52414cd7f98b37d7a0c66039bdb626e34631414dc14793dbaa131d2b4f93'),
    ('wm_access.wm_admin_corrections(text,uuid,uuid,uuid,uuid,integer,integer,text,text,text,boolean)'::regprocedure,'5808bda0917d0925b45487b68d4f66d72558f817b610fb9548b0f047769d3ee2'),
    ('wm_access.wm_staff_final(text,uuid,uuid,uuid,uuid,integer,integer,boolean)'::regprocedure,'5bf1a1a951d1ca848e8a0c8e2b3c80a8a2d02aaafbbb57de8e24de803cd3f6a3')))<>3
 or not exists(select from pg_trigger where tgrelid='wm_endpoint.accounts_event'::regclass
   and tgname='immutable_accounts' and tgenabled='O' and tgfoid='wm_endpoint.preserve_bridge_source()'::regprocedure)
 or not exists(select from pg_trigger where tgrelid='wm_endpoint.accounts_event'::regclass
   and tgname='exclude_test_approval' and tgenabled='O' and tgfoid='wm_endpoint.exclude_test_approval()'::regprocedure)
 or not exists(select from pg_trigger where tgrelid='wm_endpoint.bridge_evidence'::regclass
   and tgname='bridge_withdraw' and tgenabled='O' and tgfoid='wm_endpoint.withdraw_bridge()'::regprocedure)
 then raise exception 'Unexpected staff Accounts baseline';end if;
end$guard$;

create table wm_endpoint.staff_accounts_scope(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references wm_endpoint.staff_final_scope(event_id),
 approval uuid not null references wm_endpoint.admin_order_event(action_id),
 actor uuid not null references wm_endpoint.member(actor),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at)
);
create table wm_endpoint.staff_accounts_revocation(
 scope_id uuid primary key references wm_endpoint.staff_accounts_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
alter table wm_endpoint.staff_accounts_scope enable row level security;
alter table wm_endpoint.staff_accounts_revocation enable row level security;
revoke all on wm_endpoint.staff_accounts_scope,wm_endpoint.staff_accounts_revocation
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger staff_accounts_scope_frozen before update or delete on wm_endpoint.staff_accounts_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_accounts_revocation_frozen before update or delete on wm_endpoint.staff_accounts_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();

-- pricing is computed only by the protected server using bridge-accounts.mjs:
-- SHA-256 of JSON.stringify(policy.sourceStamp(record,'pricing')) in UTF-8.
do $install$begin execute replace($src$
create function wm_access.wm_staff_accounts(n text,x uuid,y uuid,z uuid,e uuid,rev integer,
 op text,expected text,prior_id uuid,request_id uuid,pricing text) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,pg_temp as $fn$
declare
 a jsonb;f jsonb;s jsonb;t jsonb;deposit bigint;stamp text;session_hash text;grant_head bigint;
 q wm_endpoint.staff_accounts_scope;last_event wm_endpoint.accounts_event;
 final_scope uuid;previous_id uuid;next_revision bigint;eligible boolean:=false;
 keys constant text[]:=array['Discount Applied','OFP Balance','Total Extras','Extras Included / Discount',
   'Extra Balance','Final OFP Balance','Payment Notes'];
begin
 if session_user<>'wm_preview_app' or rev is null or op is null or op not in ('read','confirm','withdraw')
   or (op='read' and (expected is not null or prior_id is not null or request_id is not null))
   or (op<>'read' and (expected is null or expected !~ '^[a-f0-9]{64}$' or request_id is null))
 then raise insufficient_privilege;end if;
 if not exists(select from wm_endpoint.staff_accounts_scope d
   where d.actor=x and d.event_id=e and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
     and not exists(select from wm_endpoint.staff_accounts_revocation r where r.scope_id=d.id))
 then
   if op='read' then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 -- The two existing readers authenticate the original actor and lock the root,
 -- reject trial orders, and require the current signed intake and correction history.
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 f:=wm_access.wm_staff_final(n,x,y,z,e,rev,null,false);
 select d.* into strict q from wm_endpoint.staff_accounts_scope d
 where d.event_id=e and d.actor=x and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.staff_accounts_revocation r where r.scope_id=d.id)
 for update;
 -- The signer of the Admin decision need not be today's designated Accounts actor.
 select g.scope_id into strict final_scope from wm_endpoint.staff_final_scope g
 join wm_endpoint.admin_order_event h on h.action_id=q.approval and h.event_id=g.event_id
    and h.scope_id=g.scope_id and h.actor=g.actor and h.evidence_digest=g.evidence_digest
 where g.event_id=e and h.operation='approve' and h.revision=rev and f->'approved'='true'::jsonb
   and (a->>'revision')::integer=rev and (f->>'revision')::integer=rev
   and not exists(select from wm_endpoint.staff_final_revocation r where r.scope_id=g.scope_id)
 for update of g;
 select grant_version into strict grant_head from wm_access.session where id=n and user_id=x and provider_id=y;
 s:=a#>'{order,snapshot}';t:=a#>'{order,price_details}';
 select v.deposit_cents into deposit from sales_intake.rep_verification v
 join sales_intake.rep_contract d on d.id=v.submission and d.actor=v.actor and d.session_id=v.session_id
 where v.submission=(a#>>'{order,source_id}')::uuid and v.digest=a#>>'{order,contract_sha256}'
   and v.price_details=t and v.verified_items->'Deposit Checked'='true'::jsonb for share of v,d;
 -- Mirror signedPrices: explicitly empty extras and zero extras amounts only.
 -- The original OFP price and the signed balance remain distinct.
 begin
 eligible:=(s->>'paymentMethod' in ('Cash','Bank','Bank + Cash') and s->'extras'='[]'::jsonb
     and deposit between 0 and 99999999999999
     and jsonb_typeof(t)='object' and t ?& keys and t-keys='{}'::jsonb
     and (t->'Payment Notes'='null'::jsonb or (jsonb_typeof(t->'Payment Notes')='string'
       and t->>'Payment Notes' ~ '[^[:space:]]' and length(t->>'Payment Notes')<=1500))
     and not exists(select from unnest(array['priceCents','ofpCents','stcCents']) k
       where jsonb_typeof(s->k) is distinct from 'number' or s->>k !~ '^[0-9]{1,14}$')
     and not exists(select from jsonb_each(t) where key<>'Payment Notes'
       and (jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,14}$'))
     and (t->>'OFP Balance')::bigint=(s->>'priceCents')::bigint-(s->>'stcCents')::bigint
       -(t->>'Discount Applied')::bigint-deposit
     and (t->>'Total Extras')::bigint=0 and (t->>'Extras Included / Discount')::bigint=0
     and (t->>'Extra Balance')::bigint=0 and t->'Final OFP Balance'=t->'OFP Balance') is true;
 exception when data_exception then eligible:=false;
 end;
 if not eligible then
   if op='read' then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 if pricing is null or pricing !~ '^[a-f0-9]{64}$' then raise insufficient_privilege;end if;
 stamp:=encode(sha256(convert_to(jsonb_build_array('staff-accounts-v1',n,x,y,grant_head,z,e,rev,
   q.id,q.approval,final_scope,a->'scopeId',a->'sourceKey',s,t,deposit,pricing)::text,'UTF8')),'hex');
 -- Include the exact attested source in the audit digest. A retry under a new
 -- login or a changed assignment cannot masquerade as the same command.
 session_hash:=encode(sha256(convert_to(jsonb_build_array(n,y,x,grant_head,stamp)::text,'UTF8')),'hex');
 -- A prior valid action survives expiry. An action without authority at the
 -- time it was saved cannot contribute an Accounts confirmation.
 if exists(select from wm_endpoint.accounts_event h where h.event_id=e and
   (h.approval<>q.approval or h.pricing_digest<>pricing or h.revision<=rev
     or not exists(select from wm_endpoint.staff_accounts_scope d
       where d.id=h.designation and d.event_id=h.event_id and d.actor=h.actor and d.approval=h.approval
         and h.at_time>=date_trunc('milliseconds',d.starts_at) and h.at_time<d.ends_at
         and not exists(select from wm_endpoint.staff_accounts_revocation r
           where r.scope_id=d.id and r.revoked_at<=h.at_time))))
 then raise insufficient_privilege;end if;
 select h.* into last_event from wm_endpoint.accounts_event h where h.event_id=e order by h.revision desc limit 1;
 if op<>'read' then
   if expected is distinct from stamp then raise insufficient_privilege;end if;
   if last_event.id=request_id then
     select h.id into previous_id from wm_endpoint.accounts_event h where h.event_id=e and h.revision<last_event.revision
      order by h.revision desc limit 1;
     if last_event.operation<>op or previous_id is distinct from prior_id
       or last_event.actor<>x or last_event.designation<>q.id or last_event.session_digest<>session_hash
     then raise insufficient_privilege;end if;
   else
     if prior_id is distinct from last_event.id or (op='withdraw') is distinct from coalesce(last_event.operation='confirm',false)
       or exists(select from wm_endpoint.accounts_event h where h.id=request_id)
     then raise insufficient_privilege;end if;
     select greatest(rev::bigint,last_event.revision,max(r.revision))+1 into next_revision
       from wm_endpoint.bridge_revision r where r.event_id=e;
     insert into wm_endpoint.accounts_event(id,event_id,approval,revision,actor,designation,session_digest,pricing_digest,operation)
     values(request_id,e,q.approval,next_revision,x,q.id,session_hash,pricing,op) returning * into last_event;
     -- Only this exact signed version. The existing withdrawal trigger invalidates
     -- its readiness and pending confirmation without creating a new release.
     update wm_endpoint.bridge_evidence b set withdrawn_at=clock_timestamp()
     from wm_endpoint.signed_order w
     where w.event_id=e and w.root_id=z and (w.root_id,w.source_version,w.order_version)=
       (b.root_id,b.source_version,b.order_version) and b.withdrawn_at is null;
   end if;
 end if;
 if f is distinct from wm_access.wm_staff_final(n,x,y,z,e,rev,null,false)
   or a is distinct from wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false)
   or exists(select from wm_endpoint.staff_final_revocation r where r.scope_id=final_scope)
   or exists(select from wm_endpoint.staff_accounts_revocation r where r.scope_id=q.id)
   or clock_timestamp()>=q.ends_at
 then raise insufficient_privilege;end if;
 return jsonb_build_object('source',stamp,'prior',last_event.id,'confirmed',coalesce(last_event.operation='confirm',false),
   'at',last_event.at_time);
exception when no_data_found or too_many_rows or integrity_constraint_violation then
 raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_staff_accounts(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,uuid,text)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_staff_accounts(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,uuid,text)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='34171377d465b1430ff030acb7723f32477b583dc18760f3ff5bf033cdbd3cee')
 or exists(select from pg_roles r cross join unnest(array['wm_endpoint.staff_accounts_scope','wm_endpoint.staff_accounts_revocation',
       'wm_endpoint.accounts_event']) t(name) where r.rolname in('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(r.oid,t.name,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected staff Accounts service or privileges';end if;
end$verify$;
commit;
