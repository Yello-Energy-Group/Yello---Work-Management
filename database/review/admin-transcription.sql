-- yello-crm-test only. Install with the matching assigned Sales form and private Work reader.
-- No new grants. Never fill details on earlier signed revisions.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $upgrade$
declare
 u regprocedure:='public.yello_upload_contract(text,text,text,text,jsonb,jsonb,integer)'::regprocedure;
 r regprocedure:='wm_access.wm_admin_order(text,uuid,uuid,uuid,uuid,text,integer,uuid,text,text,text,text,integer,boolean)'::regprocedure;
 src text;
begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or (select count(*) from pg_proc where oid in(u,r) and prosecdef and proowner='postgres'::regrole)<>2
 or (select encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex') from pg_proc where oid=u) is distinct from '3d2c7f6bdef8211ac2b33e31873740ace87776bf26cdd124a576f9aa8a654703'
 or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r) is distinct from 'fc4ed75837cb7501d2749babac98d097c81885bf757f5741a3762691713d719b'
 or not exists(select from pg_class where oid='sales_intake.rep_verification'::regclass and relrowsecurity)
 or exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app')
   and has_table_privilege(oid,'sales_intake.rep_verification','select,insert,update,delete'))
 then raise exception 'Unexpected test baseline'; end if;
 alter table sales_intake.rep_verification add column admin_details jsonb;
 src:=replace(pg_get_functiondef(u),chr(13),'');
 src:=replace(src,'required_items constant',$body$details jsonb:=review_data->'adminDetails';
 detail_keys constant text[]:=array['Preferred Name','Legal Name','Contact 1','Email 1','Suburb','Postcode',
   'Building Type','Phase Type','Roof Type','Height','Site Instructions / Rep Advice','Site Visit Notes','Remote Visit Notes'];
 required_items constant$body$);
 src:=replace(src,$old$review_data-array['depositCents'$old$,$new$review_data-array['adminDetails','depositCents'$new$);
 src:=replace(src,'foreach k in array required_items loop',$body$
   if details is null then
     checks:=array_append(checks,'Client, site and instructions not transcribed');
   else
     if jsonb_typeof(details) is distinct from 'object' or not (details ?& detail_keys) or details-detail_keys<>'{}'::jsonb
       then raise insufficient_privilege;end if;
     foreach k in array detail_keys loop
       if jsonb_typeof(details->k)='null' then
         if k not in ('Site Visit Notes','Remote Visit Notes') and review_data->'items'->k='true'::jsonb
           then checks:=array_append(checks,k||' not transcribed');end if;
       elsif jsonb_typeof(details->k)<>'string' or details->>k !~ '[^[:space:]]'
         or lower(btrim(details->>k)) in ('not given','not supplied','optional · not supplied','not selected','not used','awaiting','select yes or no','no instructions recorded')
         or length(details->>k)>(case when k in ('Site Visit Notes','Remote Visit Notes','Site Instructions / Rep Advice') then 1500 else 300 end)
         then raise insufficient_privilege;
       end if;
     end loop;
   end if;
   foreach k in array required_items loop$body$);
 src:=replace(src,'nmi_source,verified_items)','nmi_source,verified_items,admin_details)');
 src:=replace(src,$old$source_label,review_data->'items');$old$,$new$source_label,review_data->'items',details);$new$);
 if position('detail_keys constant' in src)=0 or position('details-detail_keys' in src)=0
    or position('verified_items,admin_details' in src)=0 then raise exception 'Upload mismatch';end if;
 execute replace(src,chr(13),'');
 -- Return only after scope validation. Exclude the supplement entirely from legacy source hashes.
 src:=replace(pg_get_functiondef(r),'source_hash:=encode(', $body$select original||coalesce((
   select jsonb_build_object('admin_details',v.admin_details) from sales_intake.rep_verification v
   join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
   where v.submission=(original->>'source_id')::uuid and v.digest=original->>'contract_sha256' and v.admin_details is not null
 ),'{}'::jsonb) into original;
 source_hash:=encode($body$);
 if position('v.admin_details' in src)=0 then raise exception 'Reader mismatch';end if;
 execute replace(src,chr(13),'');
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=u) is distinct from '043768d3eb01de30871a3938c519d62a3334771f505cbb2581062b5f9c7e02da'
 or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r) is distinct from 'e751e47f8c4de96dd686c48234b7af1dc59fcdd2cc92bdea534320c2256f8e0d'
 then raise exception 'Unexpected resulting functions';end if;
end$upgrade$;
commit;
