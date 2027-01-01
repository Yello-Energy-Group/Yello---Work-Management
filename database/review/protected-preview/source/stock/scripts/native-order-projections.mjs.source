import {RequestError} from './request-error.mjs';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export function readVersion(url) {
  if(['sourceVersion','orderVersion'].some(key=>url.searchParams.getAll(key).length>1))throw new RequestError(404,'Signed version unavailable.');
  const parts = ['sourceVersion','orderVersion'].map(key => url.searchParams.get(key));
  if (parts.every(value => value === null)) return {p_sv:null,p_ov:null};
  if (parts.some(value => !/^[1-9]\d{0,9}$/.test(value || '') || Number(value)>2147483647)) throw new RequestError(404,'Signed version unavailable.');
  return {p_sv:Number(parts[0]),p_ov:Number(parts[1])};
}
export function parseTarget(target,origin) {
  try {return new URL(target,origin);} catch {throw new RequestError(400,'Invalid request target.');}
}
export function rows(result) {
  if (!result || !Array.isArray(result.records) || result.count !== result.records.length) throw new RequestError(503,'Full register unavailable.');
  return result.records;
}
export const validVersion = value => Number.isInteger(value) && value > 0 && value <= 2147483647;
const validSignedCents = value => value == null || (Number.isSafeInteger(value) && value>=0 && value<=99999999999999);
export const recordId = value => typeof value === 'string' && uuid.test(value);
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const workspaceUnavailable = () => new RequestError(503,'Job Workspace unavailable.');
function requiredText(value) {
  if (typeof value !== 'string' || !value.trim()) throw workspaceUnavailable();
  return value;
}
function optionalText(value) {
  if (value == null || typeof value === 'string') return value ?? null;
  throw workspaceUnavailable();
}
function readWorkspaceTimeline(entry,kinds) {
  if (!isObject(entry) || !recordId(entry.id) || !kinds.includes(entry.kind) ||
      !validVersion(entry.sourceVersion) || !validVersion(entry.orderVersion) ||
      typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))) throw workspaceUnavailable();
  return {id:entry.id,kind:entry.kind,at:entry.at,sourceVersion:entry.sourceVersion,orderVersion:entry.orderVersion};
}
function workspaceRecord(record,detail) {
  if (!isObject(record.signed) || typeof record.releaseCurrent !== 'boolean') throw workspaceUnavailable();
  const signed={clientName:requiredText(record.signed.clientName),saleDate:optionalText(record.signed.saleDate),
    kind:requiredText(record.signed.kind)};
  const projected={id:record.id,sourceVersion:record.sourceVersion,orderVersion:record.orderVersion,
    saleId:requiredText(record.saleId),clientId:optionalText(record.clientId),assignedRep:optionalText(record.assignedRep),
    jobStatus:requiredText(record.jobStatus),releaseCurrent:record.releaseCurrent,signed};
  if (!detail) return projected;
  if (!Array.isArray(record.jobFacts) || !Array.isArray(record.events)) throw workspaceUnavailable();
  signed.signingRep=optionalText(record.signed.signingRep);
  const jobFacts=record.jobFacts.map(fact=>{
    const entry=readWorkspaceTimeline(fact,['release','booking','completion','schedule','conversation','instruction','signoff']);
    return {...entry,signer:fact.kind==='signoff'?optionalText(fact.signer):null,
      description:['conversation','instruction','signoff'].includes(fact.kind)?optionalText(fact.description):null};
  });
  return {...projected,jobFacts,events:visibleEvents(record)};
}
function visibleEvents(record) {
  if(!Array.isArray(record.events))throw workspaceUnavailable();
  return record.events.map(event=>{
    const entry=readWorkspaceTimeline(event,['shared-note','internal','payment']);
    if (event.root!==record.id || typeof event.communication!=='boolean' || typeof event.person!=='string')
      throw workspaceUnavailable();
    let text=optionalText(event.text);
    if (event.textParts!=null) {
      if (text!==null || !Array.isArray(event.textParts) || event.textParts.length<2 ||
          event.textParts.some(part=>typeof part!=='string')) throw workspaceUnavailable();
      text=event.textParts.join('\0');
    }
    if (text===null || (event.kind==='payment' && event.paymentSaleId!==record.saleId)) throw workspaceUnavailable();
    return {...entry,root:record.id,person:event.person.trim()?event.person:null,text,communication:event.communication,
      paymentSaleId:event.kind==='payment'?record.saleId:null};
  });
}

