import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {submissionFields,submissionPaths} from '../public/sale-submission-policy.js';

const plain=value=>value&&Object.getPrototypeOf(value)===Object.prototype;
const text=(value,label)=>{
  if(typeof value!=='string'||!value.trim()||value.length>4000)throw Error(`Invalid ${label}.`);
  return value;
};
const scalar=value=>value===null||['string','boolean'].includes(typeof value)||Number.isFinite(value);
function fields(value={}){
  if(!plain(value)||Object.values(value).some(v=>!scalar(v)&&!(Array.isArray(v)&&v.every(scalar))))throw Error('Invalid submitted field values.');
  return value;
}
function snapshotOf(raw){
  if(!plain(raw))throw Error('A saved sale submission is required.');
  const saleId=text(raw.saleId,'Sale ID');
  const client={...fields(raw.client)};
  for(const [label,key] of [['Lead ID','leadId'],['Deal ID','dealId']]){
    const id=raw[key]??client[label];
    if(id==null||id==='')continue;
    if(client[label]&&client[label]!==id)throw Error('Conflicting '+label+' for sale submission.');
    client[label]=text(id,label);
  }
  const {version,path,at}=raw;
  if(!Number.isSafeInteger(version)||version<1)throw Error('A positive submission version is required.');
  if(!submissionPaths.includes(path))throw Error('Invalid Sale Submission Path.');
  if(typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw Error('A recorded submission timestamp is required.');
  if(raw.siteInstructions!=null&&(typeof raw.siteInstructions!=='string'||raw.siteInstructions.length>4000))throw Error('Invalid site instructions.');
  const salesDate=raw.salesDate==null?'':raw.salesDate;
  if(typeof salesDate!=='string')throw Error('Invalid Sales Date.');
  const array=(key,normalize)=>{
    const value=raw[key]??[];
    if(!Array.isArray(value))throw Error(`Invalid submitted ${key}.`);
    return value.map(normalize);
  };
  const documents=array('documents',doc=>{
    if(!plain(doc))throw Error('Invalid submitted document.');
    const entry={id:text(doc.id,'file ID'),label:text(doc.label,'file label'),name:text(doc.name,'file name')};
    if(doc.url){
      if(new URL(doc.url).protocol!=='https:')throw Error('A submitted file link must use HTTPS.');
      entry.url=doc.url;
    }
    return entry;
  });
  const outcome=fields(raw.outcome);
  if(outcome['Sale Submission Path']&&outcome['Sale Submission Path']!==path)throw Error('Submission paths do not match.');
  return structuredClone({saleId,version,path,at,salesDate,person:raw.person?text(raw.person,'submitter'):null,
    client,project:fields(raw.project),grid:fields(raw.grid),outcome:{...outcome,'Sale Submission Path':path},
    documents,siteInstructions:raw.siteInstructions??'',
    products:array('products',product=>{
      if(!plain(product))throw Error('Invalid submitted product.');
      return {group:text(product.group,'product group'),fields:fields(product.fields)};
    }),
    price:fields(raw.price),finance:fields(raw.finance),extras:array('extras',fields),
    outstanding:array('outstanding',item=>text(item,'outstanding item'))});
}

// Imports only saved source submissions. A retry never overwrites an earlier snapshot.
export function saveSaleSubmission(records,raw){
  const snapshot=snapshotOf(raw);
  const matches=records.filter(record=>record.fields['Sale ID']===snapshot.saleId);
  if(matches.length>1)throw Error('Multiple Work Management records have this Sale ID.');
  const current=matches[0];
  const history=current?.saleSubmissions??[];
  const prior=history.find(entry=>entry.version===snapshot.version);
  if(prior){
    if(!isDeepStrictEqual(prior,snapshot))throw Error('Conflicting content for this Sale ID and submission version.');
    return records;
  }
  const saleSubmissions=[...history,snapshot].sort((a,b)=>a.version-b.version);
  if(current){
    const linkedFields={...current.fields};
    for(const label of ['Lead ID','Deal ID']){
      const id=saleSubmissions.findLast(entry=>entry.client[label])?.client[label];
      if(id)linkedFields[label]=id;
    }
    return records.map(record=>record===current?{...current,fields:linkedFields,saleSubmissions}:record);
  }
  const {client,project,grid,outcome}=snapshot;
  return [...records,{id:randomUUID(),revision:1,fields:{...client,...project,...grid,...outcome,'Sale ID':snapshot.saleId,'Sales Date':snapshot.salesDate},
    contracts:[],documents:[],changes:[],events:[],submissionHistory:[],saleSubmissions}];
}

function productField(group,key){
  const inverter=group.match(/^Inverter (\d+)$/)?.[1];
  if(!inverter)return key;
  return ({'Inverter Size':`Inverter ${inverter} Size`,'Inverter Type':`Inverter ${inverter} Type`,'No Of Inverter':`No Of Inverter ${inverter}`,'Inverter Model No':`Inverter ${inverter} Model No`,'Inverer Phase Type':`Inverter ${inverter} Phase Type`})[key]||key;
}

export function captureSaleCorrection(record,contract,changes,document,at,person){
  const submission=record.saleSubmissions?.at(-1);
  if(!submission)return;
  const history=record.saleSubmissionCorrections??=[];
  const base=history.findLast(revision=>revision.version===submission.version)??submission;
  const corrected=structuredClone(base);
  for(const {path,value} of changes){
    const {scope,field,index}=path;
    if(scope==='field'){
      if(field==='Site Instructions / Rep Advice')corrected.siteInstructions=value;
      for(const area of ['client','project','grid','outcome']){
        if(submissionFields[area].includes(field))corrected[area][field]=value;
      }
    }else if(scope==='price')corrected.price[field]=value;
    else if(scope==='product'&&corrected.products[index]){
      const product=corrected.products[index];
      const label=Object.hasOwn(product.fields,field)?field:productField(product.group,field);
      product.fields[label]=value;
    }else if(scope==='extra'&&corrected.extras[index]){
      const aliases={name:'Item',amount:'Amount',quantity:'Quantity'};
      corrected.extras[index][aliases[field]||field]=value;
    }
  }
  corrected.documents=corrected.documents.filter(file=>file.label!=='Signed Contract');
  corrected.documents.push({id:document.id,label:document.label,name:document.name});
  record.saleSubmissionCorrections=[...history,{...corrected,at,person,orderVersion:contract.version}];
}

export function sampleSaleSubmission(record){
  const source=record.contracts[0],f=record.fields,submission=record.submissionHistory[0];
  const pick=(names,values)=>Object.fromEntries(names.filter(name=>Object.hasOwn(values,name)).map(name=>[name,values[name]]));
  const products=source.products.map(product=>({group:product.group,fields:Object.fromEntries(
    Object.entries(product.fields).map(([key,value])=>[productField(product.group,key),value]))}));
  return {saleId:f['Sale ID'],version:1,path:submission.path,at:submission.at,person:submission.person,salesDate:f['Sales Date'],
    client:pick(submissionFields.client,f),project:pick(submissionFields.project,f),grid:pick(submissionFields.grid,f),
    outcome:pick(submissionFields.outcome,f),siteInstructions:f['Site Instructions / Rep Advice'],products,
    documents:record.documents.map(({id,label,name})=>({id,label,name})),
    price:pick(submissionFields.price,source.price),finance:source.finance??{},
    extras:source.extras.map(extra=>({'Item':extra.name,'Quantity':extra.quantity,'Amount':extra.amount})),outstanding:[]};
}
