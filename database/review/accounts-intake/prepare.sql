begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $check$begin
 if current_user<>'postgres' or current_database()<>'postgres'
 or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or encode(sha256(convert_to(pg_get_viewdef('wm_endpoint.approved_intake'::regclass),'UTF8')),'hex') is distinct from 'cc226808cfe3e7455215cd8223df841d08f5928aaa77667742f8ca68e11c382c'
 or (select count(*) from (values
 ('wm_access.wm_access_read(text,text,text)','294de72b2e912cda4f3d3faf2726b95119d56a0d72a518918a5341f45950004d'),
 ('wm_access.wm_project_visits(text,uuid,uuid,uuid,integer,text,uuid,integer,text,text,text,text,text)','bf056a2d1fec9177d7784f05b940f2781187031239c9ef4290043ee20c59365a'),
 ('wm_endpoint.released_visit_guard(uuid,timestamptz)','53692e9f5a2c0ac454506051f29083a9d9be36c83dca4da51b9c9d461b8f3f61')) wanted(sig,pin)
 join pg_proc p on p.oid=to_regprocedure(sig) and p.proowner='postgres'::regrole
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=pin)<>3
 then raise exception 'Shared Work intake baseline changed';end if;
end $check$;
create table wm_access.accounts_scope(
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references auth.users(id),grant_version bigint not null,
 root_id uuid not null references wm_endpoint.root(id),event_id uuid not null references wm_endpoint.signed_order(event_id),
 sale_id text not null,receipt_id uuid not null,source_version int not null,order_version int not null,
 starts_at timestamptz not null default clock_timestamp(), ends_at timestamptz not null,
 check(isfinite(starts_at) and isfinite(ends_at) and starts_at<ends_at and ends_at<=starts_at+interval '24 hours')
);
create table wm_access.accounts_retirement(
 scope uuid primary key references wm_access.accounts_scope,
 retired_at timestamptz not null default clock_timestamp()
);
alter table wm_access.accounts_scope enable row level security;
alter table wm_access.accounts_retirement enable row level security;
revoke all on wm_access.accounts_scope,wm_access.accounts_retirement from public,anon,authenticated,service_role,wm_preview_worker,wm_preview_app;

