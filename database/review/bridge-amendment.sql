-- Review only. Install after cross-bridge-release.sql, before allowing a
-- trusted writer to append amendments. No acceptance, release or access grant.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
-- An Admin assignment alone cannot authorise an amendment. No rows are
-- created by this migration. A revoked batch can never be recycled.
create table wm_endpoint.amendment_scope(
 batch_id uuid primary key, scope_id uuid not null, prior_event uuid not null, actor uuid not null,
 starts_at timestamptz not null, ends_at timestamptz not null,
 check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(batch_id,scope_id,prior_event,actor),
 foreign key(scope_id,prior_event,actor) references wm_endpoint.admin_order_scope(id,event_id,actor)
);
create table wm_endpoint.amendment_revocation(
 batch_id uuid primary key references wm_endpoint.amendment_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
create table wm_endpoint.amendment_step(
 batch_id uuid not null references wm_endpoint.amendment_scope,
 revision integer not null check(revision>0), step_id uuid not null unique,
 source_sha text not null check(source_sha ~ '^[a-f0-9]{64}$'),
 command jsonb not null check(jsonb_typeof(command)='object' and command->>'action' in
   ('review-start','review-answer','review-draft','correction-create','correction-resolve','review-finalise','review-request-change')),
 recorded_at timestamptz not null check(isfinite(recorded_at)),
 journal_no bigint generated always as identity unique,
 primary key(batch_id,revision)
);
alter table wm_endpoint.amendment_step enable row level security;
revoke all on wm_endpoint.amendment_step from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_step before update or delete on wm_endpoint.amendment_step
 for each row execute function wm_endpoint.preserve_bridge_source();
-- One open request per checklist item. Revoking a reviewer or assigning a
-- new batch cannot close it. Each resolution points back to its own request.
create function wm_endpoint.amendment_items() returns text[]
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $items$
 select array['field-Legal Name','client-address','signed-status','field-Email 1','field-Contact 1','field-Site Type','field-System Type',
   'field-Phase Type','field-Roof Type','field-Height','field-NMI','field-Building Type','field-Strata Managed',
   'inspection-done','grid-approval','pv-design','battery-location','ev-location','pv-match','battery-match','racking-match','extra-product-match',
   'stc-correct','stc-electrician','stc-product','stc-client','stc-site',
   'price-Total Price','price-OFP Balance','price-Extra Balance','price-Deposit','final-balance',
   'extras-given','extras-match','mandatory-documents','field-Site Instructions / Rep Advice']
$items$;
revoke all on function wm_endpoint.amendment_items()
 from public,anon,authenticated,service_role,wm_preview_app;
create table wm_endpoint.amendment_correction(
 root_id uuid not null references wm_endpoint.root(id),
 item_id text not null check(item_id=any(wm_endpoint.amendment_items())),
 prior_event uuid not null references wm_endpoint.signed_order(event_id),
 batch_id uuid not null,step_id uuid primary key references wm_endpoint.amendment_step(step_id),
 scope_id uuid not null,actor uuid not null,rep uuid not null references wm_endpoint.member(actor),
 request text not null check(length(request) between 1 and 1500),recorded_at timestamptz not null,
 check(actor<>rep),
 foreign key(batch_id,scope_id,prior_event,actor) references wm_endpoint.amendment_scope(batch_id,scope_id,prior_event,actor)
);
create index amendment_correction_root on wm_endpoint.amendment_correction(root_id);
alter table wm_endpoint.amendment_correction enable row level security;
revoke all on wm_endpoint.amendment_correction from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_correction before update or delete on wm_endpoint.amendment_correction
 for each row execute function wm_endpoint.preserve_bridge_source();
create table wm_endpoint.amendment_resolution(
 step_id uuid primary key references wm_endpoint.amendment_correction(step_id),
 resolution_step uuid not null unique references wm_endpoint.amendment_step(step_id),
 response_sequence integer not null check(response_sequence>0)
);
alter table wm_endpoint.amendment_resolution enable row level security;
create trigger keep_amendment_resolution before update or delete on wm_endpoint.amendment_resolution
 for each row execute function wm_endpoint.preserve_bridge_source();
create view wm_endpoint.amendment_open_correction with (security_invoker=true,security_barrier=true) as
 select c.* from wm_endpoint.amendment_correction c where not exists(
   select from wm_endpoint.amendment_resolution r where r.step_id=c.step_id);
revoke all on wm_endpoint.amendment_resolution,wm_endpoint.amendment_open_correction
 from public,anon,authenticated,service_role,wm_preview_app;
create table wm_endpoint.amendment_document(
 batch_id uuid primary key, revision integer not null, file_id uuid not null unique,
 pdf bytea not null check(octet_length(pdf) between 100 and 8388608 and substring(pdf from 1 for 5)=convert_to('%PDF-','UTF8')),
 file_sha text not null check(file_sha=encode(sha256(pdf),'hex')),
 stored_at timestamptz not null default clock_timestamp(),
 foreign key(batch_id,revision) references wm_endpoint.amendment_step,
 unique(batch_id,file_id,file_sha)
);
create table wm_endpoint.amendment_view(
 view_id uuid primary key, batch_id uuid not null references wm_endpoint.amendment_document,
 session_digest text not null check(session_digest ~ '^[0-9a-f]{64}$'),
 page integer not null check(page between 1 and 500),
 viewed_at timestamptz not null default clock_timestamp(),
 unique(view_id,batch_id)
);
alter table wm_endpoint.amendment_document enable row level security;
alter table wm_endpoint.amendment_view enable row level security;
revoke all on wm_endpoint.amendment_document,wm_endpoint.amendment_view
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_document before update or delete on wm_endpoint.amendment_document
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger keep_amendment_view before update or delete on wm_endpoint.amendment_view
 for each row execute function wm_endpoint.preserve_bridge_source();
-- JSON retains key order for the existing review signature. Never store
-- session credentials, source blobs or unfiltered HTTP inputs in this packet.
create table wm_endpoint.amendment_evidence(
 batch_id uuid primary key, scope_id uuid not null, prior_event uuid not null, actor uuid not null,
 review_id uuid not null, file_id uuid not null unique, acceptance_id uuid not null unique,
 assessment json not null check(json_typeof(assessment)='object'),
 fingerprint text not null check(fingerprint=encode(sha256(convert_to(assessment::text,'UTF8')),'hex')),
 file_sha text not null,view_id uuid not null,
 foreign key(batch_id,file_id,file_sha) references wm_endpoint.amendment_document(batch_id,file_id,file_sha),
 foreign key(view_id,batch_id) references wm_endpoint.amendment_view(view_id,batch_id),
 saved_at timestamptz not null default clock_timestamp(),
 foreign key(batch_id,scope_id,prior_event,actor) references wm_endpoint.amendment_scope(batch_id,scope_id,prior_event,actor),
 unique(batch_id,scope_id,prior_event,actor,review_id,file_id,file_sha,acceptance_id)
);
alter table wm_endpoint.amendment_scope enable row level security;
alter table wm_endpoint.amendment_revocation enable row level security;
alter table wm_endpoint.amendment_evidence enable row level security;
revoke all on wm_endpoint.amendment_scope,wm_endpoint.amendment_revocation,wm_endpoint.amendment_evidence
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_scope before update or delete on wm_endpoint.amendment_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger keep_amendment_revocation before update or delete on wm_endpoint.amendment_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger keep_amendment_evidence before update or delete on wm_endpoint.amendment_evidence
 for each row execute function wm_endpoint.preserve_bridge_source();
-- The private writer records an immutable link to the verified file and the
-- existing review history. No raw document, session token or browser grant.
create table wm_endpoint.amendment_receipt(
 event_id uuid primary key references wm_endpoint.signed_order(event_id),
 prior_event uuid unique not null references wm_endpoint.signed_order(event_id),
 scope_id uuid not null, actor uuid not null references wm_endpoint.member(actor),
 review_id uuid not null, batch_id uuid unique not null,
 change_ids uuid[] not null check(cardinality(change_ids) between 1 and 2
   and array_position(change_ids,null) is null and (cardinality(change_ids)=1 or change_ids[1]<>change_ids[2])),
 file_id uuid unique not null,
 file_sha text not null check(file_sha ~ '^[a-f0-9]{64}$'),
 acceptance_id uuid unique not null, signed_on date not null check(isfinite(signed_on)),
 recorded_at timestamptz not null default clock_timestamp(),
 check(event_id<>prior_event),
 foreign key(batch_id,scope_id,prior_event,actor,review_id,file_id,file_sha,acceptance_id)
   references wm_endpoint.amendment_evidence(batch_id,scope_id,prior_event,actor,review_id,file_id,file_sha,acceptance_id)
);
alter table wm_endpoint.amendment_receipt enable row level security;
revoke all on wm_endpoint.amendment_receipt from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_receipt before update or delete on wm_endpoint.amendment_receipt
 for each row execute function wm_endpoint.preserve_bridge_source();
-- Private item-to-document IDs only. Recheck the receipt and evidence when
-- clearing a hold as well as on the assigned manager's read and write.
create function wm_endpoint.amendment_support_sources(ev uuid) returns jsonb
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $sources$
declare
 r record;labels text[];eligible jsonb:='{}';valid text[]:='{}';v record;
 sold text[];system_type text;required text[]:=array['Identification','Electricity Bill'];
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 select s.id,s.snapshot,s.rep,f.session_id,b.supporting,h.admin_details,h.verified_items,h.nmi_source,
   to_jsonb(h)->'inspection_choices' as inspection
 into strict r from wm_endpoint.first_direct_intake i
 join wm_endpoint.bridge_sales_documents b on b.event_id=i.event_id and b.submission=i.source_id
 join wm_endpoint.admin_correction_origin c on c.event_id=i.event_id and c.root_id=i.root_id
   and c.submission=i.source_id and c.contract_sha256=b.contract_sha256
 join sales_intake.sale l on l.sale_id=i.sale_id and l.root_id=i.root_id and l.client_id=i.client_id
 join sales_intake.signed_submission s on s.id=i.source_id and s.sale_id=l.sale_id and s.revision=i.source_version
 join sales_intake.staff_qualified_deal q on q.lead_id=l.lead_id and q.actor=s.rep and q.client_id=i.client_id
 join sales_intake.staff_lead_origin o on o.lead_id=q.lead_id and o.actor=q.actor and o.request_id=q.creation_id
 join sales_intake.rep_contract f on f.id=s.id and f.actor=s.rep
 join sales_intake.pdf_attestation p on p.submission=s.id and p.reviewer=s.rep
   and p.session_id=f.session_id and p.accepted_on=s.accepted_on
 join sales_intake.rep_verification h on h.submission=f.id and h.actor=f.actor
   and h.session_id=f.session_id and h.digest=b.contract_sha256
 where i.event_id=ev and i.order_version=1 and i.approval_path='direct'
   and c.provenance='Staff direct receipt '||i.receipt_id::text||' from qualification '||q.event_id::text
   and p.confirmations='{"signature":true,"productsQuantities":true,"customerSite":true,"prices":true,"revisionAmendments":true}'::jsonb;
 select array_agg(d.label order by d.label) into labels from sales_intake.support_review d
 where d.submission=r.id and d.actor=r.rep and d.session_id=r.session_id
   and d.digest=r.supporting->>d.label and d.digest=encode(sha256(d.content),'hex');
 for v in select * from (values ('Legal Name',r.admin_details->'Legal Name'),('Location',r.snapshot->'location'),
   ('Suburb',r.admin_details->'Suburb'),('Postcode',r.admin_details->'Postcode')) supplied(k,val) loop
   if r.verified_items->v.k='true'::jsonb and jsonb_typeof(v.val)='string' and length(v.val#>>'{}') between 1 and 300
     and lower(btrim(v.val#>>'{}',whitespace)) not in ('','not given','not supplied','optional · not supplied',
       'not selected','not used','awaiting','select yes or no','no instructions recorded',
       'unknown','n/a','not applicable','unavailable','-','—')
   then valid:=array_append(valid,v.k);end if;
 end loop;
 if 'Legal Name'=any(valid) and 'Identification'=any(labels) then
   eligible:=jsonb_build_object('field-Legal Name',jsonb_build_array(r.id::text||':Identification'));
 end if;
 if valid @> array['Location','Suburb','Postcode'] and labels && array['Identification','Electricity Bill'] then
   eligible:=eligible||jsonb_build_object('client-address',(select jsonb_agg(r.id::text||':'||k)
     from unnest(labels) k where k in ('Identification','Electricity Bill')));
 end if;
 if 'Electricity Bill'=any(labels) and jsonb_typeof(r.snapshot->'nmi')='string'
   and r.snapshot->>'nmi' ~ '^[0-9]{10}$' and translate(r.snapshot->>'nmi',left(r.snapshot->>'nmi',1),'')<>''
   and r.verified_items->'Grid Provider'='true'::jsonb
   and (r.nmi_source='Signed Contract' or (r.nmi_source in ('PV Design','Meter Pic','Site Legend') and r.nmi_source=any(labels)))
 then eligible:=eligible||jsonb_build_object('field-NMI',jsonb_build_array(r.id::text||':Electricity Bill'));end if;
 -- The rep report only enables a manual comparison. Require a distinct
 -- Site Legend from this submission. No remote, waiver or booking inference.
 if r.inspection='{"site":"Visit Done","remote":[]}'::jsonb
   and r.verified_items @> '{"Site Visit":true,"Remote Site Visit":true,"Visit notes or confirmed not required":true}'::jsonb
   and jsonb_typeof(r.admin_details->'Site Visit Notes')='string'
   and length(r.admin_details->>'Site Visit Notes') between 1 and 1500
   and lower(btrim(r.admin_details->>'Site Visit Notes',whitespace)) not in ('','not given','not supplied',
     'optional · not supplied','not selected','not used','awaiting','select yes or no','no instructions recorded',
     'unknown','n/a','not applicable','unavailable','-','—')
   and r.admin_details->'Remote Visit Notes'='null'::jsonb and 'Site Legend'=any(labels)
   and (select count(*) from jsonb_each_text(r.supporting) d where d.value=r.supporting->>'Site Legend')=1
   and not exists(select from sales_intake.rep_verification h where h.submission=r.id and h.digest=r.supporting->>'Site Legend')
 then eligible:=eligible||jsonb_build_object('inspection-done',jsonb_build_array(r.id::text||':Site Legend'));end if;
 -- The signed contract is primary. Derive required comparisons from sold
 -- products only after reconciling every group with the signed system.
 system_type:=r.snapshot->>'systemType';
 if jsonb_typeof(r.snapshot->'products')='array'
   and system_type in ('PV Only','Battery Only','Cabinet Only','EV Only','PV + Battery','PV + EV',
     'Battery + EV','Cabinet + PV','Cabinet + EV','PV + Battery + EV','Cabinet + PV + EV') then
   select array_agg(case p->>'group' when 'Panel' then 'Panels' when 'Solar panel' then 'Panels'
      when 'Battery storage' then 'Battery' when 'Racking Kits' then 'Racking' else p->>'group' end)
   into sold from jsonb_array_elements(r.snapshot->'products') p;
   if sold <@ array['Panels','Battery','Cabinet','EV Charger','Inverter 1','Inverter 2','Racking']
     and (system_type like '%PV%')=('Panels'=any(sold))
     and (system_type like '%Battery%')=('Battery'=any(sold))
     and (system_type like '%Cabinet%')=('Cabinet'=any(sold))
     and (system_type like '%EV%')=('EV Charger'=any(sold))
     and ('Panels'=any(sold) or not sold && array['Inverter 1','Inverter 2','Racking']) then
     if 'Panels'=any(sold) then required:=array_append(required,'PV Design');end if;
     if 'Battery'=any(sold) then required:=array_append(required,'Battery Location');end if;
     -- Each approval needs its own page review. A complete attachment set
     -- is neither a prerequisite for that review nor an approval.
     if r.verified_items->'System Type'='true'::jsonb
       and r.verified_items->'System type and all signed product rows'='true'::jsonb
       and not exists(select from jsonb_array_elements(r.snapshot->'products') p where
         (jsonb_typeof(p->'quantity')='number' and p->>'quantity' ~ '^[1-9][0-9]{0,7}$'
           and jsonb_typeof(p->'name')='string' and length(p->>'name') between 1 and 300
           and lower(btrim(p->>'name',whitespace)) not in ('','not given','not supplied','optional · not supplied',
             'not selected','not used','awaiting','select yes or no','no instructions recorded',
             'unknown','n/a','not applicable','unavailable','-','—')) is not true)
     then
       if 'Panels'=any(sold) and 'PV Design'=any(labels)
         and r.verified_items->'Panel quantity, size, model and brand if sold'='true'::jsonb
       then eligible:=eligible||jsonb_build_object('pv-design',jsonb_build_array(r.id::text||':PV Design'));end if;
       if 'Battery'=any(sold) and 'Battery Location'=any(labels)
         and r.verified_items->'Battery quantity, size, model and brand if sold'='true'::jsonb
       then eligible:=eligible||jsonb_build_object('battery-location',jsonb_build_array(r.id::text||':Battery Location'));end if;
     end if;
     if labels @> required then
       eligible:=eligible||jsonb_build_object('mandatory-documents',(select jsonb_agg(r.id::text||':'||k order by n)
         from unnest(required) with ordinality f(k,n)));
     end if;
   end if;
 end if;
 return eligible;
exception when no_data_found or too_many_rows then return '{}'::jsonb;
end$sources$;
revoke all on function wm_endpoint.amendment_support_sources(uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_support_match(sources jsonb,original uuid,cmd jsonb,prior integer) returns boolean
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $match$
 select (case when cmd->>'itemId'='mandatory-documents' then
   sources ? 'mandatory-documents' and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and cmd=jsonb_build_object('action','review-answer','revision',prior,'itemId','mandatory-documents',
     'state','Checked','referenceMethod','source-reference','documentId',original,'location',cmd->>'location',
     'comparisons',(select jsonb_agg(jsonb_build_object('documentId',d.id,'location',d.page) order by d.n)
       from (select id,n,cmd->'comparisons'->(n::integer-1)->>'location' as page
         from jsonb_array_elements_text(sources->'mandatory-documents') with ordinality f(id,n)) d
       having count(*) between 2 and 4 and bool_and(coalesce(d.page,'') ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$')))
   and jsonb_typeof(cmd->'comparisons')='array'
 else (sources->(cmd->>'itemId')) ? (cmd->>'documentId')
   and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and (cmd->>'itemId' in ('field-NMI','pv-design','battery-location','inspection-done')
     or cmd#>>'{comparisons,0,location}' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$')
   and cmd=(jsonb_build_object('action','review-answer','revision',prior,'itemId',cmd->>'itemId','state','Checked',
      'referenceMethod','source-reference','documentId',cmd->>'documentId','location',cmd->>'location')
      ||case when cmd->>'itemId' in ('field-NMI','pv-design','battery-location','inspection-done') then '{}'::jsonb else
        jsonb_build_object('comparisons',jsonb_build_array(jsonb_build_object(
          'documentId',original,'location',cmd#>>'{comparisons,0,location}'))) end) end) is true
$match$;
revoke all on function wm_endpoint.amendment_support_match(jsonb,uuid,jsonb,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
-- Older receipts without an explicit verified declaration remain unanswered.
-- Neither an uploaded file nor its absence establishes how the site is managed.
create function wm_endpoint.amendment_strata(e uuid,original uuid) returns text
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $strata$
declare r record;manifest jsonb;labels integer;unique_labels integer;unique_files integer;
begin
 if to_regclass('sales_intake.staff_qualified_deal') is null or to_regclass('sales_intake.staff_lead_origin') is null
 then return null;end if;
 select to_jsonb(v)->>'strata_managed' as answer,s.rep,f.session_id,b.supporting,b.contract_sha256
 into strict r from wm_endpoint.first_direct_intake i
 join wm_endpoint.signed_order w on w.event_id=i.event_id and w.root_id=i.root_id
   and w.source_id=i.source_id and w.source_version=i.source_version and w.order_version=1
 join wm_endpoint.bridge_sales_documents b on b.event_id=i.event_id and b.submission=i.source_id
 join wm_endpoint.admin_correction_origin c on c.event_id=i.event_id and c.root_id=i.root_id
   and c.submission=i.source_id and c.contract_sha256=b.contract_sha256
 join sales_intake.sale l on l.sale_id=i.sale_id and l.root_id=i.root_id and l.client_id=i.client_id
 join sales_intake.signed_submission s on s.id=i.source_id and s.sale_id=l.sale_id and s.revision=i.source_version
 join sales_intake.staff_qualified_deal q on q.lead_id=l.lead_id and q.actor=s.rep and q.client_id=i.client_id
 join sales_intake.staff_lead_origin o on o.lead_id=q.lead_id and o.actor=q.actor and o.request_id=q.creation_id
 join sales_intake.rep_contract f on f.id=s.id and f.actor=s.rep
 join sales_intake.pdf_attestation p on p.submission=s.id and p.reviewer=s.rep
   and p.session_id=f.session_id and p.accepted_on=s.accepted_on
 join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor
   and v.session_id=f.session_id and v.digest=b.contract_sha256
 where i.event_id=e and i.source_id=original and i.order_version=1 and i.approval_path='direct'
   and c.provenance='Staff direct receipt '||i.receipt_id::text||' from qualification '||q.event_id::text
   and p.confirmations='{"signature":true,"productsQuantities":true,"customerSite":true,"prices":true,"revisionAmendments":true}'::jsonb
   and v.verified_items->'Strata Managed'='true'::jsonb and to_jsonb(v)->>'strata_managed' in ('Yes','No')
   and jsonb_typeof(v.admin_details->'Building Type')='string'
   and v.admin_details->>'Building Type' ~ '[^[:space:]]' and v.admin_details->>'Building Type' !~* 'Torrens[[:space:]]+Title'
   and octet_length(f.pdf)>0 and b.contract_sha256=encode(sha256(f.pdf),'hex');
 if jsonb_typeof(r.supporting) is distinct from 'object'
   or (r.supporting ? 'Strata Approval') is distinct from (r.answer='Yes') then return null;end if;
 select count(*),count(distinct d.label),count(distinct d.digest),coalesce(jsonb_object_agg(d.label,d.digest)
   filter(where d.actor=r.rep and d.session_id=r.session_id and d.digest<>r.contract_sha256
     and octet_length(d.content)>0 and d.digest=encode(sha256(d.content),'hex')),'{}'::jsonb)
 into labels,unique_labels,unique_files,manifest from sales_intake.support_review d where d.submission=original;
 if labels<>unique_labels or labels<>unique_files or labels<>(select count(*) from jsonb_object_keys(manifest)) or manifest<>r.supporting
 then return null;end if;
 return r.answer;
exception when no_data_found or too_many_rows then return null;
end$strata$;
revoke all on function wm_endpoint.amendment_strata(uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_strata_match(answer text,original uuid,cmd jsonb,prior integer) returns boolean
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $strata_match$
 select (answer in ('Yes','No') and original is not null
   and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and (answer='No' or cmd#>>'{comparisons,0,location}' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$')
   and cmd=(jsonb_build_object('action','review-answer','revision',prior,'itemId','field-Strata Managed',
     'state','Checked','referenceMethod','source-reference','documentId',original,'location',cmd->>'location')
     ||case when answer='No' then '{}'::jsonb else jsonb_build_object('comparisons',jsonb_build_array(
       jsonb_build_object('documentId',original::text||':Strata Approval','location',cmd#>>'{comparisons,0,location}'))) end)) is true
$strata_match$;
revoke all on function wm_endpoint.amendment_strata_match(text,uuid,jsonb,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
-- Replay evidence only. This helper grants no access to a reviewer. The
-- assigned packet separately requires the actor's current staff Grid read.
create function wm_endpoint.amendment_grid_source(e uuid) returns jsonb
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $grid$
declare result jsonb;
begin
 if to_regclass('wm_endpoint.staff_grid_event') is null then return 'null'::jsonb;end if;
 select jsonb_build_object('id',h.id,'sha256',f.digest,'bytes',octet_length(f.body),'filename',f.filename,
   'number',h.approval_number,'approvalDate',to_char(h.approval_date,'YYYY-MM-DD'),
   'nmi',w.snapshot->>'nmi','provider',w.snapshot->>'gridProvider')
 into strict result from wm_endpoint.first_direct_intake i
 join wm_endpoint.signed_order w on w.event_id=i.event_id and w.root_id=i.root_id and w.source_id=i.source_id
   and w.source_version=i.source_version and w.order_version=i.order_version
 join wm_endpoint.staff_grid_event h on h.event_id=w.event_id and h.sequence_no=4 and h.operation='approval'
 join wm_endpoint.staff_grid_file f on f.event_id=h.event_id and f.request_id=h.id and f.kind='approval'
 join wm_endpoint.staff_grid_scope g on g.id=h.scope_id and g.actor=h.actor and g.event_id=h.event_id
   and g.approval=h.approval and h.happened_at>=date_trunc('milliseconds',g.starts_at) and h.happened_at<g.ends_at
 join wm_endpoint.admin_order_event a on a.event_id=h.event_id and a.action_id=h.approval and a.operation='approve'
 join wm_endpoint.staff_final_scope s on s.scope_id=a.scope_id and s.event_id=a.event_id and s.actor=a.actor
   and s.evidence_digest=a.evidence_digest and a.happened_at>=date_trunc('milliseconds',s.starts_at) and a.happened_at<s.ends_at
 where i.event_id=e and i.approval_path='direct' and i.order_version=1 and h.happened_at>=a.happened_at
   and not exists(select from wm_endpoint.staff_final_revocation r where r.scope_id=s.scope_id)
   and not exists(select from wm_endpoint.staff_grid_revocation r where r.scope_id=g.id and r.revoked_at<=h.happened_at)
   and not exists(select from wm_endpoint.admin_order_event later where later.event_id=e and later.revision>a.revision)
   and not exists(select from wm_endpoint.admin_final_scope t where t.event_id=e)
   and jsonb_typeof(w.snapshot->'nmi')='string' and w.snapshot->>'nmi' ~ '^[0-9]{10}$'
   and w.snapshot->>'gridProvider' in ('Ausgrid','Endeavour','Endeavour Energy','Essential','Essential Energy')
   and h.approval_number ~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,79}$' and h.approval_number=btrim(h.approval_number)
   and isfinite(h.approval_date) and h.approval_date<=(h.happened_at at time zone 'Australia/Sydney')::date
   and f.digest=encode(sha256(f.body),'hex')
   and h.payload_digest=encode(sha256(convert_to(jsonb_build_object('number',h.approval_number,
     'approvalDate',to_char(h.approval_date,'YYYY-MM-DD'),'files',jsonb_build_array(jsonb_build_object(
       'kind','approval','filename',f.filename,'content',replace(encode(f.body,'base64'),chr(10),''))))::text,'UTF8')),'hex');
 return result;
exception when no_data_found or too_many_rows then return 'null'::jsonb;
end$grid$;
revoke all on function wm_endpoint.amendment_grid_source(uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_grid_match(grid jsonb,cmd jsonb,prior integer) returns boolean
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $letter$
 select (grid->>'id' is not null and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and cmd=jsonb_build_object('action','review-answer','revision',prior,'itemId','grid-approval',
      'state','Checked','documentId',(grid->>'id')||':approval','location',cmd->>'location',
      'referenceMethod','source-reference')) is true
$letter$;
revoke all on function wm_endpoint.amendment_grid_match(jsonb,jsonb,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
-- Immutable replay identity only. A replacement upload, allocation change or
-- missing current lock cannot fall back to a previous proof.
-- Return only the independently issued instruction on this exact lock.
-- An unbound, newer or tied instruction prevents use of an older assignment.
create function wm_endpoint.locked_instruction(e uuid,locked uuid) returns jsonb
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $instruction$
declare result jsonb;
begin
 if to_regclass('wm_endpoint.instruction_electrician') is null then return null;end if;
 select jsonb_build_object('id',j.id,'electrician',d.electrician,'other',d.other_name)
 into strict result from wm_endpoint.staff_stc_event h
 join wm_endpoint.first_direct_intake i on i.event_id=h.event_id
 join wm_endpoint.instruction_electrician d on d.event_id=h.event_id
 join wm_endpoint.instruction_scope s on s.id=d.scope_id and s.event_id=e and s.actor=d.actor
 join wm_endpoint.job_fact j on j.id=d.fact_id and j.root_id=i.root_id
   and j.source_version=i.source_version and j.order_version=i.order_version
 where h.event_id=e and h.id=locked and h.operation='lockElectrician'
   and h.electrician=d.electrician and h.other_name=d.other_name
   and j.source_kind='workflow' and j.audience='management' and j.verified and j.kind='instruction'
   and j.recorded_at=d.saved_at and d.saved_at>=s.starts_at and d.saved_at<s.ends_at
   and d.saved_at<=statement_timestamp()
   and j.description='Assigned electrician · '||case when d.electrician='Other' then d.other_name else d.electrician end
   and not exists(select from wm_endpoint.instruction_revocation v where v.scope_id=s.id)
   and not exists(select from wm_endpoint.staff_stc_event a where a.event_id=e
     and a.actor=d.actor and a.sequence_no<=h.sequence_no)
   and not exists(select from wm_endpoint.job_fact newer where newer.root_id=i.root_id
     and newer.kind='instruction' and newer.id<>j.id and newer.recorded_at>=j.recorded_at)
   and not exists(select from wm_endpoint.signed_order w where w.root_id=i.root_id and w.event_id<>e);
 return result;
exception when no_data_found or too_many_rows then return null;
end$instruction$;
revoke all on function wm_endpoint.locked_instruction(uuid,uuid) from public,anon,authenticated,service_role,wm_preview_app;

create function wm_endpoint.amendment_stc_source(e uuid) returns jsonb
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $stc$
declare result jsonb;
begin
 if to_regclass('wm_endpoint.staff_stc_event') is null then return 'null'::jsonb;end if;
 select jsonb_build_object('id',d.id,'lock',h.id,'filename',d.filename,'sha256',d.digest,
   'bytes',octet_length(d.body),'evidence',h.evidence,'reference',h.reference,'reviewedPage',h.reviewed_page)
   ||jsonb_strip_nulls(jsonb_build_object('instruction',wm_endpoint.locked_instruction(e,h.id)))
 into strict result from wm_endpoint.staff_stc_event h
 join wm_endpoint.staff_stc_file d on d.event_id=h.event_id and d.id=h.proof_id
 join wm_endpoint.staff_stc_event p on p.event_id=h.event_id and p.id=d.id and p.operation='createSTC'
   and p.sequence_no=h.sequence_no-1 and p.approval=h.approval and p.grid_head=h.grid_head
   and p.electrician=h.electrician and p.other_name=h.other_name and p.reference=h.reference
   and p.correction_id is not distinct from h.correction_id and p.evidence=h.evidence
 join wm_endpoint.staff_grid_event g on g.event_id=h.event_id and g.id=h.grid_head and g.sequence_no=6
   and g.approval=h.approval and g.happened_at<=p.happened_at
 join wm_endpoint.staff_grid_event a on a.event_id=g.event_id and a.operation='approval' and a.approval=g.approval
 join wm_endpoint.bridge_sales_documents b on b.event_id=h.event_id
 where h.event_id=e and h.operation='lockElectrician' and h.reviewed_page between 1 and 500
   and not exists(select from wm_endpoint.staff_stc_event later where later.event_id=e and later.sequence_no>h.sequence_no)
   and a.id::text=wm_endpoint.amendment_grid_source(e)->>'id'
   and p.happened_at<=h.happened_at and h.evidence->>'platform'='Bridgeselect'
   and h.evidence->>'kind' in ('export','screenshot')
   and h.evidence->>'creator' ~ '[^[:space:]]' and h.evidence->>'owner' ~ '[^[:space:]]'
   and (h.evidence->>'completedAt')::timestamptz<=p.happened_at
   and not exists(select from wm_endpoint.staff_stc_event t join wm_endpoint.staff_stc_scope s on s.id=t.scope_id
     where t.id in (p.id,h.id) and (t.happened_at<date_trunc('milliseconds',s.starts_at) or t.happened_at>=s.ends_at
       or exists(select from wm_endpoint.staff_stc_revocation v where v.scope_id=s.id and v.revoked_at<=t.happened_at)))
   and d.digest=encode(sha256(d.body),'hex') and d.digest<>b.contract_sha256
   and not exists(select from jsonb_each_text(b.supporting) x where x.value=d.digest)
   and not exists(select from wm_endpoint.staff_grid_file x where x.event_id=e and x.digest=d.digest)
   and p.payload_digest=encode(sha256(convert_to(jsonb_build_object('reference',p.reference,'evidence',p.evidence,
     'file',jsonb_build_object('filename',d.filename,'content',replace(encode(d.body,'base64'),chr(10),'')))::text,'UTF8')),'hex')
   and h.payload_digest=encode(sha256(convert_to(jsonb_build_object('page',h.reviewed_page,
     'proofId',d.id,'digest',d.digest)::text,'UTF8')),'hex');
 return result;
exception when no_data_found or too_many_rows or data_exception then return 'null'::jsonb;
end$stc$;
revoke all on function wm_endpoint.amendment_stc_source(uuid)
 from public,anon,authenticated,service_role,wm_preview_app;

create function wm_endpoint.amendment_stc_match(proof jsonb,original uuid,cmd jsonb,prior integer) returns boolean
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $compare$
 select (case when cmd->>'itemId'='stc-electrician' then
   proof->>'id' is not null and proof#>>'{instruction,id}' is not null
   and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and cmd=jsonb_build_object('action','review-answer','revision',prior,'itemId','stc-electrician','state','Checked',
     'referenceMethod','source-reference','documentId',(proof->>'id')||':stc','location',cmd->>'location',
     'comparisons',jsonb_build_array(jsonb_build_object('documentId',(proof#>>'{instruction,id}')||':instruction',
        'location','Current Instructions')))
 else proof->>'id' is not null and cmd->>'itemId' in ('stc-correct','stc-product','stc-client','stc-site')
   and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and cmd#>>'{comparisons,0,location}' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and (cmd->>'itemId'<>'stc-site' or cmd#>>'{comparisons,1,location}' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$')
   and cmd=jsonb_build_object('action','review-answer','revision',prior,'itemId',cmd->>'itemId','state','Checked',
     'referenceMethod','source-reference','documentId',(proof->>'id')||':stc','location',cmd->>'location',
     'comparisons',jsonb_build_array(jsonb_build_object('documentId',original,'location',cmd#>>'{comparisons,0,location}'))
       ||case when cmd->>'itemId'='stc-site' then jsonb_build_array(jsonb_build_object(
         'documentId',original::text||':Electricity Bill','location',cmd#>>'{comparisons,1,location}'))
         else '[]'::jsonb end) end) is true
$compare$;
revoke all on function wm_endpoint.amendment_stc_match(jsonb,uuid,jsonb,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
-- Use the same exact signed arithmetic for the five pricing checks and
-- the separate manual no-extras disposition. A deposit term proves no receipt.
create function wm_endpoint.amendment_price_checks(e uuid,original uuid, out prices_ok boolean,out extras_ok boolean)
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $prices$
declare
 src record;terms jsonb;
 price_keys constant text[]:=array['Discount Applied','OFP Balance','Total Extras','Extras Included / Discount',
   'Extra Balance','Final OFP Balance','Payment Notes'];
begin
 prices_ok:=false;extras_ok:=false;
 select w.snapshot,v.price_details,v.deposit_cents,v.verified_items,v.verified_items->'Deposit Checked' as deposit_checked,
    p.confirmations='{"signature":true,"productsQuantities":true,"customerSite":true,"prices":true,"revisionAmendments":true}'::jsonb as attested
 into src from wm_endpoint.signed_order w
 join wm_endpoint.first_direct_intake i on i.event_id=w.event_id and i.source_id=w.source_id and i.approval_path='direct'
 join sales_intake.signed_submission s on s.id=w.source_id and s.revision=w.source_version
 join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=s.id
 join sales_intake.rep_contract f on f.id=s.id and f.actor=s.rep
 join sales_intake.pdf_attestation p on p.submission=f.id and p.reviewer=f.actor
   and p.session_id=f.session_id and p.accepted_on=s.accepted_on
 join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor
   and v.session_id=f.session_id and v.digest=d.contract_sha256
 where w.event_id=e and w.source_id=original and w.order_version=1;
 if not found then return;end if;
 terms:=src.price_details;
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
 extras_ok:=(prices_ok and src.attested and src.verified_items->'Total Extras'='true'::jsonb
   and src.verified_items->'Extras Included / Discount'='true'::jsonb
   and src.verified_items->'Extra Balance'='true'::jsonb and src.verified_items->'Final OFP Balance'='true'::jsonb) is true;
exception when data_exception then prices_ok:=false;extras_ok:=false;
end$prices$;
revoke all on function wm_endpoint.amendment_price_checks(uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_na_match(original uuid,cmd jsonb,prior integer,reason text) returns boolean
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $na$
 select (reason is not null and original is not null
   and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and cmd=jsonb_build_object('action','review-answer','revision',prior,'itemId',cmd->>'itemId','state','Not Applicable',
     'note',reason,'referenceMethod','source-reference','documentId',original,'location',cmd->>'location')) is true
$na$;
revoke all on function wm_endpoint.amendment_na_match(uuid,jsonb,integer,text)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_extras_match(e uuid,original uuid,cmd jsonb,prior integer) returns boolean
 language sql stable security invoker set search_path=pg_catalog,pg_temp as $extras$
 select (cmd->>'itemId' in ('extras-given','extras-match')
   and wm_endpoint.amendment_na_match(original,cmd,prior,'Signed order lists no extras and all extras amounts are zero.')
   and (wm_endpoint.amendment_price_checks(e,original)).extras_ok) is true
$extras$;
revoke all on function wm_endpoint.amendment_extras_match(uuid,uuid,jsonb,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
-- A sold group keeps its own eligibility. Excluding a group requires the
-- complete schedule, including verification of every conditional equipment check.
create function wm_endpoint.amendment_equipment_items() returns text[]
 language sql immutable security invoker set search_path=pg_catalog,pg_temp as $groups$
 select array['pv-design','battery-location','ev-location','pv-match','battery-match','racking-match','extra-product-match']
$groups$;
revoke all on function wm_endpoint.amendment_equipment_items()
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_equipment(e uuid,original uuid,
 out sold_prompts text[],out invalid_prompts text[],out unsold jsonb)
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $equipment$
declare
 src record;groups_seen text[]:='{}';
 product jsonb;category text;prompt text;flag text;capacity text;system_type text;
 product_ids constant text[]:=array['pv-match','battery-match','racking-match','extra-product-match'];
 placeholders constant text[]:=array['','not given','not supplied','optional · not supplied',
   'not selected','not used','awaiting','select yes or no','no instructions recorded',
   'unknown','n/a','not applicable','unavailable','-','—'];
 flags constant text[]:=array['Panel quantity, size, model and brand if sold',
   'Each inverter size, type, quantity, brand, model and phase if sold',
   'Battery quantity, size, model and brand if sold',
   'Racking system, rail and kit quantities and brand if sold',
   'EV charger size, quantity, model and brand if sold',
   'Cabinet size, quantity, model and brand if sold'];
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 sold_prompts:='{}';invalid_prompts:='{}';unsold:='{}';
 select w.snapshot,d.supporting,v.verified_items,
   p.confirmations='{"signature":true,"productsQuantities":true,"customerSite":true,"prices":true,"revisionAmendments":true}'::jsonb as attested
 into src from wm_endpoint.signed_order w
 join wm_endpoint.first_direct_intake i on i.event_id=w.event_id and i.source_id=w.source_id and i.approval_path='direct'
 join sales_intake.signed_submission s on s.id=w.source_id and s.revision=w.source_version
 join wm_endpoint.bridge_sales_documents d on d.event_id=w.event_id and d.submission=s.id
 join sales_intake.rep_contract f on f.id=s.id and f.actor=s.rep
 join sales_intake.pdf_attestation p on p.submission=f.id and p.reviewer=f.actor
   and p.session_id=f.session_id and p.accepted_on=s.accepted_on
 join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor
   and v.session_id=f.session_id and v.digest=d.contract_sha256
 where w.event_id=e and w.source_id=original and w.order_version=1;
 if not found then return;end if;
 system_type:=src.snapshot->>'systemType';
 if src.attested and src.verified_items->'System type and all signed product rows'='true'::jsonb
    and jsonb_typeof(src.snapshot->'products')='array' then
   for product in select value from jsonb_array_elements(src.snapshot->'products') loop
     category:=case product->>'group'
       when 'Panel' then 'Panels' when 'Solar panel' then 'Panels'
       when 'Battery storage' then 'Battery' when 'Racking Kits' then 'Racking'
       else product->>'group' end;
     select g.id,g.check_name into prompt,flag from (values
       ('Panels','pv-match',flags[1]),
       ('Inverter 1','pv-match',flags[2]),
       ('Inverter 2','pv-match',flags[2]),
       ('Battery','battery-match',flags[3]),
       ('Racking','racking-match',flags[4]),
       ('EV Charger','extra-product-match',flags[5]),
       ('Cabinet','extra-product-match',flags[6])
     ) g(label,id,check_name) where g.label=category;
     if not found then invalid_prompts:=product_ids;exit;end if;
     groups_seen:=array_append(groups_seen,category);
     sold_prompts:=array_append(sold_prompts,prompt);
     capacity:=btrim(product->>'capacity',whitespace);
     if (src.verified_items->flag='true'::jsonb
       and jsonb_typeof(product->'name')='string' and length(product->>'name') between 1 and 300
       and lower(btrim(product->>'name',whitespace))<>all(placeholders)
       and jsonb_typeof(product->'quantity')='number' and product->>'quantity' ~ '^[1-9][0-9]{0,15}$'
       and (length(product->>'quantity')<16 or (product->>'quantity') collate "C"<='9007199254740991')
       and ((category='Racking' and capacity is null) or
         (jsonb_typeof(product->'capacity')='string' and length(product->>'capacity')<=300
           and lower(capacity)<>all(placeholders) and (category='Racking' or
             (capacity ~* '^[0-9]+([.][0-9]+)? *(W|kW|Wh|kWh|VA|kVA|Ah)$' and capacity ~ '[1-9]')))))
     is not true then invalid_prompts:=array_append(invalid_prompts,prompt);end if;
   end loop;
   if (system_type in ('PV Only','Battery Only','Cabinet Only','EV Only','PV + Battery','PV + EV',
      'Battery + EV','Cabinet + PV','Cabinet + EV','PV + Battery + EV','Cabinet + PV + EV')
     and (system_type like '%PV%')=('Panels'=any(groups_seen))
     and (system_type like '%Battery%')=('Battery'=any(groups_seen))
     and (system_type like '%EV%')=('EV Charger'=any(groups_seen))
     and (system_type like '%Cabinet%')=('Cabinet'=any(groups_seen))
     and ('Panels'=any(groups_seen) or not groups_seen && array['Inverter 1','Inverter 2','Racking']))
   is not true then invalid_prompts:=product_ids;end if;
 end if;
 if cardinality(sold_prompts)=0 or cardinality(invalid_prompts)>0
   or src.verified_items->'System Type' is distinct from 'true'::jsonb
   or exists(select from unnest(flags) k where src.verified_items->k is distinct from 'true'::jsonb)
   or jsonb_typeof(src.supporting) is distinct from 'object'
   or (src.supporting ? 'PV Design' and 'Panels'<>all(groups_seen))
   or (src.supporting ? 'Battery Location' and 'Battery'<>all(groups_seen))
 then return;end if;
 if 'Panels'<>all(groups_seen) then
   unsold:=jsonb_build_object('pv-design','Signed system and product schedule exclude PV.',
     'pv-match','Signed system and product schedule exclude PV.',
     'racking-match','Signed system and product schedule exclude PV.');
 end if;
 if 'Battery'<>all(groups_seen) then
   unsold:=unsold||jsonb_build_object('battery-location','Signed system and product schedule exclude battery.',
     'battery-match','Signed system and product schedule exclude battery.');
 end if;
 if 'EV Charger'<>all(groups_seen) then
   -- Staff Grid and STC files are separate from the signed support manifest.
   if src.supporting-array['PV Design','Battery Location','Meter Pic','Site Legend','Strata Approval',
       'Electricity Bill','Identification']='{}'::jsonb then
     unsold:=unsold||jsonb_build_object('ev-location','Signed system and product schedule exclude EV charger.');
   end if;
   if 'Cabinet'<>all(groups_seen) then
     unsold:=unsold||jsonb_build_object('extra-product-match','Signed system and product schedule exclude EV charger and cabinet.');
   end if;
 end if;
end$equipment$;
revoke all on function wm_endpoint.amendment_equipment(uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_equipment_match(e uuid,original uuid,cmd jsonb,prior integer) returns boolean
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $equipment_match$
declare
 item text:=cmd->>'itemId';eligible record;
begin
 if (item=any(wm_endpoint.amendment_equipment_items())) is not true then return false;end if;
 select * into strict eligible from wm_endpoint.amendment_equipment(e,original);
 if eligible.unsold ? item then
   return wm_endpoint.amendment_na_match(original,cmd,prior,eligible.unsold->>item);
 end if;
 if cmd->>'state' is distinct from 'Checked' then return false;end if;
 if item in ('pv-design','battery-location') then
   return wm_endpoint.amendment_support_match(wm_endpoint.amendment_support_sources(e),original,cmd,prior);
 end if;
 return (item=any(eligible.sold_prompts) and item<>all(eligible.invalid_prompts)
   and cmd->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$'
   and cmd=jsonb_build_object('action','review-answer','revision',prior,'itemId',item,'state','Checked',
     'referenceMethod','source-reference','documentId',original,'location',cmd->>'location')) is true;
end$equipment_match$;
revoke all on function wm_endpoint.amendment_equipment_match(uuid,uuid,jsonb,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
-- Only a fresh check on the same item can clear its hold. Never recycle a
-- previously prepared batch or use a new check to close a Rep correction.
create function wm_endpoint.amendment_blocked(k uuid,b uuid) returns boolean
 language sql volatile security invoker set search_path=pg_catalog,pg_temp as $blocked$
 with current_stc as materialized (
   select w.event_id,wm_endpoint.amendment_stc_source(w.event_id) as proof
   from wm_endpoint.signed_order w where w.root_id=k
 )
 select exists(select from wm_endpoint.amendment_open_correction c where c.root_id=k)
 or exists(
  select from wm_endpoint.signed_order w join wm_endpoint.amendment_scope a on a.prior_event=w.event_id
  join wm_endpoint.amendment_step d using(batch_id)
  where w.root_id=k and (d.command->>'action' in ('review-draft','correction-resolve')
     or (d.command->>'itemId' in ('stc-correct','stc-electrician','stc-product','stc-client','stc-site') and d.command->>'state'='Checked'
      and not wm_endpoint.amendment_stc_match((select s.proof from current_stc s where s.event_id=w.event_id),
        w.source_id,d.command,d.revision-1))) and not exists(
   select from wm_endpoint.amendment_scope f join wm_endpoint.amendment_step t using(batch_id)
   where f.prior_event=a.prior_event and (b is null or f.batch_id=b) and t.journal_no>d.journal_no
     and t.command->>'action'='review-answer' and t.command->>'itemId'=d.command->>'itemId'
     and t.command->>'referenceMethod'='source-reference'
     and case when t.command->>'itemId' in ('extras-given','extras-match')
       then wm_endpoint.amendment_extras_match(w.event_id,w.source_id,t.command,t.revision-1)
       when t.command->>'itemId'=any(wm_endpoint.amendment_equipment_items())
       then wm_endpoint.amendment_equipment_match(w.event_id,w.source_id,t.command,t.revision-1)
       when t.command->>'state' is distinct from 'Checked' then false
       when t.command->>'itemId'='field-Strata Managed'
       then wm_endpoint.amendment_strata_match(wm_endpoint.amendment_strata(w.event_id,w.source_id),
              w.source_id,t.command,t.revision-1)
       when t.command->>'itemId'='grid-approval'
       then wm_endpoint.amendment_grid_match(wm_endpoint.amendment_grid_source(w.event_id),t.command,t.revision-1)
       when t.command->>'itemId' in ('stc-correct','stc-electrician','stc-product','stc-client','stc-site')
       then wm_endpoint.amendment_stc_match((select s.proof from current_stc s where s.event_id=w.event_id),
         w.source_id,t.command,t.revision-1)
       when t.command->>'itemId' in ('field-Legal Name','client-address','field-NMI','mandatory-documents','inspection-done')
       then wm_endpoint.amendment_support_match(wm_endpoint.amendment_support_sources(w.event_id),
              w.source_id,t.command,t.revision-1)
       else t.command->>'documentId'=w.source_id::text
         and t.command->>'location' ~ '^Page ([1-9][0-9]?|[1-4][0-9]{2}|500)$' end))
$blocked$;
revoke all on function wm_endpoint.amendment_blocked(uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;

create function wm_endpoint.capture_amendment_step() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $capture$
declare
 a record;previous jsonb;op text:=new.command->>'action';assignee uuid;expiry timestamptz;
 original uuid;latest integer;item text:=new.command->>'itemId';
 positive text:=case when item in ('extras-given','extras-match') then 'Not Applicable' else 'Checked' end;
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 select s.*,w.root_id,w.source_id into strict a from wm_endpoint.amendment_scope s
 join wm_endpoint.signed_order w on w.event_id=s.prior_event
 join wm_endpoint.root r on r.id=w.root_id where s.batch_id=new.batch_id for update of r;
 if exists(select from wm_endpoint.amendment_open_correction c where c.root_id=a.root_id
     and (c.batch_id<>new.batch_id or (op<>'correction-resolve' and c.item_id=item)))
   or (op in ('review-finalise','review-request-change') and wm_endpoint.amendment_blocked(a.root_id,new.batch_id))
 then raise insufficient_privilege;end if;
 if item in ('extras-given','extras-match') and op='review-answer' and new.command->>'state' is distinct from 'Needs Fix'
   and not wm_endpoint.amendment_extras_match(a.prior_event,a.source_id,new.command,new.revision-1)
 then raise insufficient_privilege;end if;
 if item=any(wm_endpoint.amendment_equipment_items()) and op='review-answer' and new.command->>'state' is distinct from 'Needs Fix'
   and not wm_endpoint.amendment_equipment_match(a.prior_event,a.source_id,new.command,new.revision-1)
 then raise insufficient_privilege;end if;
 if item='inspection-done' and op='review-answer' and new.command->>'state' is distinct from 'Needs Fix'
   and not wm_endpoint.amendment_support_match(wm_endpoint.amendment_support_sources(a.prior_event),
     a.source_id,new.command,new.revision-1)
 then raise insufficient_privilege;end if;
 if item='field-Strata Managed' and op='review-answer' and new.command->>'state' is distinct from 'Needs Fix'
   and not wm_endpoint.amendment_strata_match(wm_endpoint.amendment_strata(a.prior_event,a.source_id),
     a.source_id,new.command,new.revision-1)
 then raise insufficient_privilege;end if;
 if item='stc-electrician' and (op in ('correction-create','correction-resolve') or
   (op='review-answer' and new.command->>'state' is distinct from 'Checked'))
 then raise insufficient_privilege;end if;
 if item in ('stc-correct','stc-electrician','stc-product','stc-client','stc-site') and op='review-answer' and new.command->>'state'='Checked'
   and (not wm_endpoint.amendment_stc_match(wm_endpoint.amendment_stc_source(a.prior_event),a.source_id,new.command,new.revision-1)
     or (item='stc-site' and not (wm_endpoint.amendment_support_sources(a.prior_event) ?& array['client-address','field-NMI']))
     or (item='stc-client' and not (wm_endpoint.amendment_support_sources(a.prior_event) ? 'field-Legal Name')))
 then raise insufficient_privilege;end if;
 if op not in ('review-draft','correction-create','correction-resolve') then return null;end if;
 if (item=any(wm_endpoint.amendment_items())) is not true
    or new.revision<2 or new.command->'revision' is distinct from to_jsonb(new.revision-1)
    or exists(select from wm_endpoint.amendment_step t where t.batch_id=a.batch_id
      and (t.revision>new.revision or t.command->>'action'='review-finalise'))
    or exists(select from wm_endpoint.amendment_document d where d.batch_id=a.batch_id)
    or exists(select from wm_endpoint.job_fact j where j.root_id=a.root_id and j.verified
      and j.kind in ('booking','schedule','completion','signoff','release'))
    or exists(select from wm_endpoint.signed_order w where w.root_id=a.root_id and w.event_id<>a.prior_event)
 then raise insufficient_privilege;end if;
 select t.command into previous from wm_endpoint.amendment_step t where t.batch_id=a.batch_id
   and t.revision<new.revision and t.command->>'itemId'=item order by t.revision desc limit 1;
 if item=any(wm_endpoint.amendment_equipment_items()) and previous->>'state'='Not Applicable' then
   positive:='Not Applicable';
 end if;
 if op='review-draft' then
   if previous->>'action' is distinct from 'review-answer' or previous->>'state' is distinct from positive
     or new.command<>jsonb_build_object('action',op,'revision',new.revision-1,'itemId',item,
       'note','Match removed; current review required.')
   then raise insufficient_privilege;end if;
 else
   if op='correction-create' and ((previous is not null and (previous->>'action' in ('review-draft','correction-resolve')
       or (previous->>'action'='review-answer' and previous->>'state'=positive)) is not true)
     or jsonb_typeof(new.command->'request') is distinct from 'string'
     or new.command<>jsonb_build_object('action',op,'revision',new.revision-1,'itemId',item,
       'request',btrim(new.command->>'request',whitespace),'confirmed',true,'assignedTo','Rep'))
   then raise insufficient_privilege;end if;
   -- Assignment must cover both the original receipt and this request. Never
   -- infer ownership from a display name or mint a referral to make it fit.
   select u.rep,g.expires into strict assignee,expiry
   from wm_endpoint.first_direct_intake i
   join sales_intake.sale s on s.sale_id=i.sale_id and s.root_id=i.root_id and s.client_id=i.client_id
   join sales_intake.signed_submission u on u.id=i.source_id and u.revision=i.source_version and u.sale_id=s.sale_id
   join sales_intake.assignment g on g.sale_id=s.sale_id and g.actor=u.rep and g.revoked is null
     and g.starts<=i.received_at and i.received_at<g.expires and g.starts<=clock_timestamp() and g.expires>clock_timestamp()
   join public.yello_rep_leads l on l.lead_id=s.lead_id and l.assigned_rep_id=u.rep
   join public.yello_rep_memberships m on m.user_id=u.rep and m.active
   join wm_endpoint.member p on p.actor=u.rep and p.active and p.department='rep'
   where i.event_id=a.prior_event and i.root_id=a.root_id and i.order_version=1 and i.approval_path='direct'
   for share of s,u,g,l,m,p;
   if not exists(select from wm_endpoint.root r where r.id=a.root_id and r.owner_id=assignee) then
     perform 1 from wm_endpoint.record_grant h where h.root_id=a.root_id and h.actor=assignee
       and h.kind='referral' for share;
     if not found then raise insufficient_privilege;end if;
   end if;
   if op='correction-create' then
     insert into wm_endpoint.amendment_correction(root_id,item_id,prior_event,batch_id,step_id,scope_id,actor,rep,request,recorded_at)
     values(a.root_id,item,a.prior_event,a.batch_id,new.step_id,a.scope_id,a.actor,assignee,new.command->>'request',new.recorded_at);
   else
     -- The step RPC holds the same root lock as the reply RPC. Bind the
     -- decision to the last contiguous reply from this request's rep.
     select c.step_id,max(r.sequence) into original,latest
     from wm_endpoint.amendment_open_correction c join wm_endpoint.amendment_response r using(step_id)
     where c.root_id=a.root_id and c.prior_event=a.prior_event and c.batch_id=a.batch_id
       and c.scope_id=a.scope_id and c.actor=a.actor and c.rep=assignee and c.item_id=item
     group by c.step_id having count(*)=max(r.sequence) and bool_and(r.actor=c.rep);
     if session_user<>'wm_preview_app' or original is null or previous->>'action' is distinct from 'correction-create'
       or jsonb_typeof(new.command->'resolution') is distinct from 'string'
       or length(new.command->>'resolution') not between 1 and 1500
       or new.command<>jsonb_build_object('action',op,'revision',new.revision-1,'itemId',item,
         'correctionId',original,'responseSequence',latest,'resolution',btrim(new.command->>'resolution',whitespace),'confirmed',true)
     then raise insufficient_privilege;end if;
     insert into wm_endpoint.amendment_resolution(step_id,resolution_step,response_sequence)
     values(original,new.step_id,latest);
   end if;
 end if;
 -- bridge_withdraw cancels the matching pending confirmation in this transaction.
 update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp() where root_id=a.root_id and withdrawn_at is null;
 update wm_endpoint.readiness set ready=false where root_id=a.root_id and ready;
 if expiry<=clock_timestamp() then raise insufficient_privilege;end if;
 return null;
end$capture$;
revoke all on function wm_endpoint.capture_amendment_step()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger capture_amendment_step after insert on wm_endpoint.amendment_step
 for each row execute function wm_endpoint.capture_amendment_step();

create function wm_endpoint.guard_amendment_hold() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $hold$
declare k uuid;b uuid;
begin
 if tg_table_name in ('amendment_document','amendment_evidence','amendment_receipt') then
   b:=new.batch_id;
   select w.root_id into strict k from wm_endpoint.amendment_scope s
    join wm_endpoint.signed_order w on w.event_id=s.prior_event where s.batch_id=b;
 else k:=new.root_id;end if;
 perform 1 from wm_endpoint.root r where r.id=k for update;
 if not found or wm_endpoint.amendment_blocked(k,b) then raise insufficient_privilege;end if;
 return new;
end$hold$;
revoke all on function wm_endpoint.guard_amendment_hold()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger hold_amendment_document before insert on wm_endpoint.amendment_document
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_evidence before insert on wm_endpoint.amendment_evidence
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_receipt before insert on wm_endpoint.amendment_receipt
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amended_order before insert on wm_endpoint.signed_order
 for each row when (new.order_version>1) execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_bridge before insert on wm_endpoint.bridge_evidence
 for each row execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_ready before insert or update on wm_endpoint.readiness
 for each row when (new.ready) execute function wm_endpoint.guard_amendment_hold();
create trigger hold_amendment_release before insert or update on wm_endpoint.job_fact
 for each row when (new.verified and new.kind='release') execute function wm_endpoint.guard_amendment_hold();
create function wm_endpoint.withdraw_amended_bridge() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
  -- The existing ingest function locks this root before appending a version.
  -- Reuse bridge_withdraw for the matching readiness stamp and pending YES.
  update wm_endpoint.bridge_evidence e set withdrawn_at=clock_timestamp()
   where e.root_id=new.root_id and e.source_version=new.source_version
     and e.order_version<new.order_version and e.withdrawn_at is null;
  return new;
end $$;
revoke all on function wm_endpoint.withdraw_amended_bridge()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger withdraw_amended_bridge after insert on wm_endpoint.signed_order
 for each row when (new.order_version>1)
 execute function wm_endpoint.withdraw_amended_bridge();
-- Never silently accept a pre-existing stale stamp during installation.
do $$begin
  if exists(select from wm_endpoint.bridge_evidence e join wm_endpoint.signed_order w
    on w.root_id=e.root_id and w.source_version=e.source_version and w.order_version>e.order_version
    where e.withdrawn_at is null)
  then raise exception 'Reconcile prior amendment evidence before installation';end if;
end$$;
commit;
-- Roll back access first. Pause intake, revoke execution of the scoped step
-- and progress functions and retain the journal, withdrawal and hold triggers.
-- Never remove a hold to revert a build, restore readiness or replay a confirmation.
