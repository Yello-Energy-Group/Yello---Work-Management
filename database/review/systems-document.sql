-- Cross Bridge / Document Check. Install atomically with REVOKE. No permission enabled by this file.
-- Only an active Systems reviewer with the current staff job assignment may view pages
-- of the exact signed order, Grid and STC files while this check is pending. No downloads,
-- raw file API, Admin capabilities, new job grants or implicit verification.
-- After matching the private server pin, enable only EXECUTE for wm_preview_app.
-- Roll back by revoking that function from wm_preview_app. Keep review history.
-- The server reopens the source after rendering and binds each receipt to session,
-- assignment, review revision, manifest and slot. Verify remains an explicit action.
-- The existing original-user Systems reader owns current job/authority/session checks.
create function wm_access.wm_systems_document(n text,x uuid,y uuid,z uuid,sv integer,
 ev uuid,rev bigint,slot integer) returns jsonb
 language plpgsql volatile security definer set search_path=pg_catalog,pg_temp as $reader$
declare
 review jsonb; labels jsonb; fingerprint text; content bytea; digest text; valid boolean;
begin
 if session_user<>'wm_preview_app' or slot is null or slot not between 0 and 100
   or ev is null or rev is null or x is null or y is null or z is null
 then raise insufficient_privilege;end if;
 -- Owner-only handover has no Systems page access. Keep the rest of the register readable.
 if not exists(select from wm_endpoint.bridge_authority a where a.actor=x and a.designation='systems'
    and a.revoked_at is null and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp())
 then return null;end if;
 review:=wm_access.wm_staff_systems(n,x,y,z,sv,null,null,'read',null);
 if (review->>'event')::uuid is distinct from ev or (review->>'revision')::bigint is distinct from rev
   or (review->'done') ? 'documents' or review#>>'{display,6,key}' is distinct from 'documents'
   or review#>'{display,6,eligible}' is distinct from 'true'::jsonb
 then raise insufficient_privilege;end if;
 -- Match packet order and original identities, including only the current locked STC pair.
 with intake as (
    select i.source_id,d.contract_sha256,d.supporting from wm_endpoint.first_direct_intake i
    join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
    where i.event_id=ev and i.root_id=z and i.source_version=sv and i.order_version=1
 ), latest as (
    select * from wm_endpoint.staff_stc_event where event_id=ev order by sequence_no desc limit 1
 ), files(grp,ord,label,identity_key,sha,body,cap) as (
    select 1,'','Signed Contract',i.source_id::text,i.contract_sha256,f.pdf,12582912
    from intake i join sales_intake.rep_contract f on f.id=i.source_id
    union all
    select 2,s.label,s.label,i.source_id::text||':'||s.label,s.digest,s.content,4194304
    from intake i join sales_intake.support_review s on s.submission=i.source_id
    where i.supporting->>s.label=s.digest
      and (s.label in ('PV Design','Meter Pic','Site Legend','Strata Approval')
       or (s.label in ('Battery Location','Identification','Electricity Bill') and exists(
        select from wm_endpoint.first_staff_intake t
        join wm_endpoint.admin_correction_origin c on c.event_id=t.event_id and c.root_id=t.root_id
          and c.submission=t.source_id and c.contract_sha256=i.contract_sha256
        join sales_intake.sale sale on sale.sale_id=t.sale_id and sale.root_id=t.root_id and sale.client_id=t.client_id
        join sales_intake.staff_qualified_deal q on q.lead_id=sale.lead_id and q.actor=s.actor and q.client_id=t.client_id
        where t.event_id=ev and t.source_id=i.source_id and t.root_id=z and t.source_version=sv and t.order_version=1
          and c.provenance='Staff '||t.approval_path||' receipt '||t.receipt_id::text||' from qualification '||q.event_id::text
       )))
    union all
    select 3,g.kind,case g.kind when 'application' then 'Grid Application Screenshot'
       when 'approval' then 'Grid Approval Letter' when 'vrc' then 'Voltage Rise Calculation (VRC)'
       when 'legend' then 'Grid Site Legend' when 'sld' then 'Single Line Diagram (SLD)' end,
       g.request_id::text||':'||g.kind,g.digest,g.body,3145728
    from wm_endpoint.staff_grid_file g where g.event_id=ev
    union all
    select 4,case when f.id=l.proof_id then '2' else '1' end,
       case when f.id=l.proof_id then 'STC supporting evidence' else 'BridgeSelect correction evidence' end,
       f.id::text,f.digest,f.body,3145728
    from latest l join wm_endpoint.staff_stc_file f on f.event_id=l.event_id and f.id in(l.proof_id,l.correction_id)
    where l.operation='lockElectrician'
 ), sorted as (
    select *,row_number() over(order by grp,ord) as pos from files
 )
 select jsonb_agg(label order by pos),
   encode(sha256(convert_to(jsonb_agg(jsonb_build_array(identity_key,label,sha) order by pos)::text,'UTF8')),'hex'),
   count(*)=count(distinct identity_key) and count(*)=count(distinct label)
    and bool_and(coalesce(octet_length(body) between 100 and cap and sha ~ '^[a-f0-9]{64}$'
       and (slot<>pos or encode(sha256(body),'hex')=sha),false)),
   (array_agg(body) filter(where pos=slot))[1],max(sha) filter(where pos=slot)
 into labels,fingerprint,valid,content,digest from sorted;
 if valid is not true or labels is distinct from review#>'{display,6,values}' or fingerprint is null
    or (slot>0 and content is null) or (review->>'until')::bigint<=extract(epoch from clock_timestamp())*1000
 then return null;end if;
 return jsonb_build_object('event',ev,'revision',rev,'slot',slot,'stamp',fingerprint,
    'digest',digest,'content',replace(encode(content,'base64'),chr(10),''));
end $reader$;
revoke all on function wm_access.wm_systems_document(text,uuid,uuid,uuid,integer,uuid,bigint,integer)
 from public,anon,authenticated,service_role,wm_preview_app;
