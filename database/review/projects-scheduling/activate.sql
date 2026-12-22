begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $target$begin if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if; end $target$;

do $verify$begin
 if (select count(*) from (values ('wm_access.wm_project_visits(text,uuid,uuid,uuid,integer,text,uuid,integer,text,text,text,text,text)','bf056a2d1fec9177d7784f05b940f2781187031239c9ef4290043ee20c59365a'),('wm_access.wm_roster(text,uuid,uuid,uuid,integer,uuid,integer,text,text,jsonb,text,text)','720ed4a5facc25acf153ca35d624c257c8c09f9c51fdb31f5d35dba4fc0fb1f2')) wanted(sig,pin)
 join pg_proc p on p.oid=to_regprocedure(sig) and p.proowner='postgres'::regrole and p.prosecdef
 and p.proconfig=array['search_path=pg_catalog, pg_temp'] and p.proacl is not null
 and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner
    and (a.grantee<>'wm_preview_app'::regrole or a.is_grantable or a.grantor<>p.proowner))
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=pin)<>2
 then raise exception 'Review Projects function definitions and grants';end if;
end $verify$;

lock table wm_access.reviewer,wm_endpoint.visit_scope,wm_endpoint.roster_manager in share row exclusive mode;
do $quiet$begin
 if exists(select from wm_endpoint.visit_scope where revoked_at is null and ends_at>clock_timestamp())
 or exists(select from wm_endpoint.roster_manager where revoked_at is null and ends_at>clock_timestamp())
 or exists(select from wm_access.reviewer where role='projects')
 then raise exception 'Retire Projects assignments and reviewer bindings before switching';end if;
end $quiet$;

do $roles$begin
 if (select pg_get_constraintdef(oid) from pg_constraint where conrelid='wm_access.reviewer'::regclass
 and conname='reviewer_role_check') is distinct from $expected$CHECK ((role = ANY (ARRAY['management'::text, 'rep'::text, 'finance'::text])))$expected$
 then raise exception 'Unexpected reviewer constraint';end if;end $roles$;
alter table wm_access.reviewer drop constraint reviewer_role_check,
 add constraint reviewer_role_check check(role in ('management', 'rep', 'finance', 'projects'));

do $patch$
 declare prior pg_proc%rowtype; installed pg_proc%rowtype;
 begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if;
 select * into strict prior from pg_proc p where p.oid='wm_access.wm_access_open(text,uuid,uuid,timestamptz,timestamptz,timestamptz,text)'::regprocedure
 and p.proowner='postgres'::regrole and p.prosecdef and p.proacl is not null
 and p.proconfig=array['search_path=pg_catalog, pg_temp']
 and has_function_privilege('wm_preview_app',p.oid,'execute')
 and not exists(select from aclexplode(p.proacl) a where a.grantee not in (p.proowner,'wm_preview_app'::regrole) or a.is_grantable)
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='47b4b82a293e61d1f121a9d23badfcee1c45b70d26b12c21ddb38752d36020fd';
 execute format($ddl$create or replace function wm_access.wm_access_open(p_id text,p_actor uuid,p_provider uuid,p_issued timestamptz,p_provider_expires timestamptz,p_expires timestamptz,p_token text)
 returns text language sql volatile security definer set search_path=pg_catalog,pg_temp as %L$ddl$,replace($src$
  with admitted as (
    select r.user_id, r.version, a.id as provider_id, r.role
    from wm_access.reviewer r
    join auth.sessions a on a.id = p_provider and a.user_id = r.user_id
    where r.user_id = p_actor and r.active and (r.role in ('management', 'rep', 'finance') or (r.role='projects' and exists (
 select from wm_endpoint.member m
 join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 join wm_endpoint.visit_scope q on q.actor=m.actor and q.revoked_at is null
   and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()
 join wm_endpoint.record_grant g on g.root_id=q.root_id and g.actor=m.actor and g.kind='staff'
 join wm_endpoint.readiness d on d.root_id=q.root_id and d.stamp=q.stamp and d.ready and d.order_version=1
 join wm_endpoint.bridge_confirmation c on c.release_id=q.release_id and c.stamp=q.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=q.stamp and be.root_id=q.root_id and be.withdrawn_at is null and be.open_findings=0
 where m.department='projects' and m.active and m.actor=r.user_id
 and not exists(select from wm_endpoint.visit_scope other where other.root_id=q.root_id and other.release_id=q.release_id
   and other.stamp=q.stamp and other.id<>q.id and other.revoked_at is null
   and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp()))))
      and (a.not_after is null or a.not_after > statement_timestamp())
      and p_id ~ '^[a-f0-9]{64}$' and length(p_token) between 1 and 16384
      and isfinite(p_issued) and isfinite(p_provider_expires) and isfinite(p_expires)
      and p_issued >= 'epoch'::timestamptz and p_issued <= statement_timestamp() + interval '60 seconds'
      and p_provider_expires > greatest(statement_timestamp(), p_issued)
      and p_expires > statement_timestamp()
      and p_expires <= least(p_provider_expires, statement_timestamp() + interval '1 hour')
    for share of r, a
  ), opened as (
    insert into wm_access.session (id, user_id, grant_version, provider_id, expires_at, provider_expires_at, token)
    select p_id, user_id, version, provider_id, p_expires, p_provider_expires, p_token from admitted
    on conflict do nothing
    returning id
  )
  select admitted.role from admitted cross join opened;
$src$,chr(10),chr(13)||chr(10)));
 select * into strict installed from pg_proc where oid=prior.oid;
 if installed.proacl is distinct from prior.proacl or installed.proconfig is distinct from prior.proconfig
 or installed.proowner<>prior.proowner or installed.prosecdef<>prior.prosecdef or installed.provolatile<>prior.provolatile
 or encode(sha256(convert_to(installed.prosrc,'UTF8')),'hex')<>'38b0331d0c487bfbd9fa43dcf9092a0a6f3168137c9c6b4b3b3020aeb6e467a4'
 then raise exception 'Unexpected reader change';end if;
 end $patch$;
