// Private workflow projection, called only after authenticated order access.
// No grants. Never forward this object or raw Sales fields to the browser.
import {isDeepStrictEqual} from 'node:util';
const requireSource=ok=>{if(!ok)throw Error('Current signed source unavailable');};
import {projectSignedRow} from './preview-bridge-intake.mjs';
export {projectSignedRow};
export async function signedAdminInput(tx,{root,eventId,sourceId,sourceVersion,orderVersion}){
  const {rows}=await tx.query(`select i.*,w.snapshot,d.contract_sha256,d.supporting,
    (select to_jsonb(v)->'inspection_choices' from sales_intake.rep_verification v
       join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
       where v.submission=i.source_id and v.digest=d.contract_sha256
         and v.verified_items->'Site Visit'='true'::jsonb and v.verified_items->'Remote Site Visit'='true'::jsonb) as inspection_choices,
    (select v.price_details from sales_intake.rep_verification v
       join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
       where v.submission=i.source_id and v.digest=d.contract_sha256) as price_details,
    (select v.admin_details from sales_intake.rep_verification v
       join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
       where v.submission=i.source_id and v.digest=d.contract_sha256) as admin_details,
    case when i.approval_path='direct' and w.snapshot->'outstanding'='[]'::jsonb then (
      select v.deposit_cents::text from sales_intake.rep_verification v
      join sales_intake.rep_contract f on f.id=v.submission and f.actor=v.actor and f.session_id=v.session_id
      where v.submission=i.source_id and v.digest=d.contract_sha256
        and v.verified_items->'Deposit Checked'='true'::jsonb
        and v.deposit_cents between 0 and (w.snapshot->>'priceCents')::bigint
    ) end as verified_deposit,
    (select coalesce(jsonb_agg(jsonb_build_object('label',f.label,'name',f.filename,'sha256',f.digest)
       order by f.label),'[]'::jsonb) from sales_intake.support_review f where f.submission=d.submission) files
    from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
    where i.root_id=$1 and i.event_id=$2 and i.source_id=$3 and i.source_version=$4 and i.order_version=$5
      and i.order_version=1 and not exists(select from wm_endpoint.signed_order o
        where o.root_id=i.root_id and o.event_id<>i.event_id)`,
    [root,eventId,sourceId,sourceVersion,orderVersion]);
  requireSource(rows.length===1);
  const deposit=rows[0].verified_deposit;
  requireSource(deposit===null||typeof deposit==='string'&&/^(0|[1-9][0-9]{0,13})$/.test(deposit));
  return projectSignedRow(rows[0],deposit===null?null:Number(deposit));
}

export function verifySignedProjection(input,base){
  const r=input.record,b=base.record;
  requireSource(isDeepStrictEqual(r.contracts,b.contracts)&&isDeepStrictEqual(r.saleSubmissions,b.saleSubmissions)
    &&!r.saleSubmissionCorrections?.length&&Object.keys(b.fields).every(k=>r.fields[k]===b.fields[k]));
  for(const f of b.documents){
    const matches=r.documents.filter(v=>v.id===f.id||v.label===f.label);
    requireSource(matches.length===1&&isDeepStrictEqual(matches[0],f));
  }
}
