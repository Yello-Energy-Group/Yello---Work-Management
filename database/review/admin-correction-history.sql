-- Private Management clarifications only. No grant, enrollment, signed change or approval.
-- Roll back access by revoking this RPC from wm_preview_app. Keep both tables and
-- the check guard until all history has been reconciled with a replacement.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_proc where oid='wm_access.wm_admin_order(text,uuid,uuid,uuid,uuid,text,integer,uuid,text,text,text,text,integer,boolean)'::regprocedure
   and proowner='postgres'::regrole and prosecdef and proconfig=array['search_path=pg_catalog, pg_temp']
   and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='e751e47f8c4de96dd686c48234b7af1dc59fcdd2cc92bdea534320c2256f8e0d')
 then raise exception 'Unexpected test or Admin baseline';end if;
end$guard$;

-- Enrollment requires an independently verified starting point. Never assume
-- that a legacy order with no rows has no unresolved findings.
create table wm_endpoint.admin_correction_origin(
 event_id uuid primary key references wm_endpoint.signed_order(event_id),
 root_id uuid not null unique references wm_endpoint.root(id),
 submission uuid not null unique references sales_intake.signed_submission(id),
 contract_sha256 text not null check(contract_sha256 ~ '^[a-f0-9]{64}$'),
 provenance text not null check(provenance ~ '[^[:space:]]'),
 recorded_at timestamptz not null default clock_timestamp()
);
create table wm_endpoint.admin_correction_event(
 event_id uuid not null references wm_endpoint.admin_correction_origin,
 sequence_no integer not null check(sequence_no>0),
 revision integer not null,
 foreign key(event_id,revision) references wm_endpoint.admin_order_event(event_id,revision),
 actor uuid not null,scope_id uuid not null,
 foreign key(scope_id,event_id,actor) references wm_endpoint.admin_order_scope(id,event_id,actor),
 source_key text not null check(source_key ~ '^[a-f0-9]{64}$'),
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$'),
 happened_at timestamptz not null default clock_timestamp(),
 check_item text not null check(check_item in ('contract','client','grid','equipment','price','instructions')),
 operation text not null check(operation in ('raise','resolve')),
 note text not null check(length(note)<=1500 and note ~ '[^[:space:]]'),
 primary key(event_id,sequence_no)
);
alter table wm_endpoint.admin_correction_origin enable row level security;
alter table wm_endpoint.admin_correction_event enable row level security;
revoke all on wm_endpoint.admin_correction_origin,wm_endpoint.admin_correction_event
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_origin before update or delete on wm_endpoint.admin_correction_origin
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger preserve_correction before update or delete on wm_endpoint.admin_correction_event
 for each row execute function wm_endpoint.preserve_bridge_source();

-- An older version's open finding cannot disappear with a new order version.
-- Holds are item-specific for checks and order-wide for approval. This does
-- not enable approval or provide clearance for unregistered orders.
create function wm_endpoint.guard_correction() returns trigger language plpgsql
 set search_path=pg_catalog,pg_temp as $guard$
declare k uuid;
begin
 select r.id into strict k from wm_endpoint.root r join wm_endpoint.signed_order w on w.root_id=r.id
  where w.event_id=new.event_id for update of r;
 if (new.operation='approve' and not exists(select from wm_endpoint.admin_correction_origin
       where root_id=k and event_id=new.event_id))
 or exists(select from (
   select distinct on (d.check_item) d.operation from wm_endpoint.admin_correction_origin b
   join wm_endpoint.admin_correction_event d using(event_id)
   where b.root_id=k and (new.operation='approve' or d.check_item=new.item)
   order by d.check_item,d.sequence_no desc
 ) latest where operation='raise')
 then raise insufficient_privilege;end if;
 return new;
end$guard$;
revoke all on function wm_endpoint.guard_correction() from public,anon,authenticated,service_role,wm_preview_app;
create trigger guard_correction before insert on wm_endpoint.admin_order_event
 for each row when(new.operation in ('check','approve')) execute function wm_endpoint.guard_correction();

