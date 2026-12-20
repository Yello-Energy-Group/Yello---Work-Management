-- Protected test candidate, after staff-strata.sql. Only new, qualified staff
-- submissions. Keep upload checks, reviewer assignments and receipts intact.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $upgrade$
declare
 u regprocedure:='public.yello_upload_contract(text,text,text,text,jsonb,jsonb,integer)'::regprocedure;
 prior_acl aclitem[]; src text;
 marker constant text:=$before$snap:=(p_fields-'strata'-'openItems')||jsonb_build_object('kind',case when cardinality(docs||checks||nmi||finance)=0$before$;
begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
   or not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
     and proconfig=array['search_path=""'] and proacl::text='{postgres=X/postgres,authenticated=X/postgres}'
     and encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex')='d1020574ee54c5806197fe86fe9dfc1160d3b1bcc029856d82d74445c26b52a7')
 then raise exception 'Unexpected staff design baseline';end if;
 select proacl,replace(pg_get_functiondef(u),chr(13),'') into strict prior_acl,src from pg_proc where oid=u;
 -- Staff access must be rechecked even when no optional file was attached.
 -- The existing guard locks the lead first, then checks the exact assignment
 -- and repeats the session, expiry and qualification checks before returning.
 src:=replace(src,'if evidence ?| optional_labels then',$scope$if evidence ?| optional_labels or exists(
   select from sales_intake.assignment g where g.sale_id=p_sale and g.actor=a
     and g.revoked is null and g.authority_ref like 'staff-contract:%') then$scope$);
 -- The initial docs array is also the upload allowlist. Wait until content,
 -- digests, filenames, NMI source and the original rep's checks are verified.
 src:=replace(src,marker,$rule$if staff_proof is not null then
   declare
     system_type text:=p_fields->>'systemType';
     groups_seen text[]:='{}'; product jsonb; category text; capacity text;
     valid_rows boolean:=true; panels boolean; battery boolean;
     whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
   begin
     for product in select value from jsonb_array_elements(p_fields->'products') loop
       category:=case product->>'group' when 'Panel' then 'Panels' when 'Solar panel' then 'Panels'
         when 'Battery storage' then 'Battery' when 'Racking Kits' then 'Racking' else product->>'group' end;
       groups_seen:=array_append(groups_seen,category);
       capacity:=btrim(product->>'capacity',whitespace);
       if (category in ('Panels','Battery','Cabinet','EV Charger','Racking','Inverter 1','Inverter 2')
         and product->>'quantity' ~ '^[1-9][0-9]{0,7}$'
         and lower(btrim(product->>'name',whitespace)) not in ('','not given','not supplied','optional · not supplied',
           'not selected','not used','awaiting','select yes or no','no instructions recorded',
           'unknown','n/a','not applicable','unavailable','-','—')
         and ((category='Racking' and (capacity is null or lower(capacity) not in
           ('','unknown','n/a','not applicable','unavailable','-','—','not given','not supplied')))
           or (category<>'Racking' and capacity ~* '^[0-9]+([.][0-9]+)? *(W|kW|Wh|kWh|VA|kVA|Ah)$' and capacity ~ '[1-9]')))
       is not true then valid_rows:=false;end if;
     end loop;
     panels:='Panels'=any(groups_seen);
     battery:='Battery'=any(groups_seen);
     -- A missing panel row by itself never proves a non-PV order.
     if (valid_rows and cardinality(groups_seen)>0
       and system_type in ('PV Only','Battery Only','Cabinet Only','EV Only','PV + Battery','PV + EV',
         'Battery + EV','Cabinet + PV','Cabinet + EV','PV + Battery + EV','Cabinet + PV + EV')
       and (system_type like '%PV%')=panels and (system_type like '%Battery%')=battery
       and (system_type like '%Cabinet%')=('Cabinet'=any(groups_seen))
       and (system_type like '%EV%')=('EV Charger'=any(groups_seen))
       and (panels or not groups_seen && array['Inverter 1','Inverter 2','Racking'])
       and review_data->'items'->'System Type'='true'::jsonb
       and review_data->'items'->'System type and all signed product rows'='true'::jsonb
       and not exists(select from unnest(required_items) label where label like '% if sold'
           and review_data->'items'->label is distinct from 'true'::jsonb))
     is not true then
       checks:=array_append(checks,'Reconcile system type and signed product rows');
     else
       if not panels then docs:=array_remove(docs,'PV Design');end if;
       if battery and not (evidence ? 'Battery Location') then docs:=array_append(docs,'Battery Location');end if;
       if (not panels and evidence ? 'PV Design') or (not battery and evidence ? 'Battery Location') then
         checks:=array_append(checks,'Reconcile design files with signed equipment');
       end if;
     end if;
   end;
 end if;
 $rule$||marker);
 -- The Windows editor can give the newly inserted literals CRLF line endings.
 -- Canonicalise them before compilation and retain the exact LF fingerprint.
 src:=replace(src,chr(13)||chr(10),chr(10));
 if position('Reconcile system type and signed product rows' in src)=0 or
    position('if evidence ?| optional_labels or exists(' in src)=0
 then raise exception 'Staff design checks unavailable';end if;
 execute src;
 if not exists(select from pg_proc where oid=u and proowner='postgres'::regrole and prosecdef
    and proconfig=array['search_path=""'] and proacl=prior_acl and prosrc=split_part(src,'$function$',2)
    and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='f755a5eb72bfa2bc6f01883f69a62944f52fcf1a82f8f5231c7380b14653856b')
 then raise exception 'Unexpected staff design upgrade';end if;
end$upgrade$;
commit;
