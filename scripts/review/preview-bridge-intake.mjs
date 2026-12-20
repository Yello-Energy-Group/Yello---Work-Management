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
const clientKeys=['Preferred Name','Legal Name','Contact 1','Email 1','Suburb','Postcode'];
const siteKeys=['Building Type','Phase Type','Roof Type','Height','Site Visit Notes','Remote Visit Notes'];
const instructions='Site Instructions / Rep Advice';
const keys=[...clientKeys,...siteKeys,instructions];
const balances=['Discount Applied','OFP Balance','Total Extras','Extras Included / Discount','Extra Balance','Final OFP Balance'];
function applyPrice(price,terms){
  // Earlier uploads used the OFP price in the balance slot. Preserve those
  // evidence fingerprints, but never accept them as a balance for Accounts.
  if(terms==null)return;
  requireSource(typeof terms==='object'&&!Array.isArray(terms)&&Object.keys(terms).length===balances.length+1);
  price['OFP Price']=price['OFP Balance'];
  for(const label of balances){
    requireSource(Object.hasOwn(terms,label));
    price[label]=money(terms[label]);
  }
  const notes=terms['Payment Notes'];
  requireSource(Object.hasOwn(terms,'Payment Notes')&&(notes===null||
    typeof notes==='string'&&notes.trim()&&[...notes].length<=1500));
  price['Payment Notes']=notes;
}
function applyDetails(submission,details){
  // Old uploads have no transcribed values. Preserve their exact evidence stamp.
  if(details==null)return;
  requireSource(typeof details==='object'&&!Array.isArray(details)&&Object.keys(details).length===keys.length);
  for(const k of keys){
    requireSource(Object.hasOwn(details,k));
    const v=details[k];
    requireSource(v===null||typeof v==='string'&&v.trim()!==''&&
      [...v].length<=(k===instructions||k.endsWith(' Notes')?1500:300));
    if(k===instructions)submission.siteInstructions=v;
    else if(clientKeys.includes(k))submission.client[k]=v;
    else submission.project[k]=v;
  }
}
export function projectSignedRow(row,contractDepositCents){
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
  applyPrice(signed.price,row.price_details);
  // Only the verified intake detail can supply this term. Never use it as a receipt.
  if(contractDepositCents!=null){
    requireSource(s.kind==='Approved Submission'&&s.outstanding.length===0&&
      Number.isSafeInteger(s.priceCents)&&contractDepositCents<=s.priceCents);
    signed.price.Deposit=money(contractDepositCents);
  }
  const submission={version:sourceVersion,client:{Location:text(s.location),'Site Type':text(s.site)},
    project:{'System Type':signed.systemType,'Connection Type':text(s.connectionType)},
    grid:{NMI:text(s.nmi),'Grid Provider':text(s.gridProvider)}};
  applyDetails(submission,row.admin_details);
  // Keep the rep's account separate from proof of a visit or a waiver.
  const choices=row.inspection_choices;
  if(choices!=null){
    const {site,remote}=choices;
    requireSource(Object.keys(choices).length===2&&Object.hasOwn(choices,'site')&&Object.hasOwn(choices,'remote')&&
      [null,'Visit Done','Visit Post Contract','Visit Pre Contract','Scheduled Visit','Request Inspection','Visit not Required'].includes(site)&&
      Array.isArray(remote)&&new Set(remote).size===remote.length&&
      remote.every(v=>['Pictures Given','Video Given','Video Call','Google View','Request Inspection'].includes(v)));
    if(site||remote.length)submission.inspectionChoices={site,remote:[...remote]};
  }
  // The upload stores PDF bytes but no original contract filename.
  const files=[{id:sourceId,label:'Signed Contract',name:null,type:'application/pdf',orderVersion}];
  const documents=[{id:sourceId,eventId,sha256:row.contract_sha256}];
  requireSource(row.files.length===Object.keys(row.supporting).length);
  for(const {label,name,sha256} of row.files){
    requireSource(['PV Design','Meter Pic','Site Legend','Strata Approval','Electricity Bill','Identification','Battery Location'].includes(label)&&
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
