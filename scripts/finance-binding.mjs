import {unavailable} from './hosted-access-provider.mjs';

const digest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const exact=(value,keys)=>Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));

// Accept only the exact Finance lookup response.
export function validFinanceBinding(args,value){
  if(!Array.isArray(args)||args.length!==3)return false;
  const [id,surface,target]=args;
  if(!digest(id)||surface!=='finance-binding'||target!==null||value?.id!==id)return false;
  if(value.status==='signed_out')return exact(value,['id','status']);
  return value.status==='active'&&exact(value,['id','status','actor','role','userId','providerId','grantVersion','until'])&&
    value.role==='finance'&&typeof value.actor==='string'&&value.actor.trim().length>0&&value.actor.length<=100&&
    uuid(value.userId)&&uuid(value.providerId)&&typeof value.grantVersion==='string'&&
    /^[1-9]\d{0,18}$/.test(value.grantVersion)&&BigInt(value.grantVersion)<=9223372036854775807n&&
    Number.isSafeInteger(value.until)&&value.until>Date.now();
}

export function createFinanceLookup(rpc){
  if(typeof rpc!=='function')throw unavailable();
  return async id=>{
    if(!digest(id))throw unavailable();
    const args=[id,'finance-binding',null];
    try{
      const result=await rpc('read',args);
      if(validFinanceBinding(args,result))return result;
    }catch{/* Never forward transport diagnostics. */}
    throw unavailable();
  };
}
