begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Unexpected test database';end if;
end$$;
lock table sales_intake.receipt in share mode;
create view wm_endpoint.approved_intake with (security_invoker=true,security_barrier=true) as
select r.id root_id,r.sale_id,r.client_id,w.source_id,w.source_version,w.order_version,
 w.event_id,q.receipt_id,q.received_at,(q.received_at at time zone 'Australia/Sydney')::date created_on,
 case when d.action='approve' then 'management' else 'direct' end approval_path
from sales_intake.receipt q
join sales_intake.signed_submission s on s.id=q.submission
join sales_intake.declaration a on a.submission=s.id and a.actor=s.rep
join sales_intake.sale l on l.sale_id=s.sale_id
join wm_endpoint.root r on r.id=l.root_id and r.sale_id=l.sale_id and r.client_id=l.client_id
join wm_endpoint.signed_order w on w.event_id=q.event_id and w.root_id=r.id
 and w.source_id=s.id and w.source_version=s.revision and w.order_version=1 and w.snapshot=s.snapshot
left join sales_intake.decision d on d.submission=s.id
where r.sale_id not like 'HIST-TEST-%' and isfinite(q.received_at)
 and a.declared_at<=q.received_at
 and ((s.snapshot->>'kind'='Approved Submission' and s.snapshot->'outstanding'='[]'::jsonb and d.submission is null)
 or (s.snapshot->>'kind'='Management Approval Submission' and jsonb_array_length(s.snapshot->'outstanding')>0
 and d.action='approve' and d.actor<>s.rep and d.decided_at between a.declared_at and q.received_at))
 and not exists(select from sales_intake.receipt other join sales_intake.signed_submission sibling
 on sibling.id=other.submission where sibling.sale_id=s.sale_id and other.submission<>s.id);
revoke all on wm_endpoint.approved_intake from public,anon,authenticated,service_role,wm_preview_app;
comment on view wm_endpoint.approved_intake is 'Original accepted order only. Use receipt time for Sydney intake day. This does not confer record access, prove a current release or establish any invoice or debt.';
create function wm_access.wm_access_intake(n text,x uuid,y uuid,z uuid,sv integer,ov integer)
returns jsonb stable language sql security definer set search_path=pg_catalog,pg_temp as $read$
select jsonb_build_object('nativeSessionId',n,'actorId',x,'providerSessionId',y,'root',z,
 'until',floor(extract(epoch from least(t.expires_at,t.provider_expires_at,a.not_after))*1000)::bigint,
 'records',coalesce((select jsonb_agg(jsonb_build_object('id',i.root_id,'saleId',i.sale_id,
 'clientId',i.client_id,'sourceVersion',i.source_version,'orderVersion',i.order_version,
 'jobStatus','New Order','releaseCurrent',false,'signed',w.snapshot) order by i.received_at desc,i.root_id)
 from wm_endpoint.approved_intake i
 join wm_endpoint.signed_order w on w.event_id=i.event_id
 where (z is null or (i.root_id,i.source_version,i.order_version)=(z,sv,ov))
 and not exists(select from wm_endpoint.signed_order other where other.root_id=i.root_id and other.event_id<>i.event_id)
 and not exists(select from wm_endpoint.job_fact f where f.root_id=i.root_id and f.kind='release' and f.verified)
 ),'[]'::jsonb))
from wm_access.session t join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
join wm_endpoint.member m on m.actor=t.user_id and m.active and m.department='management'
join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
join auth.sessions a on a.id=t.provider_id and a.user_id=t.user_id and (a.not_after is null or a.not_after>now())
where session_user='wm_preview_app' and current_setting('transaction_read_only')='on'
and t.id=n and t.user_id=x and t.provider_id=y and t.retired_at is null and t.expires_at>now() and t.provider_expires_at>now()
and ((z is null and sv is null and ov is null) or (z is not null and sv>0 and ov=1))
$read$;
revoke all on function wm_access.wm_access_intake(text,uuid,uuid,uuid,integer,integer) from public,anon,authenticated,service_role,wm_preview_worker;
grant execute on function wm_access.wm_access_intake(text,uuid,uuid,uuid,integer,integer) to wm_preview_app;
do $$begin
 if exists(select from sales_intake.receipt q join sales_intake.signed_submission s on s.id=q.submission where s.sale_id not like 'HIST-TEST-%')
 or exists(select from wm_endpoint.approved_intake)
 or exists(select from pg_class c cross join lateral aclexplode(c.relacl) a where c.oid='wm_endpoint.approved_intake'::regclass and a.grantee<>c.relowner)
 or exists(select from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid='wm_access.wm_access_intake(text,uuid,uuid,uuid,integer,integer)'::regprocedure and a.grantee<>p.proowner and (a.grantee<>'wm_preview_app'::regrole or a.is_grantable))
 then raise exception 'Unexpected existing intake or permissions';end if;
end$$;
commit;
