-- Server-only progress for an already opened Admin order. Counts are not
-- authority to prepare or apply a change. No execution grant or enrollment.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
-- Keep the original session and both separate reader permissions. The STC
-- reader revalidates the current Grid stage, Admin order and live scopes.
create function wm_endpoint.amendment_stc_read(n text,x uuid,y uuid,z uuid,e uuid,rev integer) returns jsonb
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $read$
declare current_stc jsonb;proof jsonb;
begin
 if session_user<>'wm_preview_app' or (select count(*) from pg_proc p where
    p.proowner='postgres'::regrole and p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
    and has_function_privilege(session_user,p.oid,'execute')
    and (p.oid,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')) in (
      (to_regprocedure('wm_access.wm_staff_stc(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)'),
       '0ca789937529243b446364c506e8f5f568c2fe1a1d4e36bc7976f63ff676072a'),
      (to_regprocedure('wm_access.wm_staff_grid(text,uuid,uuid,uuid,uuid,integer,text,text,uuid,jsonb)'),
       '691ef1511081b63149025575a7749daa050472371bd775d767994f5b373a3555')))<>2
 then return 'null'::jsonb;end if;
 current_stc:=wm_access.wm_staff_stc(n,x,y,z,e,rev,'read',null,null,null);
 if current_stc->>'lockedAt' is null then return 'null'::jsonb;end if;
 proof:=wm_endpoint.amendment_stc_source(e);
 if (current_stc->>'source' ~ '^[a-f0-9]{64}$' and current_stc->'lastId'=proof->'lock'
   and current_stc->'reference'=proof->'reference' and current_stc->'evidence'=proof->'evidence'
   and current_stc->'reviewedPage'=proof->'reviewedPage'
   and current_stc->'proof'=jsonb_build_object('id',proof->'id','filename',proof->'filename','digest',proof->'sha256'))
   is not true then return 'null'::jsonb;end if;
 return jsonb_build_object('source',current_stc->'source','metadata',proof);
