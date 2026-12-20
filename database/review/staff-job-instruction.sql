-- Private, inactive candidate after staff STC and bridge-amendment. No enrolments, execution
-- grants, updates to old instructions, notifications or releases.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
   or to_regprocedure('wm_endpoint.locked_instruction(uuid,uuid)') is null
   or not exists(select from pg_trigger where tgrelid='wm_endpoint.bridge_evidence'::regclass
     and tgname='require_current_staff_stc' and tgenabled='O')
   or exists(select from wm_endpoint.bridge_evidence b join wm_endpoint.signed_order w
     using(root_id,source_version,order_version) join wm_endpoint.staff_final_scope f on f.event_id=w.event_id
     where b.withdrawn_at is null)
 then raise exception 'Reconcile staff instruction baseline';end if;
end$guard$;
create table wm_endpoint.instruction_scope(
 id uuid primary key, event_id uuid not null references wm_endpoint.staff_final_scope(event_id),
 actor uuid not null references auth.users, starts_at timestamptz not null, ends_at timestamptz not null,
 check(isfinite(starts_at) and isfinite(ends_at) and ends_at>starts_at),
 unique(id,event_id,actor)
);
create table wm_endpoint.instruction_revocation(
 scope_id uuid primary key references wm_endpoint.instruction_scope,
 revoked_at timestamptz not null default clock_timestamp()
);
create table wm_endpoint.instruction_electrician(
 fact_id uuid primary key references wm_endpoint.job_fact, scope_id uuid not null,
 event_id uuid not null, actor uuid not null, saved_at timestamptz not null,
 prior_id uuid references wm_endpoint.job_fact,
 electrician text not null check(electrician in ('Matthew','Shane','Scott','Other')),
 other_name text not null check(length(other_name)<=100 and (electrician='Other')=(other_name<>'')),
 foreign key(scope_id,event_id,actor) references wm_endpoint.instruction_scope(id,event_id,actor),
 unique(event_id,saved_at)
);
alter table wm_endpoint.instruction_scope enable row level security;
alter table wm_endpoint.instruction_revocation enable row level security;
alter table wm_endpoint.instruction_electrician enable row level security;
revoke all on wm_endpoint.instruction_scope,wm_endpoint.instruction_revocation,wm_endpoint.instruction_electrician
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_instruction_scope before update or delete on wm_endpoint.instruction_scope
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger preserve_instruction_revocation before update or delete on wm_endpoint.instruction_revocation
 for each row execute function wm_endpoint.preserve_bridge_source();
create trigger preserve_assignment before update or delete on wm_endpoint.instruction_electrician
 for each row execute function wm_endpoint.preserve_bridge_source();
