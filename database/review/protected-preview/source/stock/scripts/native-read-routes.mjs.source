import {AccessError} from './hosted-access-provider.mjs';
import {checkedOrderRows,checkedSalesRows,exactOrderRecord,protectedActivity,readJobWorkspace,readReleaseInbox,signedPaymentFacts} from './native-order-projections.mjs';

const family=/^\/api\/(clients|job-management|job-workspace|activity)(?:\/|$)/i;
const uuid='[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}';
const pathPattern=new RegExp('^/api/(clients|job-management|job-workspace|activity)(?:/('+uuid+'))?$','i');
const uuidPattern=new RegExp('^'+uuid+'$');
const orderText=['clientName','saleDate','kind','signingRep','systemType','site','location','paymentMethod','connectionType','gridProvider','nmi'];
const signedCents=['priceCents','ofpCents','stcCents'];
const object=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const badData=()=>new AccessError(503,'Work Management is unavailable.');
const missing=()=>new AccessError(404,'Record or signed version unavailable.');

export function parseNativeRoute(request,origin){
  const [path]=request.url.split('?');
  // In this composition an encoded path cannot reach either dispatcher.
  if(path.includes('%'))throw new AccessError(400,'Invalid request.');
  if(!family.test(path))return null;
  if(request.method!=='GET')throw new AccessError(405,'Operation unavailable.');
  if(request.url.includes('#') || /%(?![0-9a-f]{2})/i.test(request.url))
    throw new AccessError(400,'Invalid request.');
  const match=pathPattern.exec(path);
  if(!match||!path.startsWith('/api/'+match[1].toLowerCase()))throw missing();
  const [,area,rawId]=match,id=rawId?.toLowerCase() ?? null;
  const url=new URL('/api/'+area+(id?'/'+id:'')+request.url.slice(path.length),origin);
  const params=url.searchParams;
  const keys=[...params.keys()];
  if(new Set(keys).size!==keys.length || keys.some(key=>!['view','sourceVersion','orderVersion'].includes(key)))throw missing();
  const sv=params.get('sourceVersion'),ov=params.get('orderVersion'),view=params.get('view');
  const paired=sv!==null && ov!==null;
  if(area==='activity'&&Boolean(id)!==paired)throw missing();
  const version=value=>/^[1-9]\d{0,9}$/.test(value) && Number(value)<=2147483647;
  if((sv!==null || ov!==null) && (!id || !paired || !version(sv) || !version(ov)))throw missing();
  if(view!==null && !(
    (area==='clients' && view==='payment-facts' && Boolean(id)===paired) ||
    (area==='job-management' && view==='jobpack' && Boolean(id)===paired) ||
    (area==='job-workspace' && view==='workspace')
  ))throw missing();
  return {area,id,url,view,version:{p_sv:paired?Number(sv):null,p_ov:paired?Number(ov):null}};
}

export function allowsNativeRole(route,role){
  return role==='management'||(role==='rep'&&route.area==='job-workspace');
}

function text(value){
  if(value==null||typeof value==='string')return value??null;
  throw badData();
}
function amount(value){
  if(value==null || (Number.isSafeInteger(value)&&value>=0&&value<=99999999999999))return value??null;
  throw badData();
}
function strings(value){
  if(value==null)return null;
  if(!Array.isArray(value)||!value.every(entry=>typeof entry==='string'))throw badData();
  return [...value];
}
function fullOrder(record){
  if(!object(record.signed)||typeof record.signed.clientName!=='string'||!record.signed.clientName.trim()
    ||typeof record.signed.kind!=='string'||typeof record.saleId!=='string'||!record.saleId.trim()
    ||typeof record.releaseCurrent!=='boolean'||typeof record.jobStatus!=='string')throw badData();
  const signed={};
  for(const key of orderText)signed[key]=text(record.signed[key]);
  for(const key of signedCents)signed[key]=amount(record.signed[key]);
  for(const key of ['extras','outstanding'])signed[key]=strings(record.signed[key]);
  const {products}=record.signed;
  if(products!=null&&!Array.isArray(products))throw badData();
  signed.products=products?.map(product=>{
    if(!object(product)||typeof product.group!=='string'||typeof product.name!=='string'
      ||!Number.isInteger(product.quantity)||product.quantity<0||product.quantity>99999999)throw badData();
    return {group:product.group,name:product.name,quantity:product.quantity,capacity:text(product.capacity)};
  })??null;
  const {id,saleId,sourceVersion,orderVersion,jobStatus,releaseCurrent}=record;
  return {id,saleId,clientId:text(record.clientId),assignedRep:text(record.assignedRep),sourceVersion,orderVersion,jobStatus,releaseCurrent,signed};
}

export function validateNativeRows(route,result){
  const records=checkedOrderRows(result);
  if(records.some(record=>!uuidPattern.test(record.id)))throw badData();
  if(route.id && records.length && (records.length!==1 || records[0].id!==route.id ||
    (route.version.p_sv!==null && (records[0].sourceVersion!==route.version.p_sv ||
      records[0].orderVersion!==route.version.p_ov))))throw badData();
  return {count:records.length,records};
}

export async function projectNativeRead(route,role,result,finance=false){
  const {area,id,url,version,view}=route;
  if(id && result.count===0)throw missing();
  const rpc=async()=>result;
  if(area==='activity'){
    if(role!=='management')throw new AccessError(403,'Work Management access denied.');
    return protectedActivity(result,id,version,finance);
  }
  if(area==='job-workspace'){
    if(!id||view==='workspace')return readJobWorkspace(url,id??undefined,role,rpc);
    return {job:fullOrder(exactOrderRecord(result.records,id,version))};
  }
  if(area==='job-management'){
    const output=await readReleaseInbox(url,id??undefined,rpc,role);
    return id&&view!=='jobpack'&&role==='management'?{record:fullOrder(output.record)}:output;
  }
  const records=checkedSalesRows(result);
  if(area==='admin'&&route.intake===true&&id){
    if(role!=='management'||!Number.isInteger(version.p_sv)||version.p_sv<1||version.p_ov!==1)
      throw new AccessError(403,'Work Management access denied.');
    const row=exactOrderRecord(records,id,version),record=fullOrder(row);
    if(record.signed.kind==='Approved Submission'&&record.signed.outstanding?.length===0){
      const deposit=amount(row.contractDepositCents);
      record.contractDepositCents=record.signed.priceCents!=null&&deposit<=record.signed.priceCents?deposit:null;
    }
    return {record};
  }
  const project=view==='payment-facts'?signedPaymentFacts:fullOrder;
  return id?{record:project(exactOrderRecord(records,id,version))}:{records:records.map(project)};
}