do $patch$
 declare prior pg_proc%rowtype; installed pg_proc%rowtype;
 begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if;
 select * into strict prior from pg_proc p where p.oid='wm_access.wm_access_read(text,text,text)'::regprocedure
 and p.proowner='postgres'::regrole and p.prosecdef and p.proacl is not null
 and p.proconfig=array['search_path=pg_catalog, pg_temp']
 and has_function_privilege('wm_preview_app',p.oid,'execute')
 and not exists(select from aclexplode(p.proacl) a where a.grantee not in (p.proowner,'wm_preview_app'::regrole) or a.is_grantable)
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='bd5e948daed7b9c3de1a6266a5195cacde2c38e13c402b3740d7298a026d3565';
 execute format($ddl$create or replace function wm_access.wm_access_read(p_id text,p_surface text,p_target text) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as %L$ddl$,$src$
declare output jsonb;
begin
-- Review fragment only. Inside the rehearsed wm_access_read PL/pgSQL body,
-- before native-active-read. No standalone migration or change to grants.
if p_surface = 'finance-binding' then
  if session_user <> 'wm_preview_app' or p_target is not null
     or p_id is null or p_id !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status','forbidden');
  end if;
  select case
    when s.retired_at is not null then jsonb_build_object('status','signed_out','id',s.id)
    when r.active and r.role = 'finance' and r.version = s.grant_version
      and a.id is not null and s.expires_at > statement_timestamp()
      and s.provider_expires_at > statement_timestamp()
      and (a.not_after is null or a.not_after > statement_timestamp())
    then jsonb_build_object(
      'status','active','id',s.id,'actor',r.actor,'role',r.role,
      'userId',s.user_id,'providerId',s.provider_id,'grantVersion',s.grant_version::text,
      'until',floor(extract(epoch from least(s.expires_at,s.provider_expires_at,a.not_after))*1000))
    else jsonb_build_object('status','forbidden')
  end into output
  from wm_access.session s
  left join wm_access.reviewer r on r.user_id = s.user_id
  left join auth.sessions a on a.id = s.provider_id and a.user_id = s.user_id
  where s.id = p_id;
  return coalesce(output,jsonb_build_object('status','signed_out','id',p_id));
end if;

  if p_surface='native-active-read' then
    if session_user<>'wm_preview_app' or p_target is not null then
      return '{"status":"forbidden"}'::jsonb;
    end if;
    if p_id is null or p_id!~'^[a-f0-9]{64}$' then return '{"status":"signed_out"}'::jsonb; end if;
    select case when r.role not in ('management','rep') and not (r.role='projects' and exists (
 select from wm_endpoint.member m
 join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 join wm_endpoint.visit_scope q on q.actor=m.actor and q.revoked_at is null
   and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()
 join wm_endpoint.record_grant g on g.root_id=q.root_id and g.actor=m.actor and g.kind='staff'
 join wm_endpoint.readiness d on d.root_id=q.root_id and d.stamp=q.stamp and d.ready and d.order_version=1
 join wm_endpoint.bridge_confirmation c on c.release_id=q.release_id and c.stamp=q.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=q.stamp and be.root_id=q.root_id and be.withdrawn_at is null and be.open_findings=0
 where m.department='projects' and m.active and m.actor=r.user_id
 and not exists(select from wm_endpoint.visit_scope other where other.root_id=q.root_id and other.release_id=q.release_id
   and other.stamp=q.stamp and other.id<>q.id and other.revoked_at is null
   and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp()))) then '{"status":"forbidden"}'::jsonb
      else jsonb_build_object('status','ok','binding',jsonb_build_object(
        'id',s.id,'actor',r.actor,'role',r.role,'userId',s.user_id,'providerId',s.provider_id,
        'grantVersion',s.grant_version::text,'expiresAt',floor(extract(epoch from s.expires_at)*1000),
        'providerExpiresAt',floor(extract(epoch from s.provider_expires_at)*1000),
        'authExpiresAt',floor(extract(epoch from a.not_after)*1000),'token',s.token)) end into output
    from wm_access.session s
    join wm_access.reviewer r on r.user_id=s.user_id and r.active and r.version=s.grant_version
    join auth.sessions a on a.id=s.provider_id and a.user_id=s.user_id
    where s.id=p_id and s.retired_at is null
      and s.expires_at>statement_timestamp() and s.provider_expires_at>statement_timestamp()
      and (a.not_after is null or a.not_after>statement_timestamp());
    return coalesce(output,'{"status":"signed_out"}'::jsonb);
  end if;

  with current_session as materialized (
    select r.actor, r.role
    from wm_access.session s
    join wm_access.reviewer r on r.user_id = s.user_id and r.active and r.version = s.grant_version
    join auth.sessions a on a.id = s.provider_id and a.user_id = s.user_id
    where s.id = p_id and s.retired_at is null
      and s.expires_at > statement_timestamp() and s.provider_expires_at > statement_timestamp()
      and (a.not_after is null or a.not_after > statement_timestamp())
      and r.role in ('management', 'rep', 'finance')
  ), retire_invalid as (
    update wm_access.session set retired_at = statement_timestamp(), retry_at = statement_timestamp()
    where id = p_id and retired_at is null and not exists (select 1 from current_session)
  ), allowed as (
    select actor, role from current_session
    where (p_surface = 'session' and p_target is null)
      or ((case p_surface
        when 'management-list' then 'management' when 'management-detail' then 'management'
        when 'lead-list' then 'rep' when 'lead-detail' then 'rep'
        when 'rep-list' then 'rep' when 'rep-detail' then 'rep'
        when 'finance-list' then 'finance' when 'finance-detail' then 'finance'
      end) = role and (
        (p_surface in ('management-list', 'lead-list', 'rep-list', 'finance-list') and p_target is null)
        or (p_surface in ('management-detail', 'lead-detail', 'rep-detail', 'finance-detail')
          and p_target ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,63}$')
      ))
  ), scoped as (
    select w.client_name, w.id, case
      when p_surface in ('management-list', 'management-detail')
        then jsonb_build_object('id', w.id, 'leadId', w.lead_id, 'saleId', w.sale_id,
          'clientName', w.client_name, 'status', w.status)
      when p_surface in ('lead-list', 'lead-detail', 'rep-list', 'rep-detail')
        then jsonb_build_object('leadId', w.lead_id, 'clientName', w.client_name,
          'status', w.status, 'nextAction', w.next_action)
          || case when p_surface in ('rep-list', 'rep-detail') then jsonb_build_object('id', w.id) else '{}'::jsonb end
      when p_surface in ('finance-list', 'finance-detail')
        then jsonb_build_object('id', w.sale_id, 'saleId', w.sale_id, 'name', w.client_name,
          'bookedDate', p.booked_date, 'completedDate', p.completed_date,
          'totalInvoice', p.total_invoice, 'paid', p.paid, 'balance', p.total_invoice - p.paid,
          'status', 'Invoice on file', 'amounts', jsonb_build_object('invoiceNo', p.invoice_no, 'dueDate', p.due_date),
          'receipts', '[]'::jsonb, 'flags', '[]'::jsonb, 'snapshot', true)
    end as record
    from allowed
    join wm_access.session s on s.id = p_id
    join wm_access.record w on
      (p_surface in ('management-list', 'lead-list', 'rep-list', 'finance-list')
        or (p_surface in ('management-detail', 'rep-detail') and w.id = p_target)
        or (p_surface = 'lead-detail' and w.lead_id = p_target)
        or (p_surface = 'finance-detail' and w.sale_id = p_target))
    left join wm_access.lead_assignment l on l.lead_id = w.lead_id and l.user_id = s.user_id and l.referral_open
    left join wm_access.finance_assignment f on f.sale_id = w.sale_id and f.user_id = s.user_id
    left join wm_access.payment p on p.sale_id = f.sale_id
    where (p_surface in ('management-list', 'management-detail'))
      or (p_surface in ('lead-list', 'lead-detail', 'rep-list', 'rep-detail') and l.lead_id is not null)
      or (p_surface in ('finance-list', 'finance-detail') and p.sale_id is not null)
  )
  select case
    when not exists (select 1 from current_session) then '{"status":"signed_out"}'::jsonb
    when not exists (select 1 from allowed) then '{"status":"forbidden"}'::jsonb
    when p_target is not null and not exists (select 1 from scoped) then '{"status":"missing"}'::jsonb
    else jsonb_build_object('status', 'ok', 'identity',
      (select jsonb_build_object('actor', actor, 'role', role) from allowed))
      || case
        when p_surface = 'session' then '{}'::jsonb
        when p_target is not null then jsonb_build_object('data', (select record from scoped))
        else jsonb_build_object('data',
          coalesce((select jsonb_agg(record order by client_name, id) from scoped), '[]'::jsonb))
      end
  end into output;
  return output;
end;
$src$);
 select * into strict installed from pg_proc where oid=prior.oid;
 if installed.proacl is distinct from prior.proacl or installed.proconfig is distinct from prior.proconfig
 or installed.proowner<>prior.proowner or installed.prosecdef<>prior.prosecdef or installed.provolatile<>prior.provolatile
 or encode(sha256(convert_to(installed.prosrc,'UTF8')),'hex')<>'b6a01e31c841b6d312de8f9a438fe6cedc7ca6ed27d504fee5b710ecd58d28f7'
 then raise exception 'Unexpected reader change';end if;
 end $patch$;