-- The allocation owner saves a dedicated, structured current instruction.
-- Never parse an old note or populate this selection from an STC event.
do $install$begin execute replace($src$
create function wm_access.wm_save_job_electrician(n text,x uuid,y uuid,z uuid,sv integer,
 request_id uuid,expected uuid,choice text,other_value text) returns jsonb
 language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare who record; current_id uuid; saved timestamptz; previous_at timestamptz;
 e uuid; opening boolean:=num_nonnulls(request_id,expected,choice,other_value)=0; result jsonb;
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
   or n is null or n !~ '^[a-f0-9]{64}$' or sv is null or sv<1
   or (not opening and (request_id is null or choice is null or other_value is null
   or choice not in ('Matthew','Shane','Scott','Other') or (choice='Other')<>(other_value<>'')
   or length(other_value)>100 or btrim(other_value)<>other_value or other_value ~ '[[:cntrl:]]'
   or (choice='Other' and (other_value !~ '[^[:space:]]' or lower(other_value) in
     ('other','unknown','not supplied','unassigned','unavailable','n/a','not given','-','matthew','shane','scott')))))
 then raise insufficient_privilege;end if;
 select w.event_id into strict e from wm_endpoint.signed_order w where w.root_id=z and w.source_version=sv and w.order_version=1;
 perform 1 from wm_endpoint.root where id=z and exists(
   select from wm_endpoint.instruction_scope s join wm_endpoint.signed_order w using(event_id)
   where s.actor=x and s.event_id=e and w.root_id=z) for update;
 if not found then raise insufficient_privilege;end if;
 select s.id,i.source_version,i.order_version,
   least(s.ends_at,t.expires_at,t.provider_expires_at,h.not_after) as cutoff into strict who
 from wm_endpoint.instruction_scope s
 join wm_endpoint.first_direct_intake i using(event_id)
 join wm_endpoint.staff_final_scope f on f.event_id=s.event_id
 join wm_endpoint.admin_order_event a on a.event_id=f.event_id and a.scope_id=f.scope_id and a.actor=f.actor
   and a.operation='approve' and a.evidence_digest=f.evidence_digest
   and a.happened_at>=date_trunc('milliseconds',f.starts_at) and a.happened_at<f.ends_at
 join wm_endpoint.member m on m.actor=s.actor and m.active and m.department='management'
 join wm_endpoint.record_grant access_row on access_row.actor=m.actor and access_row.root_id=i.root_id
   and access_row.kind='staff'
 join wm_access.session t on t.user_id=m.actor and t.retired_at is null
 join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
 join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
 join auth.sessions h on h.user_id=u.id and h.id=t.provider_id
 where t.id=n and t.user_id=x and t.provider_id=y and s.event_id=e and i.root_id=z and i.order_version=1
   and s.starts_at<=clock_timestamp() and s.ends_at>clock_timestamp()
   and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
   and (h.not_after is null or h.not_after>clock_timestamp())
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
   and not exists(select from wm_endpoint.instruction_revocation v where v.scope_id=s.id)
   and not exists(select from wm_endpoint.staff_final_revocation v where v.scope_id=f.scope_id)
   and not exists(select from wm_endpoint.signed_order w where w.root_id=z and w.event_id<>e)
   and not exists(select from wm_endpoint.job_fact j where j.root_id=z and j.kind in ('release','booking','schedule','completion','signoff') and j.verified)
   and not exists(select from wm_endpoint.staff_stc_event st where st.event_id=e and st.actor=x)
 for update of s,f for share of access_row,m,t,g,u,h;
 -- This path cannot bring a new order into Job Workspace or use a payment fact.
 perform 1 from wm_endpoint.job_fact j where j.root_id=z and j.source_version=sv and j.order_version=1
   and j.kind in ('conversation','instruction') and j.verified and j.source_kind='workflow'
   and j.audience in ('shared','staff','management') and j.recorded_at<=clock_timestamp()
 for share;
 if not found then raise insufficient_privilege;end if;
 select id,recorded_at into current_id,previous_at from wm_endpoint.job_fact
 where root_id=z and kind='instruction' order by recorded_at desc,id limit 1;
 -- Never silently replace general job advice with an electrician-only entry.
 if current_id is not null and not exists(select from wm_endpoint.instruction_electrician d
    join wm_endpoint.job_fact j on j.id=d.fact_id
    where d.fact_id=current_id and d.event_id=e and d.saved_at=j.recorded_at and j.verified
      and j.source_kind='workflow' and j.audience='management' and j.source_version=sv and j.order_version=1
      and j.description='Assigned electrician · '||case when d.electrician='Other' then d.other_name else d.electrician end)
 then raise insufficient_privilege;end if;
 if clock_timestamp()>=who.cutoff or (select count(*) from wm_endpoint.job_fact
   where root_id=z and kind='instruction' and recorded_at=previous_at)>1 then raise insufficient_privilege;end if;
 result:=jsonb_build_object('head',current_id,'scope',who.id,'event',e,'until',floor(extract(epoch from who.cutoff)*1000)::bigint);
 if opening then return result;end if;
 if exists(select from wm_endpoint.instruction_electrician a where a.fact_id=request_id and a.fact_id=current_id
   and a.scope_id=who.id and a.prior_id is not distinct from expected and a.electrician=choice and a.other_name=other_value)
 then return result;end if;
 saved:=date_trunc('milliseconds',clock_timestamp());
 if current_id is distinct from expected or previous_at>=saved or saved>=who.cutoff
 then raise insufficient_privilege;end if;
 insert into wm_endpoint.job_fact(id,root_id,source_version,order_version,kind,verified,recorded_at,description,source_kind,audience)
 values(request_id,z,who.source_version,who.order_version,'instruction',true,saved,
   'Assigned electrician · '||case when choice='Other' then other_value else choice end,'workflow','management');
 insert into wm_endpoint.instruction_electrician values(request_id,who.id,e,x,saved,expected,choice,other_value);
 if clock_timestamp()>=who.cutoff or exists(select from wm_endpoint.instruction_revocation where scope_id=who.id)
 then raise insufficient_privilege;end if;
 return result||jsonb_build_object('head',request_id);
exception when no_data_found or too_many_rows or integrity_constraint_violation then raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_save_job_electrician(text,uuid,uuid,uuid,integer,uuid,uuid,text,text)
 from public,anon,authenticated,service_role,wm_preview_app;
-- The same lock serialises instruction retirement and release preparation.
-- Never refresh a previous Systems verification just because a name recurs.
create function wm_endpoint.invalidate_instruction() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $invalidate$
declare z uuid;
begin
 if tg_table_name='instruction_revocation' then
   select w.root_id into strict z from wm_endpoint.instruction_scope s
     join wm_endpoint.signed_order w using(event_id) where s.id=new.scope_id;
   perform 1 from wm_endpoint.root where id=z for update;
   perform 1 from wm_endpoint.instruction_scope where id=new.scope_id for update;
   if not exists(select from wm_endpoint.instruction_electrician d where d.scope_id=new.scope_id and
     not exists(select from wm_endpoint.job_fact j where j.root_id=z and j.kind='instruction' and j.recorded_at>d.saved_at))
   then return new;end if;
 else
   z:=new.root_id;
   if not exists(select from wm_endpoint.signed_order w join wm_endpoint.staff_final_scope f using(event_id)
     where w.root_id=z) then return new;end if;
   perform 1 from wm_endpoint.root where id=z for update;
 end if;
 update wm_endpoint.bridge_evidence b set withdrawn_at=clock_timestamp()
 where b.root_id=z and b.withdrawn_at is null and not exists(
   select from wm_endpoint.bridge_confirmation c where c.stamp=b.stamp and c.release_id is not null);
 return new;
end$invalidate$;
revoke all on function wm_endpoint.invalidate_instruction() from public,anon,authenticated,service_role,wm_preview_app;
create trigger withdraw_instruction before insert on wm_endpoint.job_fact
 for each row when(new.kind='instruction') execute function wm_endpoint.invalidate_instruction();
create trigger retire_instruction before insert on wm_endpoint.instruction_revocation
 for each row execute function wm_endpoint.invalidate_instruction();
create function wm_endpoint.require_instruction() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $guard$
declare e uuid;
begin
 perform 1 from wm_endpoint.root where id=new.root_id for update;
 select w.event_id into strict e from wm_endpoint.signed_order w
 where (w.root_id,w.source_version,w.order_version)=(new.root_id,new.source_version,new.order_version);
 if exists(select from wm_endpoint.staff_final_scope f where f.event_id=e) and not exists(
   select from wm_endpoint.staff_stc_event h
   join wm_endpoint.bridge_source v on v.event_id=h.event_id and v.kind='stc'
     and v.id::text=new.verification_ids->>'stc'
   join wm_endpoint.instruction_electrician i on i.event_id=h.event_id and i.fact_id::text=v.proof->>'instructionId'
   where h.event_id=e and h.operation='lockElectrician'
     and not exists(select from wm_endpoint.staff_stc_event later where later.event_id=e and later.sequence_no>h.sequence_no)
     and i.fact_id::text=wm_endpoint.locked_instruction(e,h.id)->>'id' and v.happened_at>=i.saved_at)
 then raise insufficient_privilege;end if;
 return new;
end$guard$;
revoke all on function wm_endpoint.require_instruction() from public,anon,authenticated,service_role,wm_preview_app;
create trigger require_instruction before insert on wm_endpoint.bridge_evidence
 for each row execute function wm_endpoint.require_instruction();
commit;
