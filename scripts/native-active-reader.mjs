import {proposalPage} from './hosted-document.mjs';
import {AccessError,unavailable} from './hosted-access-provider.mjs';
import {allowsNativeRole,projectNativeRead,validateNativeRows} from './native-read-routes.mjs';
import {RequestError} from './request-error.mjs';
import {recordedPaymentFacts} from './native-payment-projection.mjs';
import {archiveBoard,archiveDesignation,callArchiveAdapter,projectArchiveRead} from './native-archive-reader.mjs';

export const bindingSurface='native-active-read';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const date=value=>Number.isSafeInteger(value)&&value>0;
const denied=()=>new AccessError(403,'Work Management access denied.');
const signedOut=()=>new AccessError(401,'Sign-in required.');

function scope(result){
  if(!result||typeof result.actor!=='string'||!uuid.test(result.actor)||
    !['management','rep','administration','projects','finance'].includes(result.role)||
    typeof result.finance!=='boolean'||!date(result.expiresAt))throw unavailable();
  return result;
}

function invoiceRecords(body,saleId){
  if(!Array.isArray(body?.records)||body.count!==body.records.length||
    (saleId!==null&&body.records.length>1))throw unavailable();
  const seen=new Set();
  const text=value=>value==null||typeof value==='string';
  const records=body.records.map(row=>{
    if(!row||seen.has(row.sale_id)||(saleId!==null&&row.sale_id!==saleId)||
      ![row.client_name,row.booked_date,row.completed_date,row.due_date,row.invoice_no].every(text))throw unavailable();
    const projected=recordedPaymentFacts(row);
    seen.add(projected.saleId);
    return projected;
  });
  return {count:records.length,records};
}

async function reconciledHistory(rpc,args){
  const [nativeSessionId,actorId,providerSessionId,root]=args;
  const row=await rpc('reconciled',args);
  if(row===null)throw denied();
  if(!row||row.nativeSessionId!==nativeSessionId||row.actorId!==actorId||
    row.providerSessionId!==providerSessionId||row.root!==root||
    !Number.isSafeInteger(row.until)||row.until<=Date.now()||row.until>Date.now()+86400000)throw unavailable();
  const {booking,electrician,battery,panel,installation,invoice,sent,paidCents,done}=row;
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v).toJSON()?.slice(0,10)===v;
  if(![booking,battery,installation,done].every(date)||(panel!==null&&!date(panel))||
     typeof electrician!=='string'||!electrician.trim()||electrician.length>120||
     typeof invoice!=='string'||!invoice.trim()||invoice.length>80||!Number.isSafeInteger(paidCents)||
     typeof sent!=='string'||!date(sent.slice(0,10))||!/^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$/.test(sent))throw unavailable();
  const output={booking,electrician,battery,panel,installation,invoice,sent,paidCents,done};
  if(Object.hasOwn(row,'evidence')){
    const e=row.evidence;
    const times=['bookingEmailAt','bookingNoteAt','completionEmailAt','invoiceNoteAt','revisionNoteAt','followupNoteAt','attachmentNoteAt'];
    const clock=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    const instant=t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(t)&&
      new Date(t).toJSON()===t.slice(0,-1)+'.000Z';
    if(!e||e.visitDay!==booking||!clock(e.arrivalFrom)||!clock(e.arrivalTo)||e.arrivalFrom>=e.arrivalTo||
       times.some(k=>!instant(e[k]))||e.revisionNoteAt<=e.invoiceNoteAt)throw unavailable();
    output.evidence=Object.fromEntries([...times,'visitDay','arrivalFrom','arrivalTo'].map(k=>[k,e[k]]));
  }
  return {until:row.until,output};
}

