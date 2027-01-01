import {CRM_TIME_ZONE} from '../public/crm-standards.js';
import {AccessError,unavailable} from './hosted-access-provider.mjs';

const keys={
  completedSales:{path:'/api/completed-projects',boardId:'18440106617',
    list:['clientName','year','saleDate','historicalRep','systemSize','retailer','siteType'],
    detail:['connectionType','roofType','height','phaseType','gridProvider']},
  gridHistory:{path:'/api/grid-approvals/history',boardId:'18440106270',
    list:['clientName','status','provider','nmi','approvalNumber','appliedDate','approvalDate'],detail:[]},
};
const itemId=/^[1-9]\d{0,31}$/;
const dayFields=new Set(['saleDate','appliedDate','approvalDate']);
const sydneyDate=new Intl.DateTimeFormat('en-CA',{timeZone:CRM_TIME_ZONE,era:'short',year:'numeric',month:'2-digit',day:'2-digit'});
const missing=()=>new AccessError(404,'Archived record unavailable.');
const signedOut=()=>new AccessError(401,'Sign-in required.');
const scopeFields=['status','actorId','providerSessionId','nativeSessionId','boardId'];
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export function parseArchiveRoute(request){
  const [raw]=request.url.split('?');
  const lower=raw.toLowerCase();
  const archive=Object.keys(keys).find(key=>lower===keys[key].path||lower.startsWith(keys[key].path+'/'));
  if(!archive)return null;
  if(request.method!=='GET')throw new AccessError(405,'Operation unavailable.');
  const {path}=keys[archive];
  if(request.url!==raw)throw missing();
  if(raw===path)return {area:'archive',archive,id:null};
  const id=raw.slice(path.length+1);
  if(!raw.startsWith(path+'/')||!itemId.test(id))throw missing();
  return {area:'archive',archive,id};
}

export function archiveBoard(route){
  if(route.area!=='archive'||!Object.hasOwn(keys,route.archive)||
    (route.id!==null&&(typeof route.id!=='string'||!itemId.test(route.id))))throw unavailable();
  return keys[route.archive].boardId;
}

function object(value){
  if(value===null||typeof value!=='object'||Array.isArray(value))return false;
  const prototype=Object.getPrototypeOf(value);
  return prototype===Object.prototype||prototype===null;
}

function checkScope(value,selection){
  if(!object(value) || value.actorId!==selection.actorId ||
    value.providerSessionId!==selection.providerSessionId || value.nativeSessionId!==selection.nativeSessionId ||
    value.boardId!==selection.boardId)throw unavailable();
}

function shape(value,fields){
  const actual=Object.keys(value);
  if(actual.length!==fields.length||actual.some(key=>!fields.includes(key)))throw unavailable();
}

function designationStatus(value,selection){
  checkScope(value,selection);
  shape(value,scopeFields);
  if(!['authorized','denied','unauthenticated'].includes(value.status))throw unavailable();
  return value.status;
}

export function archiveDesignation(value,selection){
  const status=designationStatus(value,selection);
  if(status==='unauthenticated')throw signedOut();
  return status==='authorized';
}

function calendarDay(value){
  const timestamp=new Date(value+'T00:00:00.000Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000')||
    !Number.isFinite(timestamp.getTime())||timestamp.toISOString().slice(0,10)!==value)return null;
  return value;
}

function recordedDay(value){
  const parts=/^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/.exec(value);
  if(!parts)return null;
  const day=calendarDay(parts[1]);
  if(!day||!parts[2])return day;
  // An archive display time without an offset stays on its recorded source day.
  const instant=new Date(value.replace(' ','T'));
  if(!Number.isFinite(instant.getTime()))return null;
  const date=Object.fromEntries(sydneyDate.formatToParts(instant).map(part=>[part.type,part.value]));
  return date.era==='AD'&&date.year.length<=4?date.year.padStart(4,'0')+'-'+date.month+'-'+date.day:null;
}