// The database scopes the history by root. Each event links to its own signed
// version, including older versions. Never forward note capabilities or snapshots.
export function protectedActivity(result,id,version,finance) {
  const records=checkedSalesRows(result);
  const selected=id?exactOrderRecord(records,id,version):null;
  const seen=new Set();
  const events=records.flatMap(record=>{
    const client=requiredText(record.signed?.clientName);
    if(typeof record.communicationsMapped!=='boolean')throw workspaceUnavailable();
    return visibleEvents(record).map(event=>{
      const key=event.id.toLowerCase();
      if(seen.has(key)||(event.kind==='payment'&&finance!==true)||
          (event.communication&&!record.communicationsMapped))throw workspaceUnavailable();
      seen.add(key);
      return {...event,client,sale:record.saleId};
    });
  }).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
  return {events,communicationsMapped:records.length>0&&records.every(r=>r.communicationsMapped),
    record:selected?{id:selected.id,sourceVersion:selected.sourceVersion,orderVersion:selected.orderVersion,
      signed:{clientName:selected.signed.clientName}}:null};
}
export async function readJobWorkspace(url,id,role,rpc) {
  const views=url.searchParams.getAll('view');
  const bareList=!id && views.length===0;
  if ((!bareList && (views.length!==1 || views[0]!=='workspace')) ||
      [...url.searchParams.keys()].some(key=>!['view','sourceVersion','orderVersion'].includes(key)))
    throw new RequestError(404,'Job Workspace unavailable.');
  const version=readVersion(url);
  if (url.pathname!=='/api/job-workspace'+(id?'/'+id:'') ||
      (!id && version.p_sv!==null) || (id && !recordId(id))) throw new RequestError(404,'Record or signed version unavailable.');
  const records=checkedOrderRows(await rpc('wm_records',{p_area:'job-workspace',p_root:id||null,...version}));
  if (id) return {job:workspaceRecord(exactOrderRecord(records,id,version),true)};
  return {jobs:records.map(record=>workspaceRecord(record,false)),role};
}

export function checkedOrderRows(result) {
  const records=rows(result),roots=new Set();
  for (const record of records) {
    if (!isObject(record) || !recordId(record.id) || !validVersion(record.sourceVersion) ||
        !validVersion(record.orderVersion) || roots.has(record.id.toLowerCase()))
      throw new RequestError(503,'Order register unavailable.');
    roots.add(record.id.toLowerCase());
  }
  return records;
}
export function checkedSalesRows(result) {
  const records=checkedOrderRows(result),sales=new Set();
  for(const record of records){
    if(typeof record.saleId!=='string'||!record.saleId.trim()||sales.has(record.saleId)||
        !isObject(record.signed)||typeof record.signed.clientName!=='string'||!record.signed.clientName.trim()||
        !['Approved Submission','Management Approval Submission'].includes(record.signed.kind))
      throw new RequestError(503,'Sales register unavailable.');
    sales.add(record.saleId);
  }
  return records;
}
export function exactOrderRecord(records,id,version) {
  const record=records[0];
  if (records.length!==1 || record.id!==id ||
      (version.p_sv!==null && (record.sourceVersion!==version.p_sv || record.orderVersion!==version.p_ov)))
    throw new RequestError(404,'Record or signed version unavailable.');
  return record;
}

