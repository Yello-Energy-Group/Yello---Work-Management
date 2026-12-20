-- Review only, yello-crm-test after signed-price-details and admin-staff-origin.
-- No grants or backfill. Apply alongside compatible private readers.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $upgrade$
declare
 u regprocedure:='public.yello_upload_contract(text,text,text,text,jsonb,jsonb,integer)'::regprocedure;
 t regclass:='sales_intake.support_review'::regclass;
 src text;prior_acl aclitem[];
begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
   and proconfig=array['search_path=""'] and proacl::text='{postgres=X/postgres,authenticated=X/postgres}'
   and encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex')='e238f0cb3c377937fcd0019ea64820b6025df73b0b24212e6828a9c6232754da')
 or not exists(select from pg_proc where oid='public.yello_staff_qualified_deal(text,text,text,uuid)'::regprocedure
   and proowner='postgres'::regrole and prosecdef and proconfig=array['search_path=pg_catalog, pg_temp']
   and encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex')='019ff5fcc5ea0fde189ea27ac1ab701b0a5a48811fd16f22978b9c0a98b0e387')
 or not exists(select from pg_trigger h join pg_proc p on p.oid=h.tgfoid
   where h.tgrelid='sales_intake.receipt'::regclass and h.tgname='new_staff_origin' and h.tgenabled='O'
   and p.oid='wm_endpoint.capture_staff_origin()'::regprocedure
   and encode(sha256(convert_to(replace(p.prosrc,chr(13),''),'UTF8')),'hex')='e02c5620257c27e5e5da7f0549e88ef647614eeee89ddb4ccb2cc4c04fa2c605')
 then raise exception 'Unexpected staff intake baseline';end if;
 select proacl into prior_acl from pg_proc where oid=u;
 lock table sales_intake.support_review in access exclusive mode;
 if not exists(select from pg_class where oid=t and relrowsecurity and relowner='postgres'::regrole)
 or exists(select from pg_roles where rolname in ('anon','authenticated','service_role','wm_preview_app')
   and has_table_privilege(oid,t,'select,insert,update,delete,truncate'))
 or not exists(select from pg_constraint where conrelid=t and conname='support_review_label_check' and convalidated
   and pg_get_constraintdef(oid)=$labels$CHECK ((label = ANY (ARRAY['PV Design'::text, 'Meter Pic'::text, 'Site Legend'::text, 'Strata Approval'::text])))$labels$)
 or not exists(select from pg_constraint where conrelid=t and conname='support_review_submission_digest_key'
   and convalidated and pg_get_constraintdef(oid)='UNIQUE (submission, digest)')
 or not exists(select from pg_attribute where attrelid=t and attname='digest' and attgenerated='s')
 or not exists(select from pg_trigger where tgrelid=t and tgname='keep_support_review'
   and tgenabled='O' and tgfoid='sales_intake.immutable()'::regprocedure)
 then raise exception 'Unexpected private supporting document baseline';end if;

 -- Only the optional labels require the staff path. Never add them to docs,
 -- which determines outstanding mandatory items and the approval route.
 src:=replace(pg_get_functiondef(u),chr(13),'');
 src:=replace(src,'part jsonb; file_bytes bytea;', $body$optional_labels constant text[]:=array['Electricity Bill','Battery Location','Identification'];
 staff_proof jsonb;
 part jsonb; file_bytes bytea;$body$);
 src:=replace(src,'select g.expires into strict expiry', $body$if evidence ?| optional_labels then
   -- Reuse the existing staff authority, including original creation, active
   -- assignment, qualification, scope and pilot exclusions. Lock lead first.
   staff_proof:=public.yello_staff_qualified_deal('read',p_lead,null,null);
   if staff_proof->>'client' is distinct from p_client or staff_proof->>'lead' is distinct from p_lead
     or staff_proof->>'status' is distinct from 'Qualified' or p_sale is distinct from 'YEG-'||substr(p_lead,4)
     or coalesce(btrim(p_fields->>'clientName'),'')=''
     or not exists(select from sales_intake.staff_qualified_deal q
       join sales_intake.staff_lead_origin o on o.lead_id=q.lead_id and o.actor=q.actor and o.request_id=q.creation_id
       where q.lead_id=p_lead and q.actor=a and q.client_id=p_client and q.event_id::text=staff_proof->>'event')
   then raise insufficient_privilege;end if;
 end if;
 select g.expires into strict expiry$body$);
 src:=replace(src,'for update of s for share of g,m;', $body$and (staff_proof is null or g.authority_ref='staff-contract:'||(staff_proof->>'event'))
 for update of s for share of g,m;$body$);
 src:=replace(src,'if not k=any(docs) or jsonb_typeof(part)',
   'if not (k=any(docs) or (staff_proof is not null and k=any(optional_labels))) or jsonb_typeof(part)');
 src:=replace(src,$old$or position(case k when 'PV Design' then 'design' when 'Meter Pic' then 'meter' when 'Site Legend' then 'legend' else 'strata' end in fname)=0$old$,
   $body$or (case k when 'Identification' then fname !~ 'identification|(^|[^[:alnum:]])id([^[:alnum:]]|$)'
       when 'Electricity Bill' then position('bill' in fname)=0
       when 'Battery Location' then position('battery' in fname)=0
       else position(case k when 'PV Design' then 'design' when 'Meter Pic' then 'meter' when 'Site Legend' then 'legend' else 'strata' end in fname)=0 end)$body$);
 src:=replace(src,'return result;', $body$if staff_proof is not null and
    (staff_proof is distinct from public.yello_staff_qualified_deal('read',p_lead,null,null)
      or a is distinct from auth.uid() or sid is distinct from (auth.jwt()->>'session_id')::uuid
      or expiry<=clock_timestamp()) then raise insufficient_privilege;end if;
 return result;$body$);
 alter table sales_intake.support_review drop constraint support_review_label_check,
   add constraint support_review_label_check check(label in ('PV Design','Meter Pic','Site Legend','Strata Approval',
     'Electricity Bill','Battery Location','Identification'));
 execute replace(src,chr(13),'');
 if not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
    and proconfig=array['search_path=""'] and proacl=prior_acl
    and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='3a06acd23de4ef330269968f2a80091e453bcc9d9d6695c02c1a26d82a067c2d')
 then raise exception 'Unexpected staff document upgrade';end if;
