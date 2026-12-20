-- Protected test database, after staff-grid.sql. No designation or execution
-- grant. Revoke a scope to stop access, retaining all evidence and decisions.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_proc p where p.oid='wm_access.wm_staff_grid(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='691ef1511081b63149025575a7749daa050472371bd775d767994f5b373a3555')
 or not exists(select from pg_trigger where tgrelid='wm_endpoint.bridge_evidence'::regclass
   and tgname='bridge_withdraw' and tgenabled='O' and tgfoid='wm_endpoint.withdraw_bridge()'::regprocedure)
 then raise exception 'Unexpected staff Grid or crossover baseline';end if;
end$guard$;

create table wm_endpoint.staff_stc_scope(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references wm_endpoint.signed_order(event_id),
 approval uuid not null references wm_endpoint.admin_order_event(action_id),
 actor uuid not null references wm_endpoint.member(actor),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(id,event_id,approval,actor)
);
create table wm_endpoint.staff_stc_revocation(
 scope_id uuid primary key references wm_endpoint.staff_stc_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
-- Each row is the complete resulting state. Reassignment cannot reset history.
create table wm_endpoint.staff_stc_event(
 id uuid primary key,
 scope_id uuid not null,event_id uuid not null,approval uuid not null,actor uuid not null,
 foreign key(scope_id,event_id,approval,actor) references wm_endpoint.staff_stc_scope(id,event_id,approval,actor),
 grid_head uuid not null,foreign key(event_id,grid_head) references wm_endpoint.staff_grid_event(event_id,id),
 sequence_no integer not null check(sequence_no>0),unique(event_id,sequence_no),unique(event_id,id),
 operation text not null check(operation in ('electrician','createSTC','lockElectrician')),
 electrician text not null check(electrician in ('Matthew','Shane','Scott','Other')),
 other_name text not null check(length(other_name)<=100 and (electrician='Other')=(other_name<>'')),
 reference text check(length(reference) between 1 and 150),proof_id uuid,correction_id uuid,
 evidence jsonb check(jsonb_typeof(evidence)='object'),reviewed_page integer check(reviewed_page between 1 and 500),
 check((reference is null)=(proof_id is null)),
 check((evidence is null)=(proof_id is null) and (operation='lockElectrician')=(reviewed_page is not null)),
 check((operation='lockElectrician' and proof_id is not null)
    or (operation='createSTC' and proof_id is not null and proof_id=id)
    or (operation='electrician' and proof_id is null and (correction_id is null or correction_id=id))),
 source text not null check(source ~ '^[a-f0-9]{64}$'),
 payload_digest text not null check(payload_digest ~ '^[a-f0-9]{64}$'),
 happened_at timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$')
);
-- Each evidence upload belongs to exactly one immutable action.
create table wm_endpoint.staff_stc_file(
 event_id uuid not null,id uuid primary key,unique(event_id,id),
 foreign key(event_id,id) references wm_endpoint.staff_stc_event(event_id,id),
 filename text not null check(filename ~* '^[A-Za-z0-9][A-Za-z0-9_(). -]{0,119}[.](pdf|png|jpe?g)$'
   and position('..' in filename)=0),
 body bytea not null check(octet_length(body) between 100 and 3145728),
 digest text not null check(digest=encode(sha256(body),'hex')),unique(event_id,digest)
);
alter table wm_endpoint.staff_stc_event
 add foreign key(event_id,proof_id) references wm_endpoint.staff_stc_file(event_id,id) deferrable initially deferred,
 add foreign key(event_id,correction_id) references wm_endpoint.staff_stc_file(event_id,id) deferrable initially deferred;
alter table wm_endpoint.staff_stc_scope enable row level security;
alter table wm_endpoint.staff_stc_revocation enable row level security;
alter table wm_endpoint.staff_stc_event enable row level security;
alter table wm_endpoint.staff_stc_file enable row level security;
revoke all on wm_endpoint.staff_stc_scope,wm_endpoint.staff_stc_revocation,wm_endpoint.staff_stc_event,wm_endpoint.staff_stc_file
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger staff_stc_scope_frozen before update or delete on wm_endpoint.staff_stc_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_stc_revocation_frozen before update or delete on wm_endpoint.staff_stc_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_stc_event_frozen before update or delete on wm_endpoint.staff_stc_event
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_stc_file_frozen before update or delete on wm_endpoint.staff_stc_file
 for each row execute function wm_endpoint.preserve_bridge_source();

-- A source edit and invalidation commit together. The existing withdrawal
-- trigger cancels pending confirmations and keeps historical releases intact.
create function wm_endpoint.invalidate_staff_stc() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $withdraw$
begin
 update wm_endpoint.bridge_evidence b set withdrawn_at=clock_timestamp()
 from wm_endpoint.signed_order w
 where w.event_id=new.event_id and (w.root_id,w.source_version,w.order_version)=
   (b.root_id,b.source_version,b.order_version) and b.withdrawn_at is null;
 return null;
end$withdraw$;
revoke all on function wm_endpoint.invalidate_staff_stc() from public,anon,authenticated,service_role,wm_preview_app;
create trigger invalidate_staff_stc after insert on wm_endpoint.staff_stc_event
 for each row execute function wm_endpoint.invalidate_staff_stc();

-- An older electrician lock cannot be used to prepare another release.
-- This supplements the existing independent Systems and final-call checks.
create function wm_endpoint.require_current_staff_stc() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $guard$
declare e uuid;
begin
 perform from wm_endpoint.root where id=new.root_id for update;
 select w.event_id into strict e from wm_endpoint.signed_order w
 where (w.root_id,w.source_version,w.order_version)=(new.root_id,new.source_version,new.order_version);
 if not exists(select from wm_endpoint.staff_final_scope f where f.event_id=e) then return new;end if;
 if not exists(
   select from wm_endpoint.staff_stc_event h
   join wm_endpoint.staff_stc_file d on d.event_id=h.event_id and d.id=h.proof_id
   join wm_endpoint.staff_stc_event p on p.event_id=h.event_id and p.id=d.id and p.operation='createSTC'
     and p.sequence_no=h.sequence_no-1 and p.approval=h.approval and p.grid_head=h.grid_head
     and p.electrician=h.electrician and p.other_name=h.other_name and p.reference=h.reference
     and p.correction_id is not distinct from h.correction_id and p.evidence=h.evidence
   join wm_endpoint.bridge_source a on a.event_id=h.event_id and a.kind='admin' and a.id=new.admin_approval
     and a.proof->>'actionId'=h.approval::text
   join wm_endpoint.bridge_source s on s.event_id=h.event_id and s.kind='electrician' and s.id=new.stc_lock
     and s.actor=h.actor and s.happened_at=h.happened_at and s.proof#>>'{proof,id}'=d.id::text
     and s.proof#>>'{proof,sha256}'=d.digest
   join wm_endpoint.bridge_source v on v.event_id=h.event_id and v.kind='stc'
     and v.id::text=new.verification_ids->>'stc' and v.happened_at>=h.happened_at
   join wm_endpoint.bridge_source c on c.event_id=h.event_id and c.kind='call'
     and c.id=new.final_call and c.happened_at>=v.happened_at
   where h.event_id=e and h.operation='lockElectrician'
     and d.digest=encode(sha256(d.body),'hex')
     and p.payload_digest=encode(sha256(convert_to(jsonb_build_object('reference',p.reference,'evidence',p.evidence,
       'file',jsonb_build_object('filename',d.filename,'content',replace(encode(d.body,'base64'),chr(10),'')))::text,'UTF8')),'hex')
     and h.payload_digest=encode(sha256(convert_to(jsonb_build_object('page',h.reviewed_page,
       'proofId',d.id,'digest',d.digest)::text,'UTF8')),'hex')
     and not exists(select from wm_endpoint.staff_stc_event later where later.event_id=e and later.sequence_no>h.sequence_no)
 ) then raise insufficient_privilege;end if;
 return new;
end$guard$;
revoke all on function wm_endpoint.require_current_staff_stc() from public,anon,authenticated,service_role,wm_preview_app;
create trigger require_current_staff_stc before insert on wm_endpoint.bridge_evidence
 for each row execute function wm_endpoint.require_current_staff_stc();

do $install$begin execute replace($src$
create function wm_access.wm_staff_stc(n text,x uuid,y uuid,z uuid,e uuid,rev integer,
 op text,expected text,request_id uuid,payload jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,pg_temp as $fn$
declare
 q wm_endpoint.staff_stc_scope;head wm_endpoint.staff_stc_event;prev wm_endpoint.staff_stc_event;
 grid jsonb;grid_id uuid;auth_hash text;binding jsonb;stamp text;input_hash text;seq integer;
 needs_file boolean:=false;doc jsonb;bytes bytea;label text;proof jsonb;correction jsonb;result jsonb;
 file_sha text;details jsonb;value_text text;
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if session_user<>'wm_preview_app' or op is null or rev is null or rev<0
   or op not in ('read','file','electrician','createSTC','lockElectrician')
   or (op in ('read','file')) is distinct from (request_id is null)
   or (op='read' and (expected is not null or payload is not null))
   or (op<>'read' and (expected is null or expected !~ '^[a-f0-9]{64}$' or jsonb_typeof(payload) is distinct from 'object'))
 then raise insufficient_privilege;end if;
 if not exists(select from wm_endpoint.staff_stc_scope d
   where d.event_id=e and d.actor=x and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.staff_stc_revocation r where r.scope_id=d.id))
 then
   if op='read' then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 -- This call locks the order, verifies the original session and exact staff
 -- approval, checks correction history and validates the complete Grid chain.
 grid:=wm_access.wm_staff_grid(n,x,y,z,e,rev,'read',null,null,null);
 if (grid->'stage'='6'::jsonb and grid->>'source' ~ '^[a-f0-9]{64}$'
   and jsonb_array_length(grid->'history')=6 and grid->'history' @>
     '[{"operation":"noticeEmail"},{"operation":"noticeSms"}]'::jsonb) is not true
 then raise insufficient_privilege;end if;
 grid_id:=(grid#>>'{history,5,id}')::uuid;
 select d.* into strict q from wm_endpoint.staff_stc_scope d
 where d.event_id=e and d.actor=x and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.staff_stc_revocation r where r.scope_id=d.id)
 for update;
 if not exists(select from wm_endpoint.staff_grid_event h
   join wm_endpoint.admin_order_event a on a.event_id=h.event_id and a.action_id=h.approval
   where h.id=grid_id and h.event_id=e and h.sequence_no=6 and h.approval=q.approval
     and a.operation='approve' and a.revision=rev)
 then raise insufficient_privilege;end if;
 auth_hash:=encode(sha256(convert_to(jsonb_build_array(n,x,y)::text,'UTF8')),'hex');
 binding:=jsonb_build_array('staff-stc-v1',auth_hash,z,e,rev,q.approval,q.id,grid->'source',grid_id);
 select h.* into head from wm_endpoint.staff_stc_event h where h.event_id=e order by h.sequence_no desc limit 1;
 seq:=coalesce(head.sequence_no,0);
 if seq>0 and (head.approval<>q.approval or head.grid_head<>grid_id) then raise insufficient_privilege;end if;
 stamp:=encode(sha256(convert_to(jsonb_build_array(binding,seq,head.id,head.payload_digest)::text,'UTF8')),'hex');
 if request_id is not null then
   if octet_length(payload::text)>4200000 then raise insufficient_privilege;end if;
   input_hash:=encode(sha256(convert_to(payload::text,'UTF8')),'hex');
   select h.* into prev from wm_endpoint.staff_stc_event h where h.id=request_id;
   if found then
     if prev.event_id<>e or prev.scope_id<>q.id or prev.approval<>q.approval or prev.actor<>x
       or prev.grid_head<>grid_id or prev.session_digest<>auth_hash or prev.operation<>op
       or prev.source<>expected or prev.payload_digest<>input_hash
     then raise insufficient_privilege;end if;
   else
     if stamp is distinct from expected then raise insufficient_privilege;end if;
     if op='electrician' then
       needs_file:=head.reference is not null or head.correction_id is not null;
       if payload-array['electrician','other','file']<>'{}'::jsonb or (payload?'file')<>needs_file
         or coalesce(payload->>'electrician','') not in ('Matthew','Shane','Scott','Other')
         or jsonb_typeof(payload->'other') is distinct from 'string'
         or (payload->>'electrician'='Other') is distinct from (payload->>'other'<>'')
         or length(payload->>'other')>100 or payload->>'other' ~ '[[:cntrl:]]|^[[:space:]]|[[:space:]]$'
         or (head.electrician,head.other_name) is not distinct from (payload->>'electrician',payload->>'other')
       then raise insufficient_privilege;end if;
       head.electrician:=payload->>'electrician';
       head.other_name:=payload->>'other';
       head.reference:=null;head.proof_id:=null;head.evidence:=null;head.reviewed_page:=null;
       if needs_file then head.correction_id:=request_id;end if;
     elsif op='createSTC' then
       -- These values describe the external record, never the CRM actor or upload time.
       details:=payload->'evidence';
       if head.electrician is null or payload-array['reference','file','evidence']<>'{}'::jsonb
         or jsonb_typeof(payload->'reference') is distinct from 'string'
         or length(payload->>'reference') not between 1 and 150
         or jsonb_typeof(details) is distinct from 'object'
         or details-array['kind','platform','creator','owner','completedAt']<>'{}'::jsonb
         or coalesce(details->>'kind','') not in ('export','screenshot')
         or details->>'platform' is distinct from 'Bridgeselect'
         or jsonb_typeof(details->'creator') is distinct from 'string' or length(details->>'creator') not between 1 and 100
         or jsonb_typeof(details->'owner') is distinct from 'string' or length(details->>'owner') not between 1 and 100
         or jsonb_typeof(details->'completedAt') is distinct from 'string'
         or details->>'completedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:00[.]000Z$'
       then raise insufficient_privilege;end if;
       -- The form records Sydney wall time to the minute. A repeated local
       -- minute cannot identify either occurrence without an explicit offset.
       if (details->>'completedAt')::timestamptz>clock_timestamp() or exists(
         select from (values (interval '-1 hour'),(interval '1 hour')) offsets(delta)
         where ((details->>'completedAt')::timestamptz+delta) at time zone 'Australia/Sydney'
           = (details->>'completedAt')::timestamptz at time zone 'Australia/Sydney'
       ) then raise insufficient_privilege;end if;
       foreach value_text in array array[payload->>'reference',details->>'creator',details->>'owner'] loop
         if value_text<>btrim(value_text,whitespace) or value_text ~ U&'[\0001-\001F\007F-\009F]'
            or lower(value_text) in ('not given','not supplied','not selected','not used','awaiting',
              'unknown','n/a','not applicable','unavailable','-','—')
         then raise insufficient_privilege;end if;
       end loop;
       needs_file:=true;
       head.reference:=payload->>'reference';head.proof_id:=request_id;head.evidence:=details;head.reviewed_page:=null;
     else
       -- Bind the server's rendered-page proof to this exact current upload.
       if head.operation is distinct from 'createSTC' or head.id is distinct from head.proof_id
         or head.evidence is null or head.reference is null
         or jsonb_typeof(payload->'page') is distinct from 'number'
         or payload->>'page' !~ '^([1-9][0-9]?|[1-4][0-9]{2}|500)$'
         or not exists(select from wm_endpoint.staff_stc_file f where f.event_id=e and f.id=head.proof_id
           and f.digest=encode(sha256(f.body),'hex') and payload=jsonb_build_object(
             'page',(payload->>'page')::integer,'proofId',f.id,'digest',f.digest))
       then raise insufficient_privilege;end if;
       head.reviewed_page:=(payload->>'page')::integer;
     end if;
     if needs_file then
       doc:=payload->'file';
       if jsonb_typeof(doc) is distinct from 'object' or doc-array['filename','content']<>'{}'::jsonb
         or jsonb_typeof(doc->'filename') is distinct from 'string'
         or jsonb_typeof(doc->'content') is distinct from 'string'
       then raise insufficient_privilege;end if;
       label:=doc->>'filename';bytes:=decode(doc->>'content','base64');file_sha:=encode(sha256(bytes),'hex');
       -- The server validates the first page and returns rendered pages only.
       if octet_length(bytes) not between 100 and 3145728 or replace(encode(bytes,'base64'),chr(10),'')<>doc->>'content'
         or label !~* '^[A-Za-z0-9][A-Za-z0-9_(). -]{0,119}[.](pdf|png|jpe?g)$' or position('..' in label)>0
         or not (
          (label ~* '[.]pdf$' and substring(bytes from 1 for 5)=convert_to('%PDF-','UTF8')
            and encode(substring(bytes from greatest(1,octet_length(bytes)-63)),'hex') ~ '2525454f46(0d|0a|20|09)*$')
          or (label ~* '[.]jpe?g$' and substring(bytes from 1 for 3)=decode('ffd8ff','hex')
            and substring(bytes from octet_length(bytes)-1)=decode('ffd9','hex'))
          or (label ~* '[.]png$' and substring(bytes from 1 for 8)=decode('89504e470d0a1a0a','hex')
            and substring(bytes from octet_length(bytes)-11)=decode('0000000049454e44ae426082','hex')))
         or exists(select from wm_endpoint.root r join sales_intake.signed_submission s on s.sale_id=r.sale_id
           where r.id=z and (s.contract_sha256=file_sha or exists(select from sales_intake.support_review f
             where f.submission=s.id and f.digest=file_sha)))
         or exists(select from wm_endpoint.signed_order w join wm_endpoint.staff_grid_file f using(event_id)
           where w.root_id=z and f.digest=file_sha)
         or exists(select from wm_endpoint.signed_order w join wm_endpoint.staff_stc_file f using(event_id)
           where w.root_id=z and f.digest=file_sha)
       then raise insufficient_privilege;end if;
     end if;
     seq:=seq+1;
     insert into wm_endpoint.staff_stc_event(id,scope_id,event_id,approval,actor,grid_head,sequence_no,operation,
       electrician,other_name,reference,proof_id,correction_id,evidence,reviewed_page,source,payload_digest,session_digest)
     values(request_id,q.id,e,q.approval,x,grid_id,seq,op,head.electrician,head.other_name,head.reference,
       head.proof_id,head.correction_id,head.evidence,head.reviewed_page,stamp,input_hash,auth_hash) returning * into head;
     if needs_file then
       insert into wm_endpoint.staff_stc_file(event_id,id,filename,body,digest)
       values(e,head.id,label,bytes,file_sha);
     end if;
     stamp:=encode(sha256(convert_to(jsonb_build_array(binding,seq,head.id,head.payload_digest)::text,'UTF8')),'hex');
   end if;
 end if;
 if op='file' then
   if stamp is distinct from expected or payload-'id'<>'{}'::jsonb
      or (payload->>'id' in (head.proof_id::text,head.correction_id::text)) is not true
   then raise insufficient_privilege;end if;
   select jsonb_build_object('source',stamp,'id',p.id,'filename',p.filename,'digest',p.digest,
      'content',replace(encode(p.body,'base64'),chr(10),'')) into strict result
   from wm_endpoint.staff_stc_file p where p.event_id=e and p.id=(payload->>'id')::uuid and encode(sha256(p.body),'hex')=p.digest;
 else
   if head.proof_id is not null then
     select jsonb_build_object('id',p.id,'filename',p.filename,'digest',p.digest) into strict proof
       from wm_endpoint.staff_stc_file p where p.event_id=e and p.id=head.proof_id;
   end if;
   if head.correction_id is not null then
     select jsonb_build_object('id',p.id,'filename',p.filename,'digest',p.digest) into strict correction
       from wm_endpoint.staff_stc_file p where p.event_id=e and p.id=head.correction_id;
   end if;
   result:=jsonb_build_object('source',stamp,'sequence',seq,'lastId',head.id,'electrician',head.electrician,
     'other',head.other_name,'reference',head.reference,'proof',proof,'correction',correction,
     'evidence',head.evidence,'reviewedPage',head.reviewed_page,
     'lockedAt',case when head.operation='lockElectrician' then head.happened_at end);
 end if;
 if grid is distinct from wm_access.wm_staff_grid(n,x,y,z,e,rev,'read',null,null,null)
   or exists(select from wm_endpoint.staff_stc_revocation where scope_id=q.id)
   or clock_timestamp()>=q.ends_at
 then raise insufficient_privilege;end if;
 return result;
exception when no_data_found or too_many_rows or data_exception or integrity_constraint_violation then
 raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_staff_stc(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_staff_stc(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='0ca789937529243b446364c506e8f5f568c2fe1a1d4e36bc7976f63ff676072a')
 or exists(select from pg_roles r cross join unnest(array['wm_endpoint.staff_stc_scope','wm_endpoint.staff_stc_revocation',
       'wm_endpoint.staff_stc_file','wm_endpoint.staff_stc_event']) t(name) where r.rolname in('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(r.oid,t.name,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected staff STC service or privileges';end if;
end$verify$;
commit;
