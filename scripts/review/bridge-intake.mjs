// Private workflow projection, called only after authenticated order access.
// No grants. Never forward this object or raw Sales fields to the browser.
import {isDeepStrictEqual} from 'node:util';
const requireSource=ok=>{if(!ok)throw Error('Current signed source unavailable');};
const text=value=>{requireSource(value==null||typeof value==='string');return value??null;};
const money=value=>{
  requireSource(value===null||Number.isSafeInteger(value)&&value>=0&&value<=99999999999999);
  return value===null?null:value/100;
};
const numbers=new Map([['Panel','No Of Panels'],['Battery','No Of Battery'],['Inverter','No Of Inverter'],
  ['Cabinet','No Of Cabinet'],['Racking Kits','No Of Racking Kits']]);
export async function signedAdminInput(tx,{root,eventId,sourceId,sourceVersion,orderVersion}){
  const {rows}=await tx.query(`select i.*,w.snapshot,d.contract_sha256,d.supporting,
    (select coalesce(jsonb_agg(jsonb_build_object('label',f.label,'name',f.filename,'sha256',f.digest)
       order by f.label),'[]'::jsonb) from sales_intake.support_review f where f.submission=d.submission) files
    from wm_endpoint.approved_intake i join wm_endpoint.signed_order w using(event_id)
    join wm_endpoint.bridge_sales_documents d on d.event_id=i.event_id and d.submission=i.source_id
    where i.root_id=$1 and i.event_id=$2 and i.source_id=$3 and i.source_version=$4 and i.order_version=$5
      and i.order_version=1 and not exists(select from wm_endpoint.signed_order o
        where o.root_id=i.root_id and o.event_id<>i.event_id)`,
    [root,eventId,sourceId,sourceVersion,orderVersion]);
  requireSource(rows.length===1);
  return projectSignedRow(rows[0]);
}

export function projectSignedRow(row){
  const {event_id:eventId,source_id:sourceId,source_version:sourceVersion,order_version:orderVersion,snapshot:s}=row;
  requireSource(Array.isArray(s.products)&&Array.isArray(s.extras)&&Array.isArray(s.outstanding));
  const signed={version:orderVersion,systemType:text(s.systemType),products:s.products.map(p=>{
    requireSource(typeof p.group==='string'&&p.group.trim()&&typeof p.name==='string'&&p.name.trim()&&
      Number.isSafeInteger(p.quantity)&&p.quantity>0);
    const fields={Name:p.name,[numbers.get(p.group)??'Quantity']:p.quantity};
    if(p.capacity!=null)fields.Capacity=text(p.capacity);
    return {group:p.group,fields};
  }),extras:s.extras.map(name=>{requireSource(typeof name==='string'&&name.trim());return {name};}),
    price:{'Total Price':money(s.priceCents),'STC Value':money(s.stcCents),
      'OFP Balance':money(s.ofpCents),'OFP Pay Mode':text(s.paymentMethod)}};
  const submission={version:sourceVersion,client:{Location:text(s.location),'Site Type':text(s.site)},
    project:{'System Type':signed.systemType,'Connection Type':text(s.connectionType)},
    grid:{NMI:text(s.nmi),'Grid Provider':text(s.gridProvider)}};
  // The upload stores PDF bytes but no original contract filename.
  const files=[{id:sourceId,label:'Signed Contract',name:null,type:'application/pdf',orderVersion}];
  const documents=[{id:sourceId,eventId,sha256:row.contract_sha256}];
  requireSource(row.files.length===Object.keys(row.supporting).length);
  for(const {label,name,sha256} of row.files){
    requireSource(['PV Design','Meter Pic','Site Legend','Strata Approval'].includes(label)&&
      row.supporting[label]===sha256&&typeof name==='string'&&/\.(pdf|jpe?g|png)$/i.test(name));
    const id=sourceId+':'+label;
    files.push({id,label,name,orderVersion,type:/\.pdf$/i.test(name)?'application/pdf':/\.png$/i.test(name)?'image/png':'image/jpeg'});
    documents.push({id,eventId,sha256});
  }
  const record={revision:0,fields:{'Sale ID':row.sale_id,'Client ID':row.client_id,'Client Name':text(s.clientName),
    'Sales Date':text(s.saleDate),'Sale Submission Path':s.kind},contracts:[signed],saleSubmissions:[submission],
    documents:files,events:[],changes:[],reviewCorrections:[]};
  return {record,documents,snapshot:s,eventId,clientId:row.client_id,sourceId,sourceVersion,revision:0};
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
