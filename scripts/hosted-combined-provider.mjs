import {isDeepStrictEqual} from 'node:util';
import {assignedIntake} from './accounts.mjs';
import {bindStock} from './review/stock-client.mjs';
import {stockRoute} from './review/stock-route.mjs';
import {createProjectVisits} from './review/project-visits.mjs';
import {createRoster} from './review/project-roster.mjs';
import {createAdminReview} from './review/admin-review.mjs';
import {createJobInstruction} from './review/job-instruction.mjs';
import {createSystemsInterface} from './review/systems-interface.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {createHostedAccessProvider,unavailable} from './hosted-access-provider.mjs';
import {validAccessResult} from './hosted-access-result.mjs';
import {hostedProviderVersion} from './hosted-runtime.mjs';
import {isAssignedInvoiceId,projectAssignedInvoices} from './assigned-invoices.mjs';
import {createNativeActiveReader} from './native-active-reader.mjs';
import {hostedHistory} from './hosted-history.mjs';

import {createFinanceLookup} from './finance-binding.mjs';

const digest = value => {
  if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value)) throw unavailable();
  // Native cookies use an unprefixed digest. Never accept one as a Finance session.
  return createHash('sha256').update('wm-finance-v1\0').update(value).digest('hex');
};
const denied = () => ({status:'denied'});
const expired = () => ({status:'unauthenticated'});

export function createCombinedProvider({auth,rpc,key,assignedInvoices,accounts=false,archiveTrial=false,projectDb=null,stockCommand=null,adminTransport=null,jobInstructions=false,systemsReview=false,projectsSubmit=false}={}){
  if(typeof auth!=='function'||typeof rpc!=='function'||!Buffer.isBuffer(key)||key.length!==32||
    typeof assignedInvoices!=='boolean'||typeof accounts!=='boolean'||(accounts&&(!assignedInvoices||!projectDb))) throw unavailable();
  const lookupFinanceBinding=createFinanceLookup(rpc);
  const access=createHostedAccessProvider({auth,rpc,key});

  async function binding(id,previous){
    const b=await lookupFinanceBinding(id);
    if(b.status==='signed_out')return null;
    const current={id,actor:b.actor,userId:b.userId,providerId:b.providerId,grantVersion:b.grantVersion,until:b.until};
    if(previous&&Object.keys(current).some(k=>current[k]!==previous[k]))throw unavailable();
    return current;
  }
  async function read(id,surface,target,actor){
    const result=await access.read(id,surface,target);
    if(!validAccessResult('read',[id,surface,target],result))throw unavailable();
    if(result.status==='ok'&&(result.identity.actor!==actor||result.identity.role!=='finance'))throw unavailable();
    return result;
  }
  async function verify(id){
    const before=await binding(id);
    if(!before)return null;
    const session=await read(id,'session',null,before.actor);
    return session.status==='ok'?binding(id,before):null;
  }
  async function retire(id){
    await access.signOut(id);
    if(await binding(id)!==null)throw unavailable();
  }
  const financeProvider={
    version:hostedProviderVersion,
    async signIn({email,password}){
      if(typeof email!=='string'||!email.trim()||email.length>254||
        typeof password!=='string'||!password||password.length>1024)return denied();
      const sessionId=randomBytes(32).toString('hex'),id=digest(sessionId);
      try{
        // Capture only the verified identifiers for this call, never the sealed payload.
        let opened;
        const login=createHostedAccessProvider({auth,key,rpc:async(op,args)=>{
          if(op!=='open'||args[0]!==id||opened)throw unavailable();
          opened={userId:args[1],providerId:args[2],until:Date.parse(args[5])};
          return rpc(op,args);
        }});
        const role=await login.signIn(id,email,password);
        const current=role==='finance'?await verify(id):null;
        if(current&&current.userId===opened.userId&&current.providerId===opened.providerId&&
          current.until<=opened.until)
          return {status:'authenticated',sessionId};
      }catch{/* Do not expose transport errors or authentication material. */}
      try{await retire(id);}catch{throw unavailable();}
      return denied();
    },
    async verifySession(sessionId){
      try{
        const current=await verify(digest(sessionId));
        return current?{status:'verified',actorId:current.actor,role:'finance'}:expired();
      }catch{return expired();}
    },
    async revokeSession(sessionId){
      try{await retire(digest(sessionId));return {status:'revoked'};}
      catch{throw unavailable();}
    },
    async readAssignedInvoices({sessionId,actorId,saleId}){
      if(saleId!==undefined&&!isAssignedInvoiceId(saleId))return denied();
      try{
        const id=digest(sessionId),before=await verify(id);
        if(!before)return expired();
        if(before.actor!==actorId)return denied();
        const detail=saleId!==undefined;
        const result=await read(id,detail?'finance-detail':'finance-list',saleId??null,actorId);
        if(result.status==='signed_out')return expired();
        if(result.status==='forbidden')return denied();
        if(!await binding(id,before))return expired();
        const missing=detail&&result.status==='missing';
        if(!missing&&result.status!=='ok')throw unavailable();
        const rows=(missing?[]:detail?[result.data]:result.data).map(row=>({
          sale_id:row.saleId,client_name:row.name,booked_date:row.bookedDate,
          completed_date:row.completedDate,invoice_no:row.amounts.invoiceNo,
          due_date:row.amounts.dueDate,invoice_cents:row.totalInvoice,paid_cents:row.paid
        }));
        if(accounts&&(!detail||saleId.startsWith('YEG-'))){
          const intake=await assignedIntake(rpc,before,saleId??null,async()=>{
            if(!await binding(id,before))return false;
            const current=await read(id,detail?'finance-detail':'finance-list',saleId??null,actorId);
            return isDeepStrictEqual(result,current);
          });
          rows.push(...intake);
        }
        // Reject overlapping Sale IDs, including collisions between independently authorised sources.
        projectAssignedInvoices(rows,saleId);
        if(before.until<=Date.now())return expired();
        return {status:'ok',rows};
      }catch{throw unavailable();}
    }
  };
  if(typeof archiveTrial!=='boolean')throw unavailable();
  if(projectDb!==null&&typeof projectDb?.transaction!=='function')throw unavailable();
  const projectPlanning=projectDb!==null;
  let adminReview;
  const nativeReader=deps=>{
    if(archiveTrial&&adminTransport)adminReview=createAdminReview(deps,adminTransport,key);
    return (archiveTrial?hostedHistory:createNativeActiveReader)({...deps,projectPlanning});
  };
  const native=createHostedAccessProvider({auth,rpc,key,nativeReader});
  const jobInstruction=jobInstructions===true&&archiveTrial&&adminTransport&&
    createJobInstruction({readNative:native.readNative,rpc,key,db:adminTransport.db});
  const nativeAccess=Object.freeze({version:'wm-native-active-v1',signIn:native.signIn,
    ...(jobInstruction&&{jobInstruction}),
    ...(stockCommand!==null&&{accountsStock:stockRoute(bindStock(stockCommand,native.readNative,rpc))}),
    ...(projectPlanning&&{projectVisits:createProjectVisits({rpc,key,readNative:native.readNative,db:projectDb}),
      projectRoster:createRoster({rpc,key,readNative:native.readNative,db:projectDb})}),
    ...(systemsReview===true&&archiveTrial&&adminTransport&&{systemsReview:
      createSystemsInterface({readNative:native.readNative,rpc,key,db:adminTransport.db,projectsSubmit})}),
    signOut:native.signOut,readNative:native.readNative,assignedInvoices,archiveReads:archiveTrial,...(adminReview&&{adminReview})});
  return Object.freeze({...financeProvider,nativeAccess});
}
