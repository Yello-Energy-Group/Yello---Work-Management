// Private projection only. The caller must resolve the original signed submission,
// acceptance date and file metadata in the same authorised transaction.
import {validSourceDate} from '../order-review-model.mjs';
import {salesSystemTypes} from '../../public/sales-management-policy.js';
import {supplied} from '../../public/sale-submission-policy.js';
import {validStcEvidence} from './staff-stc.mjs';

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

// Use the exact same reviewed aliases as the amendment checklist. Normalise
// a copy so the original signed values and evidence stamps stay unchanged.
export function signedProductRequirements(contract,snapshot){
  const copy=structuredClone(contract);
  products(copy,snapshot);
  return copy.products.map(({group},index)=>{
    const p=snapshot.products[index];
    need(p.capacity==null||text(p.capacity));
    return {index,group,signedGroup:p.group,name:p.name,quantity:p.quantity,capacity:p.capacity??null};
  });
}

function submissionHistory(history,sourceId,sourceVersion){
  const time=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&/([+]00:00|Z)$/.test(s);
  need(Array.isArray(history)&&history.length===sourceVersion);
  const seen=new Set();
  return history.map((row,index)=>{
    const {sourceId:id,version,path,at,recordedAt,returnedAt,receivedAt}=row;
    need(uuid(id)&&!seen.has(id)&&version===index+1&&time(at)&&time(recordedAt)&&
      Date.parse(recordedAt)<=Date.parse(at)&&(!index||Date.parse(history[index-1].returnedAt)<=Date.parse(recordedAt)));
    seen.add(id);
    if(version===sourceVersion){
      need(id===sourceId&&path==='Approved Submission'&&returnedAt===null&&time(receivedAt)&&Date.parse(at)<=Date.parse(receivedAt));
    }else{
      need(id!==sourceId&&path==='Management Approval Submission'&&receivedAt===null&&time(returnedAt)&&Date.parse(at)<=Date.parse(returnedAt));
    }
    // Keep the declaration, any return and the one receipt distinct. Neither
    // a declaration nor a delivery timestamp supplies customer acceptance.
    return {sourceId:id,version,path,recordedAt,at,returnedAt,receivedAt};
  });
}

export function amendmentSource(input,{acceptedOn,files,history,grid=null,stc=null,strata=null}){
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
        ['PV Design','Meter Pic','Site Legend','Strata Approval','Electricity Bill','Identification','Battery Location'].includes(d.label)&&d.id===sourceId+':'+d.label));
    d.bytes=file.bytes;
    d.sha256=file.sha256;
  }
  need(r.documents.some(d=>d.label==='Signed Contract'));
  // A file does not supply the rep's answer. Only an explicit verified
  // supplement on this intake can add a value to the assessment.
  if(strata!==null){
    const approvals=r.documents.filter(d=>d.label==='Strata Approval');
    need(['Yes','No'].includes(strata)&&approvals.length===Number(strata==='Yes')&&
      text(submission.project['Building Type'])&&!/Torrens\s+Title/i.test(submission.project['Building Type']));
    if(approvals.length){
      need(r.documents.filter(d=>d.sha256===approvals[0].sha256).length===1);
      r.staffStrataApproval=approvals[0].id;
    }
    r.fields['Strata Managed']=strata;
  }
  submission.documents=r.documents.map(({id,label,name})=>({id,label,name}));
  // The later Grid letter belongs to Work. Keep the original Sales file list intact.
  if(grid!==null){
    const {id,filename,sha256,bytes,number,approvalDate,nmi,provider}=grid;
    need(Object.keys(grid).sort().join(',')==='approvalDate,bytes,filename,id,nmi,number,provider,sha256'&&
      uuid(id)&&typeof sha256==='string'&&/^[0-9a-f]{64}$/.test(sha256)&&
      Number.isSafeInteger(bytes)&&bytes>=100&&bytes<=3145728&&text(filename)&&/\.(pdf|png|jpe?g)$/i.test(filename)&&
      text(number)&&validSourceDate(approvalDate)&&text(provider)&&provider===snapshot.gridProvider&&
      nmi===snapshot.nmi&&typeof nmi==='string'&&/^[0-9]{10}$/.test(nmi));
    const letter={id:id+':approval',name:filename,bytes,sha256,orderVersion:1,label:'Grid + Meter File',
      type:/\.pdf$/i.test(filename)?'application/pdf':/\.png$/i.test(filename)?'image/png':'image/jpeg'};
    r.documents.push(letter);
    r.gridReview={fields:{'Grid Status':'Grid Approved','Grid Provider':provider,NMI:nmi,
      'Approval Number':number,'Approval Date':approvalDate},files:[{...letter,group:'grid'}]};
  }
  if(stc!==null){
    const {id,lock,filename,bytes,sha256,evidence,reference,reviewedPage}=stc;
    const {instruction,...proof}=stc;
    if(instruction!==undefined)need(instruction&&Object.keys(instruction).sort().join(',')==='electrician,id,other'&&
      uuid(instruction.id)&&instruction.id!==id&&instruction.id!==lock&&
      ['Matthew','Shane','Scott','Other'].includes(instruction.electrician)&&
      (instruction.electrician==='Other'?text(instruction.other)&&instruction.other.length<=100:instruction.other===''));
    need(grid&&Object.keys(proof).sort().join(',')==='bytes,evidence,filename,id,lock,reference,reviewedPage,sha256'&&
      uuid(id)&&uuid(lock)&&lock!==id&&text(reference)&&validStcEvidence(evidence)&&
      Number.isSafeInteger(reviewedPage)&&reviewedPage>0&&reviewedPage<=500&&
      typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256)&&!r.documents.some(d=>d.sha256===sha256)&&
      Number.isSafeInteger(bytes)&&bytes>=100&&bytes<=3145728&&text(filename)&&/\.(pdf|png|jpe?g)$/i.test(filename));
    const documentId=id+':stc';
    r.documents.push({id:documentId,name:filename,bytes,sha256,orderVersion:1,label:'Other',
      type:/\.pdf$/i.test(filename)?'application/pdf':/\.png$/i.test(filename)?'image/png':'image/jpeg'});
    r.crossover={stc:{...evidence,reference,documentId,lock,reviewedPage,...(instruction?{instruction}:{})}};
  }
  for(const [area,keys] of [
    ['client',['Preferred Name','Legal Name','Contact 1','Email 1','Location','Suburb','Postcode','Site Type']],
    ['project',['System Type','Connection Type','Building Type','Phase Type','Roof Type','Height','Site Visit Notes','Remote Visit Notes']],
    ['grid',['NMI','Grid Provider']]
  ])for(const key of keys){
    const value=submission[area][key];
    if(text(value))r.fields[key]=key==='Building Type'?[value]:value;
  }
  if(submission.inspectionChoices){
    r.fields['Site Visit']=submission.inspectionChoices.site;
    r.fields['Remote Site Visit']=submission.inspectionChoices.remote;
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
  r.submissionHistory=submissionHistory(history,sourceId,sourceVersion);
  return r;
}
