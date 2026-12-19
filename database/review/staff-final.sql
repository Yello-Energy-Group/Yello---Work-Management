-- Review only, signed-price test baseline. No execute grant, designation, release or notification.
-- Withdrawing a designation never deletes the original Admin approval.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or (select count(*) from pg_proc p where p.proowner='postgres'::regrole and p.prosecdef
   and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and (p.oid,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')) in (
    ('wm_access.wm_admin_order(text,uuid,uuid,uuid,uuid,text,integer,uuid,text,text,text,text,integer,boolean)'::regprocedure,'e90e52414cd7f98b37d7a0c66039bdb626e34631414dc14793dbaa131d2b4f93'),
    ('wm_access.wm_admin_corrections(text,uuid,uuid,uuid,uuid,integer,integer,text,text,text,boolean)'::regprocedure,'5808bda0917d0925b45487b68d4f66d72558f817b610fb9548b0f047769d3ee2')))<>2
 or not exists(select from pg_trigger where tgrelid='wm_endpoint.admin_order_event'::regclass
   and tgname='guard_correction' and tgenabled='O' and tgfoid='wm_endpoint.guard_correction()'::regprocedure)
 then raise exception 'Unexpected test or Admin baseline';end if;
end$guard$;

create table wm_endpoint.staff_final_scope(
 scope_id uuid primary key,event_id uuid not null unique references wm_endpoint.admin_correction_origin,
 actor uuid not null,foreign key(scope_id,event_id,actor) references wm_endpoint.admin_order_scope(id,event_id,actor),
 evidence_digest text not null check(evidence_digest ~ '^[a-f0-9]{64}$'),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at)
);
create table wm_endpoint.staff_final_revocation(
 scope_id uuid primary key references wm_endpoint.staff_final_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
alter table wm_endpoint.staff_final_scope enable row level security;
alter table wm_endpoint.staff_final_revocation enable row level security;
revoke all on wm_endpoint.staff_final_scope,wm_endpoint.staff_final_revocation
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_staff_final_scope before update or delete on wm_endpoint.staff_final_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger preserve_staff_final_revocation before update or delete on wm_endpoint.staff_final_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();

do $install$begin execute replace($src$
create function wm_access.wm_staff_final(n text,x uuid,y uuid,z uuid,e uuid,rev integer,seq integer,
 confirmed boolean) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare a jsonb;b jsonb;c jsonb;d wm_endpoint.staff_final_scope;last_approval wm_endpoint.admin_order_event;
 ready boolean;available boolean;v bigint;head integer:=rev;
begin
 if session_user<>'wm_preview_app' or confirmed is null or rev is null or confirmed is distinct from (seq is not null)
 then raise insufficient_privilege;end if;
 -- This existing RPC locks the root, original session, actor and assignment.
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 select * into d from wm_endpoint.staff_final_scope where event_id=e for update;
 select * into last_approval from wm_endpoint.admin_order_event where event_id=e and operation='approve'
   order by revision desc limit 1;
 -- No staff designation means no staff projection. A different assigned Admin
 -- may see an existing decision, never make one under the first actor's scope.
 if d.scope_id is null or (last_approval.action_id is null and
   (d.actor<>x or d.scope_id is distinct from (a->>'scopeId')::uuid)) then
   if confirmed then raise insufficient_privilege;end if;
   return 'null'::jsonb;
 end if;
 -- Reject trial roots even if their QA designation expired or was revoked.
 if exists(select from wm_endpoint.admin_final_scope f
     join wm_endpoint.signed_order w using(event_id) where w.root_id=z)
   or not exists(select from wm_endpoint.first_direct_intake i
     join sales_intake.sale s on s.root_id=i.root_id and s.sale_id=i.sale_id and s.client_id=i.client_id
     where i.event_id=e and i.root_id=z and i.approval_path='direct'
       and i.source_version::text=a#>>'{order,source_version}' and i.source_id::text=a#>>'{order,source_id}'
       and s.lead_id ~ '[^[:space:]]'
       and not exists(select from unnest(array[s.sale_id::text,s.client_id::text,s.lead_id::text]) ident
         where btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG|PL)-9000[0-9]{3}$)')
       and not exists(select from sales_intake.qa_monday_preflight p
         where p.lead_id=s.lead_id or p.client_id=s.client_id)
     for share of s)
 then raise insufficient_privilege;end if;
 c:=wm_access.wm_admin_corrections(n,x,y,z,e,rev,null,'list',null,null,false);
 ready:=c->'verified'='true'::jsonb and c->'openCount'='0'::jsonb
   and a#>>'{order,order_version}'='1'
   and a#>>'{order,snapshot,kind}'='Approved Submission' and a#>'{order,snapshot,outstanding}'='[]'::jsonb
   and exists(select from wm_endpoint.admin_order_event where event_id=e and revision=1 and operation='review')
   and not exists(select from wm_endpoint.admin_order_event where event_id=e and
     (evidence_digest<>d.evidence_digest or scope_id<>d.scope_id or actor<>d.actor
      or (operation='review' and revision<>1) or (operation='approve' and revision<>rev)))
   and (select count(*) from (
     select distinct on (item) operation,document_id,page,item,revision from wm_endpoint.admin_order_event
      where event_id=e and item is not null order by item,revision desc
   ) chk where chk.operation='check' and chk.page between 1 and 500 and
     (chk.document_id=a#>>'{order,source_id}' or (chk.item<>'contract' and exists(
       select from jsonb_array_elements(a#>'{order,files}') f where chk.document_id=(a#>>'{order,source_id}')||':'||(f->>'label')
       and f->>'name' ~* '[.]pdf$' and a#>>array['order','supporting',f->>'label']=f->>'sha256')))
     and not exists(select from wm_endpoint.admin_correction_event h where h.event_id=e and h.check_item=chk.item
        and h.revision>=chk.revision))=6;
 -- Approval timestamps use the same millisecond precision as the Admin ledger.
 if last_approval.action_id is not null and (ready is not true
    or last_approval.happened_at<date_trunc('milliseconds',d.starts_at)
    or last_approval.happened_at>=d.ends_at
    or exists(select from wm_endpoint.staff_final_revocation r where r.scope_id=d.scope_id
      and r.revoked_at<=last_approval.happened_at))
 then raise insufficient_privilege;end if;
 available:=not exists(select from wm_endpoint.job_fact where root_id=z)
   and not exists(select from wm_endpoint.readiness where root_id=z)
   and ready is true and last_approval.action_id is null and d.scope_id=(a->>'scopeId')::uuid and d.actor=x
   and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.staff_final_revocation where scope_id=d.scope_id);
 if confirmed then
   if available is not true or seq is distinct from (c->>'sequence')::integer then raise insufficient_privilege;end if;
   select grant_version into strict v from wm_access.session where id=n and user_id=x and provider_id=y;
   head:=rev+1;
   insert into wm_endpoint.admin_order_event(event_id,revision,action_id,actor,scope_id,happened_at,
     session_digest,evidence_digest,operation)
   values(e,head,gen_random_uuid(),x,d.scope_id,date_trunc('milliseconds',clock_timestamp()),
     encode(sha256(convert_to(replace(jsonb_build_array(x,n,y,v)::text,', ',','),'UTF8')),'hex'),
     d.evidence_digest,'approve') returning * into last_approval;
 end if;
 b:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 if exists(select from wm_endpoint.admin_final_scope f
      join wm_endpoint.signed_order w using(event_id) where w.root_id=z)
   or b->'scopeId' is distinct from a->'scopeId' or b->'sourceKey' is distinct from a->'sourceKey'
   or (b->>'revision')::integer is distinct from head
   or available and (clock_timestamp()>=d.ends_at or exists(select from wm_endpoint.staff_final_revocation where scope_id=d.scope_id))
 then raise insufficient_privilege;end if;
 return jsonb_build_object('event',e,'revision',head,'sequence',c->'sequence',
   'available',available and not confirmed,'approved',last_approval.action_id is not null,'at',last_approval.happened_at);
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_staff_final(text,uuid,uuid,uuid,uuid,integer,integer,boolean)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_staff_final(text,uuid,uuid,uuid,uuid,integer,integer,boolean)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='19f1f25d6ce7a031aa84ce37591f43a8d893389eba9cb997270186afb537afde')
 or exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app')
   and (has_table_privilege(oid,'wm_endpoint.staff_final_scope','select,insert,update,delete,truncate')
     or has_table_privilege(oid,'wm_endpoint.staff_final_revocation','select,insert,update,delete,truncate')))
 then raise exception 'Unexpected approval service or privileges';end if;
end$verify$;
commit;
