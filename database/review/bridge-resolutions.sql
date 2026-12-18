-- Private exception history. Admin review may precede the release module.
-- The workflow owns actor, authority, evidence and session verification.
begin;
create table wm_endpoint.sales_exception_event(
 id uuid primary key,
 event_id uuid not null references wm_endpoint.signed_order(event_id),
 position_no integer not null check(position_no>=0),
 sequence_no integer not null check(sequence_no>0),
 replaces uuid unique references wm_endpoint.sales_exception_event(id),
 operation text not null check(operation in ('verify','withdraw')),
 actor uuid not null references wm_endpoint.member(actor),
 authority_event uuid not null,
 evidence_event uuid not null,
 evidence_digest text not null check(evidence_digest ~ '^[a-f0-9]{64}$'),
 session_digest text not null check(session_digest ~ '^[a-f0-9]{64}$'),
 happened_at timestamptz not null default clock_timestamp(),
 unique(event_id,position_no,sequence_no)
);
alter table wm_endpoint.sales_exception_event enable row level security;
revoke all on wm_endpoint.sales_exception_event from public,anon,authenticated,service_role,wm_preview_app;
create trigger immutable_exception before update or delete on wm_endpoint.sales_exception_event
 for each row execute function wm_endpoint.preserve_bridge_source();
create function wm_endpoint.bind_sales_exception() returns trigger language plpgsql
 set search_path=pg_catalog,pg_temp as $$
declare z uuid; prior wm_endpoint.sales_exception_event;
begin
 if current_setting('transaction_isolation')<>'read committed' then raise insufficient_privilege;end if;
 select r.id into strict z from wm_endpoint.root r join wm_endpoint.signed_order w on w.root_id=r.id
   where w.event_id=new.event_id for update of r;
 perform from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
   where i.root_id=z and i.event_id=new.event_id and i.order_version=1
   and i.sale_id not like 'HIST-TEST-%' and i.sale_id not like 'QA-MONDAY-%'
   and jsonb_typeof(w.snapshot->'outstanding')='array'
   and jsonb_typeof(w.snapshot->'outstanding'->new.position_no)='string'
   and w.snapshot->'outstanding'->>new.position_no ~ '[^[:space:]]'
   and not exists(select from wm_endpoint.signed_order o where o.root_id=z and o.event_id<>i.event_id);
 if not found then raise insufficient_privilege;end if;
 select * into prior from wm_endpoint.sales_exception_event where event_id=new.event_id
   and position_no=new.position_no order by sequence_no desc limit 1;
 if new.sequence_no<>coalesce(prior.sequence_no,0)+1 or new.replaces is distinct from prior.id
   or (new.operation='withdraw') is distinct from coalesce(prior.operation='verify',false)
 then raise insufficient_privilege;end if;
 new.happened_at:=clock_timestamp();
 if to_regclass('wm_endpoint.bridge_evidence') is not null then
   update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp() where root_id=z and withdrawn_at is null;
 end if;
 return new;
end $$;
revoke all on function wm_endpoint.bind_sales_exception() from public,anon,authenticated,service_role,wm_preview_app;
create trigger bind_sales_exception before insert on wm_endpoint.sales_exception_event
 for each row execute function wm_endpoint.bind_sales_exception();
commit;
