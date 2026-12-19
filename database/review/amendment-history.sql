-- Private assessment source. No entry point for the browser or preview role.
-- first_direct_intake already verifies the original receipt, contiguous
-- returned predecessors, their independent reviewers and assignment windows.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
create function wm_endpoint.amendment_history(z uuid,e uuid) returns jsonb
 language sql stable security invoker set search_path=pg_catalog,pg_temp set timezone='UTC' as $timeline$
 with versions as (
   select i.source_version,i.received_at,s.id,s.revision,s.snapshot->>'kind' as path,
          s.recorded_at,d.declared_at,r.decided_at
   from wm_endpoint.first_direct_intake i
   join sales_intake.signed_submission accepted on accepted.id=i.source_id
     and accepted.sale_id=i.sale_id and accepted.revision=i.source_version
   join sales_intake.signed_submission s on s.sale_id=i.sale_id and s.rep=accepted.rep
     and s.revision between 1 and i.source_version
   join sales_intake.declaration d on d.submission=s.id and d.actor=s.rep
   left join sales_intake.decision r on r.submission=s.id
   where i.root_id=z and i.event_id=e and i.order_version=1 and i.approval_path='direct'
     and isfinite(s.recorded_at) and isfinite(d.declared_at) and isfinite(i.received_at)
     and s.recorded_at<=d.declared_at and d.declared_at<=i.received_at
     and ((s.id=i.source_id and s.snapshot->>'kind'='Approved Submission' and r.submission is null)
       or (s.revision<i.source_version and s.snapshot->>'kind'='Management Approval Submission'
          and r.action='return' and r.actor<>s.rep and isfinite(r.decided_at)
          and d.declared_at<=r.decided_at and r.decided_at<=i.received_at))
 )
 select jsonb_agg(jsonb_build_object('sourceId',id,'version',revision,'path',path,
          'recordedAt',recorded_at,'at',declared_at,'returnedAt',decided_at,
          'receivedAt',case when revision=source_version then received_at end) order by revision)
 from versions having count(*)=max(source_version) and count(distinct revision)=count(*)
$timeline$;
revoke all on function wm_endpoint.amendment_history(uuid,uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