export function createNativeActiveReader({rpc,unseal,verify,exchange,archiveReader,projectPlanning=false}){
  return async function readNative(id,route,discoverArchives=false){
    if(!id)throw signedOut();
    let until=Infinity;
    function observeTime(value){
      if(!date(value))throw unavailable();
      until=Math.min(until,value);
      if(until<=Date.now())throw signedOut();
    }
    async function activeBinding(previous){
      const result=await rpc('read',[id,bindingSurface,null]);
      if(result?.status==='signed_out')throw signedOut();
      if(result?.status==='forbidden')throw denied();
      if(result?.status!=='ok'||result.binding.id!==id)throw unavailable();
      const current=result.binding;
      observeTime(current.expiresAt);
      observeTime(current.providerExpiresAt);
      if(current.authExpiresAt!==null)observeTime(current.authExpiresAt);
      if(previous && Object.keys(previous).some(key=>key!=='authExpiresAt'&&previous[key]!==current[key]))
        throw signedOut();
      return current;
    }
    try{
      const binding=await activeBinding();
      const invoice=route?.area==='payments';
      const archive=route?.area==='archive';
      const invoiceRoleAllowed=allowsNativeRole({area:'payments'},binding.role);
      const roleAllowed=role=>role==='projects'?
        projectPlanning===true&&(!route||(route.area==='job-management'&&route.view==='jobpack'&&
          (route.id===null||route.version?.p_ov===1))):archive?role==='management':route?allowsNativeRole(route,role):['management','rep'].includes(role);
      if(!roleAllowed(binding.role))throw denied();
      let token,claims;
      try{token=unseal(binding.token,id);claims=verify(token);}
      catch{throw signedOut();}
      if(claims.sub!==binding.userId||claims.session_id!==binding.providerId||
        claims.exp*1000!==binding.providerExpiresAt)throw signedOut();
      observeTime(claims.exp*1000);

      const paths={identity:'/rest/v1/rpc/wm_identity',records:invoice?'/rest/v1/rpc/wm_payment_register':'/rest/v1/rpc/wm_records'};
      const args=invoice?{p_sale:route.id}:route?{p_area:route.area,p_root:route.id,...route.version}:{};
      const request=kind=>exchange(paths[kind],{method:'POST',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(kind==='identity'?{}:args)},true);
      let finance;
      function confirmScope(value){
        const current=scope(value);
        if(current.actor!==binding.userId)throw unavailable();
        if(current.role!==binding.role||!roleAllowed(current.role))throw denied();
        if(finance!==undefined&&current.finance!==finance)throw denied();
        finance=current.finance;
        observeTime(current.expiresAt);
      }
      async function classifyDenial(knownNull){
        await activeBinding(binding);
        if(knownNull)throw denied();
        const diagnostic=await request('identity');
        if(!diagnostic.ok)throw unavailable();
        if(diagnostic.body===null)throw denied();
        confirmScope(diagnostic.body);
        throw unavailable();
      }
      async function read(kind){
        const result=await request(kind);
        if([401,403].includes(result.status))return classifyDenial(false);
        if(!result.ok)throw unavailable();
        if(kind==='identity'){
          if(result.body===null)return classifyDenial(true);
          confirmScope(result.body);
          return;
        }
        const body=result.body;
        if(invoice){
          if(body===null)return classifyDenial(false);
          return invoiceRecords(body,route.id);
        }
        if(!body?.scope||Object.keys(body.scope).length!==4)throw unavailable();
        confirmScope(body.scope);
        if(binding.role==='projects'&&(!Array.isArray(body.records)||body.records.some(row=>
          row.orderVersion!==1||row.releaseCurrent!==true||!Number.isSafeInteger(row.sourceVersion)||row.sourceVersion<1)))throw denied();
        return validateNativeRows(route,{count:body.count,records:body.records});
      }
      await read('identity');
      if(route?.area==='admin'){
        if(binding.role!=='management'||route.intake!==true)throw denied();
        const {p_sv:sv,p_ov:ov}=route.version;
        if(route.id===null?sv!==null||ov!==null:!uuid.test(route.id)||!Number.isInteger(sv)||sv<1||ov!==1)throw denied();
        const intake=async()=>{
          const answer=await rpc('intake',[id,binding.userId,binding.providerId,route.id,sv,ov]);
          if(answer===null)throw denied();
          if(answer?.nativeSessionId!==id||answer.actorId!==binding.userId||answer.providerSessionId!==binding.providerId||
            answer.root!==route.id||!Array.isArray(answer.records))throw unavailable();
          observeTime(answer.until);
          const rows=validateNativeRows(route,{records:answer.records,count:answer.records.length});
          for(const row of rows.records){
            if(row.releaseCurrent!==false||row.jobStatus!=='New Order'||row.orderVersion!==1||
              row.saleId?.startsWith('HIST-TEST-')||!Array.isArray(row.signed?.outstanding)||
              row.signed.kind!==(row.signed.outstanding.length?'Management Approval Submission':'Approved Submission'))throw unavailable();
          }
          return projectNativeRead(route,binding.role,rows,false);
        };
        const before=await intake();
        await activeBinding(binding);
        const current=await intake();
        if(JSON.stringify(current)!==JSON.stringify(before))throw unavailable();
        if(!route.id)current.records=current.records.map(r=>({...r,signed:{
          clientName:r.signed.clientName,kind:r.signed.kind,location:r.signed.location,saleDate:r.signed.saleDate,
          signingRep:r.signed.signingRep,outstandingCount:r.signed.outstanding.length}}));
        return {output:current,until,finance:invoiceRoleAllowed&&finance};
      }
      const archiveScope=target=>Object.freeze({token,nativeSessionId:id,actorId:binding.userId,
        providerSessionId:binding.providerId,boardId:archiveBoard(target)});
      const designated=async selection=>archiveDesignation(
        await callArchiveAdapter(()=>archiveReader.authorize(selection)),selection);
      if(!route){
        const archives={};
        if(discoverArchives===true&&binding.role==='management'&&archiveReader){
          const names=['completedSales','gridHistory'];
          const decisions=await Promise.all(names.map(async archive=>{
            try{return await designated(archiveScope({area:'archive',archive,id:null}));}
            catch(error){
              if(error instanceof AccessError&&error.status===401)throw error;
              return false;
            }
          }));
          for(const [index,name] of names.entries())if(decisions[index]===true)archives[name]=true;
        }
        await read('identity');
        await activeBinding(binding);
        return {output:{actor:binding.actor,role:binding.role},until,finance:invoiceRoleAllowed&&finance,
          ...(Object.keys(archives).length?{archives}:{})};
      }
      if(archive){
        if(!archiveReader)throw unavailable();
        const selection=archiveScope(route);
        if(!await designated(selection))throw denied();
        const exact=Object.freeze({...selection,itemId:route.id});
        const result=await callArchiveAdapter(()=>archiveReader.read(exact));
        await read('identity');
        await activeBinding(binding);
        // The adapter's last decision binds the current session, native role and board together.
        if(!await designated(selection))throw denied();
        const output=projectArchiveRead(result,route,selection);
        return {output,until,finance:invoiceRoleAllowed&&finance};
      }
      if(invoice&&!finance)throw denied();
      const first=await read('records');
      await read('identity');
      const records=await read('records');
      await read('identity');
      await activeBinding(binding);
      const result=route.id===null && first.count===0 ? first : records;
      if(invoice){
        if(route.id&&!result.count)throw new AccessError(404,'Assigned invoice not found.');
        const output=route.id?{record:result.records[0]}:{records:result.records,readOnly:true};
        return {output,until,finance};
      }
      const output=await projectNativeRead(route,binding.role,result,finance);
      if(route.reconciled===true){
        if(binding.role!=='management'||route.area!=='clients'||route.view!=='payment-facts'||
           !route.id||route.id!==output.record?.id||route.version.p_sv!==1||route.version.p_ov!==1||
           output.record.sourceVersion!==1||output.record.orderVersion!==1)throw denied();
        const args=[id,binding.userId,binding.providerId,route.id];
        const before=await reconciledHistory(rpc,args);
        await activeBinding(binding);
        const after=await reconciledHistory(rpc,args);
        if(JSON.stringify(before)!==JSON.stringify(after))throw unavailable();
        observeTime(after.until);
        return {output:after.output,until,finance:invoiceRoleAllowed&&finance};
      }
      if(route.proposalPage){
        if(binding.role!=='management'||route.area!=='clients'||output.record?.id!==route.id||
          output.record.sourceVersion!==1||output.record.orderVersion!==1)throw denied();
        const result=await proposalPage({rpc,exchange},[id,binding.userId,binding.providerId,route.id],token,route.proposalPage);
        await activeBinding(binding);
        observeTime(result.until);
        return {output:result.output,until,finance:invoiceRoleAllowed&&finance};
      }
      return {output,until,finance:invoiceRoleAllowed&&finance};
    }catch(error){
      if(error instanceof AccessError)throw error;
      if(error instanceof RequestError && error.status===404)
        throw new AccessError(404,'Record or signed version unavailable.');
      throw unavailable();
    }
  };
}
