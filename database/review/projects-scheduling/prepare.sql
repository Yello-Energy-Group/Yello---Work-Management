begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
do $target$begin if current_user<>'postgres' or current_database()<>'postgres' or
 (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 then raise exception 'Wrong shared test target';end if; end $target$;
create function wm_endpoint.released_instruction(e uuid,locked uuid,released_at timestamptz) returns jsonb
 language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $instruction$
declare result jsonb;
begin
 if to_regclass('wm_endpoint.instruction_electrician') is null then return null;end if;
 select jsonb_build_object('id',j.id,'electrician',d.electrician,'other',d.other_name)
 into strict result from wm_endpoint.staff_stc_event h
 join wm_endpoint.first_direct_intake i on i.event_id=h.event_id
 join wm_endpoint.instruction_electrician d on d.event_id=h.event_id
 join wm_endpoint.instruction_scope s on s.id=d.scope_id and s.event_id=e and s.actor=d.actor
 join wm_endpoint.job_fact j on j.id=d.fact_id and j.root_id=i.root_id
   and j.source_version=i.source_version and j.order_version=i.order_version
 where h.event_id=e and h.id=locked and h.operation='lockElectrician'
   and h.electrician=d.electrician and h.other_name=d.other_name
   and j.source_kind='workflow' and j.audience='management' and j.verified and j.kind='instruction'
   and j.recorded_at=d.saved_at and d.saved_at>=s.starts_at and d.saved_at<s.ends_at
   and d.saved_at<=released_at and released_at<=statement_timestamp()
   and j.description='Assigned electrician · '||case when d.electrician='Other' then d.other_name else d.electrician end
   and not exists(select from wm_endpoint.instruction_revocation v where v.scope_id=s.id and v.revoked_at<=released_at)
   and not exists(select from wm_endpoint.staff_stc_event a where a.event_id=e
     and a.actor=d.actor and a.sequence_no<=h.sequence_no)
   and not exists(select from wm_endpoint.job_fact newer where newer.root_id=i.root_id
     and newer.kind='instruction' and newer.id<>j.id and newer.recorded_at>=j.recorded_at)
   and not exists(select from wm_endpoint.signed_order w where w.root_id=i.root_id and w.event_id<>e);
 return result;
exception when no_data_found or too_many_rows then return null;
end$instruction$;
revoke all on function wm_endpoint.released_instruction(uuid,uuid,timestamptz)
 from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;
create function wm_endpoint.released_visit_guard(e uuid,released_at timestamptz) returns text
 language sql volatile security invoker set search_path=pg_catalog,pg_temp set timezone='UTC' as $guard$
 select encode(sha256(convert_to(jsonb_build_array(
   w.snapshot,d.contract_sha256,d.supporting,i.source_id,i.source_version,i.order_version,
   (select jsonb_agg(jsonb_build_array(v.digest,v.actor,v.session_id,v.price_details,v.admin_details,
      v.deposit_cents,v.verified_items,to_jsonb(v)->'inspection_choices'))
    from sales_intake.rep_verification v join sales_intake.rep_contract f
      on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id where v.submission=i.source_id),
   (select jsonb_agg(jsonb_build_array(s.label,s.filename,s.digest) order by s.label)
       from sales_intake.support_review s where s.submission=i.source_id),
   (select a.action_id from wm_endpoint.admin_order_event a where a.event_id=e order by a.revision desc limit 1),
   (select count(*) from wm_endpoint.admin_correction_event c where c.event_id=e),
   (select a.id from wm_endpoint.accounts_event a where a.event_id=e order by a.revision desc limit 1),
   (select g.id from wm_endpoint.staff_grid_event g where g.event_id=e order by g.sequence_no desc limit 1),
   (select jsonb_agg(jsonb_build_array(f.request_id,f.kind,f.filename,f.digest) order by f.kind)
       from wm_endpoint.staff_grid_file f where f.event_id=e),
   (select jsonb_build_array(t.id,wm_endpoint.released_instruction(e,t.id,released_at)) from wm_endpoint.staff_stc_event t
       where t.event_id=e order by t.sequence_no desc limit 1),
   (select jsonb_agg(jsonb_build_array(f.id,f.filename,f.digest) order by f.id)
       from wm_endpoint.staff_stc_file f where f.event_id=e),
   (select jsonb_agg(jsonb_build_array(r.id,x.id,l.id,l.product_id,l.position,l.units) order by r.id,l.position)
       from wm_endpoint.stock_reservation r join wm_endpoint.stock_line l on l.hold_id=r.id
       left join wm_endpoint.stock_result x on x.hold_id=r.id and x.operation='withdraw' where r.event_id=e)
 )::text,'UTF8')),'hex')
 from wm_endpoint.first_direct_intake i join wm_endpoint.signed_order w using(event_id)
 join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
 where i.event_id=e and i.approval_path='direct' and i.order_version=1 and w.snapshot->'outstanding'='[]'::jsonb
 and not wm_endpoint.amendment_blocked(i.root_id,null)
 and not exists(select from wm_endpoint.signed_order o where o.root_id=i.root_id and o.event_id<>e)
 and exists(select from wm_endpoint.staff_final_scope a join wm_endpoint.admin_order_event h
      on h.event_id=a.event_id and h.scope_id=a.scope_id and h.operation='approve' and h.actor=a.actor and h.happened_at>=a.starts_at and h.happened_at<a.ends_at
      and h.happened_at<=released_at and released_at<=statement_timestamp()
      and not exists(select from wm_endpoint.admin_order_event later where later.event_id=e and later.revision>h.revision)
      where a.event_id=e and not exists(select from wm_endpoint.admin_order_revocation r where r.scope_id=a.scope_id and r.revoked_at<=released_at)
        and not exists(select from wm_endpoint.staff_final_revocation v where v.scope_id=a.scope_id and v.revoked_at<=released_at))
$guard$;
revoke all on function wm_endpoint.released_visit_guard(uuid,timestamptz)
 from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;

create table wm_endpoint.visit_scope(
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references wm_endpoint.member(actor),
 root_id uuid not null references wm_endpoint.root(id),
 release_id uuid not null references wm_endpoint.bridge_confirmation(release_id),
 stamp uuid not null references wm_endpoint.bridge_evidence(stamp),
 starts_at timestamptz not null default clock_timestamp(),
 ends_at timestamptz not null,
 revoked_at timestamptz,
 check(isfinite(starts_at) and isfinite(ends_at) and starts_at<ends_at),
 check(revoked_at is null or isfinite(revoked_at)),
 unique(id,actor,root_id,release_id,stamp)
);
create index visit_scope_lookup on wm_endpoint.visit_scope(root_id,release_id,stamp) where revoked_at is null;
create function wm_endpoint.revoke_visit_scope() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $body$
begin
 if tg_op<>'UPDATE' or old.revoked_at is not null or new.revoked_at is null
    or (to_jsonb(old)-'revoked_at') is distinct from (to_jsonb(new)-'revoked_at')
 then raise insufficient_privilege;end if;
 new.revoked_at:=clock_timestamp();return new;
end $body$;
revoke all on function wm_endpoint.revoke_visit_scope() from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;
create trigger visit_scope_retirement before update or delete on wm_endpoint.visit_scope
 for each row execute function wm_endpoint.revoke_visit_scope();

create table wm_endpoint.visit_event(
 visit_id uuid not null, revision integer not null check(revision>0), primary key(visit_id,revision),
 scope_id uuid not null, actor uuid not null, root_id uuid not null, release_id uuid not null, stamp uuid not null,
 foreign key(scope_id,actor,root_id,release_id,stamp) references wm_endpoint.visit_scope(id,actor,root_id,release_id,stamp),
 provider_id uuid not null, session_digest text not null check(session_digest ~ '^[0-9a-f]{64}$'),
 operation text not null, state text not null, day date check((day is null)=(state='cancelled') and (day is null or isfinite(day))), work text not null,
 channel text, reference text, recorded_at timestamptz not null default clock_timestamp(),
 check(length(work) between 1 and 100 and work !~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'),
 check((revision=1)=(operation='propose')),
 check((operation in ('propose','move') and state='proposed') or (operation='confirm' and state='confirmed')
   or (operation='cancel' and state='cancelled')),
 check((state<>'confirmed' and channel is null and reference is null) or
   (state='confirmed' and channel is not null and channel in ('phone','email','sms','in-person')
    and reference is not null and length(reference) between 1 and 160
    and reference !~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'))
);
create index visit_event_heads on wm_endpoint.visit_event(root_id,release_id,stamp,visit_id,revision desc);
create trigger visit_history before update or delete on wm_endpoint.visit_event
 for each row execute function wm_endpoint.preserve_bridge_source();
alter table wm_endpoint.visit_scope enable row level security;
alter table wm_endpoint.visit_event enable row level security;
revoke all on wm_endpoint.visit_scope,wm_endpoint.visit_event from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;

create function wm_access.wm_project_visits(native text,actor uuid,provider uuid,root uuid,sv integer,op text,
 "visitId" uuid,revision integer,day text,work text,channel text,reference text,expected text)
 returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $visits$
#variable_conflict use_column
declare
 n alias for $1; x alias for $2; y alias for $3; z alias for $4;
 e uuid; reviewed_stamp uuid; current_guard text; r bigint; authz record; pass integer;
 original text; release_guard text; heads jsonb; summary jsonb; fingerprint text; previous wm_endpoint.visit_event;
 planned date; v uuid; today date;
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
 or n is null or n !~ '^[a-f0-9]{64}$' or sv is null or sv<1
 or op is null or op not in ('read','propose','move','confirm','cancel')
 or (op='read' and num_nonnulls($7,$8,$9,$10,$11,$12,$13)<>0)
 or (op<>'read' and ($13 is null or $13 !~ '^[0-9a-f]{64}$'
   or $8 is null or (op='propose' and ($7 is not null or $8<>0))
   or (op<>'propose' and ($7 is null or $8<1))
   or (op='cancel' and ($9 is not null or $10 is null))
   or (op<>'cancel' and ($9 is null or $9 !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or $10 is null or length($10) not between 1 and 100 or $10 ~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'))
   or (op<>'confirm' and ($11 is not null or $12 is not null))
   or (op='confirm' and ($11 is null or $11 not in ('phone','email','sms','in-person')
      or $12 is null or length($12) not between 1 and 160 or $12 ~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'))))
 then raise insufficient_privilege;end if;
 if $9 is not null then
   begin planned:=$9::date;exception when datetime_field_overflow or invalid_datetime_format then raise insufficient_privilege;end;
 end if;

 -- Root lock serialises concurrent visit heads with release and source changes.
 perform 1 from wm_endpoint.root t where t.id=z and exists(
   select from wm_endpoint.visit_scope q where q.root_id=t.id and q.actor=x and q.revoked_at is null
   and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()) for update;
 if not found then raise insufficient_privilege;end if;
 for pass in 1..2 loop
   perform wm_endpoint.require_non_qa_order(z);
   begin
    select q.id,q.release_id,q.stamp,q.starts_at,q.ends_at,c.confirmed_at,w.event_id,w.source_id,t.grant_version,
       least(q.ends_at,t.expires_at,t.provider_expires_at,h.not_after) cutoff
     into strict authz
    from wm_access.session t
    join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='projects' and g.version=t.grant_version
    join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
       and (u.banned_until is null or u.banned_until<=clock_timestamp())
    join auth.sessions h on h.id=t.provider_id and h.user_id=t.user_id
    join wm_endpoint.member m on m.actor=t.user_id and m.active and m.department='projects'
    join wm_endpoint.record_grant a on a.actor=m.actor and a.root_id=z and a.kind='staff'
    join wm_endpoint.visit_scope q on q.actor=m.actor and q.root_id=z and q.revoked_at is null
      and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()
    join wm_endpoint.signed_order w on w.root_id=q.root_id and w.source_version=sv and w.order_version=1
    join wm_endpoint.readiness d on d.root_id=z and d.source_version=sv and d.order_version=1 and d.ready and d.stamp=q.stamp
    join wm_endpoint.job_fact j on j.id=q.release_id and j.root_id=z and j.source_version=sv and j.order_version=1
      and j.verified and j.kind='release' and j.readiness_stamp=q.stamp and j.source_kind='workflow' and j.audience='staff'
    join wm_endpoint.bridge_confirmation c on c.release_id=j.id and c.stamp=q.stamp and c.actor::text=j.signer
      and c.designation in ('systems','owner') and c.cancelled_at is null and c.confirmed_at=j.recorded_at
      and c.confirmed_at<c.expires_at and c.confirmed_at<=clock_timestamp()
    join wm_endpoint.bridge_evidence b on b.stamp=q.stamp and b.root_id=z and b.source_version=sv and b.order_version=1
      and b.withdrawn_at is null and b.open_findings=0
    join wm_endpoint.bridge_revision br on br.stamp=b.stamp and br.event_id=w.event_id
      and br.sources=b.verification_ids || jsonb_build_object('admin',b.admin_approval,'accounts',b.accounts_confirmation,
       'electrician',b.stc_lock,'call',b.final_call)
    where t.id=n and t.user_id=x and t.provider_id=y and t.retired_at is null
      and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
      and (h.not_after is null or h.not_after>clock_timestamp())
      and not exists(select from wm_endpoint.visit_scope other where other.root_id=z and other.release_id=q.release_id
       and other.stamp=q.stamp and other.id<>q.id and other.revoked_at is null
       and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())
      and not exists(select from wm_endpoint.signed_order newer where newer.root_id=z
       and (newer.source_version,newer.order_version)>(sv,1))
      and not exists(select from wm_endpoint.job_fact later where later.root_id=z and later.kind='release' and later.verified
       and (later.recorded_at,later.id)>(j.recorded_at,j.id))
      and not exists(select from wm_endpoint.bridge_revision newer where newer.event_id=w.event_id and newer.revision>br.revision)
      and (select count(*) from jsonb_each_text(br.sources) src join wm_endpoint.bridge_source bs
       on bs.event_id=w.event_id and bs.id::text=src.value and bs.kind=src.key
       where bs.happened_at<=clock_timestamp() and (bs.kind<>'call' or bs.proof->>'outcome'=b.call_outcome))=12
      and not exists(select from wm_endpoint.job_fact closed where closed.root_id=z
       and closed.verified and closed.kind in ('completion','signoff'))
    for share of t,g,u,h,m,a,q,w,d,j,c,b,br;
   exception when no_data_found or too_many_rows then raise insufficient_privilege;
   end;
   e:=authz.event_id; reviewed_stamp:=authz.stamp;
   perform wm_endpoint.require_non_qa_order(z);
   current_guard:=wm_endpoint.released_visit_guard(e,authz.confirmed_at);
   select i.revision into r from wm_endpoint.staff_bridge_input i
    join wm_endpoint.bridge_revision b using(event_id,revision)
    join wm_endpoint.staff_systems_event v on v.event_id=i.event_id and v.revision=i.revision and v.kind='call'
    join wm_endpoint.bridge_source voice on voice.event_id=e and voice.id::text=b.sources->>'call' and voice.kind='call'
      and voice.actor=v.actor and voice.happened_at=v.happened_at and voice.proof->>'outcome'=v.outcome
      and voice.proof->>'stamp'=v.binding
    where i.event_id=e and b.stamp=reviewed_stamp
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
   release_guard:=encode(sha256(convert_to(jsonb_build_array(z,sv,x,y,authz.id,authz.release_id,authz.stamp,
     extract(epoch from authz.starts_at),extract(epoch from authz.ends_at),e,authz.source_id,authz.grant_version,r,current_guard)::text,'UTF8')),'hex');
   if pass=1 then original:=release_guard;
   elsif original is distinct from release_guard then raise insufficient_privilege;end if;

   select coalesce(jsonb_agg(jsonb_build_array(latest.visit_id,latest.revision,latest.scope_id) order by latest.visit_id),'[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object('id',latest.visit_id,'revision',latest.revision,'state',latest.state,
     'day',to_char(latest.day,'YYYY-MM-DD'),'work',latest.work) order by latest.day,latest.visit_id),'[]'::jsonb)
    into heads,summary
    from (select distinct on (v1.visit_id) v1.* from wm_endpoint.visit_event v1
      where v1.root_id=z and v1.release_id=authz.release_id and v1.stamp=authz.stamp
      order by v1.visit_id,v1.revision desc) latest;
   fingerprint:=encode(sha256(convert_to(jsonb_build_array(release_guard,heads)::text,'UTF8')),'hex');
   today:=(clock_timestamp() at time zone 'Australia/Sydney')::date;
   if clock_timestamp()>=authz.cutoff or planned<today then raise insufficient_privilege;end if;
   if pass=1 and op<>'read' then
     if $13 is distinct from fingerprint then raise insufficient_privilege;end if;
     if op='propose' then v:=gen_random_uuid();
     else
       v:=$7;
       select t.* into previous from wm_endpoint.visit_event t where t.visit_id=v and t.root_id=z
        and t.release_id=authz.release_id and t.stamp=authz.stamp order by t.revision desc limit 1 for share;
       if not found or previous.revision<>$8 or previous.state='cancelled'
          or previous.work is distinct from $10
          or (op='move' and previous.day=planned)
          or (op='confirm' and (previous.state<>'proposed' or previous.day<>planned))
       then raise insufficient_privilege;end if;
     end if;
     insert into wm_endpoint.visit_event(visit_id,revision,scope_id,actor,root_id,release_id,stamp,
       provider_id,session_digest,operation,state,day,work,channel,reference)
     values(v,$8+1,authz.id,x,z,authz.release_id,authz.stamp,y,encode(sha256(convert_to(n,'UTF8')),'hex'),op,
       case op when 'confirm' then 'confirmed' when 'cancel' then 'cancelled' else 'proposed' end,
       planned,$10,$11,$12);
   end if;
 end loop;
 return jsonb_build_object('scope',authz.id,'release',authz.release_id,'stamp',authz.stamp,
  'source',fingerprint,'until',floor(extract(epoch from authz.cutoff)*1000)::bigint,'visits',summary);
end $visits$;
revoke all on function wm_access.wm_project_visits(text,uuid,uuid,uuid,integer,text,uuid,integer,text,text,text,text,text)
 from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;
create table wm_endpoint.roster_manager(
 id uuid primary key default gen_random_uuid(),actor uuid not null references wm_endpoint.member,
 schedule uuid not null,starts_at timestamptz not null default clock_timestamp(), ends_at timestamptz not null,
 revoked_at timestamptz,check(isfinite(starts_at) and isfinite(ends_at) and starts_at<ends_at),
 unique(id,actor,schedule)
);
create table wm_endpoint.roster_job(
 visit_scope uuid primary key references wm_endpoint.visit_scope, schedule uuid not null,
 unique(visit_scope,schedule)
);
-- A crew is one canonical, separately verified roster resource. No name-based joins.
create table wm_endpoint.roster_crew(
 id uuid primary key,schedule uuid not null,label text not null check(length(btrim(label)) between 1 and 80 and label=btrim(label) and label !~ '[[:cntrl:]]'),
 retired_at timestamptz,unique(id,schedule),unique(schedule,label)
);
create table wm_endpoint.roster_day(
 id uuid primary key default gen_random_uuid(), schedule uuid not null,crew uuid not null,day date not null check(isfinite(day)),
 version integer not null check(version>0),state text not null check(state in ('available','unavailable','exception')),
 reason text,manager_scope uuid not null,actor uuid not null,session_digest text not null,
 recorded_at timestamptz not null default clock_timestamp(),
 check((state='exception')=(reason is not null)),
 check(reason is null or (length(reason) between 1 and 256 and reason=btrim(reason) and reason !~ '[[:cntrl:]]')),
 foreign key(crew,schedule) references wm_endpoint.roster_crew(id,schedule),
 foreign key(manager_scope,actor,schedule) references wm_endpoint.roster_manager(id,actor,schedule),
 unique(crew,day,version),unique(id,schedule,day,crew)
);
create table wm_endpoint.crew_selection(
 id uuid primary key default gen_random_uuid(),visit uuid not null, revision integer not null,
 version integer not null check(version>0), day date not null, scope_id uuid not null, schedule uuid not null,
 actor uuid not null,root_id uuid not null,release_id uuid not null,stamp uuid not null,
 session_digest text not null,recorded_at timestamptz not null default clock_timestamp(),
 unique(visit,version),unique(id,schedule,day),
 foreign key(visit,revision) references wm_endpoint.visit_event(visit_id,revision),
 foreign key(scope_id,schedule) references wm_endpoint.roster_job(visit_scope,schedule),
 foreign key(scope_id,actor,root_id,release_id,stamp) references wm_endpoint.visit_scope(id,actor,root_id,release_id,stamp)
);
create table wm_endpoint.crew_line(
 selection uuid not null,schedule uuid not null,day date not null,crew uuid not null,source uuid not null,
 primary key(selection,crew),
 foreign key(selection,schedule,day) references wm_endpoint.crew_selection(id,schedule,day),
 foreign key(source,schedule,day,crew) references wm_endpoint.roster_day(id,schedule,day,crew)
);
do $secure$declare t text;begin
 foreach t in array array['roster_manager','roster_job','roster_crew','roster_day','crew_selection','crew_line'] loop
  execute format('alter table wm_endpoint.%I enable row level security',t);
  execute format('revoke all on wm_endpoint.%I from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker',t);
  if t not in ('roster_manager','roster_crew') then
   execute format('create trigger retain before update or delete on wm_endpoint.%I for each row execute function wm_endpoint.preserve_bridge_source()',t);
  end if;
 end loop;
end $secure$;

-- Never reuse a superseded team. Confirmation of the same proposal keeps the
-- team, while a move, cancellation or new release retires the previous copy.
create view wm_endpoint.current_crew with (security_invoker=true,security_barrier=true) as
select a.visit,a.id selection,a.day,a.schedule,l.crew,a.release_id,a.stamp,a.root_id,v.revision
from wm_endpoint.crew_selection a join wm_endpoint.crew_line l on l.selection=a.id
join wm_endpoint.visit_event s on s.visit_id=a.visit and s.revision=a.revision and s.day=a.day
 and s.root_id=a.root_id and s.stamp=a.stamp and s.release_id=a.release_id
join lateral (select * from wm_endpoint.visit_event h where h.visit_id=a.visit order by revision desc limit 1) v
 on v.day=a.day and v.state in ('proposed','confirmed') and v.work=s.work
 and v.root_id=s.root_id and v.release_id=s.release_id and v.stamp=s.stamp
 and (v.revision=s.revision or (v.revision=s.revision+1 and v.operation='confirm' and s.state='proposed'))
join wm_endpoint.readiness d on d.root_id=a.root_id and d.stamp=a.stamp and d.ready
join wm_endpoint.bridge_confirmation c on c.release_id=a.release_id and c.stamp=d.stamp and c.cancelled_at is null
join wm_endpoint.bridge_evidence b on b.stamp=c.stamp and b.root_id=d.root_id and b.withdrawn_at is null and b.open_findings=0
where not exists(select from wm_endpoint.crew_selection n where n.visit=a.visit and n.version>a.version)
 and not exists(select from wm_endpoint.job_fact f where f.root_id=a.root_id and f.verified and f.kind in ('completion','signoff'))
 and not exists(select from wm_endpoint.crew_line x join wm_endpoint.roster_day r on r.id=x.source
  join wm_endpoint.roster_crew k on k.id=x.crew where x.selection=a.id and (k.retired_at is not null
   or r.state='unavailable' or exists(select from wm_endpoint.roster_day later where later.crew=x.crew and later.day=a.day and later.version>r.version)));
revoke all on wm_endpoint.current_crew from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;
create function wm_access.wm_roster(n text,x uuid,y uuid,z uuid,sv integer,v uuid,vr integer,dy text,
 op text,ids jsonb,note text,expected text)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $roster$
#variable_conflict use_column
declare
 manager boolean:=z is null; a record; authz record; sch uuid; vs jsonb; d date; cut timestamptz;
 old_binding jsonb; choices jsonb; token text; seq integer; k uuid; choice uuid; prev wm_endpoint.roster_day;
 pass integer; sid text; cnt int; scope uuid; held uuid;
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
 or n is null or n !~ '^[0-9a-f]{64}$' or x is null or y is null or op is null
 or dy is null or dy !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 or (manager and (num_nonnulls(sv,v,vr)>0 or op not in ('read','available','unavailable','exception')))
 or (not manager and (num_nonnulls(sv,v,vr)<>3 or sv<1 or vr<1 or op not in ('read','select')))
 or (op='read' and num_nonnulls(ids,note,expected)>0)
 or (op<>'read' and (expected is null or expected !~ '^[0-9a-f]{64}$' or ids is null or jsonb_typeof(ids)<>'array'))
 or (op='exception')<>(note is not null)
 or (note is not null and (note<>btrim(note) or note ~ '[[:cntrl:]]' or length(note) not between 1 and 256))
 then raise insufficient_privilege;end if;
 d:=dy::date;
 if to_char(d,'YYYY-MM-DD')<>dy or d<(clock_timestamp() at time zone 'Australia/Sydney')::date then raise insufficient_privilege;end if;
 if op<>'read' and ((manager and jsonb_array_length(ids)<>1) or jsonb_array_length(ids)>100
  or (select count(distinct item::uuid) from jsonb_array_elements_text(ids) f(item))<>jsonb_array_length(ids))
 then raise insufficient_privilege;end if;
 sid:=encode(sha256(convert_to(n,'UTF8')),'hex');
 for pass in 1..2 loop
  select t.grant_version,least(t.expires_at,t.provider_expires_at,h.not_after) as cutoff into strict a
   from wm_access.session t join wm_access.reviewer g on g.user_id=x and g.active and g.role='projects' and g.version=t.grant_version
   join wm_endpoint.member m on m.actor=x and m.department='projects' and m.active
   join auth.users u on u.id=x and u.deleted_at is null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<=clock_timestamp())
   join auth.sessions h on h.id=y and h.user_id=x and (h.not_after is null or h.not_after>clock_timestamp())
   where t.id=n and t.user_id=x and t.provider_id=y and t.retired_at is null
    and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp() for share of t,g,m,u,h;
  if manager then
   select r.id,r.schedule,r.ends_at into strict authz from wm_endpoint.roster_manager r
    where r.actor=x and r.starts_at<=clock_timestamp() and r.ends_at>clock_timestamp() and r.revoked_at is null for share;
   sch:=authz.schedule;scope:=authz.id;cut:=least(a.cutoff,authz.ends_at);
  else
   vs:=wm_access.wm_project_visits(n,x,y,z,sv,'read',null,null,null,null,null,null,null);
   scope:=(vs->>'scope')::uuid;
   if not exists(select from jsonb_array_elements(vs->'visits') j where j->>'id'=v::text and (j->>'revision')::integer=vr
       and j->>'day'=dy and j->>'state' in ('proposed','confirmed')) then raise insufficient_privilege;end if;
   select r.schedule into strict sch from wm_endpoint.roster_job r where r.visit_scope=scope for share;
   cut:=least(a.cutoff,to_timestamp((vs->>'until')::bigint/1000.0));
  end if;
  if pass=1 then
   old_binding:=jsonb_build_array(sch,scope,a.grant_version,cut,vs->>'source');
   -- One daily calendar per schedule. Re-read availability after obtaining the lock.
   perform pg_advisory_xact_lock(hashtextextended(sch::text||dy,0));
   perform 1 from wm_endpoint.roster_crew t where t.schedule=sch and t.retired_at is null order by t.id for share;
  elsif old_binding is distinct from jsonb_build_array(sch,scope,a.grant_version,cut,vs->>'source')
   then raise insufficient_privilege;end if;
  select coalesce(max(j.version),0) into seq from wm_endpoint.crew_selection j where j.visit=v;
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'label',t.label,'version',coalesce(r.version,0),
    'state',case when manager then coalesce(r.state,'unknown') else 'available' end,
    'selected',exists(select from wm_endpoint.current_crew cc where cc.crew=t.id and cc.visit=v and cc.day=d))
    order by t.id),'[]'::jsonb)
  into choices from wm_endpoint.roster_crew t left join lateral (
   select rr.version,rr.state from wm_endpoint.roster_day rr where rr.crew=t.id and rr.day=d order by rr.version desc limit 1
  ) r on true
  where t.schedule=sch and t.retired_at is null
    and (manager or (r.state in ('available','exception') and not exists(
     select from wm_endpoint.current_crew cc where cc.crew=t.id and cc.day=d and cc.visit<>v)));
  token:=encode(sha256(convert_to(jsonb_build_array(sid,x,y,old_binding,z,sv,v,vr,dy,seq,choices)::text,'UTF8')),'hex');
  if clock_timestamp()>=cut or d<(clock_timestamp() at time zone 'Australia/Sydney')::date then raise insufficient_privilege;end if;
  if pass=1 and op<>'read' then
   if token is distinct from expected or exists(select from jsonb_array_elements_text(ids) f(item)
      where not exists(select from jsonb_array_elements(choices) j where j->>'id'=item)) then raise insufficient_privilege;end if;
   if manager then
    k:=(ids->>0)::uuid;
    select t.* into prev from wm_endpoint.roster_day t where t.crew=k and t.day=d order by t.version desc limit 1;
    if op='exception' and prev.state is distinct from 'unavailable' and prev.state is distinct from 'exception'
      then raise insufficient_privilege;end if;
    if op='available' and prev.state in ('unavailable','exception') then raise insufficient_privilege;end if;
    if prev.state is distinct from op then
     insert into wm_endpoint.roster_day(schedule,crew,day,version,state,reason,manager_scope,actor,session_digest)
      values(sch,k,d,coalesce(prev.version,0)+1,op,note,scope,x,sid);
    end if;
   else
    insert into wm_endpoint.crew_selection(visit,revision,version,day,scope_id,schedule,actor,root_id,release_id,stamp,session_digest)
     values(v,vr,seq+1,d,scope,sch,x,z,(vs->>'release')::uuid,(vs->>'stamp')::uuid,sid) returning id into choice;
    insert into wm_endpoint.crew_line(selection,schedule,day,crew,source)
     select choice,sch,d,r.crew,r.id from jsonb_array_elements_text(ids) f(item)
      cross join lateral (select * from wm_endpoint.roster_day t where t.day=d and t.crew=item::uuid order by t.version desc limit 1) r
      where r.state in ('available','exception');
    get diagnostics cnt=row_count;
    if cnt<>jsonb_array_length(ids) then raise insufficient_privilege;end if;
   end if;
  end if;
 end loop;
 if choice is not null and (select count(*) from wm_endpoint.current_crew where selection=choice)<>jsonb_array_length(ids)
 then raise insufficient_privilege;end if;
 return jsonb_build_object('source',token,'until',floor(extract(epoch from cut)*1000)::bigint,'day',dy,'crews',choices);
exception when no_data_found or too_many_rows then raise insufficient_privilege;
end $roster$;
revoke all on function wm_access.wm_roster(text,uuid,uuid,uuid,integer,uuid,integer,text,text,jsonb,text,text)
 from public,anon,authenticated,service_role,wm_preview_app,wm_preview_worker;
-- Default off. A separate activation gives the server only this specific function.
alter table wm_endpoint.visit_event add column purpose text check(purpose is null or (operation='confirm' and state='confirmed' and purpose in ('installation','other')));
create or replace function wm_access.wm_project_visits(native text,actor uuid,provider uuid,root uuid,sv integer,op text,
 "visitId" uuid,revision integer,day text,work text,channel text,reference text,expected text)
 returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $visits$
#variable_conflict use_column
declare
 n alias for $1; x alias for $2; y alias for $3; z alias for $4;
 e uuid; reviewed_stamp uuid; current_guard text; r bigint; authz record; pass integer;
 original text; release_guard text; heads jsonb; summary jsonb; fingerprint text; previous wm_endpoint.visit_event;
 planned date; v uuid; today date; visit_purpose text;
begin
 if op in ('confirm-installation','confirm-other') then
  visit_purpose:=substr(op,9);op:='confirm';
 elsif op='confirm' then raise insufficient_privilege;
 end if;
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
 or n is null or n !~ '^[a-f0-9]{64}$' or sv is null or sv<1
 or op is null or op not in ('read','propose','move','confirm','cancel')
 or (op='read' and num_nonnulls($7,$8,$9,$10,$11,$12,$13)<>0)
 or (op<>'read' and ($13 is null or $13 !~ '^[0-9a-f]{64}$'
   or $8 is null or (op='propose' and ($7 is not null or $8<>0))
   or (op<>'propose' and ($7 is null or $8<1))
   or (op='cancel' and ($9 is not null or $10 is null))
   or (op<>'cancel' and ($9 is null or $9 !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or $10 is null or length($10) not between 1 and 100 or $10 ~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'))
   or (op<>'confirm' and ($11 is not null or $12 is not null))
   or (op='confirm' and ($11 is null or $11 not in ('phone','email','sms','in-person')
      or $12 is null or length($12) not between 1 and 160 or $12 ~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'))))
 then raise insufficient_privilege;end if;
 if $9 is not null then
   begin planned:=$9::date;exception when datetime_field_overflow or invalid_datetime_format then raise insufficient_privilege;end;
 end if;

 -- Root lock serialises concurrent visit heads with release and source changes.
 perform 1 from wm_endpoint.root t where t.id=z and exists(
   select from wm_endpoint.visit_scope q where q.root_id=t.id and q.actor=x and q.revoked_at is null
   and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()) for update;
 if not found then raise insufficient_privilege;end if;
 for pass in 1..2 loop
   perform wm_endpoint.require_non_qa_order(z);
   begin
    select q.id,q.release_id,q.stamp,q.starts_at,q.ends_at,c.confirmed_at,w.event_id,w.source_id,t.grant_version,
       least(q.ends_at,t.expires_at,t.provider_expires_at,h.not_after) cutoff
     into strict authz
    from wm_access.session t
    join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='projects' and g.version=t.grant_version
    join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
       and (u.banned_until is null or u.banned_until<=clock_timestamp())
    join auth.sessions h on h.id=t.provider_id and h.user_id=t.user_id
    join wm_endpoint.member m on m.actor=t.user_id and m.active and m.department='projects'
    join wm_endpoint.record_grant a on a.actor=m.actor and a.root_id=z and a.kind='staff'
    join wm_endpoint.visit_scope q on q.actor=m.actor and q.root_id=z and q.revoked_at is null
      and q.starts_at<=clock_timestamp() and q.ends_at>clock_timestamp()
    join wm_endpoint.signed_order w on w.root_id=q.root_id and w.source_version=sv and w.order_version=1
    join wm_endpoint.readiness d on d.root_id=z and d.source_version=sv and d.order_version=1 and d.ready and d.stamp=q.stamp
    join wm_endpoint.job_fact j on j.id=q.release_id and j.root_id=z and j.source_version=sv and j.order_version=1
      and j.verified and j.kind='release' and j.readiness_stamp=q.stamp and j.source_kind='workflow' and j.audience='staff'
    join wm_endpoint.bridge_confirmation c on c.release_id=j.id and c.stamp=q.stamp and c.actor::text=j.signer
      and c.designation in ('systems','owner') and c.cancelled_at is null and c.confirmed_at=j.recorded_at
      and c.confirmed_at<c.expires_at and c.confirmed_at<=clock_timestamp()
    join wm_endpoint.bridge_evidence b on b.stamp=q.stamp and b.root_id=z and b.source_version=sv and b.order_version=1
      and b.withdrawn_at is null and b.open_findings=0
    join wm_endpoint.bridge_revision br on br.stamp=b.stamp and br.event_id=w.event_id
      and br.sources=b.verification_ids || jsonb_build_object('admin',b.admin_approval,'accounts',b.accounts_confirmation,
       'electrician',b.stc_lock,'call',b.final_call)
    where t.id=n and t.user_id=x and t.provider_id=y and t.retired_at is null
      and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
      and (h.not_after is null or h.not_after>clock_timestamp())
      and not exists(select from wm_endpoint.visit_scope other where other.root_id=z and other.release_id=q.release_id
       and other.stamp=q.stamp and other.id<>q.id and other.revoked_at is null
       and other.starts_at<=clock_timestamp() and other.ends_at>clock_timestamp())
      and not exists(select from wm_endpoint.signed_order newer where newer.root_id=z
       and (newer.source_version,newer.order_version)>(sv,1))
      and not exists(select from wm_endpoint.job_fact later where later.root_id=z and later.kind='release' and later.verified
       and (later.recorded_at,later.id)>(j.recorded_at,j.id))
      and not exists(select from wm_endpoint.bridge_revision newer where newer.event_id=w.event_id and newer.revision>br.revision)
      and (select count(*) from jsonb_each_text(br.sources) src join wm_endpoint.bridge_source bs
       on bs.event_id=w.event_id and bs.id::text=src.value and bs.kind=src.key
       where bs.happened_at<=clock_timestamp() and (bs.kind<>'call' or bs.proof->>'outcome'=b.call_outcome))=12
      and not exists(select from wm_endpoint.job_fact closed where closed.root_id=z
       and closed.verified and closed.kind in ('completion','signoff'))
    for share of t,g,u,h,m,a,q,w,d,j,c,b,br;
   exception when no_data_found or too_many_rows then raise insufficient_privilege;
   end;
   e:=authz.event_id; reviewed_stamp:=authz.stamp;
   perform wm_endpoint.require_non_qa_order(z);
   current_guard:=wm_endpoint.released_visit_guard(e,authz.confirmed_at);
   select i.revision into r from wm_endpoint.staff_bridge_input i
    join wm_endpoint.bridge_revision b using(event_id,revision)
    join wm_endpoint.staff_systems_event v on v.event_id=i.event_id and v.revision=i.revision and v.kind='call'
    join wm_endpoint.bridge_source voice on voice.event_id=e and voice.id::text=b.sources->>'call' and voice.kind='call'
      and voice.actor=v.actor and voice.happened_at=v.happened_at and voice.proof->>'outcome'=v.outcome
      and voice.proof->>'stamp'=v.binding
    where i.event_id=e and b.stamp=reviewed_stamp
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
   release_guard:=encode(sha256(convert_to(jsonb_build_array(z,sv,x,y,authz.id,authz.release_id,authz.stamp,
     extract(epoch from authz.starts_at),extract(epoch from authz.ends_at),e,authz.source_id,authz.grant_version,r,current_guard)::text,'UTF8')),'hex');
   if pass=1 then original:=release_guard;
   elsif original is distinct from release_guard then raise insufficient_privilege;end if;

   select coalesce(jsonb_agg(jsonb_build_array(latest.visit_id,latest.revision,latest.scope_id,latest.purpose) order by latest.visit_id),'[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_object('id',latest.visit_id,'revision',latest.revision,'state',latest.state,
     'day',to_char(latest.day,'YYYY-MM-DD'),'work',latest.work,'purpose',latest.purpose) order by latest.day,latest.visit_id),'[]'::jsonb)
    into heads,summary
    from (select distinct on (v1.visit_id) v1.* from wm_endpoint.visit_event v1
      where v1.root_id=z and v1.release_id=authz.release_id and v1.stamp=authz.stamp
      order by v1.visit_id,v1.revision desc) latest;
   fingerprint:=encode(sha256(convert_to(jsonb_build_array(release_guard,heads)::text,'UTF8')),'hex');
   today:=(clock_timestamp() at time zone 'Australia/Sydney')::date;
   if clock_timestamp()>=authz.cutoff or planned<today then raise insufficient_privilege;end if;
   if pass=1 and op<>'read' then
     if $13 is distinct from fingerprint then raise insufficient_privilege;end if;
     if op='propose' then v:=gen_random_uuid();
     else
       v:=$7;
       select t.* into previous from wm_endpoint.visit_event t where t.visit_id=v and t.root_id=z
        and t.release_id=authz.release_id and t.stamp=authz.stamp order by t.revision desc limit 1 for share;
       if not found or previous.revision<>$8 or previous.state='cancelled'
          or previous.work is distinct from $10
          or (op='move' and previous.day=planned)
          or (op='confirm' and (previous.state<>'proposed' or previous.day<>planned))
       then raise insufficient_privilege;end if;
     end if;
     insert into wm_endpoint.visit_event(visit_id,revision,scope_id,actor,root_id,release_id,stamp,
       provider_id,session_digest,operation,state,day,work,channel,reference,purpose)
     values(v,$8+1,authz.id,x,z,authz.release_id,authz.stamp,y,encode(sha256(convert_to(n,'UTF8')),'hex'),op,
       case op when 'confirm' then 'confirmed' when 'cancel' then 'cancelled' else 'proposed' end,
       planned,$10,$11,$12,visit_purpose);
   end if;
 end loop;
 return jsonb_build_object('scope',authz.id,'release',authz.release_id,'stamp',authz.stamp,
  'source',fingerprint,'until',floor(extract(epoch from authz.cutoff)*1000)::bigint,'visits',summary);
end $visits$;
do $verify$begin
 if (select count(*) from (values ('wm_access.wm_project_visits(text,uuid,uuid,uuid,integer,text,uuid,integer,text,text,text,text,text)','bf056a2d1fec9177d7784f05b940f2781187031239c9ef4290043ee20c59365a'),('wm_access.wm_roster(text,uuid,uuid,uuid,integer,uuid,integer,text,text,jsonb,text,text)','720ed4a5facc25acf153ca35d624c257c8c09f9c51fdb31f5d35dba4fc0fb1f2')) wanted(sig,pin)
 join pg_proc p on p.oid=to_regprocedure(sig) and p.proowner='postgres'::regrole and p.prosecdef
 and p.proconfig=array['search_path=pg_catalog, pg_temp'] and p.proacl is not null
 and not exists(select from aclexplode(p.proacl) a where a.grantee<>p.proowner
    and (a.grantee<>'wm_preview_app'::regrole or a.is_grantable or a.grantor<>p.proowner))
 and encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=pin)<>2
 then raise exception 'Review Projects function definitions and grants';end if;
end $verify$;
commit;