end$upgrade$;
-- Show the optional labels only on a current, exact staff reservation.
-- A missing capability leaves all existing assignment payloads unchanged.
do $readers$
declare
 a regprocedure:='public.yello_assigned_submissions()'::regprocedure;
 d regprocedure:='wm_access.wm_access_admin_document(text,uuid,uuid,uuid,uuid,uuid,integer,integer,text,boolean)'::regprocedure;
 marker text; src text; before_acl aclitem[];
begin
 if (select count(*) from pg_proc where oid in(a,d) and prosecdef and proowner='postgres'::regrole
     and proconfig=array['search_path=pg_catalog, pg_temp'] and proacl is not null)<>2
   or exists(select from pg_proc p cross join lateral aclexplode(p.proacl) g where p.oid in(a,d)
     and g.grantee<>p.proowner and (g.is_grantable or g.grantor<>p.proowner or
       g.grantee<>case when p.oid=a then 'authenticated'::regrole else 'wm_preview_app'::regrole end))
   -- Same reviewed selector with LF in source control and CRLF on the test project.
   or not exists(select from pg_proc where oid=a and encode(sha256(convert_to(prosrc,'UTF8')),'hex') in
      ('d6c949e9a3add82de205376d99ab7a828e9d62c487d386a69af80c0f2a92ad46',
       '86f350c4bd30e31dd47fa0ccabdbfc02d5d09d7b452482144070479170c73dc9'))
   or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=d)
      is distinct from '5ca40b7e2e2594edc3526b91cf9a46e272ca7f0ddcea67efad2f057afd0d716c'
   or not exists(select from pg_trigger where tgrelid='sales_intake.receipt'::regclass
      and tgfoid='wm_endpoint.capture_staff_origin()'::regprocedure and tgenabled='O')
 then raise exception 'Unexpected assigned document baseline';end if;

 select proacl into strict before_acl from pg_proc where oid=a;
 marker:=' order by s.sale_id)';
 src:=replace(pg_get_functiondef(a),marker,$capability$
   || case when exists(
     select from sales_intake.staff_qualified_deal q
     join sales_intake.staff_lead_origin o on o.actor=q.actor and o.lead_id=q.lead_id and o.request_id=q.creation_id
     join sales_intake.staff_lead_scope t on t.actor=q.actor and t.revoked_at is null
       and t.starts_at<=clock_timestamp() and t.ends_at=g.expires and isfinite(t.ends_at)
     join public.yello_rep_leads l on l.lead_id=q.lead_id and l.assigned_rep_id=q.actor and l.lead_status='Qualified'
     where q.lead_id=s.lead_id and q.client_id=s.client_id and q.actor=g.actor
       and g.authority_ref='staff-contract:'||q.event_id::text and s.sale_id='YEG-'||substr(q.lead_id,4)
       and not exists(select from sales_intake.qa_monday_preflight h where h.lead_id=q.lead_id or h.client_id=q.client_id)
   ) then '{"staffEvidence":true}'::jsonb else '{}'::jsonb end$capability$||marker);
 if src=pg_get_functiondef(a) then raise exception 'Assignment projection unavailable';end if;
 execute replace(src,chr(13)||chr(10),chr(10));
 if (select proacl from pg_proc where oid=a) is distinct from before_acl or
    (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=a)
      is distinct from 'cace895fc798ff766495b1530b300bc084f96fc432c81562fca7df59d2f7df7a'
 then raise exception 'Unexpected assignment upgrade';end if;

 -- Keep the exact manager, assignment, session, digest and current order
 -- checks. The extra labels also require the receipt's staff origin audit.
 select proacl into strict before_acl from pg_proc where oid=d;
 marker:=$labels$f.label in ('PV Design','Meter Pic','Site Legend','Strata Approval')$labels$;
 src:=replace(pg_get_functiondef(d),marker,'('||marker||$documents$
      or (f.label in ('Identification','Electricity Bill','Battery Location') and exists(
        select from wm_endpoint.first_staff_intake i
        join wm_endpoint.admin_correction_origin c on c.event_id=i.event_id and c.root_id=i.root_id
          and c.submission=i.source_id and c.contract_sha256=b.contract_sha256
        join sales_intake.sale sale on sale.sale_id=i.sale_id and sale.root_id=i.root_id and sale.client_id=i.client_id
        join sales_intake.staff_qualified_deal q on q.lead_id=sale.lead_id and q.actor=f.actor and q.client_id=i.client_id
        where i.event_id=e and i.source_id=s and i.root_id=z and i.source_version=sv and i.order_version=ov
          and c.provenance='Staff '||i.approval_path||' receipt '||i.receipt_id::text||' from qualification '||q.event_id::text
      )))$documents$);
 if src=pg_get_functiondef(d) then raise exception 'Document projection unavailable';end if;
 execute replace(src,chr(13)||chr(10),chr(10));
 if (select proacl from pg_proc where oid=d) is distinct from before_acl or
    (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=d)
      is distinct from 'a855f1cf2b82014ec4fe80297524bd5470e4cff31024015256736fddf1f9cca2'
 then raise exception 'Unexpected document reader';end if;
end$readers$;
-- Comparison documents cannot independently confirm a general Admin check.
alter table wm_endpoint.admin_order_event add constraint supplemental_view_only
 check(document_id !~ ':(Identification|Electricity Bill|Battery Location)$') not valid;
commit;
-- Roll back by restoring the pinned predecessor functions with unchanged ACLs.
-- Retain stored evidence. Narrow the label constraint only if no new labels exist.
