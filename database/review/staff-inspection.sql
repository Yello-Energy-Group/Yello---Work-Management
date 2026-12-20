-- Private test candidate after staff-design-requirements. Preserve the rep's
-- source choices only. No completed visit, assessment, grant or backfill.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $upgrade$
declare
 u regprocedure:='public.yello_upload_contract(text,text,text,text,jsonb,jsonb,integer)'::regprocedure;
 t regclass:='sales_intake.rep_verification'::regclass;
 r regprocedure:='wm_access.wm_admin_order(text,uuid,uuid,uuid,uuid,text,integer,uuid,text,text,text,text,integer,boolean)'::regprocedure;
 prior_acl aclitem[]; src text;
begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
   or not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
     and proconfig=array['search_path=""'] and proacl::text='{postgres=X/postgres,authenticated=X/postgres}'
     and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='f755a5eb72bfa2bc6f01883f69a62944f52fcf1a82f8f5231c7380b14653856b')
   or not exists(select from pg_proc where oid=r and proowner='postgres'::regrole and prosecdef
     and proconfig=array['search_path=pg_catalog, pg_temp'] and proacl is not null
     and not exists(select from aclexplode(proacl) a where a.grantee<>proowner
       and (a.grantee<>'wm_preview_app'::regrole or a.is_grantable or a.grantor<>proowner))
     and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='e90e52414cd7f98b37d7a0c66039bdb626e34631414dc14793dbaa131d2b4f93')
 then raise exception 'Unexpected inspection baseline';end if;
 lock table sales_intake.rep_verification in access exclusive mode;
 if not exists(select from pg_class where oid=t and relrowsecurity and relowner='postgres'::regrole)
   or not exists(select from pg_trigger where tgrelid=t and tgname='preserve_rep_verification'
     and tgfoid='sales_intake.immutable()'::regprocedure and tgenabled='O')
   or exists(select from pg_roles where rolname in ('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(oid,t,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected verification permissions';end if;
 select proacl,pg_get_functiondef(u) into strict prior_acl,src from pg_proc where oid=u;
 alter table sales_intake.rep_verification add column inspection_choices jsonb;
 -- Validate before the existing verification allowlist. Keep verification flags
 -- and signed order data separate. An empty list does not establish a waiver.
 src:=replace(src,'staff_proof jsonb;',$new$staff_proof jsonb;
 inspection jsonb:=review_data->'inspection';$new$);
 src:=replace(src,'if review_data is null then',$new$if inspection is not null then
   if staff_proof is null or jsonb_typeof(inspection)<>'object'
     or not (inspection ?& array['site','remote']) or inspection-array['site','remote']<>'{}'::jsonb
     or (inspection->'site'<>'null'::jsonb and (jsonb_typeof(inspection->'site')<>'string'
       or inspection->>'site' not in ('Visit Done','Visit Post Contract','Visit Pre Contract',
          'Scheduled Visit','Request Inspection','Visit not Required')))
     or jsonb_typeof(inspection->'remote')<>'array' or jsonb_array_length(inspection->'remote')>5
     or exists(select from jsonb_array_elements(inspection->'remote') x where jsonb_typeof(x)<>'string'
       or x#>>'{}' not in ('Pictures Given','Video Given','Video Call','Google View','Request Inspection'))
     or (select count(distinct x) from jsonb_array_elements(inspection->'remote') x)<>jsonb_array_length(inspection->'remote')
   then raise insufficient_privilege;end if;
   review_data:=review_data-'inspection';
   if inspection='{"site":null,"remote":[]}'::jsonb then inspection:=null;end if;
 end if;
 if review_data is null then$new$);
 src:=replace(src,'price_details,strata_managed)','price_details,strata_managed,inspection_choices)');
 src:=replace(src,$old$then p_fields->>'strata' end);$old$,$new$then p_fields->>'strata' end,inspection);$new$);
 src:=replace(src,chr(13)||chr(10),chr(10));
 if position('inspection jsonb:=' in src)=0 or position('if inspection is not null then' in src)=0
   or position('strata_managed,inspection_choices)' in src)=0 or position('end,inspection);' in src)=0
 then raise exception 'Incomplete inspection upgrade';end if;
 execute src;
 if not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
   and proconfig=array['search_path=""'] and proacl=prior_acl and prosrc=split_part(src,'$function$',2))
 then raise exception 'Unexpected inspection upgrade';end if;
 -- Bind only the original rep's checked transcriptions to the Admin evidence.
 select proacl,pg_get_functiondef(r) into strict prior_acl,src from pg_proc where oid=r;
 src:=replace(src,'source_hash:=encode(', $body$select original||coalesce((
   select jsonb_build_object('inspection_choices',v.inspection_choices) from sales_intake.rep_verification v
   join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
   where v.submission=(original->>'source_id')::uuid and v.digest=original->>'contract_sha256'
     and v.verified_items->'Site Visit'='true'::jsonb and v.verified_items->'Remote Site Visit'='true'::jsonb
     and v.inspection_choices is not null
 ),'{}'::jsonb) into original;
 source_hash:=encode($body$);
 src:=replace(src,chr(13)||chr(10),chr(10));
 if position('v.inspection_choices' in src)=0 then raise exception 'Missing inspection reader';end if;
 execute src;
 if not exists(select from pg_proc where oid=r and proowner='postgres'::regrole and prosecdef
   and proconfig=array['search_path=pg_catalog, pg_temp'] and proacl=prior_acl and prosrc=split_part(src,'$function$',2))
 then raise exception 'Unexpected inspection reader';end if;
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=u) is distinct from '6a3ce4a2c3814a4c81f58dcf64f2bee0b1c1e9b57abae41a8951317d9ad5fc4d'
 or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r) is distinct from 'dee8ce3b5dd6ea1c7d6909e2213a9a2edd12926ab8c6014a146e431d34938c5a'
 then raise exception 'Unexpected inspection function fingerprints';end if;
end$upgrade$;
commit;
