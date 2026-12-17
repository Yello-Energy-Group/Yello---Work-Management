-- Test candidate. No privilege grants. Invoke in a new read-only transaction
-- both to load the exact document and to recheck the assignment after rendering.
begin;
create function wm_access.wm_access_admin_document(n text,x uuid,y uuid,z uuid,e uuid,s uuid,
 sv integer,ov integer,doc text,include_bytes boolean)
returns jsonb language sql security definer set search_path=pg_catalog,pg_temp as $$
 with permitted as (
  select a.id,least(a.ends_at,t.expires_at,t.provider_expires_at,h.not_after) as cutoff
  from wm_endpoint.admin_order_scope a
  join wm_endpoint.approved_intake i on i.event_id=a.event_id
  join wm_endpoint.member m on m.actor=a.actor and m.active and m.department='management'
  join wm_access.session t on t.user_id=m.actor and t.retired_at is null
  join wm_access.reviewer g on g.user_id=t.user_id and g.active and g.role='management' and g.version=t.grant_version
  join auth.users u on u.id=t.user_id and u.deleted_at is null and u.email_confirmed_at is not null
  join auth.sessions h on h.user_id=u.id and h.id=t.provider_id
  where session_user='wm_preview_app' and current_setting('transaction_read_only')='on'
    and t.id=n and t.user_id=x and t.provider_id=y and i.root_id=z and i.event_id=e
    and i.source_id=s and i.source_version=sv and i.order_version=ov and ov=1
    and include_bytes is not null and a.starts_at<=clock_timestamp() and a.ends_at>clock_timestamp()
    and t.expires_at>clock_timestamp() and t.provider_expires_at>clock_timestamp()
    and (h.not_after is null or h.not_after>clock_timestamp())
    and (u.banned_until is null or u.banned_until<=clock_timestamp())
    and not exists(select from wm_endpoint.admin_order_revocation r where r.scope_id=a.id)
    and not exists(select from wm_endpoint.signed_order w where w.root_id=z and w.event_id<>e)
    and not exists(select from wm_endpoint.job_fact j where j.root_id=z and j.kind='release' and j.verified)
 ), file as (
  select f.pdf as content,b.contract_sha256 as digest from wm_endpoint.bridge_sales_documents b
  join sales_intake.rep_contract f on f.id=b.submission
  where b.event_id=e and b.submission=s and doc=s::text
  union all
  select f.content,f.digest from wm_endpoint.bridge_sales_documents b
  join sales_intake.support_review f on f.submission=b.submission
  where b.event_id=e and b.submission=s and b.supporting->>f.label=f.digest
    and doc=s::text||':'||f.label and f.label in ('PV Design','Meter Pic','Site Legend','Strata Approval')
 )
 select jsonb_build_object('actor',x,'provider',y,'native',n,'root',z,'event',e,'submission',s,
    'sourceVersion',sv,'orderVersion',ov,'document',doc,'assignment',p.id,
    'until',floor(extract(epoch from p.cutoff)*1000)::bigint,'digest',f.digest,
    'content',case when include_bytes then encode(f.content,'base64') end)
 from permitted p cross join file f where (select count(*) from permitted)=1
 and p.cutoff>clock_timestamp() and octet_length(f.content) between 100 and 4194304
 and encode(sha256(f.content),'hex')=f.digest
$$;
revoke all on function wm_access.wm_access_admin_document(text,uuid,uuid,uuid,uuid,uuid,integer,integer,text,boolean)
 from public,anon,authenticated,service_role,wm_preview_app;
commit;
