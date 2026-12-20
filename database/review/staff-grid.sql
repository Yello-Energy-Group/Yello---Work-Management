-- Private staff Grid ledger for the protected test database, after staff-final.sql.
-- No assignments or grants. Channel events attest to sends already made externally.
-- Revoke the designation to stop access. Preserve events and files on rollback.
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
 or (select count(*) from pg_class where oid in ('wm_endpoint.staff_final_scope'::regclass,
   'wm_endpoint.staff_final_revocation'::regclass,'wm_endpoint.admin_final_scope'::regclass) and relrowsecurity)<>3
 then raise exception 'Unexpected staff Grid baseline';end if;
end$guard$;

create table wm_endpoint.staff_grid_scope(
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references wm_endpoint.signed_order(event_id),
 approval uuid not null references wm_endpoint.admin_order_event(action_id),
 actor uuid not null references wm_endpoint.member(actor),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(id,event_id,approval,actor)
);
create table wm_endpoint.staff_grid_revocation(
 scope_id uuid primary key references wm_endpoint.staff_grid_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
-- Sequence and operation uniqueness belong to the order, even after reassignment.
create table wm_endpoint.staff_grid_event(
 id uuid primary key,
 scope_id uuid not null,event_id uuid not null,approval uuid not null,actor uuid not null,
 foreign key(scope_id,event_id,approval,actor) references wm_endpoint.staff_grid_scope(id,event_id,approval,actor),
 sequence_no integer not null check(sequence_no between 1 and 6),unique(event_id,sequence_no),
 operation text not null,unique(event_id,operation),unique(event_id,id),
 check((sequence_no in (1,2) and operation in ('welcomeEmail','welcomeSms'))
   or (sequence_no=3 and operation='application') or (sequence_no=4 and operation='approval')
   or (sequence_no in (5,6) and operation in ('noticeEmail','noticeSms'))),
 work_type text check(work_type in ('Standard','Complex')),australia boolean,approval_number text,approval_date date,
 check((operation='application')=(work_type is not null) and (operation='application')=(australia is not null)
    and (operation='approval')=(approval_number is not null)),
 source text not null check(source ~ '^[a-f0-9]{64}$'),
 payload_digest text not null check(payload_digest ~ '^[a-f0-9]{64}$'),
 happened_at timestamptz not null default date_trunc('milliseconds',clock_timestamp()),
 check((operation='approval')=(approval_date is not null)
   and (approval_date is null or (isfinite(approval_date) and approval_date between date '0001-01-01'
     and (happened_at at time zone 'Australia/Sydney')::date))),
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$')
);
create table wm_endpoint.staff_grid_file(
 event_id uuid not null,request_id uuid not null,
 foreign key(event_id,request_id) references wm_endpoint.staff_grid_event(event_id,id),
 kind text not null check(kind in ('application','approval','vrc','legend','sld')),
 filename text not null check(filename ~* '^[A-Za-z0-9][A-Za-z0-9_(). -]{0,119}[.](pdf|png|jpe?g)$'
   and position('..' in filename)=0),
 body bytea not null check(octet_length(body) between 100 and 3145728),
 digest text not null check(digest=encode(sha256(body),'hex')),
 primary key(event_id,kind),unique(event_id,digest)
);
alter table wm_endpoint.staff_grid_scope enable row level security;
alter table wm_endpoint.staff_grid_revocation enable row level security;
alter table wm_endpoint.staff_grid_event enable row level security;
alter table wm_endpoint.staff_grid_file enable row level security;
revoke all on wm_endpoint.staff_grid_scope,wm_endpoint.staff_grid_revocation,wm_endpoint.staff_grid_event,wm_endpoint.staff_grid_file
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger staff_grid_scope_frozen before update or delete on wm_endpoint.staff_grid_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_grid_revocation_frozen before update or delete on wm_endpoint.staff_grid_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_grid_event_frozen before update or delete on wm_endpoint.staff_grid_event
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger staff_grid_file_frozen before update or delete on wm_endpoint.staff_grid_file
 for each row execute function wm_endpoint.preserve_bridge_source();

do $install$begin execute replace($src$
create function wm_access.wm_staff_grid(n text,x uuid,y uuid,z uuid,e uuid,rev integer,
 op text,expected text,request_id uuid,payload jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,pg_temp as $fn$
declare
 a jsonb;c jsonb;s jsonb;q wm_endpoint.staff_grid_scope;ev wm_endpoint.staff_grid_event;
 final_scope uuid;proof text;stamp text;chain text;input_hash text;stage integer:=0;replay boolean:=false;
 result jsonb;history jsonb:='[]';files jsonb;type_value text;number_value text;letter_date date;
 file_item jsonb;wanted text[];label text;bytes bytea;total integer:=0;
begin
 if session_user<>'wm_preview_app' or op is null or rev is null or rev<0
   or op not in ('read','file','welcomeEmail','welcomeSms','application','approval','noticeEmail','noticeSms')
   or (op in ('read','file')) is distinct from (request_id is null)
   or (op='read' and (expected is not null or payload is not null))
   or (op<>'read' and (expected is null or expected !~ '^[a-f0-9]{64}$' or jsonb_typeof(payload) is distinct from 'object'))
 then raise insufficient_privilege;end if;
 -- No assignment is an empty projection, including for test cases.
 if not exists(select from wm_endpoint.staff_grid_scope d
   where d.event_id=e and d.actor=x and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
     and not exists(select from wm_endpoint.staff_grid_revocation r where r.scope_id=d.id))
 then
   if op='read' then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 -- Authenticate and lock the original session, root, Admin assignment and current signed source.
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 c:=wm_access.wm_admin_corrections(n,x,y,z,e,rev,null,'list',null,null,false);
 select d.* into strict q from wm_endpoint.staff_grid_scope d
 where d.event_id=e and d.actor=x and d.starts_at<=clock_timestamp() and d.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.staff_grid_revocation r where r.scope_id=d.id)
 for update;
 -- A saved approval must have been made under the separate staff authority.
 select g.scope_id,h.evidence_digest into strict final_scope,proof
 from wm_endpoint.admin_order_event h
 join wm_endpoint.staff_final_scope g on g.scope_id=h.scope_id and g.event_id=h.event_id
   and g.actor=h.actor and g.evidence_digest=h.evidence_digest
 where h.action_id=q.approval and h.operation='approve' and h.revision=rev and h.event_id=e
   and h.happened_at>=date_trunc('milliseconds',g.starts_at) and h.happened_at<g.ends_at
   and not exists(select from wm_endpoint.staff_final_revocation r where r.scope_id=g.scope_id)
 for update of g;
 s:=a#>'{order,snapshot}';
 if (a#>>'{order,order_version}'='1'
   and s->>'kind'='Approved Submission' and s->'outstanding'='[]'::jsonb
   and jsonb_typeof(s->'nmi')='string' and s->>'nmi' ~ '^[0-9]{10}$'
   and s->>'gridProvider' in ('Ausgrid','Endeavour','Endeavour Energy','Essential','Essential Energy')
   and c->'verified'='true'::jsonb and c->'openCount'='0'::jsonb and (a->>'revision')::integer=rev
   and exists(select from wm_endpoint.first_direct_intake i join sales_intake.sale l
      on l.root_id=i.root_id and l.sale_id=i.sale_id and l.client_id=i.client_id
     where i.event_id=e and i.root_id=z and i.approval_path='direct'
       and i.source_version::text=a#>>'{order,source_version}' and i.source_id::text=a#>>'{order,source_id}'
       and l.sale_id ~ '[^[:space:]]' and l.lead_id ~ '[^[:space:]]'
       and not exists(select from unnest(array[l.sale_id::text,l.client_id::text,l.lead_id::text]) ident
         where btrim(ident) ~* '^(QA-|HIST-TEST-|(PL|YEG)-9000[0-9]{3}$)')
       and not exists(select from sales_intake.qa_monday_preflight p where p.lead_id=l.lead_id or p.client_id=l.client_id)
     for share of l)
   and not exists(select from wm_endpoint.admin_final_scope t join wm_endpoint.signed_order w using(event_id)
     where w.root_id=z)
   and not exists(select from wm_endpoint.admin_order_event h where h.event_id=e and
     (h.evidence_digest<>proof or h.scope_id<>final_scope or (h.operation='review' and h.revision<>1)
      or (h.operation='approve' and h.revision<>rev)))
   and exists(select from wm_endpoint.admin_order_event h where h.event_id=e and h.operation='review' and h.revision=1)
   and (select count(*) from (
     select distinct on (item) operation,document_id,page,item,revision from wm_endpoint.admin_order_event
       where event_id=e and item is not null order by item,revision desc
   ) chk where chk.operation='check' and chk.page between 1 and 500 and chk.revision<rev and
     (chk.document_id=a#>>'{order,source_id}' or (chk.item<>'contract' and exists(
       select from jsonb_array_elements(a#>'{order,files}') f where chk.document_id=(a#>>'{order,source_id}')||':'||(f->>'label')
       and f->>'name' ~* '[.]pdf$' and a#>>array['order','supporting',f->>'label']=f->>'sha256')))
     and not exists(select from wm_endpoint.admin_correction_event h where h.event_id=e and h.check_item=chk.item
        and h.revision>=chk.revision))=6) is not true
 then raise insufficient_privilege;end if;
 -- Bind each command to a single authenticated assignment and the entire preceding history.
 chain:=encode(sha256(convert_to(jsonb_build_array('staff-grid-v1',z,e,rev,q.approval,proof,
   a->'sourceKey',c->'sequence')::text,'UTF8')),'hex');
 if request_id is not null then
   if octet_length(payload::text)>5600000 then raise insufficient_privilege;end if;
   input_hash:=encode(sha256(convert_to(payload::text,'UTF8')),'hex');
 end if;
 for ev in select h.* from wm_endpoint.staff_grid_event h where h.event_id=e order by h.sequence_no loop
   stamp:=encode(sha256(convert_to(jsonb_build_array(chain,ev.scope_id,ev.actor)::text,'UTF8')),'hex');
   if ev.sequence_no<>stage+1 or ev.source<>stamp or ev.approval<>q.approval
   then raise insufficient_privilege;end if;
   if ev.id=request_id then
     if ev.operation<>op or ev.source is distinct from expected or ev.scope_id<>q.id or ev.actor<>x
       or ev.payload_digest is distinct from input_hash then raise insufficient_privilege;end if;
     replay:=true;
   end if;
   history:=history||jsonb_build_object('id',ev.id,'operation',ev.operation,'at',ev.happened_at);
   stage:=stage+1;
   type_value:=coalesce(ev.work_type,type_value);
   number_value:=coalesce(ev.approval_number,number_value);
   letter_date:=coalesce(ev.approval_date,letter_date);
   chain:=encode(sha256(convert_to(jsonb_build_array(stamp,ev.id,ev.operation,ev.payload_digest)::text,'UTF8')),'hex');
 end loop;
 stamp:=encode(sha256(convert_to(jsonb_build_array(chain,q.id,x)::text,'UTF8')),'hex');
 if request_id is not null and not replay then
   if stamp is distinct from expected
     or exists(select from wm_endpoint.staff_grid_event h where h.id=request_id or (h.event_id=e and h.operation=op))
   then raise insufficient_privilege;end if;
   if op='application' then
     if stage<>2 or payload-array['workType','australia','files']<>'{}'::jsonb
       or coalesce(payload->>'workType','') not in ('Standard','Complex')
       or jsonb_typeof(payload->'australia') is distinct from 'boolean'
       or (s->>'gridProvider' in ('Endeavour','Endeavour Energy') and payload->'australia'<>'true'::jsonb)
     then raise insufficient_privilege;end if;
     type_value:=payload->>'workType';
     wanted:=case when type_value='Complex' then array['application','vrc','legend','sld'] else array['application'] end;
   elsif op='approval' then
     -- Date printed on the approval letter. Never infer it from the upload time.
     if stage<>3 or payload-array['number','approvalDate','files']<>'{}'::jsonb
       or jsonb_typeof(payload->'approvalDate') is distinct from 'string'
       or payload->>'approvalDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(payload->'number') is distinct from 'string'
       or payload->>'number' !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,79}$'
       or payload->>'number'<>btrim(payload->>'number')
     then raise insufficient_privilege;end if;
     number_value:=payload->>'number';
     letter_date:=(payload->>'approvalDate')::date;
     if to_char(letter_date,'YYYY-MM-DD')<>payload->>'approvalDate'
       or letter_date>(clock_timestamp() at time zone 'Australia/Sydney')::date
     then raise insufficient_privilege;end if;
     wanted:=array['approval'];
   elsif payload<>'{}'::jsonb or (op in ('welcomeEmail','welcomeSms') and stage not in (0,1))
     or (op in ('noticeEmail','noticeSms') and stage not in (4,5))
   then raise insufficient_privilege;end if;
   stage:=stage+1;
   insert into wm_endpoint.staff_grid_event(id,scope_id,event_id,approval,actor,sequence_no,operation,
     work_type,australia,approval_number,approval_date,source,payload_digest,session_digest)
   values(request_id,q.id,e,q.approval,x,stage,op,payload->>'workType',(payload->>'australia')::boolean,
     payload->>'number',case when op='approval' then letter_date end,stamp,input_hash,
     encode(sha256(convert_to(jsonb_build_array(n,x,y)::text,'UTF8')),'hex'))
   returning * into ev;
   if wanted is not null then
     if jsonb_typeof(payload->'files') is distinct from 'array' or jsonb_array_length(payload->'files')<>cardinality(wanted)
     then raise insufficient_privilege;end if;
     for file_item in select value from jsonb_array_elements(payload->'files') loop
       if jsonb_typeof(file_item)<>'object' or file_item-array['kind','filename','content']<>'{}'::jsonb
         or jsonb_typeof(file_item->'filename') is distinct from 'string'
         or jsonb_typeof(file_item->'content') is distinct from 'string'
         or (file_item->>'kind'=any(wanted)) is not true
       then raise insufficient_privilege;end if;
       wanted:=array_remove(wanted,file_item->>'kind');
       bytes:=decode(file_item->>'content','base64');
       total:=total+octet_length(bytes);
       label:=file_item->>'filename';
       -- The server validates the first page before saving and returns rendered pages only.
       if total>3145728 or replace(encode(bytes,'base64'),chr(10),'')<>file_item->>'content'
         or label !~* '^[A-Za-z0-9][A-Za-z0-9_(). -]{0,119}[.](pdf|png|jpe?g)$' or position('..' in label)>0
         or not (
          (label ~* '[.]pdf$' and substring(bytes from 1 for 5)=convert_to('%PDF-','UTF8')
            and encode(substring(bytes from greatest(1,octet_length(bytes)-63)),'hex') ~ '2525454f46(0d|0a|20|09)*$')
          or (label ~* '[.]jpe?g$' and substring(bytes from 1 for 3)=decode('ffd8ff','hex')
            and substring(bytes from octet_length(bytes)-1)=decode('ffd9','hex'))
          or (label ~* '[.]png$' and substring(bytes from 1 for 8)=decode('89504e470d0a1a0a','hex')
            and substring(bytes from octet_length(bytes)-11)=decode('0000000049454e44ae426082','hex')))
         or exists(select from wm_endpoint.staff_grid_file p where p.event_id=e and p.digest=encode(sha256(bytes),'hex'))
       then raise insufficient_privilege;end if;
       insert into wm_endpoint.staff_grid_file(event_id,request_id,kind,filename,body,digest)
       values(e,ev.id,file_item->>'kind',label,bytes,encode(sha256(bytes),'hex'));
     end loop;
   end if;
   history:=history||jsonb_build_object('id',ev.id,'operation',ev.operation,'at',ev.happened_at);
   chain:=encode(sha256(convert_to(jsonb_build_array(stamp,ev.id,ev.operation,ev.payload_digest)::text,'UTF8')),'hex');
   stamp:=encode(sha256(convert_to(jsonb_build_array(chain,q.id,x)::text,'UTF8')),'hex');
 end if;
 if op='file' then
   if stamp is distinct from expected or payload-'kind'<>'{}'::jsonb then raise insufficient_privilege;end if;
   select jsonb_build_object('source',stamp,'kind',p.kind,'filename',p.filename,'digest',p.digest,
     'content',replace(encode(p.body,'base64'),chr(10),'')) into strict result
   from wm_endpoint.staff_grid_file p where p.event_id=e and p.kind=payload->>'kind' and encode(sha256(p.body),'hex')=p.digest;
 else
   select coalesce(jsonb_agg(jsonb_build_object('kind',p.kind,'filename',p.filename,'digest',p.digest)
     order by h.sequence_no,p.kind),'[]'::jsonb) into files
   from wm_endpoint.staff_grid_file p join wm_endpoint.staff_grid_event h on h.id=p.request_id where p.event_id=e;
   if jsonb_array_length(files)<>(case when stage<3 then 0 when type_value='Complex' then 4 else 1 end)
      +(case when stage>=4 then 1 else 0 end) then raise insufficient_privilege;end if;
   result:=jsonb_build_object('source',stamp,'stage',stage,'history',history,'files',files,
     'number',number_value,'approvalDate',to_char(letter_date,'YYYY-MM-DD'),
     'workType',type_value,'provider',s->>'gridProvider','nmi',s->>'nmi');
 end if;
 if c is distinct from wm_access.wm_admin_corrections(n,x,y,z,e,rev,null,'list',null,null,false)
   or a is distinct from wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false)
   or exists(select from wm_endpoint.staff_final_revocation where scope_id=final_scope)
   or exists(select from wm_endpoint.admin_final_scope t join wm_endpoint.signed_order w using(event_id) where w.root_id=z)
   or exists(select from wm_endpoint.staff_grid_revocation where scope_id=q.id)
   or clock_timestamp()>=q.ends_at
 then raise insufficient_privilege;end if;
 return result;
exception when no_data_found or too_many_rows or data_exception or integrity_constraint_violation then
 raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_staff_grid(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)
 from public,anon,authenticated,service_role,wm_preview_app;
do $verify$begin
 if not exists(select from pg_proc p where p.oid='wm_access.wm_staff_grid(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and p.proacl is not null and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner)
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='691ef1511081b63149025575a7749daa050472371bd775d767994f5b373a3555')
 or exists(select from pg_roles r cross join unnest(array['wm_endpoint.staff_grid_scope','wm_endpoint.staff_grid_revocation',
       'wm_endpoint.staff_grid_file','wm_endpoint.staff_grid_event']) t(name) where r.rolname in('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(r.oid,t.name,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected staff Grid service or privileges';end if;
end$verify$;
commit;
