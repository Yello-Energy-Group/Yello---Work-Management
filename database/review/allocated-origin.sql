-- Shared test only. Preserve the original creator and the independently qualified recipient.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Unexpected target';end if;
end $guard$;
lock table sales_intake.receipt in share row exclusive mode;
do $check$begin
 if not exists(select from pg_proc p join pg_trigger t on t.tgfoid=p.oid
 where p.oid='wm_endpoint.capture_staff_origin()'::regprocedure and p.proowner='postgres'::regrole
 and not p.prosecdef and p.proconfig=array['search_path=pg_catalog, pg_temp']
 and t.tgname='new_staff_origin' and t.tgrelid='sales_intake.receipt'::regclass and t.tgenabled='O'
 and encode(sha256(convert_to(replace(p.prosrc,chr(13)||chr(10),chr(10)),'UTF8')),'hex')='e02c5620257c27e5e5da7f0549e88ef647614eeee89ddb4ccb2cc4c04fa2c605')
 or not exists(select from pg_proc p where p.oid='sales_intake.staff_lead_owner(text,uuid,uuid)'::regprocedure and p.proowner='postgres'::regrole and not p.prosecdef
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='080e6324f778d2c051673aef7d2ab34c9acd70a1bf51bc3206135a3006dabb78')
 then raise exception 'Unexpected intake baseline';end if;
end $check$;
create or replace function wm_endpoint.capture_staff_origin() returns trigger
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
   and p.client_id=q.client_id and p.number=o.number
 join sales_intake.lead_created c on c.lead_id=p.lead_id and c.actor=p.created_by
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
   and p.created_at<=q.qualified_at and q.qualified_at<=g.starts
   and (
    (p.created_by=q.actor and p.allocation_ref is null
     and c.source in ('Yello - Self Generated','Yello - Referral')
     and not exists(select from yello_rep_private.first_allocations a where a.lead_id=p.lead_id))
    or
    (p.created_by<>q.actor and p.allocation_ref=p.lead_id and c.source in ('Internet - Solar Choice','Internet - Energy Smart','Yello - Internal','Yello - Referral','Yello - Self Generated','Advert - Newspaper','Advert - SEO','Advert - Meta Ad','Call Centre - 1','Call Centre - 2')
     and exists(select from yello_rep_private.first_allocations a
       where a.lead_id=p.lead_id and a.manager_id=p.created_by and a.recipient_id=q.actor
         and isfinite(a.assigned_at) and a.assigned_at<=p.created_at for share))
   )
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
commit;
