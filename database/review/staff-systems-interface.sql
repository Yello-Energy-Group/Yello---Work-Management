-- yello-crm-test only, after staff-systems.sql. No execution grant or accounts.
begin;
set local lock_timeout='2s';
set local search_path=pg_catalog,pg_temp;
do $guard$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
 or to_regclass('wm_endpoint.staff_systems_event') is null
 or to_regprocedure('wm_endpoint.locked_instruction(uuid,uuid)') is null
 then raise exception 'Review Systems interface baseline';end if;
end$guard$;

-- Only the private source owner can prepare this display. A review action
-- cannot supply facts, eligibility or the input fingerprint.
create table wm_endpoint.systems_packet(
 event_id uuid not null,revision bigint not null,
 foreign key(event_id,revision) references wm_endpoint.staff_bridge_input,
 primary key(event_id,revision),
 source_digest text not null check(source_digest ~ '^[0-9a-f]{64}$'),
 display jsonb not null check(jsonb_typeof(display)='array' and jsonb_array_length(display)=8)
);
alter table wm_endpoint.systems_packet enable row level security;
revoke all on wm_endpoint.systems_packet from public,anon,authenticated,service_role,wm_preview_app;
create trigger preserve_packet before update or delete on wm_endpoint.systems_packet
 for each row execute function wm_endpoint.preserve_bridge_source();

-- Check the immutable source heads again, even between a department edit
-- and the next private capture. Never return this digest to the browser.
create function wm_endpoint.systems_guard(e uuid) returns text
 language sql volatile set search_path=pg_catalog,pg_temp set timezone='UTC' as $guard$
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
   (select jsonb_build_array(t.id,wm_endpoint.locked_instruction(e,t.id)) from wm_endpoint.staff_stc_event t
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
      on h.event_id=a.event_id and h.scope_id=a.scope_id and h.operation='approve'
      where a.event_id=e and not exists(select from wm_endpoint.staff_final_revocation v where v.scope_id=a.scope_id))
$guard$;
revoke all on function wm_endpoint.systems_guard(uuid) from public,anon,authenticated,service_role,wm_preview_app;

create function wm_access.wm_staff_systems(n text,x uuid,y uuid,z uuid,sv integer,
 expected bigint,request_id uuid,step text,answer text)
 returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $systems$
