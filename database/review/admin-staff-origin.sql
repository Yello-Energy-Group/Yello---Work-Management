-- Protected test schema, after staff qualification and reservation. No backfill,
-- access grant, approval or release. Install before enabling new staff receipts.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $check$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or not exists(select from pg_proc where oid='wm_access.wm_admin_corrections(text,uuid,uuid,uuid,uuid,integer,integer,text,text,text,boolean)'::regprocedure
   and proowner='postgres'::regrole and prosecdef and proconfig=array['search_path=pg_catalog, pg_temp']
   and encode(sha256(convert_to(prosrc,'UTF8')),'hex')='5808bda0917d0925b45487b68d4f66d72558f817b610fb9548b0f047769d3ee2')
 or to_regclass('sales_intake.staff_lead_origin') is null or to_regclass('sales_intake.staff_qualified_deal') is null
 then raise exception 'Unexpected staff receipt baseline';end if;
end$check$;
lock table sales_intake.receipt in share row exclusive mode;
-- A returned Sales revision never created a Work order. Count only contiguous
-- predecessors declared by the same rep and independently returned before the
-- next signed submission. The unique (sale_id, revision) key prevents repeats.
create view wm_endpoint.first_staff_intake with (security_invoker=true,security_barrier=true) as
select i.* from wm_endpoint.approved_intake i
 join sales_intake.signed_submission current_sale on current_sale.id=i.source_id
 where i.order_version=1 and (i.approval_path='direct' or
   (i.approval_path='management' and exists(
     select from sales_intake.decision a
     join sales_intake.management_scope g on g.submission=a.submission and g.actor=a.actor
     where a.submission=i.source_id and a.action='approve' and a.actor<>current_sale.rep
       and a.decided_at<=i.received_at and i.received_at<g.expires_at
       and (g.revoked_at is null or i.received_at<g.revoked_at))))
   and not exists(select from sales_intake.signed_submission newer
     where newer.sale_id=i.sale_id and newer.revision>i.source_version)
   and i.source_version-1=(
     select count(*) from sales_intake.signed_submission prior
     join sales_intake.signed_submission following on following.sale_id=prior.sale_id
       and following.revision-1=prior.revision
     join sales_intake.declaration d on d.submission=prior.id and d.actor=prior.rep
     join sales_intake.decision r on r.submission=prior.id and r.actor<>prior.rep and r.action='return'
     join sales_intake.management_scope g on g.submission=r.submission and g.actor=r.actor
       and r.decided_at<g.expires_at and (g.revoked_at is null or r.decided_at<g.revoked_at)
     where prior.sale_id=i.sale_id and prior.revision<i.source_version and prior.rep=current_sale.rep
       and prior.snapshot->>'kind'='Management Approval Submission'
       and jsonb_array_length(prior.snapshot->'outstanding')>0
       and prior.recorded_at<=d.declared_at and d.declared_at<=r.decided_at and r.decided_at<=following.recorded_at
       and not exists(select from sales_intake.receipt q where q.submission=prior.id));
-- A Management decision permits intake and correction history only. Never
-- admit that path to the staff final, Grid, Accounts or Systems proof.
create view wm_endpoint.first_direct_intake with (security_invoker=true,security_barrier=true) as
 select i.* from wm_endpoint.first_staff_intake i where i.approval_path='direct';
revoke all on wm_endpoint.first_staff_intake,wm_endpoint.first_direct_intake
 from public,anon,authenticated,service_role,wm_preview_app;

