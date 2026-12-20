-- Test review only, after staff-supporting-documents.sql. No existing row,
-- receipt, declaration, approval route or browser privilege changes.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $upgrade$
declare
 u regprocedure:='public.yello_upload_contract(text,text,text,text,jsonb,jsonb,integer)'::regprocedure;
 t regclass:='sales_intake.rep_verification'::regclass;
 src text; prior_acl aclitem[];
begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
   and proconfig=array['search_path=""'] and proacl::text='{postgres=X/postgres,authenticated=X/postgres}'
   and encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex')='3a06acd23de4ef330269968f2a80091e453bcc9d9d6695c02c1a26d82a067c2d')
 then raise exception 'Unexpected staff upload baseline';end if;
 lock table sales_intake.rep_verification in access exclusive mode;
 if not exists(select from pg_class where oid=t and relrowsecurity and relowner='postgres'::regrole)
   or not exists(select from pg_trigger where tgrelid=t and tgname='preserve_rep_verification'
     and tgfoid='sales_intake.immutable()'::regprocedure and tgenabled='O')
   or exists(select from pg_roles where rolname in ('anon','authenticated','service_role','wm_preview_app')
     and has_table_privilege(oid,t,'select,insert,update,delete,truncate'))
 then raise exception 'Unexpected declaration protection';end if;
 select proacl,replace(pg_get_functiondef(u),chr(13),'') into strict prior_acl,src from pg_proc where oid=u;
 alter table sales_intake.rep_verification add column strata_managed text check(strata_managed in ('Yes','No'));
 -- Retain the selected value only on the original staff reservation. The
 -- separate verified_items flag remains mandatory for downstream review.
 src:=replace(src,'verified_items,admin_details,price_details)','verified_items,admin_details,price_details,strata_managed)');
 src:=replace(src,$old$review_data->'items',details,terms);$old$,$new$review_data->'items',details,terms,
     case when p_fields->'strata' in ('"Yes"'::jsonb,'"No"'::jsonb) and exists(
       select from sales_intake.staff_qualified_deal q
       join sales_intake.staff_lead_origin o on o.actor=q.actor and o.lead_id=q.lead_id and o.request_id=q.creation_id
       join sales_intake.assignment g on g.actor=q.actor and g.sale_id=p_sale and g.revoked is null
         and g.authority_ref='staff-contract:'||q.event_id::text and g.starts<=clock_timestamp() and g.expires=expiry
       where q.lead_id=p_lead and q.actor=a and q.client_id=p_client and p_sale='YEG-'||substr(p_lead,4)
         and expiry>clock_timestamp())
     then p_fields->>'strata' end);$new$);
 if position('price_details,strata_managed)' in src)=0 or position('then p_fields->>''strata'' end);' in src)=0
 then raise exception 'Staff verification insert unavailable';end if;
 execute src;
 if not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
   and proconfig=array['search_path=""'] and proacl=prior_acl
   and prosrc=split_part(src,'$function$',2))
 then raise exception 'Unexpected staff verification upgrade';end if;
end$upgrade$;
commit;