declare
 e uuid; until_at timestamptz; av uuid; gv bigint; prior wm_endpoint.staff_bridge_input%rowtype;
 packet wm_endpoint.systems_packet%rowtype; recorded jsonb; voice text; k text;
 designation_name text; can_prepare boolean;
 keys constant text[]:=array['order','products','pricing','grid','stc','inventory','documents','notes'];
 done text[]:='{}'; ids text[]:='{}'; stamp text; session_key text;
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_read_only')<>'off'
   or n is null or n !~ '^[a-f0-9]{64}$' or sv is null or sv<=0 or step is null
   or (step in ('read','handover') and (expected is not null or request_id is not null or answer is not null))
   or (step not in ('read','handover') and (expected is null or request_id is null or (step<>'call' and not step=any(keys))))
   or (step='call' and (answer is null or answer<>btrim(answer) or length(answer) not between 1 and 500 or answer !~ '[^[:space:]]'))
   or (step<>'call' and answer is not null)
 then raise insufficient_privilege;end if;
 select w.event_id,a.authority_version,g.version,least(a.ends_at,t.expires_at,t.provider_expires_at,h.not_after),a.designation
 into e,av,gv,until_at,designation_name
 from wm_endpoint.root r join wm_endpoint.signed_order w on w.root_id=r.id
 join wm_endpoint.record_grant j on j.root_id=r.id and j.actor=x and j.kind='staff'
 join wm_endpoint.bridge_authority a on a.actor=x and a.revoked_at is null
    and (a.designation='systems' or (step='handover' and a.designation='owner'))
 join wm_endpoint.member m on m.actor=x and m.active and m.department='management'
 join wm_access.session t on t.user_id=x and t.id=n and t.provider_id=y and t.retired_at is null
 join wm_access.reviewer g on g.user_id=x and g.active and g.role='management' and g.version=t.grant_version
 join auth.sessions h on h.user_id=x and h.id=y
 join auth.users u on u.id=x and u.deleted_at is null and u.email_confirmed_at is not null
 where r.id=z and w.source_version=sv and w.order_version=1 and a.starts_at<=clock_timestamp()
   and t.expires_at is not null and t.provider_expires_at is not null
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
 for update of r for share of j,a,m,t,g,h,u;
 if not found or until_at is null or until_at<=clock_timestamp() then raise insufficient_privilege;end if;
 perform wm_endpoint.require_non_qa_order(z);
 if exists(select from wm_endpoint.readiness t2 where t2.root_id=z and t2.ready)
    or exists(select from wm_endpoint.job_fact f where f.root_id=z and f.verified and f.kind in ('completion','signoff'))
 then raise insufficient_privilege;end if;
 select * into prior from wm_endpoint.staff_bridge_input where event_id=e order by revision desc limit 1;
 if not found or prior.revision>9007199254740990 or exists(select from wm_endpoint.bridge_revision b
   where b.event_id=e and b.revision>prior.revision) then raise insufficient_privilege;end if;
 select p.* into packet from wm_endpoint.systems_packet p join wm_endpoint.staff_bridge_input i using(event_id,revision)
   where p.event_id=e and i.fingerprint=prior.fingerprint and i.heads=prior.heads and p.revision<=prior.revision
   order by p.revision desc limit 1;
 if not found or packet.source_digest is distinct from wm_endpoint.systems_guard(e)
   then raise insufficient_privilege;end if;
 select jsonb_object_agg(v.kind,v.id) into recorded from (
   select distinct on(kind) * from wm_endpoint.staff_systems_event where event_id=e order by kind,revision desc
 ) v where v.kind<>'call' and v.revision<=prior.revision and not exists(
    select from wm_endpoint.staff_bridge_input i where i.event_id=e and i.revision>=v.reviewed
      and (i.heads->'checks'->>v.kind) is distinct from v.binding);
 for pos in 1..8 loop
   k:=keys[pos];
   if packet.display->(pos-1)->>'key' is distinct from k or prior.heads->'checks'->>k is null
   then raise insufficient_privilege;end if;
   if recorded ? k then
     if packet.display->(pos-1)->'eligible' is distinct from 'true'::jsonb then raise insufficient_privilege;end if;
     done:=array_append(done,k);ids:=array_append(ids,recorded->>k);
   end if;
 end loop;
 -- Match digest(bridgeCallStamp(record)) including its JSON string encoding.
 stamp:=encode(sha256(convert_to(to_json(array_to_json(ids)::text)::text,'UTF8')),'hex');
 select outcome into voice from wm_endpoint.staff_systems_event where event_id=e and revision=prior.revision
   and kind='call' and binding=stamp and cardinality(done)=8;
 can_prepare:=voice is not null and exists(select from wm_endpoint.bridge_revision b
    join wm_endpoint.bridge_evidence t on t.stamp=b.stamp and t.root_id=z
    where b.event_id=e and b.revision=prior.revision and t.source_version=sv and t.order_version=1
      and t.withdrawn_at is null and t.open_findings=0 and t.call_outcome=voice)
    and not exists(select from wm_endpoint.root q
      cross join lateral unnest(array[q.sale_id::text,q.client_id::text]) as ids(ident)
      where q.id=z and btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG-|CID-)?0*900(0[0-9]{3}|100[0-9])$)');
 if designation_name='owner' and not can_prepare then raise insufficient_privilege;end if;
 if step not in ('read','handover') then
   if expected<>prior.revision or voice is not null or step=any(done) or
      (step='call' and cardinality(done)<>8) or (step<>'call' and
        packet.display->(array_position(keys,step)-1)->'eligible' is distinct from 'true'::jsonb)
   then raise insufficient_privilege;end if;
   if step<>'call' then stamp:=prior.heads->'checks'->>step;end if;
   session_key:=encode(sha256(convert_to(array_to_json(array[n,y::text,x::text,gv::text])::text,'UTF8')),'hex');
   insert into wm_endpoint.staff_bridge_input(event_id,revision,fingerprint,heads)
    values(e,expected+1,prior.fingerprint,prior.heads);
   insert into wm_endpoint.staff_systems_event(id,event_id,reviewed,revision,kind,actor,authority_version,session_digest,binding,outcome)
    values(request_id,e,expected,expected+1,step,x,av,session_key,stamp,answer);
   if clock_timestamp()>=until_at then raise insufficient_privilege;end if;
   return jsonb_build_object('saved',request_id,'event',e,'revision',expected+1);
 end if;
 if clock_timestamp()>=until_at then raise insufficient_privilege;end if;
 return jsonb_build_object('event',e,'authority',av,'revision',prior.revision,'display',packet.display,
   'done',done,'outcome',voice,'prepared',can_prepare,'until',floor(extract(epoch from until_at)*1000)::bigint);
end $systems$;
revoke all on function wm_access.wm_staff_systems(text,uuid,uuid,uuid,integer,bigint,uuid,text,text)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
