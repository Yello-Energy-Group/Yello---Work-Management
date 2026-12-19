-- Isolated QA signed-price decisions only. No grants, enrollment, operational
-- Accounts events, settlement, communications, readiness or release.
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
    ('wm_access.wm_admin_final(text,uuid,uuid,uuid,uuid,integer,integer,boolean)'::regprocedure,'4d44d5a3d6601237aae738e296788cacaaa4b402f06a43fb0ad93127942ee6d6')))<>3
 then raise exception 'Unexpected test or signed price baseline';end if;
end$guard$;

create table wm_endpoint.qa_accounts_scope(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null unique references wm_endpoint.admin_final_scope(event_id),
 approval uuid not null unique references wm_endpoint.admin_order_event(action_id),
 actor uuid not null references wm_endpoint.member(actor),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(id,event_id,approval,actor)
);
create table wm_endpoint.qa_accounts_revocation(
 scope_id uuid primary key references wm_endpoint.qa_accounts_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
create table wm_endpoint.qa_accounts_event(
 id uuid primary key,
 scope_id uuid not null,event_id uuid not null,approval uuid not null,actor uuid not null,
 foreign key(scope_id,event_id,approval,actor) references wm_endpoint.qa_accounts_scope(id,event_id,approval,actor),
 source text not null check(source ~ '^[a-f0-9]{64}$'),
 sequence_no integer not null check(sequence_no>0),
 prior_id uuid unique,unique(scope_id,id),unique(scope_id,sequence_no),
 foreign key(scope_id,prior_id) references wm_endpoint.qa_accounts_event(scope_id,id),
 check((sequence_no=1)=(prior_id is null)),
 operation text not null check(operation in ('confirm','withdraw')),
 happened_at timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$')
);
alter table wm_endpoint.qa_accounts_scope enable row level security;
alter table wm_endpoint.qa_accounts_revocation enable row level security;
alter table wm_endpoint.qa_accounts_event enable row level security;
revoke all on wm_endpoint.qa_accounts_scope,wm_endpoint.qa_accounts_revocation,wm_endpoint.qa_accounts_event
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger qa_accounts_scope_frozen before update or delete on wm_endpoint.qa_accounts_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger qa_accounts_revocation_frozen before update or delete on wm_endpoint.qa_accounts_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger qa_accounts_event_frozen before update or delete on wm_endpoint.qa_accounts_event
 for each row execute function wm_endpoint.preserve_bridge_source();

do $install$begin execute replace($src$
create function wm_access.wm_qa_accounts(n text,x uuid,y uuid,z uuid,e uuid,rev integer,
 op text,expected text,prior_id uuid,request_id uuid) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,pg_temp as $fn$
declare a jsonb;f jsonb;s jsonb;t jsonb;deposit bigint;stamp text;cutoff timestamptz;
 q wm_endpoint.qa_accounts_scope;last_event wm_endpoint.qa_accounts_event;
 keys constant text[]:=array['Discount Applied','OFP Balance','Total Extras','Extras Included / Discount',
   'Extra Balance','Final OFP Balance','Payment Notes'];
begin
 if session_user<>'wm_preview_app' or rev is null or op is null or op not in ('read','confirm','withdraw')
   or (op='read' and (expected is not null or prior_id is not null or request_id is not null))
   or (op<>'read' and (expected is null or expected !~ '^[a-f0-9]{64}$' or request_id is null))
 then raise insufficient_privilege;end if;
 -- Hold the same root, Admin assignment, final scope and original session locks.
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 f:=wm_access.wm_admin_final(n,x,y,z,e,rev,null,false);
 select d.* into q from wm_endpoint.qa_accounts_scope d
 join wm_endpoint.admin_final_scope g on g.event_id=d.event_id and g.actor=d.actor
 join wm_endpoint.admin_order_event h on h.action_id=d.approval and h.event_id=d.event_id
    and h.actor=d.actor and h.scope_id=g.scope_id and h.evidence_digest=g.evidence_digest
 where d.event_id=e and d.actor=x and g.scope_id=(a->>'scopeId')::uuid
   and h.operation='approve' and h.revision=rev and f->'approved'='true'::jsonb
   and d.starts_at<=clock_timestamp() and g.starts_at<=clock_timestamp()
   and least(g.ends_at,d.ends_at)>clock_timestamp()
   and not exists(select from wm_endpoint.admin_final_revocation where scope_id=g.scope_id)
   and not exists(select from wm_endpoint.qa_accounts_revocation where scope_id=d.id)
 for update of d;
 if not found then
   if op='read' then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 select least(q.ends_at,g.ends_at) into strict cutoff from wm_endpoint.admin_final_scope g where g.event_id=e;
 s:=a#>'{order,snapshot}';t:=a#>'{order,price_details}';
 select v.deposit_cents into deposit from sales_intake.rep_verification v
 join sales_intake.rep_contract d on d.id=v.submission and d.actor=v.actor and d.session_id=v.session_id
 where v.submission=(a#>>'{order,source_id}')::uuid and v.digest=a#>>'{order,contract_sha256}'
   and v.price_details=t and v.verified_items->'Deposit Checked'='true'::jsonb;
 -- Mirror signedPrices: explicitly empty extras and zero extras amounts only.
 -- The original OFP price and the signed balance remain distinct.
 if (s->>'paymentMethod' in ('Cash','Bank','Bank + Cash') and s->'extras'='[]'::jsonb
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
     and (t->>'Extra Balance')::bigint=0 and t->'Final OFP Balance'=t->'OFP Balance') is not true
 then raise insufficient_privilege;end if;
 stamp:=encode(sha256(convert_to(jsonb_build_array('qa-accounts-v1',z,e,rev,x,q.id,q.approval,
   a->'scopeId',a->'sourceKey',s,t,deposit)::text,'UTF8')),'hex');
 select * into last_event from wm_endpoint.qa_accounts_event where scope_id=q.id order by sequence_no desc limit 1;
 if last_event.id is not null and last_event.source<>stamp then raise insufficient_privilege;end if;
 if op<>'read' then
   if expected is distinct from stamp then raise insufficient_privilege;end if;
   if request_id=last_event.id then
     if last_event.operation<>op or last_event.prior_id is distinct from prior_id then raise insufficient_privilege;end if;
   else
     if last_event.id is distinct from prior_id or (op='withdraw') is distinct from coalesce(last_event.operation='confirm',false)
       or exists(select from wm_endpoint.qa_accounts_event where id=request_id)
     then raise insufficient_privilege;end if;
     insert into wm_endpoint.qa_accounts_event(id,scope_id,event_id,approval,actor,source,sequence_no,prior_id,operation,session_digest)
     values(request_id,q.id,e,q.approval,x,stamp,coalesce(last_event.sequence_no,0)+1,prior_id,op,
       encode(sha256(convert_to(jsonb_build_array(n,x,y)::text,'UTF8')),'hex')) returning * into last_event;
   end if;
 end if;
 if f is distinct from wm_access.wm_admin_final(n,x,y,z,e,rev,null,false)
   or a is distinct from wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false)
   or clock_timestamp()>=cutoff
   or exists(select from wm_endpoint.admin_final_revocation where scope_id=(a->>'scopeId')::uuid)
   or exists(select from wm_endpoint.qa_accounts_revocation where scope_id=q.id)
 then raise insufficient_privilege;end if;
 return jsonb_build_object('source',stamp,'prior',last_event.id,'confirmed',coalesce(last_event.operation='confirm',false),
   'at',last_event.happened_at);
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_qa_accounts(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_qa_accounts(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,uuid)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='b0252c8429a001b998218815aac725e3caef073c73f59bf15033d2e54311b164')
 or exists(select from pg_roles r cross join unnest(array['wm_endpoint.qa_accounts_scope','wm_endpoint.qa_accounts_revocation',
       'wm_endpoint.qa_accounts_event']) t(name) where r.rolname in('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(r.oid,t.name,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected isolated Accounts service or privileges';end if;
end$verify$;
commit;
