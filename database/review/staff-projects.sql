-- Inactive. After Systems storage and the private recheck view and bridge RPC.
-- Only the outer, guarded entry may ever be delegated to the preview server.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $target$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
    or to_regclass('wm_endpoint.systems_packet') is null or to_regclass('wm_endpoint.bridge_recheck') is null
    or exists(select from pg_roles where rolname in('anon','authenticated','wm_preview_app','service_role','wm_preview_worker')
      and has_function_privilege(oid,'wm_access.wm_access_bridge(text,uuid,uuid,uuid,integer,integer,uuid,text,uuid,boolean)','execute'))
 then raise exception 'Review private Projects dependencies';end if;
end$target$;

create function wm_access.wm_staff_projects(n text,x uuid,y uuid,z uuid,sv integer,ov integer,
 reviewed bigint,op text,challenge uuid,confirmed boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $projects$
declare
  e uuid; r bigint; result uuid; current_guard text; expected uuid;
begin
 if session_user<>'wm_preview_app' or ov is distinct from 1 or reviewed is null or reviewed<=0
   or op is null or op not in ('prepare','submit','cancel') or confirmed is distinct from (op='submit')
 then raise insufficient_privilege;end if;
 select w.event_id into e from wm_endpoint.root t join wm_endpoint.signed_order w on w.root_id=t.id
   join wm_endpoint.record_grant j on j.root_id=t.id and j.actor=x and j.kind='staff'
   join wm_endpoint.bridge_authority a on a.actor=x and a.designation in ('systems','owner')
     and a.revoked_at is null and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
   where t.id=z and w.source_version=sv and w.order_version=ov
   for update of t for share of j,a;
 if not found then raise insufficient_privilege;end if;

 select stamp into expected from wm_endpoint.bridge_revision where event_id=e and revision=reviewed;
 if expected is null then raise insufficient_privilege;end if;
 -- Cancellation never needs stock. The inner function revalidates the
 -- original provider, grant version, designation, expiry and challenge.
 if op<>'cancel' then
   perform wm_endpoint.require_non_qa_order(z);
   current_guard:=wm_endpoint.systems_guard(e);
   select i.revision into r from wm_endpoint.staff_bridge_input i
    join wm_endpoint.bridge_revision b using(event_id,revision)
    join wm_endpoint.staff_systems_event v on v.event_id=i.event_id and v.revision=i.revision and v.kind='call'
    join wm_endpoint.bridge_source voice on voice.event_id=e and voice.id::text=b.sources->>'call' and voice.kind='call'
      and voice.actor=v.actor and voice.happened_at=v.happened_at and voice.proof->>'outcome'=v.outcome
      and voice.proof->>'stamp'=v.binding
    where i.event_id=e and b.stamp=expected
      and not exists(select from wm_endpoint.staff_bridge_input later where later.event_id=e and later.revision>i.revision)
      and exists(select from wm_endpoint.systems_packet p join wm_endpoint.staff_bridge_input old using(event_id,revision)
          where p.event_id=e and p.revision<=i.revision and p.source_digest=current_guard
            and old.fingerprint=i.fingerprint and old.heads=i.heads)
      and (select count(distinct s.kind) from wm_endpoint.bridge_source s
        join wm_endpoint.staff_systems_event d on d.event_id=s.event_id and d.kind=s.kind and d.id::text=s.proof->>'id'
          and d.actor=s.actor and d.happened_at=s.happened_at
        where s.event_id=e and s.id::text=b.sources->>s.kind and d.kind<>'call'
          and d.revision<i.revision and d.binding=i.heads->'checks'->>d.kind
          and not exists(select from wm_endpoint.staff_systems_event later
            where later.event_id=e and later.kind=d.kind and later.revision>d.revision)
          and not exists(select from wm_endpoint.staff_bridge_input changed where changed.event_id=e
            and changed.revision>=d.reviewed and (changed.heads->'checks'->>d.kind) is distinct from d.binding)
          and (d.kind<>'inventory' or s.proof->>'reservation'=i.heads->>'reservation'))=8
      and (select count(*) from wm_endpoint.stock_reservation h where h.event_id=e
          and not exists(select from wm_endpoint.stock_result t where t.hold_id=h.id and t.operation='withdraw'))=1;
   if not found or current_guard is null then raise insufficient_privilege;end if;
 end if;

 result:=wm_access.wm_access_bridge(n,x,y,z,sv,ov,expected,op,challenge,confirmed);
 if op<>'cancel' and (result is null or wm_endpoint.systems_guard(e) is distinct from current_guard)
 then raise insufficient_privilege;end if;
 if op='submit' and not exists(select from wm_endpoint.readiness a
    join wm_endpoint.job_fact f using(root_id,source_version,order_version)
    join wm_endpoint.bridge_confirmation c on c.release_id=f.id and c.stamp=a.stamp
    where a.root_id=z and a.source_version=sv and a.order_version=ov and a.ready and a.stamp=expected
      and f.id=result and f.verified and f.kind='release' and f.readiness_stamp=expected
      and f.source_kind='workflow' and f.audience='staff' and f.signer=x::text
      and c.token=challenge and c.actor=x and c.confirmed_at=f.recorded_at
      and c.confirmed_at<c.expires_at and c.cancelled_at is null)
 then raise insufficient_privilege;end if;
 if op='prepare' then return jsonb_build_object('challenge',result);end if;
 if op='cancel' and result is not null then raise insufficient_privilege;end if;
 return jsonb_build_object('operation',op);
end$projects$;
revoke all on function wm_access.wm_staff_projects(text,uuid,uuid,uuid,integer,integer,bigint,text,uuid,boolean)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
