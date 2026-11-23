import {readFile,rename,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const boardId='18440106617';
const monday='https://yelloenergy.monday.com';
const fileColumns=['dup__of_dup__of_dup__of_files','files01','dup__of_file___site_design','dup__of_files','dup__of_dup__of_files'];
const siteChoices={
  'Roof Type':{Metal:'Metal',Tile:'Tile','Tile - Terracotta':'Tile - Terracotta','Metal - Klip Lock':'Metal - Klip Lock','Klip-Lok':'Metal - Klip Lock'},
  Height:{'Single Storey':'Single','Double Storey':'Double','Tripple Storey':'Tripple'},
  'Phase Type':{'1 Phase':'One - Phase','2 Phase':'Two - Phase','3 Phase':'Three - Phase'},
  'Grid Provider':{Endeavour:'Endeavour',Ausgrid:'Ausgrid',Essential:'Essential'},
  'Site Type':{'Urban Home':'Residential','Rural Home':'Residential','Urban Business':'Commercial','Rural Business':'Commercial'},
  'Connection Type':{'New Connect':'New Connect','Add Connect':'Additional Connect'},
};
const snapshotPath=process.env.WORK_CRM_COMPLETED_PROJECTS_SNAPSHOT
  ||join(tmpdir(),'pylon-work-management',`completed-projects-${boardId}.json`);
const editsPath=`${snapshotPath}.edits.json`;
export const projectDocumentsPath=`${snapshotPath}.documents`;
const year=value=>/^\d{4}$/.test(value??'')?String(value):'';
const asDate=value=>/^(?:19|20)\d\d-\d\d-\d\d$/.test(value??'')&&new Date(`${value}T00:00:00Z`).toJSON()?.slice(0,10)===value?value:'';
const displayText=value=>typeof value==='string'?value:typeof value?.text==='string'?value.text:'';

export function suburbFromLocation(location){
  const parts=String(location??'').split(',').map(part=>part.trim()).filter(Boolean);
  if(/^Australia$/i.test(parts.at(-1)))parts.pop();
  if(parts.length<2)return '';
  const candidate=parts.at(-1).replace(/\s+\d{4}$/,'').replace(/\s+(?:NSW|ACT|VIC|QLD|SA|WA|TAS|NT)$/i,'').trim();
  return /^[\p{L}][\p{L} .’'-]*$/u.test(candidate)&&!/^(?:NSW|ACT|VIC|QLD|SA|WA|TAS|NT)$/i.test(candidate)?candidate:'';
}

export async function readCompletedProjects(){
  let snapshot;
  try{snapshot=JSON.parse(await readFile(snapshotPath,'utf8'));}
  catch(error){
    if(error.code==='ENOENT')return null;
    throw Error('Could not read the local Completed Projects snapshot.');
  }
  if(snapshot.board?.id!==boardId||!Array.isArray(snapshot.items)||!Array.isArray(snapshot.board.columns)
    ||snapshot.items.some(item=>!/^\d+$/.test(item.id)||!item.column_values)
    ||new Set(snapshot.items.map(item=>item.id)).size!==snapshot.items.length){
    throw Error('The local Completed Projects snapshot failed source validation.');
  }
  return snapshot;
}

function projectDetail(snapshot,item){
  const values=item.column_values;
  const titles=new Map(snapshot.board.columns.map(column=>[column.id,column.title]));
  const documents=fileColumns.flatMap(column=>[...String(values[column]??'').matchAll(/https:\/\/yelloenergy\.monday\.com\/protected_static\/[^,\s]+/g)].map(([url])=>{
    const filePath=new URL(url).pathname;
    let filename=filePath.split('/').at(-1);
    try{filename=decodeURIComponent(filename);}catch{}
    return {column:titles.get(column),url,filename};
  }));
  return {
    url:`${monday}/boards/${boardId}/pulses/${item.id}`,
    sourceGroup:item.group?.title,
    sourceFields:snapshot.board.columns.map(column=>({label:column.title,value:(column.id==='name'?item.name:values[column.id])??null})),
    documents,
    subitemCount:item.subitems?.length??0,
  };
}

export async function readProjectEdits(){
  try{return JSON.parse(await readFile(editsPath,'utf8'));}
  catch(error){if(error.code==='ENOENT')return {};throw Error('Could not read local changes to Completed Projects.');}
}

export async function saveProjectEdit(edits,base,updated){
  const fields=Object.fromEntries(Object.entries(updated.fields).filter(([key,value])=>JSON.stringify(base.fields[key])!==JSON.stringify(value)));
  const next={...edits,[updated.id]:{fields,events:updated.events,documents:updated.documents,revision:updated.revision}};
  const temp=`${editsPath}.tmp`;
  await writeFile(temp,JSON.stringify(next),{mode:0o600});
  await rename(temp,editsPath);
}

export function mapProjectRecord(snapshot,item,edits,{detail=false}={}){
  const values=item.column_values;
  const address=values.location||'';
  const suburb=suburbFromLocation(address);
  const postcode=suburb?(address.split(',').filter(part=>!/^\s*Australia\s*$/i.test(part)).at(-1)?.match(/\b(\d{4})\s*$/)?.[1]||''):'';
  const labels=[values.dropdown_mkm2mf3k,values.dropdown_mkm1bgc1].flatMap(value=>String(value??'').split(',').map(label=>label.trim()));
  const site=Object.fromEntries(Object.entries(siteChoices).flatMap(([field,choices])=>{
    const matches=[...new Set(labels.filter(label=>Object.hasOwn(choices,label)).map(label=>choices[label]))];
    const mixedRoof=field==='Roof Type'&&labels.some(label=>label.includes(' + ')&&/(?:Tile|Metal|Terracotta|Klip)/.test(label));
    const otherConnection=field==='Connection Type'&&labels.includes('Existing Connect');
    return matches.length===1&&!mixedRoof&&!otherConnection?[[field,matches[0]]]:[];
  }));
  const nmi=String(values.text2??'').trim();
  const fields={
    'Preferred Name':item.name,'Contact 1':displayText(values.contact?.phone??values.contact),'Email 1':displayText(values.email),
    Location:address,Suburb:suburb,Postcode:postcode,'Building Type':[],'Remote Site Visit':[],
    'Sales Date':asDate(values.date4),'Rep Name':displayText(values.status_1),'Site Instructions / Rep Advice':displayText(values.long_text_17),
    'Retailer Name':values.dropdown||'',NMI:/^\d{9,}$/.test(nmi)&&!/^(\d)\1+$/.test(nmi)?nmi:'',
    'System Size':values.size??'','Panel Brand':displayText(values.dropdown06),'Inverter Brand':displayText(values.dropdown3),
    Deposit:values.deposit??'','Out of Pocket':values.numbers30??'',...site,
    ...edits?.fields,
  };
  return {
    id:item.id,fields,revision:edits?.revision??1,contracts:[],changes:[],submissionHistory:[],
    documents:edits?.documents??[],events:edits?.events??[],
    orderStatus:'',
    archive:{year:year(values.color)||year(item.group?.title),...(detail?projectDetail(snapshot,item):{})},
  };
}
