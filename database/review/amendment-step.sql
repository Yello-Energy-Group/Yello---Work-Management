-- Private server packet. Install after bridge-amendment, amendment-history, amendment-response and amendment-progress.
-- Only the server may supply the replay digest and verified original-page reference.
-- No authority, grant, document upload, finalisation or signed change is created here.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $guard$begin
 if current_user<>'postgres' or to_regprocedure('wm_endpoint.amendment_threads(uuid)') is null
 or to_regprocedure('wm_endpoint.amendment_history(uuid,uuid)') is null
 or not exists(select from pg_proc p
   where p.oid='wm_access.wm_amendment_progress(text,uuid,uuid,uuid,uuid,integer)'::regprocedure
   and p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
   and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='4a0077e70cd225e09d9ec4834e7d868a27b7026735206ded8b65519b89afd139')
 then raise exception 'Unexpected amendment progress service';end if;
end$guard$;
do $install$begin execute replace($src$
create function wm_access.wm_amendment_step(n text,x uuid,y uuid,z uuid,e uuid,rev integer,
 expected_batch uuid,expected_revision integer,stamp text,command jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare
 opening boolean:=num_nonnulls(expected_batch,expected_revision,stamp,command)=0;
 progress jsonb;later jsonb;scope_key uuid;batch uuid;head integer;src record;
 files jsonb;steps jsonb;packet jsonb;file_count integer;cmd jsonb:=command;threads jsonb;
 available text[]:='{}';item text:=cmd->>'itemId';field_id text;val jsonb;
 terms jsonb;prices_ok boolean:=false;
 price_ids constant text[]:=array['price-Total Price','price-OFP Balance','price-Extra Balance','price-Deposit','final-balance'];
 price_keys constant text[]:=array['Discount Applied','OFP Balance','Total Extras','Extras Included / Discount',
   'Extra Balance','Final OFP Balance','Payment Notes'];
 pending_count integer;unanswered integer;
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
    or (not opening and (num_nonnulls(expected_batch,expected_revision,stamp,command)<>4
      or stamp !~ '^[a-f0-9]{64}$' or jsonb_typeof(cmd)<>'object' or octet_length(cmd::text)>12000))
 then raise insufficient_privilege;end if;
 -- Locks root, original session, current Admin and amendment assignments, and
 -- checks direct intake, unchanged Admin revision, no trial or later order.
 progress:=wm_access.wm_amendment_progress(n,x,y,z,e,rev);
 if progress is null or progress='null'::jsonb then
   if opening then return 'null'::jsonb;end if;
   raise insufficient_privilege;
 end if;
 scope_key:=(progress->>'scope')::uuid;head:=(progress->>'revision')::integer;
 if (progress->>'event'=e::text and progress->'adminRevision'=to_jsonb(rev) and head between 0 and 256
   and (progress->>'until')::bigint>floor(extract(epoch from clock_timestamp())*1000)) is not true
 then raise insufficient_privilege;end if;
 select a.batch_id into strict batch from wm_endpoint.amendment_scope a
 join wm_endpoint.admin_order_scope g on g.id=a.scope_id and g.event_id=a.prior_event and g.actor=a.actor
 where a.prior_event=e and a.actor=x and g.id=scope_key
   and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
   and g.starts_at<=clock_timestamp() and g.ends_at>clock_timestamp()
   and not exists(select from wm_endpoint.amendment_revocation r where r.batch_id=a.batch_id)
   and not exists(select from wm_endpoint.admin_order_revocation r where r.scope_id=g.id)
 for update of a,g;

 select w.source_id,w.snapshot,s.accepted_on,d.contract_sha256,d.supporting,v.admin_details,
   v.price_details,v.deposit_cents,v.verified_items->'Deposit Checked' as deposit_checked
 into strict src from wm_endpoint.signed_order w
 join sales_intake.signed_submission s on s.id=w.source_id and s.revision=w.source_version
 join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=s.id
 join sales_intake.rep_contract f on f.id=s.id and f.actor=s.rep
 join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor
   and v.session_id=f.session_id and v.digest=d.contract_sha256
 where w.root_id=z and w.event_id=e and w.order_version=1 for share of v,f;
 if src.accepted_on is null or not isfinite(src.accepted_on)
    or src.accepted_on>(clock_timestamp() at time zone 'Australia/Sydney')::date
    or jsonb_typeof(src.supporting) is distinct from 'object'
 then raise insufficient_privilege;end if;
 select count(*) into file_count from jsonb_object_keys(src.supporting);
 if file_count>4 or (select count(*) from sales_intake.support_review f where f.submission=src.source_id)<>file_count
 then raise insufficient_privilege;end if;
 -- Compare the actual private bytes against the exact signed and labelled hashes.
 select jsonb_agg(jsonb_build_object('id',f.id,'sha256',f.sha,'bytes',f.size) order by f.id)
 into files from (
   select c.id::text as id,octet_length(c.pdf) as size,encode(sha256(c.pdf),'hex') as sha,src.contract_sha256 as wanted
   from sales_intake.rep_contract c where c.id=src.source_id
   union all
   select d.submission::text||':'||d.label,octet_length(d.content),encode(sha256(d.content),'hex'),src.supporting->>d.label
   from sales_intake.support_review d where d.submission=src.source_id
     and d.label in ('PV Design','Meter Pic','Site Legend','Strata Approval')
 ) f where f.sha=f.wanted and f.size>0;
 if jsonb_array_length(files) is distinct from file_count+1 then raise insufficient_privilege;end if;
 -- Only the complete signed no-extras terms qualify for these five checks.
 -- ofpCents is the distinct OFP price. A deposit term proves no receipt.
 terms:=src.price_details;
 begin
   prices_ok:=(src.snapshot->>'paymentMethod' in ('Cash','Bank','Bank + Cash')
     and src.snapshot->'extras'='[]'::jsonb and src.deposit_checked='true'::jsonb
     and src.deposit_cents between 0 and 99999999999999
     and jsonb_typeof(terms)='object' and terms ?& price_keys and terms-price_keys='{}'::jsonb
     and (terms->'Payment Notes'='null'::jsonb or (jsonb_typeof(terms->'Payment Notes')='string'
       and terms->>'Payment Notes' ~ '[^[:space:]]' and length(terms->>'Payment Notes')<=1500))
     and not exists(select from unnest(array['priceCents','ofpCents','stcCents']) k
       where jsonb_typeof(src.snapshot->k) is distinct from 'number' or src.snapshot->>k !~ '^[0-9]{1,14}$')
     and not exists(select from jsonb_each(terms) where key<>'Payment Notes'
       and (jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,14}$'))
     and (terms->>'OFP Balance')::bigint=(src.snapshot->>'priceCents')::bigint-(src.snapshot->>'stcCents')::bigint
       -(terms->>'Discount Applied')::bigint-src.deposit_cents
     and (terms->>'Total Extras')::bigint=0 and (terms->>'Extras Included / Discount')::bigint=0
     and (terms->>'Extra Balance')::bigint=0 and terms->'Final OFP Balance'=terms->'OFP Balance') is true;
 exception when data_exception then prices_ok:=false;
 end;
 -- Match the signed-row projection and supplied() without returning contact values.
 foreach field_id in array wm_endpoint.amendment_items() loop
   if field_id=any(price_ids) then
     if prices_ok then available:=array_append(available,field_id);end if;
     continue;
   end if;
   val:=case field_id when 'field-Site Type' then src.snapshot->'site'
      when 'field-System Type' then src.snapshot->'systemType'
      else src.admin_details->substr(field_id,7) end;
   if jsonb_typeof(val)='string' and length(val#>>'{}') between 1 and 300
      and lower(btrim(val#>>'{}',whitespace)) not in ('','not given','not supplied','optional · not supplied',
        'not selected','not used','awaiting','select yes or no','no instructions recorded',
        'unknown','n/a','not applicable','unavailable','-','—')
      and (field_id<>'field-Site Type' or val#>>'{}' in ('Residential','Commercial'))
      and (field_id<>'field-System Type' or val#>>'{}' in ('PV Only','Battery Only','Cabinet Only','EV Only',
        'PV + Battery','PV + EV','Battery + EV','Cabinet + PV','Cabinet + EV','PV + Battery + EV','Cabinet + PV + EV'))
   then available:=array_append(available,field_id);end if;
 end loop;
 if exists(select from wm_endpoint.amendment_step k where k.batch_id=batch
     and k.command->>'itemId'=any(wm_endpoint.amendment_items())
     and not (k.command->>'itemId'=any(available))
     and (k.command->>'action'='correction-create' or k.command->>'state'='Checked'))
 then raise insufficient_privilege;end if;
 if not opening then
   if batch<>expected_batch or head<>expected_revision or head>=256
     or progress->'finalized' is distinct from 'false'::jsonb or progress->>'stage' is distinct from 'assessment'
     or exists(select from wm_endpoint.amendment_document d where d.batch_id=batch)
     or exists(select from wm_endpoint.amendment_step k where k.batch_id=batch and k.source_sha<>stamp)
     or cmd->'revision' is distinct from to_jsonb(head)
   then raise insufficient_privilege;end if;
   if head=0 then
     if cmd<>jsonb_build_object('action','review-start','revision',0) then raise insufficient_privilege;end if;
   elsif (item=any(available)) is not true and
     (item=any(price_ids) or cmd->>'action' is distinct from 'review-answer' or cmd->>'state' is distinct from 'Needs Fix') then
     raise insufficient_privilege;
   elsif cmd->>'action'='review-draft' then
     if cmd<>jsonb_build_object('action','review-draft','revision',head,'itemId',item,
       'note','Match removed; current review required.') then raise insufficient_privilege;end if;
   elsif cmd->>'action'='correction-create' then
     if jsonb_typeof(cmd->'request') is distinct from 'string' or length(cmd->>'request') not between 1 and 1500
       or cmd<>jsonb_build_object('action','correction-create','revision',head,'itemId',item,
          'request',btrim(cmd->>'request',whitespace),'confirmed',true,'assignedTo','Rep')
     then raise insufficient_privilege;end if;
   elsif cmd->>'action'='correction-resolve' then
     -- The locked insert trigger independently binds the original request
     -- and latest reply, and rejects extra keys, wrong types or stale state.
     if jsonb_typeof(cmd->'resolution') is distinct from 'string'
       or length(cmd->>'resolution') not between 1 and 1500
       or cmd->>'resolution'<>btrim(cmd->>'resolution',whitespace)
     then raise insufficient_privilege;end if;
   elsif cmd->>'action' is distinct from 'review-answer' or jsonb_typeof(cmd->'itemId') is distinct from 'string' then
     raise insufficient_privilege;
   elsif cmd->>'state'='Needs Fix' then
     if cmd-array['action','revision','itemId','state','note','cause']<>'{}'::jsonb
       or coalesce(cmd->>'cause','') not in ('Rep Submission','Later Change','Review Correction')
       or jsonb_typeof(cmd->'note') is distinct from 'string' or btrim(cmd->>'note',whitespace)=''
       or length(cmd->>'note')>2000
     then raise insufficient_privilege;end if;
   elsif cmd->>'state'='Checked' then
     if cmd-array['action','revision','itemId','state','documentId','location','referenceMethod']<>'{}'::jsonb
       or cmd->>'documentId' is distinct from src.source_id::text
       or coalesce(cmd->>'location','') !~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
       or cmd->>'referenceMethod' is distinct from 'source-reference'
     then raise insufficient_privilege;end if;
   else raise insufficient_privilege;
   end if;
   head:=head+1;
   insert into wm_endpoint.amendment_step(batch_id,revision,step_id,source_sha,command,recorded_at)
   values(batch,head,gen_random_uuid(),stamp,cmd,date_trunc('milliseconds',clock_timestamp()));
 end if;
 if exists(select from wm_endpoint.amendment_step k where k.batch_id=batch and octet_length(k.command::text)>49152)
 then raise insufficient_privilege;end if;
 select coalesce(jsonb_agg(jsonb_build_object('revision',k.revision,'command',k.command,'step_id',k.step_id,
   'source_sha',k.source_sha,'recorded_at',k.recorded_at) order by k.revision),'[]'::jsonb)
 into steps from wm_endpoint.amendment_step k where k.batch_id=batch;
 threads:=wm_endpoint.amendment_threads(batch);
 packet:=jsonb_build_object('event',e,'scope',scope_key,'batch',batch,'adminRevision',rev,'until',progress->'until',
   'acceptedOn',to_char(src.accepted_on,'YYYY-MM-DD'),'files',files,'steps',steps,
   'history',wm_endpoint.amendment_history(z,e),'available',available);
 -- Reserve a reply, resolution and fresh check for each pending item.
 select count(*),count(*) filter(where not exists(
   select from wm_endpoint.amendment_response f where f.step_id=c.step_id))
 into pending_count,unanswered from wm_endpoint.amendment_open_correction c where c.batch_id=batch;
 if jsonb_array_length(steps)<>head or octet_length(convert_to(packet::text,'UTF8'))>786000
    or octet_length(threads::text)+12000*unanswered>262144
    or (not opening and (head+2*pending_count>256 or octet_length(packet::text)+14000*pending_count>786000))
 then raise insufficient_privilege;end if;
 packet:=packet||jsonb_build_object('threads',threads);
 -- The progress reader validates item IDs and journal transitions again after
 -- insertion. Any mismatch rolls the step back with the enclosing transaction.
 later:=wm_access.wm_amendment_progress(n,x,y,z,e,rev);
 if later->'event' is distinct from progress->'event' or later->'scope' is distinct from progress->'scope'
   or later->'adminRevision' is distinct from progress->'adminRevision'
   or later->'revision' is distinct from to_jsonb(head) or later->'until' is distinct from progress->'until'
   or (opening and later is distinct from progress)
   or not exists(select from wm_endpoint.amendment_scope a where a.batch_id=batch and a.scope_id=scope_key
     and a.actor=x and a.prior_event=e and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
     and not exists(select from wm_endpoint.amendment_revocation r where r.batch_id=a.batch_id))
   or (later->>'until')::bigint<=floor(extract(epoch from clock_timestamp())*1000)
 then raise insufficient_privilege;end if;
 return packet;
exception when no_data_found or too_many_rows or data_exception or integrity_constraint_violation then
 raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_amendment_step(text,uuid,uuid,uuid,uuid,integer,uuid,integer,text,jsonb)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