do $patch$
 declare prior pg_proc%rowtype; installed pg_proc%rowtype;
 begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if;
 select * into strict prior from pg_proc p where p.oid='public.wm_records(text,uuid,integer,integer,jsonb)'::regprocedure
 and p.proowner='postgres'::regrole and p.prosecdef and p.proacl is not null
 and p.proconfig=array['search_path=""']
 and has_function_privilege('service_role',p.oid,'execute') and has_function_privilege('authenticated',p.oid,'execute')
 and not exists(select from aclexplode(p.proacl) a where a.grantee not in (p.proowner,'authenticated'::regrole,'service_role'::regrole) or a.is_grantable)
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='a3f1b1312de8a5280bc0ca3cdcfee9182aad25b54d13aefd2c8063b95469aef5';
 execute format($ddl$create or replace function public.wm_records(p_area text,p_root uuid default null,p_sv integer default null,p_ov integer default null,p_versions jsonb default null) returns jsonb language plpgsql stable security definer set search_path='' as %L$ddl$,$src$
declare identity jsonb:=public.wm_identity(); rows jsonb;
begin
 if identity is null or not (case identity->>'role'
 when 'management' then p_area in ('clients','rep-clients','admin','job-workspace','job-management','activity')
 when 'rep' then p_area in ('rep-clients','job-workspace') when 'administration' then p_area='admin'
 when 'projects' then p_area='job-management' else false end) then raise insufficient_privilege; end if;
 if (p_sv is null)<>(p_ov is null) or (p_root is null and p_sv is not null) then raise invalid_parameter_value; end if;
 if p_versions is not null and (p_area<>'clients' or p_root is not null or p_sv is not null or jsonb_typeof(p_versions)<>'array') then raise invalid_parameter_value; end if;
 with requested as materialized (
  select * from jsonb_to_recordset(p_versions) as v(id uuid,sv integer,ov integer)
 ), visible as (
 select r.*,v.source_id,v.source_version,v.order_version,v.snapshot,m.name assigned_name
 from wm_endpoint.root r join lateral (select s.* from wm_endpoint.signed_order s where s.root_id=r.id
 and (p_sv is null or (s.source_version=p_sv and s.order_version=p_ov))
 and (p_versions is null or exists(select from requested t where (t.id,t.sv,t.ov)=(r.id,s.source_version,s.order_version)))
 order by source_version desc,order_version desc limit 1) v on true
 left join wm_endpoint.member m on m.actor=r.owner_id and m.active and m.department='rep'
 where (p_root is null or r.id=p_root) and wm_endpoint.allowed(r.id,p_area)
 ), projected as (
 select v.*, j.facts, j.eligible, j.released, j.closed, (j.booked or h.confirmed) booked, j.booking_history, j.completed, (j.scheduled or h.proposed) scheduled
 from visible v cross join lateral (select
 coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'at',recorded_at,'sourceVersion',source_version,'orderVersion',order_version,
 'signer',case when kind='signoff' then signer end,'description',case when kind in ('instruction','conversation','signoff') then description end)
 order by recorded_at desc,id) filter(where verified),'[]'::jsonb) facts,
 coalesce(bool_or(kind='release' and verified and (source_version,order_version)=(v.source_version,v.order_version)
 and exists(select from wm_endpoint.readiness ready where ready.root_id=v.id and ready.ready and ready.stamp=f.readiness_stamp
 and (ready.source_version,ready.order_version)=(v.source_version,v.order_version))
 and not exists(select from wm_endpoint.signed_order newer where newer.root_id=v.id
 and (newer.source_version,newer.order_version)>(v.source_version,v.order_version))),false) released,
 bool_or(verified and kind in ('release','booking','completion','schedule','conversation','instruction')) eligible,
 bool_or(verified and kind='signoff') closed,bool_or(f.verified and f.kind='booking' and f.source_kind='workflow'
 and (f.source_version,f.order_version)=(v.source_version,v.order_version)
 and exists(select from wm_endpoint.readiness stamp where stamp.root_id=f.root_id and stamp.ready
 and (stamp.source_version,stamp.order_version,stamp.stamp)=(f.source_version,f.order_version,f.readiness_stamp))
 and exists(select from wm_endpoint.job_fact release where release.root_id=f.root_id and release.kind='release'
 and release.verified and release.source_kind='workflow' and release.id=f.release_id and f.recorded_at>=release.recorded_at and f.recorded_at<=statement_timestamp() and
 (release.source_version,release.order_version,release.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and not exists(select from wm_endpoint.job_fact newer where newer.root_id=f.root_id and newer.kind='release' and newer.verified
 and (newer.source_version,newer.order_version,newer.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and (newer.recorded_at,newer.id)>(release.recorded_at,release.id)))) booked,bool_or(verified and kind='booking') booking_history,
 bool_or(verified and kind='completion') completed,bool_or(verified and kind='schedule'
 and (f.source_version,f.order_version)=(v.source_version,v.order_version)
 and exists(select from wm_endpoint.readiness stamp where stamp.root_id=f.root_id and stamp.ready
 and (stamp.source_version,stamp.order_version,stamp.stamp)=(f.source_version,f.order_version,f.readiness_stamp))
 and exists(select from wm_endpoint.job_fact release where release.root_id=f.root_id and release.kind='release'
 and release.verified and release.id=f.release_id and
 (release.source_version,release.order_version,release.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and not exists(select from wm_endpoint.job_fact newer where newer.root_id=f.root_id and newer.kind='release' and newer.verified
 and (newer.source_version,newer.order_version,newer.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and (newer.recorded_at,newer.id)>(release.recorded_at,release.id)))) scheduled
 from wm_endpoint.job_fact f where f.root_id=v.id and f.verified
 and (f.audience='shared' or (f.audience='staff' and identity->>'role'<>'rep') or (f.audience='management' and identity->>'role'='management'))
 and (f.source_kind='workflow' or (f.source_kind='payment' and exists(select from public.yello_qa_booked_payments pay
 where pay.sale_id=v.sale_id and pay.finance_reader=wm_endpoint.live_actor())))) j
 cross join lateral (select bool_or(state='confirmed') confirmed,bool_or(state='proposed') proposed
 from (select distinct on (t.visit_id) t.state from wm_endpoint.visit_event t join wm_endpoint.job_fact f on f.id=t.release_id and f.root_id=t.root_id
 and f.id=(select j.id from wm_endpoint.job_fact j where j.root_id=v.id and j.verified and j.kind='release'
 order by j.recorded_at desc,j.id desc limit 1) and f.source_kind='workflow' and f.audience='staff'
 and f.source_version=v.source_version and f.order_version=v.order_version and f.readiness_stamp=t.stamp
 join wm_endpoint.readiness d on d.root_id=f.root_id and d.stamp=t.stamp and d.ready
   and (d.source_version,d.order_version)=(f.source_version,f.order_version)
 join wm_endpoint.bridge_confirmation c on c.release_id=f.id and c.stamp=t.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=t.stamp and be.root_id=t.root_id and be.withdrawn_at is null and be.open_findings=0
 where t.root_id=v.id and identity->>'role' in ('management','projects')
 order by t.visit_id,t.revision desc) heads) h
 where identity->>'role'<>'projects' or (j.released and not coalesce(j.closed,false)
 and not coalesce(j.completed,false) and v.order_version=1 and exists(select from wm_endpoint.visit_scope t join wm_endpoint.job_fact f on f.id=t.release_id and f.root_id=t.root_id
 and f.id=(select j.id from wm_endpoint.job_fact j where j.root_id=v.id and j.verified and j.kind='release'
 order by j.recorded_at desc,j.id desc limit 1) and f.source_kind='workflow' and f.audience='staff'
 and f.source_version=v.source_version and f.order_version=v.order_version and f.readiness_stamp=t.stamp
 join wm_endpoint.readiness d on d.root_id=f.root_id and d.stamp=t.stamp and d.ready
   and (d.source_version,d.order_version)=(f.source_version,f.order_version)
 join wm_endpoint.bridge_confirmation c on c.release_id=f.id and c.stamp=t.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=t.stamp and be.root_id=t.root_id and be.withdrawn_at is null and be.open_findings=0
 join wm_access.session s on s.user_id=t.actor and s.provider_id=(auth.jwt()->>'session_id')::uuid
  and s.retired_at is null and least(s.expires_at,s.provider_expires_at)>clock_timestamp()
 join wm_access.reviewer reviewer on reviewer.user_id=t.actor and reviewer.version=s.grant_version
   and reviewer.role='projects' and reviewer.active
 join auth.users u on u.id=t.actor and u.email_confirmed_at is not null and u.deleted_at is null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where t.root_id=v.id and t.actor=wm_endpoint.live_actor() and t.revoked_at is null
 and t.starts_at<=clock_timestamp() and t.ends_at>clock_timestamp()
 and not exists(select from wm_endpoint.visit_scope other where other.root_id=t.root_id and other.release_id=t.release_id
  and other.stamp=t.stamp and other.id<>t.id and other.revoked_at is null
  and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())))
 ) select coalesce(jsonb_agg(case when identity->>'role'='projects' then jsonb_build_object(
 'id',id,'saleId',sale_id,'sourceVersion',source_version,'orderVersion',order_version,'releaseCurrent',released,
 'jobStatus',case when booked then 'Install Booked' when booking_history then 'Readiness review required'
 when scheduled then 'Scheduled' else 'Ready to Schedule' end,
 'signed',jsonb_build_object('clientName',snapshot->'clientName','site',snapshot->'site',
 'systemType',snapshot->'systemType','products',snapshot->'products'))
 else jsonb_build_object('id',id,'saleId',sale_id,'clientId',client_id,'sourceId',source_id,
 'sourceVersion',source_version,'orderVersion',order_version,'revision',revision,'assignedRep',assigned_name,
 'signed',snapshot,'canNote',p_area='activity' and identity->>'role'='management',
 'releaseCurrent',released,'jobFacts',case when p_area='job-workspace' then facts else '[]'::jsonb end,
 'jobStatus',case when closed then 'Closed' when not released then 'Readiness review required' when completed then 'Ready for sign-off'
 when booked then 'Install Booked' when booking_history then 'Readiness review required' when scheduled then 'Scheduled' else 'Ready to Schedule' end) || case when p_area in ('activity','rep-clients','job-workspace') then jsonb_build_object('events',wm_endpoint.events(id,p_area)) else '{}'::jsonb end || case when p_area='activity' then jsonb_build_object('communicationsMapped',communication_mapped) else '{}'::jsonb end end order by sale_id,id),'[]'::jsonb) into rows
 from projected where (p_area<>'job-management' or released) and (p_area<>'job-workspace' or eligible);
 if p_versions is not null and jsonb_array_length(rows)<>jsonb_array_length(p_versions) then raise no_data_found; end if;
 if current_setting('role',true)='authenticated'
    and auth.jwt()->>'role'='authenticated' then
   return jsonb_build_object('records',rows,'count',jsonb_array_length(rows),'scope',
       jsonb_build_object('actor',identity->'actor','role',identity->'role',
         'finance',identity->'finance','expiresAt',case when identity->>'role'='projects' then
        least((identity->>'expiresAt')::bigint,(select floor(extract(epoch from min(t.ends_at))*1000)
        from wm_endpoint.visit_scope t where t.actor=wm_endpoint.live_actor() and t.revoked_at is null
          and t.starts_at<=statement_timestamp() and t.ends_at>statement_timestamp()))
        else (identity->>'expiresAt')::bigint end));
 end if;
 return jsonb_build_object('records',rows,'count',jsonb_array_length(rows));
end $src$);
 select * into strict installed from pg_proc where oid=prior.oid;
 if installed.proacl is distinct from prior.proacl or installed.proconfig is distinct from prior.proconfig
 or installed.proowner<>prior.proowner or installed.prosecdef<>prior.prosecdef or installed.provolatile<>prior.provolatile
 or encode(sha256(convert_to(installed.prosrc,'UTF8')),'hex')<>'beeddda108a50e28206ad307fc2d739be937ba0e15a042384f94b2c2ce5f8efd'
 then raise exception 'Unexpected reader change';end if;
 end $patch$;
do $patch$
 declare prior pg_proc%rowtype; installed pg_proc%rowtype;
 begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if;
 select * into strict prior from pg_proc p where p.oid='public.wm_records(text,uuid,integer,integer,jsonb)'::regprocedure
 and p.proowner='postgres'::regrole and p.prosecdef and p.proacl is not null
 and p.proconfig=array['search_path=""']
 and has_function_privilege('service_role',p.oid,'execute') and has_function_privilege('authenticated',p.oid,'execute')
 and not exists(select from aclexplode(p.proacl) a where a.grantee not in (p.proowner,'authenticated'::regrole,'service_role'::regrole) or a.is_grantable)
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='beeddda108a50e28206ad307fc2d739be937ba0e15a042384f94b2c2ce5f8efd';
 execute format($ddl$create or replace function public.wm_records(p_area text,p_root uuid default null,p_sv integer default null,p_ov integer default null,p_versions jsonb default null) returns jsonb language plpgsql stable security definer set search_path='' as %L$ddl$,$src$
declare identity jsonb:=public.wm_identity(); rows jsonb;
begin
 if identity is null or not (case identity->>'role'
 when 'management' then p_area in ('clients','rep-clients','admin','job-workspace','job-management','activity')
 when 'rep' then p_area in ('rep-clients','job-workspace') when 'administration' then p_area='admin'
 when 'projects' then p_area='job-management' else false end) then raise insufficient_privilege; end if;
 if (p_sv is null)<>(p_ov is null) or (p_root is null and p_sv is not null) then raise invalid_parameter_value; end if;
 if p_versions is not null and (p_area<>'clients' or p_root is not null or p_sv is not null or jsonb_typeof(p_versions)<>'array') then raise invalid_parameter_value; end if;
 with requested as materialized (
  select * from jsonb_to_recordset(p_versions) as v(id uuid,sv integer,ov integer)
 ), visible as (
 select r.*,v.source_id,v.source_version,v.order_version,v.snapshot,m.name assigned_name
 from wm_endpoint.root r join lateral (select s.* from wm_endpoint.signed_order s where s.root_id=r.id
 and (p_sv is null or (s.source_version=p_sv and s.order_version=p_ov))
 and (p_versions is null or exists(select from requested t where (t.id,t.sv,t.ov)=(r.id,s.source_version,s.order_version)))
 order by source_version desc,order_version desc limit 1) v on true
 left join wm_endpoint.member m on m.actor=r.owner_id and m.active and m.department='rep'
 where (p_root is null or r.id=p_root) and wm_endpoint.allowed(r.id,p_area)
 ), projected as (
 select v.*, j.facts, j.eligible, j.released, j.closed, j.booked,j.booking_history,j.completed,j.scheduled,h.confirmed visit_booked,h.proposed visit_proposed
 from visible v cross join lateral (select
 coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'at',recorded_at,'sourceVersion',source_version,'orderVersion',order_version,
 'signer',case when kind='signoff' then signer end,'description',case when kind in ('instruction','conversation','signoff') then description end)
 order by recorded_at desc,id) filter(where verified),'[]'::jsonb) facts,
 coalesce(bool_or(kind='release' and verified and (source_version,order_version)=(v.source_version,v.order_version)
 and exists(select from wm_endpoint.readiness ready where ready.root_id=v.id and ready.ready and ready.stamp=f.readiness_stamp
 and (ready.source_version,ready.order_version)=(v.source_version,v.order_version))
 and not exists(select from wm_endpoint.signed_order newer where newer.root_id=v.id
 and (newer.source_version,newer.order_version)>(v.source_version,v.order_version))),false) released,
 bool_or(verified and kind in ('release','booking','completion','schedule','conversation','instruction')) eligible,
 bool_or(verified and kind='signoff') closed,bool_or(f.verified and f.kind='booking' and f.source_kind='workflow'
 and (f.source_version,f.order_version)=(v.source_version,v.order_version)
 and exists(select from wm_endpoint.readiness stamp where stamp.root_id=f.root_id and stamp.ready
 and (stamp.source_version,stamp.order_version,stamp.stamp)=(f.source_version,f.order_version,f.readiness_stamp))
 and exists(select from wm_endpoint.job_fact release where release.root_id=f.root_id and release.kind='release'
 and release.verified and release.source_kind='workflow' and release.id=f.release_id and f.recorded_at>=release.recorded_at and f.recorded_at<=statement_timestamp() and
 (release.source_version,release.order_version,release.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and not exists(select from wm_endpoint.job_fact newer where newer.root_id=f.root_id and newer.kind='release' and newer.verified
 and (newer.source_version,newer.order_version,newer.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and (newer.recorded_at,newer.id)>(release.recorded_at,release.id)))) booked,bool_or(verified and kind='booking') booking_history,
 bool_or(verified and kind='completion') completed,bool_or(verified and kind='schedule'
 and (f.source_version,f.order_version)=(v.source_version,v.order_version)
 and exists(select from wm_endpoint.readiness stamp where stamp.root_id=f.root_id and stamp.ready
 and (stamp.source_version,stamp.order_version,stamp.stamp)=(f.source_version,f.order_version,f.readiness_stamp))
 and exists(select from wm_endpoint.job_fact release where release.root_id=f.root_id and release.kind='release'
 and release.verified and release.id=f.release_id and
 (release.source_version,release.order_version,release.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and not exists(select from wm_endpoint.job_fact newer where newer.root_id=f.root_id and newer.kind='release' and newer.verified
 and (newer.source_version,newer.order_version,newer.readiness_stamp)=(f.source_version,f.order_version,f.readiness_stamp)
 and (newer.recorded_at,newer.id)>(release.recorded_at,release.id)))) scheduled
 from wm_endpoint.job_fact f where f.root_id=v.id and f.verified
 and (f.audience='shared' or (f.audience='staff' and identity->>'role'<>'rep') or (f.audience='management' and identity->>'role'='management'))
 and (f.source_kind='workflow' or (f.source_kind='payment' and exists(select from public.yello_qa_booked_payments pay
 where pay.sale_id=v.sale_id and pay.finance_reader=wm_endpoint.live_actor())))) j
 cross join lateral (select bool_or(state='confirmed') confirmed,bool_or(state='proposed') proposed
 from (select distinct on (t.visit_id) t.state from wm_endpoint.visit_event t join wm_endpoint.job_fact f on f.id=t.release_id and f.root_id=t.root_id
 and f.id=(select j.id from wm_endpoint.job_fact j where j.root_id=v.id and j.verified and j.kind='release'
 order by j.recorded_at desc,j.id desc limit 1) and f.source_kind='workflow' and f.audience='staff'
 and f.source_version=v.source_version and f.order_version=v.order_version and f.readiness_stamp=t.stamp
 join wm_endpoint.readiness d on d.root_id=f.root_id and d.stamp=t.stamp and d.ready
   and (d.source_version,d.order_version)=(f.source_version,f.order_version)
 join wm_endpoint.bridge_confirmation c on c.release_id=f.id and c.stamp=t.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=t.stamp and be.root_id=t.root_id and be.withdrawn_at is null and be.open_findings=0
 where t.root_id=v.id and identity->>'role' in ('management','projects')
 order by t.visit_id,t.revision desc) heads) h
 where identity->>'role'<>'projects' or (j.released and not coalesce(j.closed,false)
 and not coalesce(j.completed,false) and v.order_version=1 and exists(select from wm_endpoint.visit_scope t join wm_endpoint.job_fact f on f.id=t.release_id and f.root_id=t.root_id
 and f.id=(select j.id from wm_endpoint.job_fact j where j.root_id=v.id and j.verified and j.kind='release'
 order by j.recorded_at desc,j.id desc limit 1) and f.source_kind='workflow' and f.audience='staff'
 and f.source_version=v.source_version and f.order_version=v.order_version and f.readiness_stamp=t.stamp
 join wm_endpoint.readiness d on d.root_id=f.root_id and d.stamp=t.stamp and d.ready
   and (d.source_version,d.order_version)=(f.source_version,f.order_version)
 join wm_endpoint.bridge_confirmation c on c.release_id=f.id and c.stamp=t.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=t.stamp and be.root_id=t.root_id and be.withdrawn_at is null and be.open_findings=0
 join wm_access.session s on s.user_id=t.actor and s.provider_id=(auth.jwt()->>'session_id')::uuid
  and s.retired_at is null and least(s.expires_at,s.provider_expires_at)>clock_timestamp()
 join wm_access.reviewer reviewer on reviewer.user_id=t.actor and reviewer.version=s.grant_version
   and reviewer.role='projects' and reviewer.active
 join auth.users u on u.id=t.actor and u.email_confirmed_at is not null and u.deleted_at is null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where t.root_id=v.id and t.actor=wm_endpoint.live_actor() and t.revoked_at is null
 and t.starts_at<=clock_timestamp() and t.ends_at>clock_timestamp()
 and not exists(select from wm_endpoint.visit_scope other where other.root_id=t.root_id and other.release_id=t.release_id
  and other.stamp=t.stamp and other.id<>t.id and other.revoked_at is null
  and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())))
 ) select coalesce(jsonb_agg(case when identity->>'role'='projects' then jsonb_build_object(
 'id',id,'saleId',sale_id,'sourceVersion',source_version,'orderVersion',order_version,'releaseCurrent',released,
 'jobStatus',case when visit_booked then 'Visit booked' when booked then 'Install Booked' when booking_history then 'Readiness review required'
 when visit_proposed then 'Visit proposed' when scheduled then 'Scheduled' else 'Ready to Schedule' end,
 'signed',jsonb_build_object('clientName',snapshot->'clientName','site',snapshot->'site',
 'systemType',snapshot->'systemType','products',snapshot->'products'))
 else jsonb_build_object('id',id,'saleId',sale_id,'clientId',client_id,'sourceId',source_id,
 'sourceVersion',source_version,'orderVersion',order_version,'revision',revision,'assignedRep',assigned_name,
 'signed',snapshot,'canNote',p_area='activity' and identity->>'role'='management',
 'releaseCurrent',released,'jobFacts',case when p_area='job-workspace' then facts else '[]'::jsonb end,
 'jobStatus',case when closed then 'Closed' when not released then 'Readiness review required' when completed then 'Ready for sign-off'
 when visit_booked then 'Visit booked' when booked then 'Install Booked' when booking_history then 'Readiness review required' when visit_proposed then 'Visit proposed' when scheduled then 'Scheduled' else 'Ready to Schedule' end) || case when p_area in ('activity','rep-clients','job-workspace') then jsonb_build_object('events',wm_endpoint.events(id,p_area)) else '{}'::jsonb end || case when p_area='activity' then jsonb_build_object('communicationsMapped',communication_mapped) else '{}'::jsonb end end order by sale_id,id),'[]'::jsonb) into rows
 from projected where (p_area<>'job-management' or released) and (p_area<>'job-workspace' or eligible);
 if p_versions is not null and jsonb_array_length(rows)<>jsonb_array_length(p_versions) then raise no_data_found; end if;
 if current_setting('role',true)='authenticated'
    and auth.jwt()->>'role'='authenticated' then
   return jsonb_build_object('records',rows,'count',jsonb_array_length(rows),'scope',
       jsonb_build_object('actor',identity->'actor','role',identity->'role',
         'finance',identity->'finance','expiresAt',case when identity->>'role'='projects' then
        least((identity->>'expiresAt')::bigint,(select floor(extract(epoch from min(t.ends_at))*1000)
        from wm_endpoint.visit_scope t where t.actor=wm_endpoint.live_actor() and t.revoked_at is null
          and t.starts_at<=statement_timestamp() and t.ends_at>statement_timestamp()))
        else (identity->>'expiresAt')::bigint end));
 end if;
 return jsonb_build_object('records',rows,'count',jsonb_array_length(rows));
end $src$);
 select * into strict installed from pg_proc where oid=prior.oid;
 if installed.proacl is distinct from prior.proacl or installed.proconfig is distinct from prior.proconfig
 or installed.proowner<>prior.proowner or installed.prosecdef<>prior.prosecdef or installed.provolatile<>prior.provolatile
 or encode(sha256(convert_to(installed.prosrc,'UTF8')),'hex')<>'acc4527e76803574d89ef3bf086d52ab78dc049a5de06247855adaf5ac246cfe'
 then raise exception 'Unexpected reader change';end if;
 end $patch$;
do $patch$
 declare prior pg_proc%rowtype; installed pg_proc%rowtype;
 begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if;
 select * into strict prior from pg_proc p where p.oid='wm_access.wm_access_open(text,uuid,uuid,timestamptz,timestamptz,timestamptz,text)'::regprocedure
 and p.proowner='postgres'::regrole and p.prosecdef and p.proacl is not null
 and p.proconfig=array['search_path=pg_catalog, pg_temp']
 and has_function_privilege('wm_preview_app',p.oid,'execute')
 and not exists(select from aclexplode(p.proacl) a where a.grantee not in (p.proowner,'wm_preview_app'::regrole) or a.is_grantable)
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='38b0331d0c487bfbd9fa43dcf9092a0a6f3168137c9c6b4b3b3020aeb6e467a4';
 execute format($ddl$create or replace function wm_access.wm_access_open(p_id text,p_actor uuid,p_provider uuid,p_issued timestamptz,p_provider_expires timestamptz,p_expires timestamptz,p_token text)
 returns text language sql volatile security definer set search_path=pg_catalog,pg_temp as %L$ddl$,replace($src$
  with admitted as (
    select r.user_id, r.version, a.id as provider_id, r.role
    from wm_access.reviewer r
    join auth.sessions a on a.id = p_provider and a.user_id = r.user_id
    where r.user_id = p_actor and r.active and (r.role in ('management', 'rep', 'finance') or (r.role='projects' and (exists (
 select from wm_endpoint.member m
 join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 join wm_endpoint.visit_scope q on q.actor=m.actor and q.revoked_at is null
   and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()
 join wm_endpoint.record_grant g on g.root_id=q.root_id and g.actor=m.actor and g.kind='staff'
 join wm_endpoint.readiness d on d.root_id=q.root_id and d.stamp=q.stamp and d.ready and d.order_version=1
 join wm_endpoint.bridge_confirmation c on c.release_id=q.release_id and c.stamp=q.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=q.stamp and be.root_id=q.root_id and be.withdrawn_at is null and be.open_findings=0
 where m.department='projects' and m.active and m.actor=r.user_id
 and not exists(select from wm_endpoint.visit_scope other where other.root_id=q.root_id and other.release_id=q.release_id
   and other.stamp=q.stamp and other.id<>q.id and other.revoked_at is null
   and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())) or exists(select from wm_endpoint.roster_manager rm
  join wm_endpoint.member m on m.actor=rm.actor and m.active and m.department='projects'
  join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
  where rm.actor=r.user_id and rm.starts_at<=clock_timestamp() and rm.ends_at>clock_timestamp()
   and rm.revoked_at is null and not exists(select from wm_endpoint.roster_manager other
    where other.actor=rm.actor and other.id<>rm.id and other.revoked_at is null
     and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())))))
      and (a.not_after is null or a.not_after > statement_timestamp())
      and p_id ~ '^[a-f0-9]{64}$' and length(p_token) between 1 and 16384
      and isfinite(p_issued) and isfinite(p_provider_expires) and isfinite(p_expires)
      and p_issued >= 'epoch'::timestamptz and p_issued <= statement_timestamp() + interval '60 seconds'
      and p_provider_expires > greatest(statement_timestamp(), p_issued)
      and p_expires > statement_timestamp()
      and p_expires <= least(p_provider_expires, statement_timestamp() + interval '1 hour')
    for share of r, a
  ), opened as (
    insert into wm_access.session (id, user_id, grant_version, provider_id, expires_at, provider_expires_at, token)
    select p_id, user_id, version, provider_id, p_expires, p_provider_expires, p_token from admitted
    on conflict do nothing
    returning id
  )
  select admitted.role from admitted cross join opened;
$src$,chr(10),chr(13)||chr(10)));
 select * into strict installed from pg_proc where oid=prior.oid;
 if installed.proacl is distinct from prior.proacl or installed.proconfig is distinct from prior.proconfig
 or installed.proowner<>prior.proowner or installed.prosecdef<>prior.prosecdef or installed.provolatile<>prior.provolatile
 or encode(sha256(convert_to(installed.prosrc,'UTF8')),'hex')<>'9e2f95212767ecd660af2600cae07e34705ba2da638f96060c2e6caa90cb3bc2'
 then raise exception 'Unexpected reader change';end if;
 end $patch$;
do $patch$
 declare prior pg_proc%rowtype; installed pg_proc%rowtype;
 begin
 if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if;
 select * into strict prior from pg_proc p where p.oid='wm_access.wm_access_read(text,text,text)'::regprocedure
 and p.proowner='postgres'::regrole and p.prosecdef and p.proacl is not null
 and p.proconfig=array['search_path=pg_catalog, pg_temp']
 and has_function_privilege('wm_preview_app',p.oid,'execute')
 and not exists(select from aclexplode(p.proacl) a where a.grantee not in (p.proowner,'wm_preview_app'::regrole) or a.is_grantable)
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='b6a01e31c841b6d312de8f9a438fe6cedc7ca6ed27d504fee5b710ecd58d28f7';
 execute format($ddl$create or replace function wm_access.wm_access_read(p_id text,p_surface text,p_target text) returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as %L$ddl$,$src$
declare output jsonb;
begin
-- Review fragment only. Inside the rehearsed wm_access_read PL/pgSQL body,
-- before native-active-read. No standalone migration or change to grants.
if p_surface = 'finance-binding' then
  if session_user <> 'wm_preview_app' or p_target is not null
     or p_id is null or p_id !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status','forbidden');
  end if;
  select case
    when s.retired_at is not null then jsonb_build_object('status','signed_out','id',s.id)
    when r.active and r.role = 'finance' and r.version = s.grant_version
      and a.id is not null and s.expires_at > statement_timestamp()
      and s.provider_expires_at > statement_timestamp()
      and (a.not_after is null or a.not_after > statement_timestamp())
    then jsonb_build_object(
      'status','active','id',s.id,'actor',r.actor,'role',r.role,
      'userId',s.user_id,'providerId',s.provider_id,'grantVersion',s.grant_version::text,
      'until',floor(extract(epoch from least(s.expires_at,s.provider_expires_at,a.not_after))*1000))
    else jsonb_build_object('status','forbidden')
  end into output
  from wm_access.session s
  left join wm_access.reviewer r on r.user_id = s.user_id
  left join auth.sessions a on a.id = s.provider_id and a.user_id = s.user_id
  where s.id = p_id;
  return coalesce(output,jsonb_build_object('status','signed_out','id',p_id));
end if;

  if p_surface='native-active-read' then
    if session_user<>'wm_preview_app' or p_target is not null then
      return '{"status":"forbidden"}'::jsonb;
    end if;
    if p_id is null or p_id!~'^[a-f0-9]{64}$' then return '{"status":"signed_out"}'::jsonb; end if;
    select case when r.role not in ('management','rep') and not (r.role='projects' and (exists (
 select from wm_endpoint.member m
 join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 join wm_endpoint.visit_scope q on q.actor=m.actor and q.revoked_at is null
   and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()
 join wm_endpoint.record_grant g on g.root_id=q.root_id and g.actor=m.actor and g.kind='staff'
 join wm_endpoint.readiness d on d.root_id=q.root_id and d.stamp=q.stamp and d.ready and d.order_version=1
 join wm_endpoint.bridge_confirmation c on c.release_id=q.release_id and c.stamp=q.stamp and c.cancelled_at is null
 join wm_endpoint.bridge_evidence be on be.stamp=q.stamp and be.root_id=q.root_id and be.withdrawn_at is null and be.open_findings=0
 where m.department='projects' and m.active and m.actor=r.user_id
 and not exists(select from wm_endpoint.visit_scope other where other.root_id=q.root_id and other.release_id=q.release_id
   and other.stamp=q.stamp and other.id<>q.id and other.revoked_at is null
   and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())) or exists(select from wm_endpoint.roster_manager rm
  join wm_endpoint.member m on m.actor=rm.actor and m.active and m.department='projects'
  join auth.users u on u.id=m.actor and u.deleted_at is null and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
  where rm.actor=r.user_id and rm.starts_at<=clock_timestamp() and rm.ends_at>clock_timestamp()
   and rm.revoked_at is null and not exists(select from wm_endpoint.roster_manager other
    where other.actor=rm.actor and other.id<>rm.id and other.revoked_at is null
     and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())))) then '{"status":"forbidden"}'::jsonb
      else jsonb_build_object('status','ok','binding',jsonb_build_object(
        'id',s.id,'actor',r.actor,'role',r.role,'userId',s.user_id,'providerId',s.provider_id,
        'grantVersion',s.grant_version::text,'expiresAt',floor(extract(epoch from s.expires_at)*1000),
        'providerExpiresAt',floor(extract(epoch from s.provider_expires_at)*1000),
        'authExpiresAt',floor(extract(epoch from a.not_after)*1000),'token',s.token)) end into output
    from wm_access.session s
    join wm_access.reviewer r on r.user_id=s.user_id and r.active and r.version=s.grant_version
    join auth.sessions a on a.id=s.provider_id and a.user_id=s.user_id
    where s.id=p_id and s.retired_at is null
      and s.expires_at>statement_timestamp() and s.provider_expires_at>statement_timestamp()
      and (a.not_after is null or a.not_after>statement_timestamp());
    return coalesce(output,'{"status":"signed_out"}'::jsonb);
  end if;

  with current_session as materialized (
    select r.actor, r.role
    from wm_access.session s
    join wm_access.reviewer r on r.user_id = s.user_id and r.active and r.version = s.grant_version
    join auth.sessions a on a.id = s.provider_id and a.user_id = s.user_id
    where s.id = p_id and s.retired_at is null
      and s.expires_at > statement_timestamp() and s.provider_expires_at > statement_timestamp()
      and (a.not_after is null or a.not_after > statement_timestamp())
      and r.role in ('management', 'rep', 'finance')
  ), retire_invalid as (
    update wm_access.session set retired_at = statement_timestamp(), retry_at = statement_timestamp()
    where id = p_id and retired_at is null and not exists (select 1 from current_session)
  ), allowed as (
    select actor, role from current_session
    where (p_surface = 'session' and p_target is null)
      or ((case p_surface
        when 'management-list' then 'management' when 'management-detail' then 'management'
        when 'lead-list' then 'rep' when 'lead-detail' then 'rep'
        when 'rep-list' then 'rep' when 'rep-detail' then 'rep'
        when 'finance-list' then 'finance' when 'finance-detail' then 'finance'
      end) = role and (
        (p_surface in ('management-list', 'lead-list', 'rep-list', 'finance-list') and p_target is null)
        or (p_surface in ('management-detail', 'lead-detail', 'rep-detail', 'finance-detail')
          and p_target ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,63}$')
      ))
  ), scoped as (
    select w.client_name, w.id, case
      when p_surface in ('management-list', 'management-detail')
        then jsonb_build_object('id', w.id, 'leadId', w.lead_id, 'saleId', w.sale_id,
          'clientName', w.client_name, 'status', w.status)
      when p_surface in ('lead-list', 'lead-detail', 'rep-list', 'rep-detail')
        then jsonb_build_object('leadId', w.lead_id, 'clientName', w.client_name,
          'status', w.status, 'nextAction', w.next_action)
          || case when p_surface in ('rep-list', 'rep-detail') then jsonb_build_object('id', w.id) else '{}'::jsonb end
      when p_surface in ('finance-list', 'finance-detail')
        then jsonb_build_object('id', w.sale_id, 'saleId', w.sale_id, 'name', w.client_name,
          'bookedDate', p.booked_date, 'completedDate', p.completed_date,
          'totalInvoice', p.total_invoice, 'paid', p.paid, 'balance', p.total_invoice - p.paid,
          'status', 'Invoice on file', 'amounts', jsonb_build_object('invoiceNo', p.invoice_no, 'dueDate', p.due_date),
          'receipts', '[]'::jsonb, 'flags', '[]'::jsonb, 'snapshot', true)
    end as record
    from allowed
    join wm_access.session s on s.id = p_id
    join wm_access.record w on
      (p_surface in ('management-list', 'lead-list', 'rep-list', 'finance-list')
        or (p_surface in ('management-detail', 'rep-detail') and w.id = p_target)
        or (p_surface = 'lead-detail' and w.lead_id = p_target)
        or (p_surface = 'finance-detail' and w.sale_id = p_target))
    left join wm_access.lead_assignment l on l.lead_id = w.lead_id and l.user_id = s.user_id and l.referral_open
    left join wm_access.finance_assignment f on f.sale_id = w.sale_id and f.user_id = s.user_id
    left join wm_access.payment p on p.sale_id = f.sale_id
    where (p_surface in ('management-list', 'management-detail'))
      or (p_surface in ('lead-list', 'lead-detail', 'rep-list', 'rep-detail') and l.lead_id is not null)
      or (p_surface in ('finance-list', 'finance-detail') and p.sale_id is not null)
  )
  select case
    when not exists (select 1 from current_session) then '{"status":"signed_out"}'::jsonb
    when not exists (select 1 from allowed) then '{"status":"forbidden"}'::jsonb
    when p_target is not null and not exists (select 1 from scoped) then '{"status":"missing"}'::jsonb
    else jsonb_build_object('status', 'ok', 'identity',
      (select jsonb_build_object('actor', actor, 'role', role) from allowed))
      || case
        when p_surface = 'session' then '{}'::jsonb
        when p_target is not null then jsonb_build_object('data', (select record from scoped))
        else jsonb_build_object('data',
          coalesce((select jsonb_agg(record order by client_name, id) from scoped), '[]'::jsonb))
      end
  end into output;
  return output;
end;
$src$);
 select * into strict installed from pg_proc where oid=prior.oid;
 if installed.proacl is distinct from prior.proacl or installed.proconfig is distinct from prior.proconfig
 or installed.proowner<>prior.proowner or installed.prosecdef<>prior.prosecdef or installed.provolatile<>prior.provolatile
 or encode(sha256(convert_to(installed.prosrc,'UTF8')),'hex')<>'294de72b2e912cda4f3d3faf2726b95119d56a0d72a518918a5341f45950004d'
 then raise exception 'Unexpected reader change';end if;
 end $patch$;
grant execute on function wm_access.wm_project_visits(text,uuid,uuid,uuid,integer,text,uuid,integer,text,text,text,text,text), wm_access.wm_roster(text,uuid,uuid,uuid,integer,uuid,integer,text,text,jsonb,text,text) to wm_preview_app;
commit;