-- Review only. Requires bridge-amendment.sql. No grant, job visibility,
-- attachment access, notification, release or change to a signed order.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='2s';
create table wm_endpoint.amendment_response(
 step_id uuid not null references wm_endpoint.amendment_correction(step_id),
 sequence integer not null check(sequence>0),
 actor uuid not null references wm_endpoint.member(actor),
 response text not null check(length(response) between 1 and 1500),
 recorded_at timestamptz not null default clock_timestamp() check(isfinite(recorded_at)),
 primary key(step_id,sequence)
);
alter table wm_endpoint.amendment_response enable row level security;
revoke all on wm_endpoint.amendment_response from public,anon,authenticated,service_role,wm_preview_app;
create trigger keep_amendment_response before update or delete on wm_endpoint.amendment_response
 for each row execute function wm_endpoint.preserve_bridge_source();
alter table wm_endpoint.amendment_resolution add foreign key(step_id,response_sequence)
 references wm_endpoint.amendment_response(step_id,sequence);
create function wm_endpoint.guard_amendment_response() returns trigger
 language plpgsql security invoker set search_path=pg_catalog,pg_temp as $guard$
begin
 perform 1 from wm_endpoint.root k join wm_endpoint.amendment_correction c on c.root_id=k.id
   where c.step_id=new.step_id and c.rep=new.actor for update of k;
 if not found or exists(select from wm_endpoint.amendment_resolution r where r.step_id=new.step_id)
   or new.sequence<>(select count(*)+1 from wm_endpoint.amendment_response f where f.step_id=new.step_id)
 then raise insufficient_privilege;end if;
 return new;
end$guard$;
revoke all on function wm_endpoint.guard_amendment_response()
 from public,anon,authenticated,service_role,wm_preview_app;
create trigger guard_amendment_response before insert on wm_endpoint.amendment_response
 for each row execute function wm_endpoint.guard_amendment_response();

-- Project the same ordered history to both sides of this correction only.
create function wm_endpoint.amendment_replies(k uuid) returns jsonb
 language sql volatile security invoker set search_path=pg_catalog,pg_temp as $history$
 select coalesce(jsonb_agg(jsonb_build_object('sequence',f.sequence,'response',f.response,'at',f.recorded_at)
    order by f.sequence),'[]'::jsonb)
 from wm_endpoint.amendment_response f join wm_endpoint.amendment_correction c using(step_id)
 where f.step_id=k and f.actor=c.rep
$history$;
revoke all on function wm_endpoint.amendment_replies(uuid)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.amendment_threads(b uuid) returns jsonb
 language sql volatile security invoker set search_path=pg_catalog,pg_temp as $threads$
 select coalesce(jsonb_agg(jsonb_build_object('id',c.step_id,'responses',wm_endpoint.amendment_replies(c.step_id))
   order by t.revision),'[]'::jsonb)
 from wm_endpoint.amendment_correction c join wm_endpoint.amendment_step t using(batch_id,step_id)
 where c.batch_id=b
$threads$;
revoke all on function wm_endpoint.amendment_threads(uuid)
 from public,anon,authenticated,service_role,wm_preview_app;

