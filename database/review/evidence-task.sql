-- yello-crm-test only. Read existing events for one job. No new work rows or rights.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $check$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or to_regprocedure('wm_endpoint.systems_guard(uuid)') is null
 or to_regclass('wm_endpoint.systems_packet') is null
 or to_regclass('wm_endpoint.first_direct_intake') is null
 then raise exception 'Review test evidence prerequisites';end if;
end$check$;

create function wm_endpoint.evidence_task(job uuid,ev uuid) returns text
language sql volatile strict security invoker set search_path=pg_catalog,pg_temp as $task$
 select case
   when p.source_digest is distinct from wm_endpoint.systems_guard(ev) then 'capture'
   when exists(select from wm_endpoint.staff_systems_event c
      where c.event_id=ev and c.revision=h.revision and c.kind='call')
     and not exists(select from wm_endpoint.bridge_revision b
      where b.event_id=ev and b.revision>=h.revision) then 'sync'
   else 'idle' end
 from wm_endpoint.root r join wm_endpoint.first_direct_intake i on i.root_id=r.id
 left join lateral (select * from wm_endpoint.staff_bridge_input j
   where j.event_id=ev order by j.revision desc limit 1) h on true
 left join lateral (select t.source_digest from wm_endpoint.systems_packet t
   join wm_endpoint.staff_bridge_input old using(event_id,revision)
   where t.event_id=ev and t.revision<=h.revision and old.fingerprint=h.fingerprint
     and old.heads=h.heads order by t.revision desc limit 1) p on true
 where r.id=job and i.event_id=ev and i.order_version=1 and i.approval_path='direct'
 and not exists(select from unnest(array[r.sale_id::text,r.client_id::text]) as ids(ident)
   where btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG-|CID-)?0*900(0[0-9]{3}|100[0-9])$)')
 and not exists(select from wm_endpoint.admin_final_scope f
   join wm_endpoint.signed_order w on w.event_id=f.event_id where w.root_id=job)
 and not wm_endpoint.amendment_blocked(job,null)
 and not exists(select from wm_endpoint.job_fact j where j.root_id=job and j.verified and j.kind in ('completion','signoff'))
 and not exists(select from wm_endpoint.readiness a where a.root_id=job and a.ready)
 and exists(select from wm_endpoint.stock_reservation s where s.event_id=ev)
$task$;
revoke all on function wm_endpoint.evidence_task(uuid,uuid) from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;
do $check$begin
 if not exists(select from pg_proc p where p.oid='wm_endpoint.evidence_task(uuid,uuid)'::regprocedure
   and p.proowner='postgres'::regrole and not p.prosecdef and p.proacl is not null
   and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner))
 then raise exception 'Review evidence task access';end if;
end$check$;
commit;
