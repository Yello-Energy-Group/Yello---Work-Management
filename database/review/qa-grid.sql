-- Private Standard Ausgrid simulation only. No designation, grant, delivery,
-- operational status, Accounts dependency, meter, STC or release action.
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
 then raise exception 'Unexpected test or Admin baseline';end if;
end$guard$;

create table wm_endpoint.qa_grid_scope(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null unique references wm_endpoint.admin_final_scope(event_id),
 approval uuid not null unique references wm_endpoint.admin_order_event(action_id),
 actor uuid not null references wm_endpoint.member(actor),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(id,event_id,approval,actor)
);
create table wm_endpoint.qa_grid_revocation(
 scope_id uuid primary key references wm_endpoint.qa_grid_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
-- An operator must verify the two synthetic documents before inserting them.
-- Byte signatures and filenames alone do not establish their provenance.
create table wm_endpoint.qa_grid_file(
 scope_id uuid not null references wm_endpoint.qa_grid_scope,
 kind text not null check(kind in ('application','approval')),
 filename text not null check(filename ~ '^QA[-_ A-Za-z0-9]{1,90}[.]pdf$'),
 pdf bytea not null check(octet_length(pdf) between 100 and 1048576 and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
 digest text not null check(digest=encode(sha256(pdf),'hex')),
 primary key(scope_id,kind),unique(scope_id,filename),unique(scope_id,digest)
);
create table wm_endpoint.qa_grid_event(
 id uuid primary key,
 scope_id uuid not null,event_id uuid not null,approval uuid not null,actor uuid not null,
 foreign key(scope_id,event_id,approval,actor) references wm_endpoint.qa_grid_scope(id,event_id,approval,actor),
 sequence_no integer not null check(sequence_no between 1 and 4),unique(scope_id,sequence_no),
 operation text not null check(operation=(array['email','sms','application','approval'])[sequence_no]),
 source text not null check(source ~ '^[a-f0-9]{64}$'),
 happened_at timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$')
);
alter table wm_endpoint.qa_grid_scope enable row level security;
alter table wm_endpoint.qa_grid_revocation enable row level security;
alter table wm_endpoint.qa_grid_file enable row level security;
alter table wm_endpoint.qa_grid_event enable row level security;
revoke all on wm_endpoint.qa_grid_scope,wm_endpoint.qa_grid_revocation,wm_endpoint.qa_grid_file,wm_endpoint.qa_grid_event
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger qa_grid_scope_frozen before update or delete on wm_endpoint.qa_grid_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger qa_grid_revocation_frozen before update or delete on wm_endpoint.qa_grid_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger qa_grid_file_frozen before update or delete on wm_endpoint.qa_grid_file
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger qa_grid_event_frozen before update or delete on wm_endpoint.qa_grid_event
 for each row execute function wm_endpoint.preserve_bridge_source();

do $install$begin execute replace($src$
create function wm_access.wm_qa_grid(n text,x uuid,y uuid,z uuid,e uuid,rev integer,
 op text,expected text,request_id uuid) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,pg_temp as $fn$
declare a jsonb;f jsonb;s jsonb;files jsonb;result jsonb;stamp text;cutoff timestamptz;
 q wm_endpoint.qa_grid_scope;ev wm_endpoint.qa_grid_event;
 history jsonb:='[]';stage integer:=0;replay boolean:=false;
 steps constant text[]:=array['email','sms','application','approval'];
begin
 if session_user<>'wm_preview_app' or rev is null or op is null
   or (op not in ('read','file-application','file-approval') and not op=any(steps))
   or (op='read' and expected is not null)
   or (op<>'read' and (expected is null or expected !~ '^[a-f0-9]{64}$'))
   or (op=any(steps)) is distinct from (request_id is not null)
 then raise insufficient_privilege;end if;
 -- Both RPCs authenticate the original session, actor and assignment, and
 -- lock the order. The final decision excludes amended and operational jobs.
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 f:=wm_access.wm_admin_final(n,x,y,z,e,rev,null,false);
 select d.* into q from wm_endpoint.qa_grid_scope d
 join wm_endpoint.admin_final_scope g on g.event_id=d.event_id and g.actor=d.actor
 join wm_endpoint.admin_order_event h on h.action_id=d.approval and h.event_id=d.event_id
    and h.actor=d.actor and h.scope_id=g.scope_id and h.evidence_digest=g.evidence_digest
 where d.event_id=e and d.actor=x and g.scope_id=(a->>'scopeId')::uuid
   and h.operation='approve' and h.revision=rev and f->'approved'='true'::jsonb
   and d.starts_at<=clock_timestamp() and g.starts_at<=clock_timestamp()
   and least(g.ends_at,d.ends_at)>clock_timestamp()
   and not exists(select from wm_endpoint.admin_final_revocation where scope_id=g.scope_id)
   and not exists(select from wm_endpoint.qa_grid_revocation where scope_id=d.id)
 for update of d;
 if not found then
   if op='read' then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 select least(q.ends_at,g.ends_at) into strict cutoff from wm_endpoint.admin_final_scope g where g.event_id=e;
 s:=a#>'{order,snapshot}';
 if (lower(btrim(s->>'gridProvider'))='ausgrid' and jsonb_typeof(s->'nmi')='string'
   and s->>'nmi' ~ '^[0-9]{10}$' and length(btrim(a#>>'{order,sale_id}'))>0) is not true
 then raise insufficient_privilege;end if;
 select jsonb_agg(jsonb_build_object('kind',p.kind,'filename',p.filename,'digest',p.digest) order by p.kind)
   into files from wm_endpoint.qa_grid_file p where p.scope_id=q.id and p.digest=encode(sha256(p.pdf),'hex');
 if jsonb_array_length(files) is distinct from 2 then raise insufficient_privilege;end if;
 stamp:=encode(sha256(convert_to(jsonb_build_array('qa-grid-standard-v1',z,e,rev,x,q.id,q.approval,
    a->'scopeId',a->'sourceKey',s->>'gridProvider',s->>'nmi',files,stage)::text,'UTF8')),'hex');
 -- Recompute the chain using immutable IDs, independent of timestamp formatting.
 for ev in select * from wm_endpoint.qa_grid_event where scope_id=q.id order by sequence_no loop
   if ev.sequence_no<>stage+1 or ev.source<>stamp then raise insufficient_privilege;end if;
   if ev.id=request_id then
     if ev.operation<>op or ev.source is distinct from expected then raise insufficient_privilege;end if;
     replay:=true;
   end if;
   history:=history||jsonb_build_object('id',ev.id,'operation',ev.operation,'at',ev.happened_at);
   stage:=stage+1;
   stamp:=encode(sha256(convert_to(jsonb_build_array(stamp,stage,ev.id,ev.operation)::text,'UTF8')),'hex');
 end loop;
 if op=any(steps) and not replay then
   if op is distinct from steps[stage+1] or expected is distinct from stamp
     or exists(select from wm_endpoint.qa_grid_event where id=request_id)
   then raise insufficient_privilege;end if;
   stage:=stage+1;
   insert into wm_endpoint.qa_grid_event(id,scope_id,event_id,approval,actor,sequence_no,operation,source,session_digest)
   values(request_id,q.id,e,q.approval,x,stage,op,stamp,
    encode(sha256(convert_to(jsonb_build_array(n,x,y)::text,'UTF8')),'hex')) returning * into ev;
   history:=history||jsonb_build_object('id',ev.id,'operation',ev.operation,'at',ev.happened_at);
   stamp:=encode(sha256(convert_to(jsonb_build_array(stamp,stage,ev.id,ev.operation)::text,'UTF8')),'hex');
 end if;
 if op in ('file-application','file-approval') then
   if expected is distinct from stamp then raise insufficient_privilege;end if;
   select jsonb_build_object('source',stamp,'kind',p.kind,'filename',p.filename,'digest',p.digest,
     'content',replace(encode(p.pdf,'base64'),chr(10),'')) into strict result
   from wm_endpoint.qa_grid_file p where p.scope_id=q.id and 'file-'||p.kind=op;
 else
   result:=jsonb_build_object('source',stamp,'stage',stage,'history',history,'files',files,
     'number',case when stage=4 then 'QA-'||(a#>>'{order,sale_id}') end);
 end if;
 if f is distinct from wm_access.wm_admin_final(n,x,y,z,e,rev,null,false)
   or a is distinct from wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false)
   or clock_timestamp()>=cutoff
   or exists(select from wm_endpoint.admin_final_revocation where scope_id=(a->>'scopeId')::uuid)
   or exists(select from wm_endpoint.qa_grid_revocation where scope_id=q.id)
 then raise insufficient_privilege;end if;
 return result;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_qa_grid(text,uuid,uuid,uuid,uuid,integer,text,text,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_qa_grid(text,uuid,uuid,uuid,uuid,integer,text,text,uuid)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='e1e43bdbcc617ce43e1c23c645ae899c0033d3bf5ed99cebc7577745e20ea777')
 or exists(select from pg_roles r cross join unnest(array['wm_endpoint.qa_grid_scope','wm_endpoint.qa_grid_revocation',
       'wm_endpoint.qa_grid_file','wm_endpoint.qa_grid_event']) t(name) where r.rolname in('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(r.oid,t.name,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected isolated Grid service or privileges';end if;
end$verify$;
commit;
