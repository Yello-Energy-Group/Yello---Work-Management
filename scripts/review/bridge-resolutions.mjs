// Private reader for the existing Admin exception ledger. The caller holds the
// root lock and has replayed the signed record and all six checks. No writes.
// Recompute the same source key as wm_admin_order, including optional signed
// supplements but preserving the pre-supplement form for historical rows.
export async function verifyCorrections(tx,key){
  const {root,eventId,sourceId,sourceVersion,orderVersion,revision}=key;
  if(orderVersion!==1||!Number.isSafeInteger(revision)||revision<1)return null;
  const {rows}=await tx.query(`with original as (
    select i.root_id,i.event_id,i.source_id,i.source_version,i.order_version,i.sale_id,i.client_id,i.receipt_id,
      w.snapshot,d.contract_sha256,d.supporting,
      (select coalesce(jsonb_agg(jsonb_build_object('label',f.label,'name',f.filename,'sha256',f.digest)
       order by f.label),'[]'::jsonb) from sales_intake.support_review f where f.submission=d.submission) files
    from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
    join wm_endpoint.admin_correction_origin o on o.root_id=i.root_id and o.event_id=i.event_id
      and o.submission=i.source_id and o.contract_sha256=d.contract_sha256
    where i.root_id=$1 and i.event_id=$2 and i.source_id=$3 and i.source_version=$4 and i.order_version=1
      and not exists(select from wm_endpoint.signed_order n where n.root_id=i.root_id and n.event_id<>i.event_id)
      and not exists(select from wm_endpoint.admin_final_scope f where f.event_id=i.event_id)
      and (select max(revision) from wm_endpoint.admin_order_event h where h.event_id=i.event_id)=$5
   ), stamp as (
    select encode(sha256(convert_to((to_jsonb(o)
      ||case when v.admin_details is null then '{}'::jsonb else jsonb_build_object('admin_details',v.admin_details) end
      ||case when v.price_details is null then '{}'::jsonb else jsonb_build_object('price_details',v.price_details) end
      ||case when v.verified_items->'Site Visit'='true'::jsonb and v.verified_items->'Remote Site Visit'='true'::jsonb
        and jsonb_typeof(to_jsonb(v)->'inspection_choices')='object'
        then jsonb_build_object('inspection_choices',to_jsonb(v)->'inspection_choices') else '{}'::jsonb end
      )::text,'UTF8')),'hex') as digest
    from original o join sales_intake.rep_contract f on f.id=o.source_id
    join sales_intake.rep_verification v on v.submission=f.id and v.actor=f.actor and v.session_id=f.session_id
      and v.digest=o.contract_sha256
   )
   select c.sequence_no,c.check_item,c.operation,c.revision,c.source_key=s.digest as current_source
    from stamp s left join wm_endpoint.admin_correction_event c on c.event_id=$2 order by c.sequence_no`,
    [root,eventId,sourceId,sourceVersion,revision]);
  if(!rows.length)return null;
  const pending=new Set();
  let prev=0;
  for(const [i,c] of rows.entries()){
    if(rows.length===1&&c.sequence_no===null)break;
    if(c.current_source!==true||c.sequence_no!==i+1||c.revision<prev||c.revision>revision||
       c.operation!==(pending.has(c.check_item)?'resolve':'raise'))return null;
    if(c.operation==='raise')pending.add(c.check_item);else pending.delete(c.check_item);
    prev=c.revision;
  }
  return {root,eventId,sourceId,sourceVersion,orderVersion,revision,verified:true,openCount:pending.size};
}

export async function readResolutions(tx,eventId){
  const {rows}=await tx.query(`select distinct on (position_no) position_no,id,operation
    from wm_endpoint.sales_exception_event where event_id=$1 order by position_no,sequence_no desc`,[eventId]);
  return rows.filter(d=>d.operation==='verify').map(d=>({index:d.position_no,id:d.id}));
}

// Accept only the evidence mappings already supported by wm_admin_exceptions.
// Re-read the head under the same lock. A decision ID cannot stand for a
// different document, checklist item, approval, actor, or signed revision.
export async function verifyResolution(tx,key){
  const {eventId,root,sourceId,sourceVersion,orderVersion,contractDigest,approval,revision,index,item,id}=key;
  if(!Number.isSafeInteger(index)||index<0||!Number.isSafeInteger(revision)||revision<1||
     typeof item!=='string'||!item.trim()||orderVersion!==1)return false;
  const {rows}=await tx.query(`select d.id
    from wm_endpoint.approved_intake i
    join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents b on b.event_id=i.event_id and b.submission=i.source_id
    join wm_endpoint.admin_correction_origin o on o.root_id=i.root_id and o.event_id=i.event_id
      and o.submission=i.source_id and o.contract_sha256=b.contract_sha256
    join wm_endpoint.sales_exception_event d on d.event_id=i.event_id and d.position_no=$8
    join wm_endpoint.admin_order_event c on c.event_id=i.event_id and c.action_id=d.evidence_event
      and c.operation='check' and c.scope_id=d.authority_event and c.actor=d.actor and c.evidence_digest=d.evidence_digest
    join wm_endpoint.admin_order_scope s on s.id=c.scope_id and s.event_id=i.event_id and s.actor=c.actor
    join wm_endpoint.admin_order_event a on a.event_id=i.event_id and a.operation='approve'
      and a.evidence_digest=c.evidence_digest and a.revision>c.revision and a.revision<=$7
    where i.event_id=$1 and i.root_id=$2 and i.source_id=$3 and i.source_version=$4 and i.order_version=1
      and b.contract_sha256=$5 and a.action_id=$6 and d.operation='verify' and d.id=$10
      and w.snapshot->'outstanding'->>d.position_no=$9 and c.happened_at<=d.happened_at and d.happened_at<=a.happened_at
      and s.starts_at<=c.happened_at and s.ends_at>d.happened_at
      and not exists(select from wm_endpoint.admin_order_revocation r where r.scope_id=s.id)
      and not exists(select from wm_endpoint.sales_exception_event n where n.event_id=d.event_id
         and n.position_no=d.position_no and n.sequence_no>d.sequence_no)
      and not exists(select from wm_endpoint.admin_order_event n where n.event_id=i.event_id and
         (n.revision>a.revision or (n.item=c.item and n.revision>c.revision)))
      and not exists(select from wm_endpoint.admin_correction_event n where n.event_id=i.event_id
         and n.check_item=c.item and n.revision>=c.revision)
      and not exists(select from wm_endpoint.signed_order n where n.root_id=i.root_id and n.event_id<>i.event_id)
      and not exists(select from wm_endpoint.admin_final_scope f where f.event_id=i.event_id)
      and ((c.document_id=i.source_id::text and c.page between 1 and 500 and c.item=case $9
        when 'Verify the signed revision and any applicable amendments.' then 'contract'
        when 'Verify products, quantities and extras against the signed proposal.' then 'equipment'
        when 'Verify prices and payment details against the signed proposal.' then 'price'
        when 'Verify paymentMethod' then case when nullif(trim(w.snapshot->>'paymentMethod'),'') is not null then 'price' end end)
       or (c.item='instructions' and $9 in ('PV Design','Meter Pic','Site Legend','Strata Approval')
        and c.document_id=i.source_id::text||':'||$9 and b.supporting->>($9::text) ~ '^[0-9a-f]{64}$'
        and (c.page is null or c.page between 1 and 500)))
    for share of s`,[eventId,root,sourceId,sourceVersion,contractDigest,approval,revision,index,item,id]);
  return rows.length===1&&rows[0].id===id;
}
