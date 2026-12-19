// Private projection only. The caller must resolve the original signed submission,
// acceptance date and file metadata in the same authorised transaction.
import {validSourceDate} from '../order-review-model.mjs';
import {salesSystemTypes} from '../../public/sales-management-policy.js';
import {supplied} from '../../public/sale-submission-policy.js';

function need(ok){if(!ok)throw Error('Original review source unavailable');}
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const text=v=>typeof v==='string'&&supplied(v);
// Never assign an unnumbered inverter to a numbered slot or classify an
// unfamiliar product as an extra. Either could make a sold item optional.
const groups=new Map([
  ['Battery','Battery'],['Battery storage','Battery'],['Panels','Panels'],
  ['Panel','Panels'],['Solar panel','Panels'],['Racking Kits','Racking'],['Racking','Racking'],
  ['Inverter 1','Inverter 1'],['Inverter 2','Inverter 2'],['EV Charger','EV Charger'],['Cabinet','Cabinet']
]);
function products(contract,snapshot){
  const system=contract.systemType;
  need(salesSystemTypes.includes(system)&&system===snapshot.systemType&&
    contract.products.length>0&&contract.products.length===snapshot.products.length);
  for(const [i,line] of contract.products.entries()){
    const p=snapshot.products[i],group=groups.get(p.group);
    const quantities=Object.entries(line.fields).filter(([key])=>key==='Quantity'||key.startsWith('No Of '));
    need(group&&line.group===p.group&&text(p.name)&&line.fields.Name===p.name&&
      Number.isSafeInteger(p.quantity)&&p.quantity>0&&quantities.length===1&&quantities[0][1]===p.quantity&&
      line.fields.Capacity===(p.capacity??undefined));
    line.group=group;
  }
  const has=group=>contract.products.some(line=>line.group===group);
  for(const [part,group] of [['PV','Panels'],['Battery','Battery'],['Cabinet','Cabinet'],['EV','EV Charger']])
    need(system.includes(part)===has(group));
  need(has('Panels')||(!has('Inverter 1')&&!has('Inverter 2')&&!has('Racking')));
}

export function amendmentSource(input,{acceptedOn,files}){
  const {sourceId,eventId,sourceVersion,snapshot,documents}=input;
  const r=structuredClone(input.record);
  need(validSourceDate(acceptedOn)&&uuid(sourceId)&&uuid(eventId)&&Number.isSafeInteger(sourceVersion)&&sourceVersion>0&&
    input.revision===0&&r.revision===0&&r.contracts.length===1&&r.saleSubmissions.length===1&&
    text(r.fields['Sale ID'])&&text(input.clientId)&&r.fields['Client ID']===input.clientId&&
    snapshot.kind==='Approved Submission'&&snapshot.outstanding.length===0&&r.fields['Sale Submission Path']===snapshot.kind);
  const [contract]=r.contracts,[submission]=r.saleSubmissions;
  need(contract.version===1&&submission.version===sourceVersion&&submission.grid.NMI===(snapshot.nmi??null)&&
    submission.client['Site Type']===(snapshot.site??null)&&submission.project['System Type']===snapshot.systemType&&
    !contract.extras.length&&!snapshot.extras.length);
  products(contract,snapshot);

  need(Array.isArray(files)&&files.length===documents.length&&files.length===r.documents.length&&
    new Set(r.documents.map(d=>d.id)).size===files.length&&new Set(documents.map(d=>d.id)).size===files.length&&
    new Set(files.map(d=>d.id)).size===files.length);
  for(const d of r.documents){
    const meta=documents.find(m=>m.id===d.id),file=files.find(f=>f.id===d.id);
    need(d.orderVersion===1&&meta?.eventId===eventId&&file&&Number.isSafeInteger(file.bytes)&&file.bytes>0&&
      typeof file.sha256==='string'&&/^[a-f0-9]{64}$/.test(file.sha256)&&file.sha256===meta.sha256&&
      (d.label==='Signed Contract'?d.id===sourceId&&d.type==='application/pdf':
        ['PV Design','Meter Pic','Site Legend','Strata Approval'].includes(d.label)&&d.id===sourceId+':'+d.label));
    d.bytes=file.bytes;
    d.sha256=file.sha256;
  }
  need(r.documents.some(d=>d.label==='Signed Contract'));
  submission.documents=r.documents.map(({id,label,name})=>({id,label,name}));
  for(const [area,keys] of [
    ['client',['Preferred Name','Legal Name','Contact 1','Email 1','Location','Suburb','Postcode','Site Type']],
    ['project',['System Type','Connection Type','Building Type','Phase Type','Roof Type','Height','Site Visit Notes','Remote Visit Notes']],
    ['grid',['NMI','Grid Provider']]
  ])for(const key of keys){
    const value=submission[area][key];
    if(text(value))r.fields[key]=key==='Building Type'?[value]:value;
  }
  if(text(submission.siteInstructions))r.fields['Site Instructions / Rep Advice']=submission.siteInstructions;
  // The original rubric derives final balance. Do not let this manufacture a
  // missing signed amount or treat an old OFP price as a balance.
  const p=contract.price;
  if(!text(p['OFP Pay Mode']))delete p['OFP Pay Mode'];
  if(!Object.hasOwn(p,'OFP Price')){
    p['OFP Price']=p['OFP Balance'];
    delete p['OFP Balance'];
  }
  if(Number.isFinite(p['OFP Balance'])&&Number.isFinite(p['Extra Balance']))
    need(p['Final OFP Balance']===(Math.round(p['OFP Balance']*100)+Math.round(p['Extra Balance']*100))/100);
  r.fields['Signed Contract Status']='Signed';
  r.fields['Signed Contract Date']=contract['Signed Contract Date']=acceptedOn;
  r.contractEvidence={version:1,documentId:sourceId};
  r.submissionHistory=[]; // No signed-submission timeline in projectSignedRow.
  return r;
}