exception when insufficient_privilege then return 'null'::jsonb;
end$read$;
revoke all on function wm_endpoint.amendment_stc_read(text,uuid,uuid,uuid,uuid,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
do $install$begin execute replace($src$
create function wm_access.wm_amendment_progress(n text,x uuid,y uuid,z uuid,e uuid,rev integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare
 who record;src record;step record;doc record;packet record;
 scope_key uuid;batch uuid;cutoff timestamptz;start_id uuid;baseline text;
 head integer:=0;finalized boolean:=false;stage text:='assessment';
 matched text[]:='{}';pending jsonb:='{}';strata text;
 stc_last jsonb:='{}';stc_read jsonb;
 answers text[]:='{}';targets text[]:='{}';edits uuid[]:='{}';snapshot jsonb;
 cmd jsonb;item text;proof jsonb;acceptance jsonb;proposed_value text;proposals text[]:='{}';
 -- Match String.trim() in the signed review model, including pasted whitespace.
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
 -- Same rubric IDs as public/order-review-policy.js. A second answer for
 -- the same item replaces that answer, without increasing coverage.
 rubric constant text[]:=array[
   'field-Legal Name','client-address','signed-status','field-Email 1','field-Contact 1',
   'field-Site Type','field-System Type','field-Phase Type','field-Roof Type','field-Height',
   'field-NMI','field-Building Type','field-Strata Managed','inspection-done',
   'grid-approval','pv-design','battery-location','ev-location',
   'pv-match','battery-match','racking-match','extra-product-match',
   'stc-correct','stc-electrician','stc-product','stc-client','stc-site',
   'inventory-system-size','inventory-battery-size','inventory-panels','inventory-inverters',
   'inventory-battery','inventory-racking','inventory-extra','price-Total Price','price-OFP Balance',
   'price-Extra Balance','price-Deposit','final-balance','extras-given','extras-match',
   'mandatory-documents','other-documents','field-Site Instructions / Rep Advice','final-admin'];
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
   or n is null or n !~ '^[a-f0-9]{64}$' or x is null or y is null or z is null or e is null
   or rev is null or rev<0 then raise insufficient_privilege;end if;
 -- Lock in writer order. Never enumerate another manager's batches.
 perform 1 from wm_endpoint.root r where r.id=z and exists(
   select from wm_endpoint.amendment_scope b join wm_endpoint.signed_order w on w.event_id=b.prior_event
   where b.actor=x and b.prior_event=e and w.root_id=r.id and w.order_version=1
     and b.starts_at<=clock_timestamp() and b.ends_at>clock_timestamp()
     and not exists(select from wm_endpoint.amendment_revocation v where v.batch_id=b.batch_id))
 for update;
 if not found then return 'null'::jsonb;end if;
 -- No implicit selection when a manager has two live assignments.
 for who in
   select b.batch_id,g.id,least(b.ends_at,g.ends_at,t.expires_at,t.provider_expires_at,h.not_after) as expires
   from wm_endpoint.amendment_scope b
   join wm_endpoint.admin_order_scope g on g.id=b.scope_id and g.actor=b.actor and g.event_id=b.prior_event
   join wm_endpoint.member m on m.actor=g.actor and m.active and m.department='management'
   join wm_access.session t on t.user_id=m.actor and t.retired_at is null
   join wm_access.reviewer r on r.user_id=m.actor and r.active and r.role='management' and r.version=t.grant_version
   join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
   join auth.sessions h on h.id=t.provider_id and h.user_id=u.id
   where b.prior_event=e and b.actor=x and t.id=n and t.provider_id=y
     and b.starts_at<=clock_timestamp() and b.ends_at>clock_timestamp()
     and g.starts_at<=clock_timestamp() and g.ends_at>clock_timestamp()
     and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
     and (h.not_after is null or h.not_after>clock_timestamp())
     and (u.banned_until is null or u.banned_until<=clock_timestamp())
     and not exists(select from wm_endpoint.admin_order_revocation v where v.scope_id=g.id)
     and not exists(select from wm_endpoint.amendment_revocation v where v.batch_id=b.batch_id)
   for update of b,g for share of m,t,r,u,h
 loop
   if batch is not null then return 'null'::jsonb;end if;
   batch:=who.batch_id;scope_key:=who.id;cutoff:=who.expires;
 end loop;
 if batch is null then return 'null'::jsonb;end if;
 -- An unresolved correction belongs to the order, not to a renewable grant.
 if exists(select from wm_endpoint.amendment_open_correction c where c.root_id=z and c.batch_id<>batch)
 then return 'null'::jsonb;end if;
 select i.source_id,i.source_version,w.snapshot,d.contract_sha256,sub.accepted_on
 into src from wm_endpoint.first_direct_intake i join wm_endpoint.signed_order w using(event_id)
 join sales_intake.sale s on s.root_id=i.root_id and s.sale_id=i.sale_id and s.client_id=i.client_id
 join sales_intake.signed_submission sub on sub.id=i.source_id and sub.sale_id=i.sale_id and sub.revision=i.source_version
 join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=w.source_id
 join wm_endpoint.admin_correction_origin o on o.event_id=w.event_id and o.root_id=i.root_id
    and o.submission=i.source_id and o.contract_sha256=d.contract_sha256
 where i.root_id=z and i.event_id=e and i.order_version=1 and i.approval_path='direct'
   and w.root_id=z and w.order_version=1 and w.source_version=i.source_version
   and w.snapshot->>'kind'='Approved Submission' and w.snapshot->'outstanding'='[]'::jsonb
   and w.snapshot->'extras'='[]'::jsonb
   and s.lead_id ~ '[^[:space:]]'
   and not exists(select from unnest(array[s.sale_id::text,s.client_id::text,s.lead_id::text]) ident
     where btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG|PL)-9000[0-9]{3}$)')
   and not exists(select from sales_intake.qa_monday_preflight p where p.lead_id=s.lead_id or p.client_id=s.client_id)
   and not exists(select from wm_endpoint.admin_final_scope f join wm_endpoint.signed_order w2 using(event_id)
     where w2.root_id=z)
   and not exists(select from wm_endpoint.signed_order w2 where w2.root_id=z and w2.event_id<>e)
   and not exists(select from wm_endpoint.job_fact f where f.root_id=z and f.verified
     and f.kind in ('booking','schedule','completion','signoff','release'))
 for share of s;
 if not found then return 'null'::jsonb;end if;
 if not exists(select from wm_endpoint.admin_order_event h where h.event_id=e
   having count(*)=rev and coalesce(max(h.revision),0)=rev)
   or exists(select from wm_endpoint.amendment_receipt a where a.prior_event=e)
 then raise insufficient_privilege;end if;
 snapshot:=src.snapshot;
 for step in select * from wm_endpoint.amendment_step k where k.batch_id=batch order by k.revision loop
   cmd:=step.command;item:=cmd->>'itemId';
   if item in ('stc-correct','stc-electrician','stc-product','stc-client','stc-site') then
     stc_last:=stc_last||jsonb_build_object(item,cmd);
   end if;
   if step.revision<>head+1 or cmd->'revision' is distinct from to_jsonb(head)
     or (head>0 and step.source_sha is distinct from baseline)
     or (head=0) is distinct from (cmd->>'action'='review-start')
   then raise insufficient_privilege;end if;
   case cmd->>'action'
   when 'review-start' then
     start_id:=step.step_id;baseline:=step.source_sha;
   when 'review-answer' then
     if finalized or (item=any(rubric)) is not true
       or coalesce(cmd->>'state','') not in ('Checked','Not Applicable','Needs Fix')
     then raise insufficient_privilege;end if;
     if item=any(wm_endpoint.amendment_items()) then
       if pending ? item then raise insufficient_privilege;end if;
       matched:=array_remove(matched,item);
       if item='field-Strata Managed' and cmd->>'state'<>'Needs Fix' then
         strata:=coalesce(strata,wm_endpoint.amendment_strata(e,src.source_id));
         if not wm_endpoint.amendment_strata_match(strata,src.source_id,cmd,head)
         then raise insufficient_privilege;end if;
         matched:=array_append(matched,item);
       elsif item in ('extras-given','extras-match') and cmd->>'state'<>'Needs Fix' then
         if not wm_endpoint.amendment_extras_match(e,src.source_id,cmd,head) then raise insufficient_privilege;end if;
         matched:=array_append(matched,item);
       elsif item=any(wm_endpoint.amendment_equipment_items()) and cmd->>'state'<>'Needs Fix' then
         if not wm_endpoint.amendment_equipment_match(e,src.source_id,cmd,head) then raise insufficient_privilege;end if;
         matched:=array_append(matched,item);
       elsif cmd->>'state'='Checked' then matched:=array_append(matched,item);end if;
     end if;
     if not item=any(answers) then answers:=array_append(answers,item);end if;
   when 'review-draft' then
     if finalized or (item=any(matched)) is not true or cmd<>jsonb_build_object('action','review-draft','revision',head,
       'itemId',item,'note','Match removed; current review required.')
     then raise insufficient_privilege;end if;
     answers:=array_remove(answers,item);matched:=array_remove(matched,item);
   when 'correction-create' then
     if finalized or pending ? item or not exists(select from wm_endpoint.amendment_correction c
       where c.root_id=z and c.batch_id=batch and c.prior_event=e and c.scope_id=scope_key and c.item_id=item
         and c.step_id=step.step_id and c.actor=x and c.recorded_at=step.recorded_at
         and cmd=jsonb_build_object('action','correction-create','revision',head,'itemId',item,
           'request',c.request,'confirmed',true,'assignedTo','Rep'))
     then raise insufficient_privilege;end if;
     answers:=array_remove(answers,item);matched:=array_remove(matched,item);
     pending:=pending||jsonb_build_object(item,step.step_id);
   when 'correction-resolve' then
     if finalized or not exists(select from wm_endpoint.amendment_resolution r
       where r.step_id=(pending->>item)::uuid and r.resolution_step=step.step_id
         and cmd=jsonb_build_object('action','correction-resolve','revision',head,'itemId',item,
           'correctionId',r.step_id,'responseSequence',r.response_sequence,'resolution',cmd->>'resolution','confirmed',true))
     then raise insufficient_privilege;end if;
     -- Resolution never restores the removed answer.
     pending:=pending-item;
   when 'review-finalise' then
     if finalized or cardinality(answers)<>45 then raise insufficient_privilege;end if;
     finalized:=true;
   when 'review-request-change' then
     proposed_value:=btrim(cmd->>'value',whitespace);
     if not finalized or item is null or item not in ('field-NMI','field-Site Type') or item=any(targets)
       or jsonb_typeof(cmd->'value') is distinct from 'string' or proposed_value=''
       or jsonb_typeof(cmd->'reason') is distinct from 'string' or btrim(cmd->>'reason',whitespace)=''
     then raise insufficient_privilege;end if;
     targets:=array_append(targets,item);edits:=array_append(edits,step.step_id);
     proposals:=array_append(proposals,proposed_value);
     snapshot:=jsonb_set(snapshot,case when item='field-NMI' then array['nmi'] else array['site'] end,
       to_jsonb(proposed_value));
     stage:='proposed';
   else raise insufficient_privilege;
   end case;
   head:=step.revision;
 end loop;
 -- Replay the complete journal before removing a superseded match. Earlier
 -- undo and resolution steps remain valid historical transitions.
 if stc_last<>'{}'::jsonb then
   stc_read:=wm_endpoint.amendment_stc_read(n,x,y,z,e,rev);
   if stc_read='null'::jsonb then return 'null'::jsonb;end if;
   for item,cmd in select key,value from jsonb_each(stc_last) loop
     if cmd->>'state'='Checked' and not wm_endpoint.amendment_stc_match(
       stc_read->'metadata',src.source_id,cmd,(cmd->>'revision')::integer) then
       if finalized then return 'null'::jsonb;end if;
       answers:=array_remove(answers,item);
     end if;
   end loop;
 end if;
 if pending is distinct from (select coalesce(jsonb_object_agg(c.item_id,c.step_id),'{}'::jsonb)
       from wm_endpoint.amendment_open_correction c where c.root_id=z)
   or (finalized and wm_endpoint.amendment_blocked(z,batch))
 then raise insufficient_privilege;end if;
 select d.file_id,d.file_sha,d.revision,d.stored_at,encode(sha256(d.pdf),'hex') as actual
 into doc from wm_endpoint.amendment_document d where d.batch_id=batch;
 if found then
   if stage<>'proposed' or doc.revision<>head or doc.file_sha<>doc.actual or doc.file_sha=src.contract_sha256
     or doc.stored_at>clock_timestamp() then raise insufficient_privilege;end if;
   stage:='uploaded';
 end if;
 select a.*,v.viewed_at into packet from wm_endpoint.amendment_evidence a
 left join wm_endpoint.amendment_view v on v.batch_id=a.batch_id and v.view_id=a.view_id
 where a.batch_id=batch;
 if found then
   proof:=packet.assessment::jsonb;acceptance:=proof->'acceptance';
   if (stage='uploaded' and packet.prior_event=e and packet.actor=x and packet.scope_id=scope_key
      and packet.file_id=doc.file_id and packet.file_sha=doc.file_sha and packet.review_id=start_id
      and packet.viewed_at between doc.stored_at and packet.saved_at and packet.saved_at<=clock_timestamp()
      and packet.fingerprint=encode(sha256(convert_to(packet.assessment::text,'UTF8')),'hex')
      and proof->>'batchId'=batch::text and proof->>'eventId'=e::text and proof->>'scopeId'=scope_key::text
      and proof->>'confirmedBy'=x::text and proof->>'originalDigest'=src.contract_sha256
      and proof->>'sourceId'=src.source_id::text and proof->'sourceVersion'=to_jsonb(src.source_version)
      and proof#>>'{review,id}'=start_id::text and proof#>>'{review,finalizedBy}'=x::text
      and jsonb_array_length(proof->'edits')=cardinality(edits)
      and not exists(select from generate_subscripts(edits,1) j where
        proof->'edits'->(j-1)->>'id' is distinct from edits[j]::text or
        proof->'edits'->(j-1)->>'itemId' is distinct from targets[j] or
        proof->'edits'->(j-1)->>'value' is distinct from proposals[j])
      and proof->'changeIds'=to_jsonb(edits) and proof#>>'{file,id}'=doc.file_id::text
      and proof#>>'{file,sha256}'=doc.file_sha and acceptance->>'id'=packet.acceptance_id::text
      and acceptance->>'viewId'=packet.view_id::text and acceptance->>'fileId'=doc.file_id::text
      and acceptance->>'digest'=doc.file_sha and acceptance->>'reviewId'=start_id::text
      and acceptance->'verified'='true'::jsonb and acceptance->>'verifiedBy'=x::text
      and acceptance->>'scopeId'=scope_key::text and acceptance->>'eventId'=e::text
      and acceptance->>'batchId'=batch::text and acceptance->'changeIds'=to_jsonb(edits)
      and acceptance->'snapshot'=snapshot and acceptance->>'reference' ~ '[^[:space:]]'
      and acceptance->>'signedOn' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and (acceptance->>'signedOn')::date between src.accepted_on and (clock_timestamp() at time zone 'Australia/Sydney')::date
   ) is not true then raise insufficient_privilege;end if;
   stage:='prepared';
 end if;
 if exists(select from wm_endpoint.admin_order_revocation v where v.scope_id=scope_key)
   or exists(select from wm_endpoint.amendment_revocation v where v.batch_id=batch)
   or exists(select from wm_endpoint.admin_final_scope f join wm_endpoint.signed_order w using(event_id) where w.root_id=z)
   or exists(select from wm_endpoint.job_fact f where f.root_id=z and f.verified
     and f.kind in ('booking','schedule','completion','signoff','release'))
   or clock_timestamp()>=cutoff
 then raise insufficient_privilege;end if;
 return jsonb_build_object('event',e,'adminRevision',rev,'scope',scope_key,
   'until',floor(extract(epoch from cutoff)*1000)::bigint,
   'revision',head,'answered',cardinality(answers),'finalized',finalized,'proposed',cardinality(edits),'stage',stage);
exception when data_exception then raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_amendment_progress(text,uuid,uuid,uuid,uuid,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
