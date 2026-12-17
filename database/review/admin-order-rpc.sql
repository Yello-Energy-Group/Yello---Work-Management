-- Review only, after admin-order-events.sql. No assignments or execution grants.
begin;
create function wm_access.wm_admin_order(n text,x uuid,y uuid,z uuid,e uuid,
 op text, prior integer, expected_scope uuid, source_key text, evidence text,
 check_item text, doc text, pdf_page integer, confirmed boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare
 who record; original jsonb; source_hash text; result jsonb; head integer;
 item_count integer; latest text; label text; timestamp_ms timestamptz;
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
    or n is null or n !~ '^[a-f0-9]{64}$' or op is null
    or op not in ('open','review','check','remove','approve')
    or confirmed is distinct from (op in ('check','approve'))
    or (op in ('check','remove')) is distinct from (check_item is not null)
    or (op='check') is distinct from (doc is not null)
    or check_item not in ('contract','client','grid','equipment','price','instructions')
    or (pdf_page is not null and (op<>'check' or pdf_page<=0))
    or (op='open' and coalesce(prior::text,expected_scope::text,source_key,evidence) is not null)
    then raise insufficient_privilege; end if;

 -- The original native session is necessary even for the exact assigned actor.
 perform 1 from wm_endpoint.root where id=z and exists(
   select from wm_endpoint.admin_order_scope a join wm_endpoint.signed_order w using(event_id)
    where a.actor=x and a.event_id=e and w.root_id=z) for update;
 if not found then raise insufficient_privilege;end if;
 select a.id,t.grant_version,least(a.ends_at,t.expires_at,t.provider_expires_at,h.not_after) cutoff
 into strict who
 from wm_endpoint.admin_order_scope a
 join wm_endpoint.member m on m.actor=a.actor and m.active and m.department='management'
 join wm_access.session t on t.user_id=m.actor and t.retired_at is null
 join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
 join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
 join auth.sessions h on h.user_id=u.id and h.id=t.provider_id
 where t.id=n and t.user_id=x and t.provider_id=y and a.event_id=e
   and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
   and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
   and (h.not_after is null or h.not_after>clock_timestamp())
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
   and not exists(select from wm_endpoint.admin_order_revocation v where v.scope_id=a.id)
   and not exists(select from wm_endpoint.job_fact j where j.root_id=z and j.kind in ('release','completion','signoff') and j.verified)
 for update of a for share of m,t,g,u,h;

 -- Internal projection only, no blob data or session values in the result.
 select to_jsonb(src) into strict original from (
  select i.root_id,i.event_id,i.source_id,i.source_version,i.order_version,i.sale_id,i.client_id,i.receipt_id,
    w.snapshot,d.contract_sha256,d.supporting,
    (select coalesce(jsonb_agg(jsonb_build_object('label',f.label,'name',f.filename,'sha256',f.digest)
       order by f.label),'[]'::jsonb) from sales_intake.support_review f where f.submission=d.submission) files
    from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
    where i.root_id=z and i.event_id=e and i.order_version=1
      and not exists(select from wm_endpoint.signed_order o where o.root_id=z and o.event_id<>e)
 ) src;
 source_hash:=encode(sha256(convert_to(original::text,'UTF8')),'hex');
 select coalesce(max(revision),0) into head from wm_endpoint.admin_order_event where event_id=e;
 if (select count(*) from wm_endpoint.admin_order_event where event_id=e)<>head then raise insufficient_privilege;end if;
 if op<>'open' then
   if expected_scope is distinct from who.id or prior is distinct from head or source_key is distinct from source_hash
      or evidence is null or evidence !~ '^[0-9a-f]{64}$' or (op='review') is distinct from (head=0)
      or exists(select from wm_endpoint.admin_order_event where event_id=e and (operation='approve' or evidence_digest<>evidence))
      then raise insufficient_privilege;end if;
   if op='check' and doc<>original->>'source_id' then
     select f->>'name' into strict label from jsonb_array_elements(original->'files') f
       where doc=(original->>'source_id')||':'||(f->>'label') and check_item<>'contract'
        and (original->'supporting'->>(f->>'label'))=f->>'sha256';
     if pdf_page is not null and (label is null or label !~* '[.]pdf$') then raise insufficient_privilege;end if;
   elsif op='remove' then
     select operation into latest from wm_endpoint.admin_order_event
      where event_id=e and item=check_item order by revision desc limit 1;
     if latest is distinct from 'check' then raise insufficient_privilege;end if;
   elsif op='approve' then
     select count(*) into item_count from (
       select distinct on (item) operation from wm_endpoint.admin_order_event
       where event_id=e and item is not null order by item,revision desc
     ) current_items where operation='check';
     if item_count<>6 then raise insufficient_privilege;end if;
   end if;
   -- JS uses millisecond precision for signed bridge comparisons.
   timestamp_ms:=date_trunc('milliseconds',clock_timestamp());
   insert into wm_endpoint.admin_order_event(event_id,revision,action_id,actor,scope_id,happened_at,
     session_digest,evidence_digest,operation,item,document_id,page)
   values(e,head+1,gen_random_uuid(),x,who.id,timestamp_ms,
     encode(sha256(convert_to(replace(jsonb_build_array(x,n,y,who.grant_version)::text,', ',','),'UTF8')),'hex'),
     evidence,op,check_item,doc,pdf_page);
   head:=head+1;
 end if;
 select jsonb_build_object('scopeId',who.id,'sourceKey',source_hash,'order',original,'revision',head,
   'history',coalesce(jsonb_agg(jsonb_build_object('revision',a.revision,'actor',a.actor,'happened_at',a.happened_at,
     'action_id',a.action_id,'evidence_digest',a.evidence_digest,'operation',a.operation,'item',a.item,
     'document_id',a.document_id,'page',a.page) order by a.revision),'[]'::jsonb))
 into result from wm_endpoint.admin_order_event a where a.event_id=e;
 if clock_timestamp()>=who.cutoff or exists(select from wm_endpoint.admin_order_revocation where scope_id=who.id)
    then raise insufficient_privilege;end if;
 return result;
exception when no_data_found or too_many_rows then raise insufficient_privilege;
end $fn$;
revoke all on function wm_access.wm_admin_order(text,uuid,uuid,uuid,uuid,text,integer,uuid,text,text,text,text,integer,boolean)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
