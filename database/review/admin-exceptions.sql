create function wm_access.wm_admin_exceptions(n text,x uuid,y uuid,z uuid,e uuid,rev integer,pos integer,seq integer,op text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $fn$
declare a jsonb; s jsonb; entry record; prev wm_endpoint.sales_exception_event; chk wm_endpoint.admin_order_event;
 target text; doc text; evidence uuid; result jsonb:='[]'; idx integer; label text;
begin
 if session_user<>'wm_preview_app' or op is null or op not in ('list','verify','withdraw')
 or (op='list' and (pos is not null or seq is not null))
 or (op<>'list' and (pos is null or pos<0 or seq is null or seq<0)) then raise insufficient_privilege;end if;
 a:=wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 s:=a#>'{order,snapshot}';
 if (a->>'revision')::integer is distinct from rev or rev is null or jsonb_typeof(s->'outstanding') is distinct from 'array'
 or pos>=jsonb_array_length(s->'outstanding') then raise insufficient_privilege;end if;
 for entry in select value,ordinality from jsonb_array_elements_text(s->'outstanding') with ordinality loop
  label:=entry.value;idx:=entry.ordinality-1;
  target:=case label
   when 'Verify the signed revision and any applicable amendments.' then 'contract'
   when 'Verify products, quantities and extras against the signed proposal.' then 'equipment'
   when 'Verify prices and payment details against the signed proposal.' then 'price'
   when 'Verify paymentMethod' then case when nullif(trim(s->>'paymentMethod'),'') is not null then 'price' end
   when 'PV Design' then 'instructions' when 'Meter Pic' then 'instructions'
   when 'Site Legend' then 'instructions' when 'Strata Approval' then 'instructions' end;
  doc:=a#>>'{order,source_id}';
  if target='instructions' then
    if not coalesce((a#>'{order,supporting}') ? label,false) then target:=null;end if;
    doc:=doc||':'||label;
  end if;
  select * into prev from wm_endpoint.sales_exception_event where event_id=e and position_no=idx order by sequence_no desc limit 1;
  select * into chk from wm_endpoint.admin_order_event where event_id=e and item=target order by revision desc limit 1;
  evidence:=case when chk.operation='check' and chk.document_id=doc and (chk.page is not null or target='instructions')
   and chk.actor=x and chk.scope_id=(a->>'scopeId')::uuid then chk.action_id end;
  if pos=idx then
   if seq<>coalesce(prev.sequence_no,0) or
      (op='verify' and (evidence is null or prev.operation='verify')) or
      (op='withdraw' and prev.operation is distinct from 'verify') then raise insufficient_privilege;end if;
   insert into wm_endpoint.sales_exception_event(id,event_id,position_no,sequence_no,replaces,operation,actor,
    authority_event,evidence_event,evidence_digest,session_digest)
   values(gen_random_uuid(),e,idx,seq+1,prev.id,op,x,(a->>'scopeId')::uuid,
    case when op='verify' then evidence else prev.evidence_event end,
    case when op='verify' then chk.evidence_digest else prev.evidence_digest end,
    encode(sha256(convert_to(jsonb_build_array(n,x,y)::text,'UTF8')),'hex')) returning * into prev;
  end if;
  result:=result||jsonb_build_array(jsonb_build_object('item',label,'sequence',coalesce(prev.sequence_no,0),
   'verified',coalesce(prev.operation='verify',false),'check',target,'available',evidence is not null));
 end loop;
 perform wm_access.wm_admin_order(n,x,y,z,e,'open',null,null,null,null,null,null,null,false);
 return jsonb_build_object('event',e,'revision',rev,'items',result);
end $fn$;
revoke all on function wm_access.wm_admin_exceptions(text,uuid,uuid,uuid,uuid,integer,integer,integer,text)
 from public,anon,authenticated,service_role,wm_preview_app;
create function wm_endpoint.protect_decision_check() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if new.operation in ('check','remove') and exists(
   select from wm_endpoint.sales_exception_event d join wm_endpoint.admin_order_event c on c.action_id=d.evidence_event
   where d.event_id=new.event_id and c.item=new.item and d.operation='verify'
   and not exists(select from wm_endpoint.sales_exception_event later where later.replaces=d.id))
 then raise insufficient_privilege;end if;
 return new;
end $$;
revoke all on function wm_endpoint.protect_decision_check() from public,anon,authenticated,service_role,wm_preview_app;
create trigger protect_decision before insert on wm_endpoint.admin_order_event
 for each row execute function wm_endpoint.protect_decision_check();
