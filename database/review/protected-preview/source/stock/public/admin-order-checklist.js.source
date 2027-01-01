import {submissionFields} from './sale-submission-policy.js';

export function currentSignedFile(record){
  const version=record.contracts.at(-1)?.version;
  const stored=(record.documents??[]).filter(file=>file.label==='Signed Contract');
  const evidence=record.contractEvidence;
  if(evidence&&evidence.version===version){
    const match=stored.find(file=>file.id===evidence.documentId&&(!file.orderVersion||file.orderVersion===version));
    if(match)return match;
  }
  const linked=stored.filter(file=>file.orderVersion===version);
  if(linked.length===1)return linked[0];
  if(linked.length>1||version!==1)return null;
  const sources=record.saleSubmissions?.[0]?.documents??[];
  const original=stored.filter(file=>!file.orderVersion&&sources.some(source=>source.id===file.id&&source.label==='Signed Contract'));
  return original.length===1?original[0]:null;
}

export function adminOrderChecks(record){
  const signed=record.contracts.at(-1);
  const original=record.saleSubmissions?.at(-1);
  const sales=record.saleSubmissionCorrections?.findLast(entry=>entry.orderVersion===signed.version&&entry.version===original?.version)??original;
  const values=(area,fields)=>fields.map(label=>[label,sales?.[area]?.[label]]);
  const file=currentSignedFile(record);
  const visit=sales?.inspectionChoices;
  const priceFields=[...submissionFields.price];
  if(Object.hasOwn(signed.price??{},'OFP Price'))priceFields.splice(priceFields.indexOf('OFP Balance'),0,'OFP Price');
  return [
    {id:'contract',label:'Signed contract',values:[['Order version',signed.version],['Signed contract',file?.name]]},
    {id:'client',label:'Client and site',values:[...values('client',['Legal Name','Preferred Name','Contact 1','Email 1','Location','Suburb','Postcode','Site Type']),...values('project',['Building Type','Phase Type','Roof Type','Height'])]},
    {id:'grid',label:'Grid details',values:values('grid',submissionFields.grid)},
    {id:'equipment',label:'Sold system and equipment',values:[['System Type',signed.systemType]],sections:(signed.products??[]).map(product=>({label:product.group,values:Object.entries(product.fields)}))},
    {id:'price',label:'Price and extras',values:priceFields.map(label=>[label,signed.price?.[label]]),sections:(signed.extras??[]).map(extra=>({label:extra.name,values:[['Quantity',extra.quantity],['Amount',extra.amount]]}))},
    {id:'instructions',label:'Documents and instructions',values:[['Site Instructions / Rep Advice',sales?.siteInstructions],
      ...(visit?.site?[['Site Visit (rep)',visit.site]]:[]),
      ...(visit?.remote?.length?[['Remote Site Visit (rep)',visit.remote.join(', ')]]:[]),
      ...values('project',['Site Visit Notes','Remote Visit Notes'])],
      sections:[{label:'Attached documents',values:(record.documents??[]).map(document=>[document.label,document.name])}]}
  ];
}

export function orderCheckEvidence(record,item,documentId){
  const signedFile=currentSignedFile(record);
  const file=record.documents.find(document=>document.id===documentId);
  if(!file||((item.id==='contract'||file.label==='Signed Contract')&&file.id!==signedFile?.id))return null;
  return JSON.stringify([record.contracts.at(-1).version,signedFile?.id,item.values,item.sections,file.id,file.label,file.name,file.orderVersion]);
}

export function savedOrderCheck(record,item){
  const check=record.adminWork?.orderChecks?.[item.id];
  return check&&check.stamp===orderCheckEvidence(record,item,check.documentId)?check:null;
}