do $install$begin execute replace($src$
create function wm_access.wm_admin_corrections(n text,x uuid,y uuid,z uuid,e uuid,rev integer,seq integer,
 op text,item text,note text,confirmed boolean) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,pg_temp as $fn$
declare a jsonb; b jsonb; registered boolean; head integer; previous text; opened integer; history jsonb;
begin
 if session_user<>'wm_preview_app' or op is null or op not in ('list','raise','resolve')
 or rev is null or confirmed is distinct from (op<>'list')
 or (op='list' and (seq is not null or item is not null or note is not null))
 or (op<>'list' and (rev<1 or seq is null or item is null
   or item not in ('contract','client','grid','equipment','price','instructions')
   or note is null or length(note)>1500 or note !~ '[^[:space:]]'))
 then raise insufficient_privilege;end if;
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 if (a->>'revision')::integer is distinct from rev then raise insufficient_privilege;end if;
 select exists(select from wm_endpoint.admin_correction_origin o where o.root_id=z and o.event_id=e
   and o.submission=(a#>>'{order,source_id}')::uuid and o.contract_sha256=a#>>'{order,contract_sha256}')
 into registered;
 select count(*) into head from wm_endpoint.admin_correction_event where event_id=e;
 if exists(select from wm_endpoint.admin_correction_event where event_id=e and
   (not registered or sequence_no>head or revision>rev or source_key is distinct from a->>'sourceKey'))
 then raise insufficient_privilege;end if;
 if op<>'list' then
   select d.operation into previous from wm_endpoint.admin_correction_event d where d.event_id=e
     and d.check_item=item order by d.sequence_no desc limit 1;
   if not registered or seq<>head or (op='resolve') is distinct from coalesce(previous='raise',false)
   or exists(select from wm_endpoint.admin_order_event where event_id=e and operation='approve')
   or (select c.operation from wm_endpoint.admin_order_event c where c.event_id=e and c.item=wm_admin_corrections.item
       order by c.revision desc limit 1)='check'
   then raise insufficient_privilege;end if;
   head:=head+1;
   insert into wm_endpoint.admin_correction_event(event_id,sequence_no,revision,actor,scope_id,
     source_key,session_digest,check_item,operation,note)
   values(e,head,rev,x,(a->>'scopeId')::uuid,a->>'sourceKey',
     encode(sha256(convert_to(jsonb_build_array(n,x,y)::text,'UTF8')),'hex'),item,op,note);
 end if;
 select count(*) into opened from (
    select distinct on (check_item) operation from wm_endpoint.admin_correction_event
    where event_id=e order by check_item,sequence_no desc
 ) latest where operation='raise';
 select coalesce(jsonb_agg(jsonb_build_object('sequence',d.sequence_no,'item',d.check_item,
   'operation',d.operation,'note',d.note,'at',d.happened_at) order by d.sequence_no),'[]')
   into history from wm_endpoint.admin_correction_event d where d.event_id=e;
 b:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 if a is distinct from b then raise insufficient_privilege;end if;
 return jsonb_build_object('event',e,'revision',rev,'sequence',head,'verified',registered,
   'openCount',case when registered then opened end,'history',history);
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_admin_corrections(text,uuid,uuid,uuid,uuid,integer,integer,text,text,text,boolean)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_admin_corrections(text,uuid,uuid,uuid,uuid,integer,integer,text,text,text,boolean)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='5808bda0917d0925b45487b68d4f66d72558f817b610fb9548b0f047769d3ee2')
 or exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app')
    and (has_table_privilege(oid,'wm_endpoint.admin_correction_origin','select,insert,update,delete,truncate')
      or has_table_privilege(oid,'wm_endpoint.admin_correction_event','select,insert,update,delete,truncate')))
 then raise exception 'Unexpected correction RPC or permissions';end if;
end$verify$;
commit;
