-- Review only, test schema. New, native direct receipts only. No backfill or access grant.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $check$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_proc where oid='wm_access.wm_admin_corrections(text,uuid,uuid,uuid,uuid,integer,integer,text,text,text,boolean)'::regprocedure
   and proowner='postgres'::regrole and prosecdef and proconfig=array['search_path=pg_catalog, pg_temp']
   and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='5808bda0917d0925b45487b68d4f66d72558f817b610fb9548b0f047769d3ee2')
 then raise exception 'Unexpected test baseline';end if;
end$check$;
lock table sales_intake.receipt in share row exclusive mode;
create function wm_endpoint.capture_direct_origin() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $capture$
begin
 -- The accepted-intake view binds the exact declaration, receipt, signed snapshot,
 -- no outstanding items and no competing receipt. The document view checks the original bytes.
 insert into wm_endpoint.admin_correction_origin(event_id,root_id,submission,contract_sha256,provenance)
 select i.event_id,i.root_id,i.source_id,b.contract_sha256,
        'Native direct receipt '||i.receipt_id::text||' from qualification '||q.event_id::text
 from wm_endpoint.approved_intake i
 join sales_intake.sale s on s.sale_id=i.sale_id and s.root_id=i.root_id and s.client_id=i.client_id
 join sales_intake.signed_submission u on u.id=i.source_id and u.sale_id=i.sale_id
 join sales_intake.qualified_deal q on q.lead_id=s.lead_id and q.client_id=s.client_id and q.actor=u.rep
 join sales_intake.assignment g on g.sale_id=s.sale_id and g.actor=q.actor
   and g.authority_ref='begin-contract:'||q.event_id::text and g.revoked is null
   and g.starts<=i.received_at and g.expires>i.received_at
 join sales_intake.lead_profile p on p.lead_id=q.lead_id and p.request_id=q.creation_id
   and p.client_id=q.client_id and p.created_by=q.actor
 join sales_intake.lead_created c on c.lead_id=p.lead_id and c.actor=q.actor
   and c.at_time=p.created_at and c.source=p.original->>'leadSource'
 join public.yello_rep_leads l on l.lead_id=q.lead_id and l.assigned_rep_id=q.actor and l.lead_status='Qualified'
 join public.yello_rep_memberships m on m.user_id=q.actor and m.active
 join wm_endpoint.bridge_sales_documents b on b.event_id=i.event_id and b.submission=u.id
 join sales_intake.rep_contract f on f.id=u.id and f.actor=u.rep
 join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor and v.session_id=f.session_id
   and v.digest=b.contract_sha256 and jsonb_typeof(v.admin_details)='object'
 where i.receipt_id=new.receipt_id and i.event_id=new.event_id and i.source_id=new.submission
   and i.source_version=1 and i.order_version=1 and i.approval_path='direct'
   and q.lead_id ~ '^PL-9000[0-9]{3}$' and s.sale_id='YEG-'||substr(q.lead_id,4)
   and c.source in ('Yello - Self Generated','Yello - Referral')
   and not exists(select from sales_intake.qa_monday_preflight h where h.lead_id=p.lead_id or h.client_id=p.client_id)
   and not exists(select from wm_endpoint.signed_order w where w.root_id=i.root_id and w.event_id<>i.event_id)
   and not exists(select from wm_endpoint.admin_order_event e where e.event_id=i.event_id)
   and not exists(select from wm_endpoint.job_fact j where j.root_id=i.root_id);
 return null;
end$capture$;
revoke all on function wm_endpoint.capture_direct_origin() from public,anon,authenticated,service_role,wm_preview_app;
create trigger new_direct_origin after insert on sales_intake.receipt
 for each row execute function wm_endpoint.capture_direct_origin();
commit;