create function wm_access.wm_access_accounts(n text,x uuid,y uuid,z text)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $body$
with session_ok as materialized (
 select t.id,g.actor,t.user_id,t.provider_id,t.grant_version,least(t.expires_at,t.provider_expires_at,a.not_after) cutoff
 from wm_access.session t
 join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='finance' and g.version=t.grant_version
 join auth.sessions a on a.id=t.provider_id and a.user_id=t.user_id
 join auth.users u on u.id=t.user_id and u.email_confirmed_at is not null and u.deleted_at is null
  and not u.is_anonymous and (u.banned_until is null or u.banned_until<=clock_timestamp())
 where session_user='wm_preview_app' and current_setting('transaction_read_only')='on'
 and n~'^[0-9a-f]{64}$' and t.id=n and t.user_id=x and t.provider_id=y and t.retired_at is null
 and least(t.expires_at,t.provider_expires_at,a.not_after)>clock_timestamp()
 and (z is null or z~'^YEG-[0-9]{6,16}$')
), active as materialized (
 select s.* from wm_access.accounts_scope s join session_ok t on t.user_id=s.actor and t.grant_version=s.grant_version
 where s.starts_at<=clock_timestamp() and s.ends_at>clock_timestamp()
 and not exists(select from wm_access.accounts_retirement r where r.scope=s.id)
), selected as materialized (
 select * from active where z is null or sale_id=z
), matched as materialized (
 select s.id,s.ends_at,i.root_id,i.receipt_id,i.sale_id,i.created_on,visit.booked,w.snapshot->>'clientName' as name
 from selected s
 join wm_endpoint.approved_intake i using(root_id,event_id,sale_id,receipt_id,source_version,order_version)
 join wm_endpoint.signed_order w on w.root_id=i.root_id and w.event_id=i.event_id
  and w.order_version=i.order_version and w.source_version=i.source_version
-- Correlated inside the assigned Accounts query, after resolving the exact intake.
-- Filter by the *latest* visit revision before checking confirmation and purpose.
left join lateral (
 select max(v.day) booked
 from wm_endpoint.visit_event v
 join wm_endpoint.visit_scope s on (s.id,s.actor,s.root_id,s.release_id,s.stamp)=
   (v.scope_id,v.actor,v.root_id,v.release_id,v.stamp)
  and v.recorded_at>=s.starts_at and v.recorded_at<s.ends_at
  and (s.revoked_at is null or s.revoked_at>v.recorded_at)
 join wm_endpoint.readiness d on (d.root_id,d.stamp,d.source_version,d.order_version)=
   (v.root_id,v.stamp,i.source_version,i.order_version) and d.ready
 join wm_endpoint.job_fact j on j.id=v.release_id and j.root_id=i.root_id and j.kind='release' and j.verified
   and (j.source_version,j.order_version,j.readiness_stamp)=(i.source_version,i.order_version,v.stamp)
   and j.source_kind='workflow' and j.audience='staff'
 join wm_endpoint.bridge_confirmation c on c.release_id=j.id and c.stamp=v.stamp and c.cancelled_at is null
   and c.actor::text=j.signer and c.confirmed_at=j.recorded_at and c.confirmed_at<c.expires_at
   and c.designation in ('systems','owner') and c.confirmed_at<=v.recorded_at
 join wm_endpoint.bridge_evidence b on b.stamp=v.stamp and b.root_id=i.root_id and b.withdrawn_at is null and b.open_findings=0
 join wm_endpoint.bridge_revision br on br.event_id=i.event_id and br.stamp=v.stamp
 join wm_endpoint.staff_bridge_input head on head.event_id=i.event_id and head.revision=br.revision
 where v.root_id=i.root_id and v.recorded_at<=statement_timestamp()
 and not exists(select from wm_endpoint.visit_event newer where newer.visit_id=v.visit_id and newer.revision>v.revision)
 and v.state='confirmed' and v.operation='confirm' and v.purpose='installation'
 and v.channel is not null and v.reference is not null and v.day>=i.created_on
 and not exists(select from wm_endpoint.job_fact later where later.root_id=i.root_id and later.kind='release'
   and later.verified and later.id<>j.id and later.recorded_at>=j.recorded_at)
 and not exists(select from wm_endpoint.bridge_revision later where later.event_id=i.event_id and later.revision>br.revision)
 and not exists(select from wm_endpoint.staff_bridge_input later where later.event_id=i.event_id and later.revision>br.revision)
 and exists(select from wm_endpoint.systems_packet p join wm_endpoint.staff_bridge_input old using(event_id,revision)
   where p.event_id=i.event_id and p.revision<=br.revision and old.heads=head.heads and old.fingerprint=head.fingerprint
   and p.source_digest=wm_endpoint.released_visit_guard(i.event_id,c.confirmed_at))
) visit on true
 where w.source_id=i.source_id and i.order_version=1 and i.received_at<=clock_timestamp() and i.approval_path in ('management','direct')
 and jsonb_typeof(w.snapshot->'clientName')='string'
 and not exists(select from wm_endpoint.signed_order newer where newer.root_id=i.root_id and newer.event_id<>i.event_id)
 and not exists(select from wm_endpoint.job_fact j where j.root_id=i.root_id and j.verified and j.kind='completion')
)
select jsonb_build_object('native',t.id,'actor',t.actor,'userId',t.user_id,'provider',t.provider_id,'version',t.grant_version::text,
 'target',z,'today',to_char(statement_timestamp() at time zone 'Australia/Sydney','YYYY-MM-DD'),
 'until',floor(extract(epoch from least(t.cutoff,(select min(ends_at) from active)))*1000)::bigint,
 'records',coalesce((select jsonb_agg(jsonb_build_object('assignment',id,'saleId',sale_id,'name',name,
  'created',to_char(created_on,'YYYY-MM-DD'),'booked',to_char(booked,'YYYY-MM-DD')) order by sale_id) from matched),'[]'::jsonb))
from session_ok t where not exists(select from active group by sale_id having count(*)>1)
 and not exists(select from active group by root_id having count(*)>1)
 and (select count(*) from matched)=(select count(*) from selected)
 and (select count(distinct receipt_id) from matched)=(select count(*) from selected)
$body$;
revoke all on function wm_access.wm_access_accounts(text,uuid,uuid,text) from public,anon,authenticated,service_role,wm_preview_worker,wm_preview_app;
do $acl$begin
 if exists(select from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid='wm_access.wm_access_accounts(text,uuid,uuid,text)'::regprocedure and a.grantee<>p.proowner)
 then raise exception 'Unexpected Accounts privilege';end if;
end $acl$;
commit;