create function wm_endpoint.capture_staff_origin() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $capture$
begin
 -- Classify from the immutable submission and independent staff markers, never
 -- from the proof joins below. A missing proof must abort a staff receipt.
 if not exists(
   select from sales_intake.signed_submission u join sales_intake.sale s on s.sale_id=u.sale_id
    where u.id=new.submission
      and (exists(select from sales_intake.staff_lead_origin o where o.lead_id=s.lead_id)
        or exists(select from sales_intake.staff_qualified_deal q where q.lead_id=s.lead_id)
        or exists(select from sales_intake.assignment g where g.sale_id=s.sale_id and g.authority_ref like 'staff-contract:%'))
 ) then return null;end if;

 -- approved_intake's exact declaration and signed snapshot, plus the original
 -- rep uploads. Authority must cover receipt time, independent of a later login.
 insert into wm_endpoint.admin_correction_origin(event_id,root_id,submission,contract_sha256,provenance)
 select i.event_id,i.root_id,i.source_id,b.contract_sha256,
        'Staff '||i.approval_path||' receipt '||i.receipt_id::text||' from qualification '||q.event_id::text
 from wm_endpoint.first_staff_intake i
 join sales_intake.sale s on s.sale_id=i.sale_id and s.root_id=i.root_id and s.client_id=i.client_id
 join sales_intake.signed_submission u on u.id=i.source_id and u.sale_id=i.sale_id and u.revision=i.source_version
 join sales_intake.staff_qualified_deal q on q.lead_id=s.lead_id and q.client_id=s.client_id and q.actor=u.rep
 join sales_intake.staff_lead_origin o on o.lead_id=q.lead_id and o.actor=q.actor and o.request_id=q.creation_id
 join sales_intake.assignment g on g.sale_id=s.sale_id and g.actor=q.actor
   and g.authority_ref='staff-contract:'||q.event_id::text and g.revoked is null
   and g.starts<=i.received_at and g.expires>i.received_at
 join sales_intake.lead_profile p on p.lead_id=o.lead_id and p.request_id=o.request_id
   and p.client_id=q.client_id and p.created_by=o.actor
 join sales_intake.lead_created c on c.lead_id=p.lead_id and c.actor=q.actor
   and c.at_time=p.created_at and c.source=p.original->>'leadSource'
 join public.yello_rep_leads l on l.lead_id=q.lead_id and l.assigned_rep_id=q.actor and l.lead_status='Qualified'
 join public.yello_rep_memberships m on m.user_id=q.actor and m.active
 join wm_endpoint.bridge_sales_documents b on b.event_id=i.event_id and b.submission=u.id
 join sales_intake.rep_contract f on f.id=u.id and f.actor=u.rep
 join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor and v.session_id=f.session_id
   and v.digest=b.contract_sha256 and jsonb_typeof(v.admin_details)='object'
 where i.receipt_id=new.receipt_id and i.event_id=new.event_id and i.source_id=new.submission
   and ((i.approval_path='direct' and u.snapshot->>'kind'='Approved Submission' and u.snapshot->'outstanding'='[]'::jsonb)
     or (i.approval_path='management' and u.snapshot->>'kind'='Management Approval Submission'
       and jsonb_array_length(u.snapshot->'outstanding')>0))
   and q.lead_id ~ '^PL-([0-9]{6}|[1-9][0-9]{6,15})$' and q.lead_id<>'PL-000000'
   and (length(q.lead_id)<19 or substr(q.lead_id,4) collate "C" <= '9007199254740991')
   and q.lead_id !~ '^PL-9000[0-9]{3}$'
   and s.sale_id='YEG-'||substr(q.lead_id,4) and s.client_id='CID-'||substr(q.lead_id,4)
   and c.source in ('Yello - Self Generated','Yello - Referral')
   and not exists(select from sales_intake.qa_monday_preflight h where h.lead_id=p.lead_id or h.client_id=p.client_id)
   and not exists(select from wm_endpoint.signed_order w where w.root_id=i.root_id and w.event_id<>i.event_id)
   and not exists(select from wm_endpoint.admin_order_event e where e.event_id=i.event_id)
   and not exists(select from wm_endpoint.job_fact j where j.root_id=i.root_id)
 for share of g,l,m;
 if not found then
   if exists(select from sales_intake.decision where submission=new.submission) then
     raise exception 'Staff Management receipt lacks verified correction provenance';
   end if;
   raise exception 'Staff direct receipt lacks verified correction provenance';
 end if;
 return null;
end$capture$;
revoke all on function wm_endpoint.capture_staff_origin() from public,anon,authenticated,service_role,wm_preview_app;
create trigger new_staff_origin after insert on sales_intake.receipt
 for each row execute function wm_endpoint.capture_staff_origin();
commit;