export function projectArchiveField(field,value){
  if(value===null||value===undefined)return null;
  if(field==='year'){
    if(!Number.isSafeInteger(value))throw unavailable();
    return value>=1000&&value<=9999?value:null;
  }
  if(typeof value!=='string'||value.length>240||!value.isWellFormed())throw unavailable();
  const text=value.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
  if(!text)return null;
  return dayFields.has(field)?recordedDay(text):text;
}

// The disposable source contains only the two approved archive projections.
// authorizeCurrent must resolve the opaque binding, original bearer, native role
// and board designation together against current authority on every call.
export function createExactArchiveAdapter({records,authorizeCurrent}){
  if(!Array.isArray(records)||typeof authorizeCurrent!=='function')throw unavailable();
  const boards=new Map(Object.values(keys).map(fields=>[fields.boardId,{...fields,items:new Map()}]));
  for(const record of records){
    if(!object(record))throw unavailable();
    const {boardId,itemId:id}=record;
    const board=boards.get(boardId);
    if(!board||typeof id!=='string'||!itemId.test(id)||board.items.has(id))throw unavailable();
    const list={boardId,itemId:id};
    for(const field of board.list)list[field]=projectArchiveField(field,record[field]);
    const detail={...list};
    for(const field of board.detail)detail[field]=projectArchiveField(field,record[field]);
    board.items.set(id,{list:Object.freeze(list),detail:Object.freeze(detail)});
  }

  async function authorize({token,actorId,providerSessionId,nativeSessionId,boardId}){
    if(typeof token!=='string'||!token||typeof actorId!=='string'||!uuid.test(actorId)||
      typeof providerSessionId!=='string'||!uuid.test(providerSessionId)||
      typeof nativeSessionId!=='string'||!/^[a-f0-9]{64}$/.test(nativeSessionId)||!boards.has(boardId))throw unavailable();
    const scope={actorId,providerSessionId,nativeSessionId,boardId};
    const decision=await authorizeCurrent(Object.freeze({token,...scope}));
    return {...scope,status:designationStatus(decision,scope)};
  }

  return Object.freeze({authorize,async read(selection){
    const {itemId:id}=selection;
    if(id!==null&&(typeof id!=='string'||!itemId.test(id)))throw unavailable();
    const decision=await authorize(selection);
    if(decision.status!=='authorized')return decision;
    const {items}=boards.get(decision.boardId);
    if(id===null)return {...decision,status:'ok',records:Array.from(items.values(),item=>item.list)};
    const item=items.get(id);
    return {...decision,status:'ok',records:item?[item.detail]:[]};
  }});
}

export function projectArchiveRead(value,route,selection){
  checkScope(value,selection);
  if(value.status==='denied'||value.status==='unauthenticated'){
    shape(value,scopeFields);
    if(value.status==='unauthenticated')throw signedOut();
    throw new AccessError(403,'Work Management access denied.');
  }
  shape(value,[...scopeFields,'records']);
  if(value.status!=='ok'||!Array.isArray(value.records)||(route.id!==null&&value.records.length>1))throw unavailable();
  const {list,detail}=keys[route.archive];
  const allowed=new Set(['boardId','itemId',...list,...detail]);
  const fields=[...list,...detail];
  const seen=new Set();
  const records=[];
  for(const record of value.records){
    if(!object(record)||record.boardId!==selection.boardId||typeof record.itemId!=='string'||
      !itemId.test(record.itemId)||seen.has(record.itemId)||(route.id!==null&&record.itemId!==route.id)||
      Object.keys(record).some(key=>!allowed.has(key)))throw unavailable();
    seen.add(record.itemId);
    const projected={boardId:selection.boardId,itemId:record.itemId};
    for(const field of fields){
      const value=projectArchiveField(field,record[field]);
      if(route.id!==null||list.includes(field))projected[field]=value;
    }
    records.push(projected);
  }
  if(route.id===null)return {records,count:records.length};
  if(!records.length)throw missing();
  return {record:records[0]};
}

export async function callArchiveAdapter(call){
  const waitMs=8000,expires=Date.now()+waitMs;
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(unavailable()),waitMs);});
  try{
    const result=await Promise.race([call(),deadline]);
    if(Date.now()>=expires)throw unavailable();
    return result;
  }catch{throw unavailable();}
  finally{clearTimeout(timer);}
}