-- The server supplies its original native and provider session binding.
-- An exact correction does not make this a job-workspace eligible order.
do $install$begin execute replace($src$
create function wm_access.wm_amendment_response(n text,x uuid,y uuid,z uuid,sv integer,ov integer,
 expected_step uuid,expected_sequence integer,reply text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare
 opening boolean:=expected_sequence is null and reply is null;
 target record;head integer;packet jsonb;
 whitespace constant text:=U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
 if session_user<>'wm_preview_app' or current_setting('transaction_isolation')<>'read committed'
   or expected_step is null or (ov=1 and sv>0 and n ~ '^[a-f0-9]{64}$') is not true
   or (not opening and (num_nonnulls(expected_step,expected_sequence,reply)<>3 or expected_sequence<0
      or length(reply) not between 1 and 1500 or reply<>btrim(reply,whitespace)))
 then raise insufficient_privilege;end if;
 -- Serialise against revocation, reassignment and a later signed version.
 perform 1 from wm_endpoint.root r where r.id=z and exists(
   select from wm_endpoint.amendment_open_correction c
   where c.root_id=r.id and c.rep=x and c.step_id=expected_step) for update;
 if not found then raise insufficient_privilege;end if;
 select c.step_id,c.batch_id,c.item_id,c.request,c.recorded_at,
   least(t.expires_at,t.provider_expires_at,h.not_after,g.expires,b.ends_at,a.ends_at) as cutoff
 into strict target
 from wm_endpoint.amendment_open_correction c
 join wm_endpoint.amendment_scope b on b.batch_id=c.batch_id and b.actor=c.actor and b.prior_event=c.prior_event
 join wm_endpoint.admin_order_scope a on a.id=b.scope_id and a.actor=b.actor and a.event_id=c.prior_event
 join wm_endpoint.member manager on manager.actor=a.actor and manager.active and manager.department='management'
 join wm_endpoint.first_direct_intake i on i.event_id=c.prior_event and i.root_id=c.root_id
 join sales_intake.sale s on s.sale_id=i.sale_id and s.root_id=i.root_id and s.client_id=i.client_id
 join sales_intake.signed_submission u on u.id=i.source_id and u.revision=sv and u.sale_id=s.sale_id and u.rep=c.rep
 join sales_intake.assignment g on g.sale_id=s.sale_id and g.actor=u.rep and g.revoked is null
    and g.starts<=i.received_at and i.received_at<g.expires and g.starts<=clock_timestamp()
 join public.yello_rep_leads l on l.lead_id=s.lead_id and l.assigned_rep_id=u.rep
 join public.yello_rep_memberships m on m.user_id=u.rep and m.active
 join wm_endpoint.member p on p.actor=u.rep and p.active and p.department='rep'
 join wm_access.session t on t.user_id=p.actor and t.retired_at is null
 join wm_access.reviewer r on r.user_id=t.user_id and r.active and r.role='rep' and r.version=t.grant_version
 join auth.users v on v.id=t.user_id and v.deleted_at is null and v.email_confirmed_at is not null
 join auth.sessions h on h.id=t.provider_id and h.user_id=x
 where c.root_id=z and c.rep=x and c.step_id=expected_step and c.actor<>x and t.id=n and t.provider_id=y
   and i.order_version=ov and i.source_version=sv and i.approval_path='direct'
   and (v.banned_until is null or v.banned_until<=clock_timestamp())
   and b.starts_at<=clock_timestamp() and a.starts_at<=clock_timestamp()
   and not exists(select from wm_endpoint.amendment_revocation v1 where v1.batch_id=b.batch_id)
   and not exists(select from wm_endpoint.admin_order_revocation v2 where v2.scope_id=a.id)
   and not exists(select from wm_endpoint.signed_order w where w.root_id=z and w.event_id<>c.prior_event)
   and not exists(select from wm_endpoint.admin_final_scope f where f.event_id=c.prior_event)
   and not exists(select from wm_endpoint.job_fact j where j.root_id=z and j.verified
     and j.kind in ('booking','schedule','completion','signoff','release'))
 for share of b,a,manager,s,u,g,l,m,p,t,r,v,h;
 if not exists(select from wm_endpoint.root k where k.id=z and k.owner_id=x) then
   perform 1 from wm_endpoint.record_grant j where j.root_id=z and j.actor=x and j.kind='referral' for share;
   if not found then raise insufficient_privilege;end if;
 end if;
 if target.cutoff<=clock_timestamp() then raise insufficient_privilege;end if;
 select coalesce(max(f.sequence),0) into head from wm_endpoint.amendment_response f where f.step_id=target.step_id;
 if not opening then
   if expected_step<>target.step_id then raise insufficient_privilege;end if;
   if expected_sequence=head then
     head:=head+1;
     insert into wm_endpoint.amendment_response(step_id,sequence,actor,response) values(target.step_id,head,x,reply);
   elsif expected_sequence<>head-1 or not exists(select from wm_endpoint.amendment_response f
     where f.step_id=target.step_id and f.sequence=head and f.actor=x and f.response=reply)
   then raise insufficient_privilege;end if;
 end if;
 packet:=wm_endpoint.amendment_replies(target.step_id);
 -- Keep room for each other pending item's first reply.
 if jsonb_array_length(packet)<>head or octet_length(wm_endpoint.amendment_threads(target.batch_id)::text)
     +12000*(select count(*) from wm_endpoint.amendment_open_correction c where c.batch_id=target.batch_id
       and not exists(select from wm_endpoint.amendment_response f where f.step_id=c.step_id))>262144
   or target.cutoff<=clock_timestamp()
 then raise insufficient_privilege;end if;
 return jsonb_build_object('step',target.step_id,'item',target.item_id,'request',target.request,
   'at',target.recorded_at,'responses',packet,'until',floor(extract(epoch from target.cutoff)*1000)::bigint);
exception when no_data_found or too_many_rows or data_exception or integrity_constraint_violation then
 raise insufficient_privilege;
end$fn$;
$src$,chr(13),'');end$install$;
revoke all on function wm_access.wm_amendment_response(text,uuid,uuid,uuid,integer,integer,uuid,integer,text)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