export function signedPaymentFacts({id,saleId,sourceVersion,orderVersion,signed}) {
  const {paymentMethod,ofpCents}=signed;
  if ((paymentMethod!=null && typeof paymentMethod!=='string') || !validSignedCents(ofpCents))
    throw new RequestError(503,'Signed payment facts unavailable.');
  return {id,saleId,sourceVersion,orderVersion,clientName:signed.clientName,
    submission:signed.kind,
    paymentMethod:paymentMethod?.trim()||null,ofpCents:ofpCents??null};
}

function operationalProducts(products) {
  if (products==null) return null;
  if (!Array.isArray(products)) throw workspaceUnavailable();
  return products.map(product=>{
    if (!isObject(product) || !Number.isInteger(product.quantity) || product.quantity<0 || product.quantity>99999999)
      throw workspaceUnavailable();
    return {name:requiredText(product.name),quantity:product.quantity,capacity:optionalText(product.capacity)};
  });
}

export function projectsSignedDetail(record) {
  const order=workspaceRecord(record,false),s=record.signed;
  return {...order,signed:{...order.signed,site:optionalText(s.site),systemType:optionalText(s.systemType),
    location:optionalText(s.location),connectionType:optionalText(s.connectionType),
    gridProvider:optionalText(s.gridProvider),nmi:optionalText(s.nmi),products:operationalProducts(s.products)}};
}

// Only these wm_records states describe scheduling for the current release.
// Other job statuses can include earlier-version facts. Never infer a visit.
function jobpackSchedule(record,role) {
  if(role==='projects')return {scheduleStatus:['Visit booked','Visit proposed','Ready to Schedule'].includes(record.jobStatus)?record.jobStatus:null};
  if(role!=='management')return {};
  const status=record.jobStatus;
  return {scheduleStatus:status==='Scheduled'||status==='Ready to Schedule'?status:null};
}

function jobpackSignedDetail({id,saleId,sourceVersion,orderVersion,signed:s}) {
  if (!isObject(s)) throw workspaceUnavailable();
  return {id,saleId:requiredText(saleId),sourceVersion,orderVersion,clientName:requiredText(s.clientName),
    siteType:optionalText(s.site),systemType:optionalText(s.systemType),products:operationalProducts(s.products)};
}

export async function readReleaseInbox(url,id,rpc,role) {
  const views=url.searchParams.getAll('view');
  const jobpack=views.length===1 && views[0]==='jobpack';
  if (url.pathname!=='/api/job-management'+(id?'/'+id:'') ||
      (views.length && !jobpack) ||
      [...url.searchParams.keys()].some(key=>!['sourceVersion','orderVersion','view'].includes(key)))
    throw new RequestError(404,'Release Inbox unavailable.');
  const version=readVersion(url);
  if ((!id && version.p_sv!==null) || (id && jobpack && version.p_sv===null)) throw new RequestError(404,'Record or signed version unavailable.');
  const records=checkedOrderRows(await rpc('wm_records',{p_area:'job-management',p_root:id||null,...version}));
  if (records.some(record=>record.releaseCurrent!==true)) throw new RequestError(503,'Release Inbox unavailable.');
  if (id) {
    const record=exactOrderRecord(records,id,version);
    return {record:jobpack?{...jobpackSignedDetail(record),...jobpackSchedule(record,role)}:role==='projects'?projectsSignedDetail(record):record};
  }
  if (jobpack) return {records:records.map(record=>{
    const {id,saleId,sourceVersion,orderVersion,signed}=record;
    const ofpCents=signed?.ofpCents;
    if (!validSignedCents(ofpCents))
      throw new RequestError(503,'Jobpack unavailable.');
    return {id,saleId:requiredText(saleId),sourceVersion,orderVersion,
      clientName:requiredText(signed?.clientName),systemType:optionalText(signed?.systemType),...(role!=='projects'&&{ofpCents:ofpCents??null}),
      ...jobpackSchedule(record,role)};
  })};
  return {records:records.map(record=>workspaceRecord(record,false))};
}
