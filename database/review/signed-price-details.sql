-- Test preview only. After admin-transcription, corrections and final QA.
-- No backfill, new grants, financial transactions or Accounts authority.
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
 or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=u) is distinct from '043768d3eb01de30871a3938c519d62a3334771f505cbb2581062b5f9c7e02da'
 or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r) is distinct from 'e751e47f8c4de96dd686c48234b7af1dc59fcdd2cc92bdea534320c2256f8e0d'
 or not exists(select from pg_class where oid='sales_intake.rep_verification'::regclass and relrowsecurity)
 or exists(select from pg_roles where rolname in('anon','authenticated','service_role','wm_preview_app')
   and has_table_privilege(oid,'sales_intake.rep_verification','select,insert,update,delete'))
 then raise exception 'Unexpected signed price baseline';end if;
 alter table sales_intake.rep_verification add column price_details jsonb;
 src:=replace(pg_get_functiondef(u),'details jsonb:=review_data', $body$terms jsonb:=review_data->'priceDetails';
 price_keys constant text[]:=array['Discount Applied','OFP Balance','Total Extras','Extras Included / Discount',
   'Extra Balance','Final OFP Balance','Payment Notes'];
 details jsonb:=review_data$body$);
 src:=replace(src,$old$review_data-array['adminDetails'$old$,$new$review_data-array['priceDetails','adminDetails'$new$);
 src:=replace(src,'foreach k in array required_items loop',$body$
   if terms is null then
     checks:=array_append(checks,'Signed balances not transcribed');
   else
     if jsonb_typeof(terms)<>'object' or not (terms ?& price_keys) or terms-price_keys<>'{}'::jsonb
       then raise insufficient_privilege;end if;
     foreach k in array price_keys loop
       if jsonb_typeof(terms->k)='null' then
         if k<>'Payment Notes' and review_data->'items'->k='true'::jsonb
           then checks:=array_append(checks,k||' not transcribed');end if;
       elsif k='Payment Notes' then
         if jsonb_typeof(terms->k)<>'string' or terms->>k !~ '[^[:space:]]' or length(terms->>k)>1500
           then raise insufficient_privilege;end if;
       elsif jsonb_typeof(terms->k)<>'number' or terms->>k !~ '^[0-9]{1,14}$'
         then raise insufficient_privilege;
       end if;
     end loop;
     -- Compare signed amounts using Sales Client Profile's three equations.
     -- Never derive an omitted amount, infer settlement or change a signed value.
     if (terms->>'OFP Balance')::bigint<>(p_fields->>'priceCents')::bigint-(p_fields->>'stcCents')::bigint
          -(terms->>'Discount Applied')::bigint-deposit
       or (terms->>'Extra Balance')::bigint<>(terms->>'Total Extras')::bigint-(terms->>'Extras Included / Discount')::bigint
       or (terms->>'Final OFP Balance')::bigint<>(terms->>'OFP Balance')::bigint+(terms->>'Extra Balance')::bigint
       or (jsonb_array_length(p_fields->'extras')=0 and (terms->>'Total Extras')::bigint>0)
     then checks:=array_append(checks,'Reconcile signed price and extras');end if;
   end if;
   foreach k in array required_items loop$body$);
 src:=replace(src,'verified_items,admin_details)','verified_items,admin_details,price_details)');
 src:=replace(src,$old$review_data->'items',details);$old$,$new$review_data->'items',details,terms);$new$);
 execute replace(src,chr(13),'');
 -- Only the original, assigned, digest-bound document review receives this supplement.
 src:=replace(pg_get_functiondef(r),'source_hash:=encode(', $body$select original||coalesce((
   select jsonb_build_object('price_details',v.price_details) from sales_intake.rep_verification v
   join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
   where v.submission=(original->>'source_id')::uuid and v.digest=original->>'contract_sha256' and v.price_details is not null
 ),'{}'::jsonb) into original;
 source_hash:=encode($body$);
 execute replace(src,chr(13),'');
 if (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=u) is distinct from 'e238f0cb3c377937fcd0019ea64820b6025df73b0b24212e6828a9c6232754da'
 or (select encode(sha256(convert_to(prosrc,'UTF8')),'hex') from pg_proc where oid=r) is distinct from 'e90e52414cd7f98b37d7a0c66039bdb626e34631414dc14793dbaa131d2b4f93'
 then raise exception 'Unexpected signed price functions';end if;
end$upgrade$;
commit;
