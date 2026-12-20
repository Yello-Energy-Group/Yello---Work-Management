// Server-only candidate. Never serialize the returned workflow input or pass
// through a browser-chosen event, source, provider or assignment.
import {isDeepStrictEqual as same} from 'node:util';
import {privateAdminStore} from './preview-admin-private-store.mjs';
import {assignedGrid} from './staff-grid.mjs';
import {assignedStc} from './staff-stc.mjs';
import {assignedAccounts} from './staff-accounts.mjs';
import {assignedAssessment} from './assigned-assessment.mjs';
import {projectSignedRow} from './preview-bridge-intake.mjs';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const valid=v=>Number.isSafeInteger(v)&&v>Date.now();
const ensure=ok=>{if(!ok)throw Error('Admin selection unavailable');};
const query='select wm_access.wm_admin_order($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as result';
function correctionState(result,eventId,revision,items){
 const {verified,sequence,history,openCount}=result;
 ensure(result.event===eventId&&result.revision===revision&&typeof verified==='boolean'&&
   Array.isArray(history)&&sequence===history.length);
 const open=new Set();
 const events=history.map(({sequence,item,operation,note,at},i)=>{
   ensure(sequence===i+1&&items.includes(item)&&typeof note==='string'&&note.trim()&&
     [...note].length<=1500&&typeof at==='string'&&Number.isFinite(Date.parse(at))&&
     operation===(open.has(item)?'resolve':'raise'));
   if(operation==='raise')open.add(item);else open.delete(item);
   return {sequence,item,operation,note,at};
 });
 ensure(verified?openCount===open.size:openCount===null&&sequence===0);
 return {verified,sequence,openCount,history:events};
}
export function bindAdminSelection({enabled=false,rpc,verify,unseal,exchange,db,admin,updateAdmin,prepareAction,gridProof,sealAssessment}){
 if(enabled!==true)return null;
 return async function run(native,route,body=null){
  try{
   const {id:root,version:{p_sv:sv,p_ov:ov}}=route;
   ensure(route.area==='admin'&&route.intake===true&&uuid(root)&&Number.isSafeInteger(sv)&&sv>0&&sv<=2147483647&&ov===1);
   ensure(typeof native==='string'&&/^[a-f0-9]{64}$/.test(native));
   const action=structuredClone(body);
   let pinned,until=Infinity;
   const observe=t=>{ensure(valid(t));until=Math.min(until,t);ensure(valid(until));};
   async function confirm(){
     const answer=await rpc('read',[native,'native-active-read',null]);
     const b=answer?.binding;
     ensure(answer?.status==='ok'&&b?.id===native&&b.role==='management'&&uuid(b.userId)&&uuid(b.providerId)&&
        typeof b.grantVersion==='string'&&/^[1-9][0-9]{0,18}$/.test(b.grantVersion));
     observe(b.expiresAt);observe(b.providerExpiresAt);if(b.authExpiresAt!==null)observe(b.authExpiresAt);
     const token=unseal(b.token,native),claims=verify(token);
     ensure(claims.sub===b.userId&&claims.session_id===b.providerId&&claims.exp*1000===b.providerExpiresAt);
     const identity=await exchange('/rest/v1/rpc/wm_identity',{method:'POST',
       headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'},true);
     ensure(identity?.ok&&identity.body?.actor===b.userId&&identity.body.role==='management'&&typeof identity.body.finance==='boolean');
     observe(identity.body.expiresAt);
     const source=await rpc('intake',[native,b.userId,b.providerId,root,sv,ov]);
     ensure(source?.nativeSessionId===native&&source.actorId===b.userId&&source.providerSessionId===b.providerId&&
       source.root===root&&Array.isArray(source.records)&&source.records.length===1);
     observe(source.until);
     const [row]=source.records;
     ensure(row.id===root&&row.sourceVersion===sv&&row.orderVersion===ov&&row.releaseCurrent===false&&
       row.jobStatus==='New Order'&&typeof row.saleId==='string'&&row.saleId.trim()&&
       !/^(HIST-TEST-|QA-MONDAY-)/i.test(row.saleId)&&typeof row.clientId==='string'&&row.clientId.trim()&&
       Array.isArray(row.signed?.outstanding)&&row.signed.kind===(row.signed.outstanding.length?'Management Approval Submission':'Approved Submission'));
     const current={binding:b,row,finance:identity.body.finance};
     if(pinned)ensure(same(pinned,current));else pinned=structuredClone(current);
     return {nativeSessionId:native,actor:b.userId,providerSessionId:b.providerId,role:'management',until};
   }
   const who=await confirm();
   return await db.transaction(async tx=>{
     const {rows}=await tx.query(query,[native,who.actor,who.providerSessionId,root,null,'resolve',sv,null,null,null,null,null,null,false]);
     const selection=rows[0]?.result,o=selection?.order;
     ensure(rows.length===1&&uuid(selection?.scopeId)&&uuid(o?.event_id)&&uuid(o.source_id)&&o.root_id===root&&
       o.source_version===sv&&o.order_version===ov&&o.sale_id===pinned.row.saleId&&o.client_id===pinned.row.clientId);
     const eventId=o.event_id;
     let signedSource;
     // One root lock spans resolution, scope verification and all Admin actions.
     const scopedTx={query:async(sql,args)=>{
       ensure(sql===query&&same(args.slice(0,5),[native,who.actor,who.providerSessionId,root,eventId]));
       const response=await tx.query(sql,args);
       const item=response.rows[0]?.result;
       ensure(response.rows.length===1&&item?.scopeId===selection.scopeId&&
         Object.entries(o).every(([k,v])=>item.order[k]===v)&&same(item.order.snapshot,pinned.row.signed));
       signedSource=item.order;
       return response;
     }};
     let initial=true;
     const verifySession=async(_,session,key)=>{
       ensure(session===native&&key.root===root&&key.eventId===eventId&&valid(until));
       if(initial){initial=false;return who;}
       return confirm();
     };
     const args=[native,who.actor,who.providerSessionId,root,eventId];
     const list=revision=>tx.corrections([...args,revision,null,'list',null,null,false]);
     // A complete raise/resolve cycle changes the page proof even when the order revision is unchanged.
     const prepare=async (input,a)=>{
       if(a.operation==='confirmOrderCheck'&&a.confirmed===true){
         input.corrections=correctionState(await list(input.revision),eventId,input.revision,
           admin.adminOrderChecks(input.record).map(c=>c.id));
         const c=input.corrections;
         ensure(a.correctionSequence===(c.verified?c.sequence:undefined)&&
           c.history.findLast(e=>e.item===a.item)?.operation!=='raise');
       }
       return prepareAction(input,a);
     };
     const store=privateAdminStore({contractDepositCents:pinned.row.contractDepositCents,db:{transaction:fn=>fn(scopedTx)},verifySession,prepareAction:prepare,admin,updateAdmin});
     const decision=action?.operation==='exception'?action:null;
     const issue=action?.operation==='correction'?action:null;
     const approval=['approve','staffApprove'].includes(action?.operation)?action:null;
     const price=['accountsConfirm','accountsWithdraw'].includes(action?.operation)?action:null;
     const grid=['gridFile','gridSimulation'].includes(action?.operation)?action:null;
     const staff=['staffGrid','staffGridFile'].includes(action?.operation)?action:null;
     const stc=['staffStc','staffStcFile'].includes(action?.operation)?action:null;
     const accounts=['staffAccountsConfirm','staffAccountsWithdraw'].includes(action?.operation)?action:null;
     const step=action?.operation==='amendmentStep'?action:null;
     const input=await store(native,{root,eventId},decision||issue||approval||price||grid||staff||stc||accounts||step?null:action);
     ensure(!action||step||Boolean(price||grid||staff||stc||accounts)===Boolean(input.record.adminWork?.approval));
     if(step)ensure(Object.keys(step).sort().join(',')==='assessment,operation,revision'&&
       step.revision===input.revision&&step.assessment&&typeof step.assessment==='object');
     const items=admin.adminOrderChecks(input.record).map(c=>c.id);
     let resultHistory;
     if(issue){
       ensure(Object.keys(issue).sort().join(',')==='action,confirmed,item,note,operation,revision,sequence'&&
         issue.confirmed===true&&issue.revision===input.revision&&input.record.adminWork?.review&&
         items.includes(issue.item)&&['raise','resolve'].includes(issue.action)&&
         Number.isSafeInteger(issue.sequence)&&issue.sequence>=0&&
         typeof issue.note==='string'&&issue.note.trim()&&[...issue.note].length<=1500);
       resultHistory=await tx.corrections([...args,input.revision,issue.sequence,issue.action,issue.item,issue.note.trim(),true]);
     }else resultHistory=await list(input.revision);
     input.corrections=correctionState(resultHistory,eventId,input.revision,items);
     if(issue){
       const c=input.corrections,last=c.history.at(-1);
       ensure(c.verified&&c.sequence===issue.sequence+1&&last?.operation===issue.action&&
         last.item===issue.item&&last.note===issue.note.trim());
     }
     if(decision){
       ensure(Object.keys(decision).sort().join(',')==='index,operation,revision,sequence,verify'&&
         decision.revision===input.revision&&Number.isSafeInteger(decision.index)&&decision.index>=0&&
         decision.index<input.snapshot.outstanding.length&&Number.isSafeInteger(decision.sequence)&&
         decision.sequence>=0&&typeof decision.verify==='boolean');
     }
     const result=await tx.exceptions([native,who.actor,who.providerSessionId,root,eventId,input.revision,
       decision?.index??null,decision?.sequence??null,decision?(decision.verify?'verify':'withdraw'):'list']);
     ensure(result.items.length===input.snapshot.outstanding.length&&result.items.every((d,i)=>
       d.item===input.snapshot.outstanding[i]&&Number.isSafeInteger(d.sequence)&&d.sequence>=0&&
       typeof d.verified==='boolean'&&typeof d.available==='boolean'&&
       (d.check===null||admin.adminOrderChecks(input.record).some(c=>c.id===d.check))));
     if(decision){
       const d=result.items[decision.index];
       ensure(d.sequence===decision.sequence+1&&d.verified===decision.verify);
     }
     input.exceptions=result.items.map(({item,sequence,verified,available,check})=>({item,sequence,verified,available,check}));
     const c=input.corrections,previous=input.record.adminWork?.approval;
     const ready=input.snapshot.kind==='Approved Submission'&&!input.exceptions.length&&
       c.verified&&c.openCount===0&&input.record.adminWork?.review&&items.length===6&&
       admin.adminOrderChecks(input.record).every(item=>admin.savedOrderCheck(input.record,item));
     input.finalApproval={available:false,approved:false,at:null};
     // Later Sales revisions require the staff RPC's proven chain of returns.
     // An unassigned correction must never fall through to a trial approval.
     const assigned=ready?await tx.staffFinal?.([...args,input.revision,null,false]):null;
     // An expired staff pilot must never be sent to the legacy QA approver.
     // Only replay an existing terminal event through the current Admin assignment.
     // This is evidence history, never a current approval or a department grant.
     if(ready&&previous&&assigned===undefined&&typeof tx.staffFinal==='function'&&
        /^YEG-900100[0-9]$/.test(o.sale_id)&&o.client_id==='CID-'+o.sale_id.slice(4)){
       ensure(action===null&&previous.actor===who.actor&&Number.isFinite(Date.parse(previous.at)));
       input.finalApproval.recordedAt=previous.at;
       await confirm();
       ensure(valid(until));
       return {input,until,actor:who.actor,provider:who.providerSessionId,assignment:selection.scopeId};
     }
     if(ready&&(sv===1||assigned!=null)){
       // The existing final function is restricted to isolated trials. Never
       // route a staff write there, or a pending QA confirmation to staff.
       const isStaff=assigned!=null;
       const decide=isStaff?tx.staffFinal:tx.final;
       const readFinal=revision=>decide([...args,revision,null,false]);
       let state=assigned??await readFinal(input.revision);
       ensure(state.sequence===c.sequence&&state.approved===Boolean(previous)&&
         (!previous||previous.at===new Date(state.at).toISOString()));
       if(approval){
         ensure(Object.keys(approval).sort().join(',')==='confirmed,operation,revision,sequence'&&
           approval.confirmed==='yes'&&approval.revision===input.revision&&approval.sequence===c.sequence&&
           approval.operation===(isStaff?'staffApprove':'approve')&&state.available&&!state.approved&&valid(until));
         const saved=await decide([...args,input.revision,c.sequence,true]);
         // Replay the committed shape inside the same transaction. Any discrepancy rolls it back.
         const reopened=await store(native,{root,eventId});
         ensure(reopened.revision===input.revision+1&&reopened.record.adminWork?.approval?.actor===who.actor&&
           same(c,correctionState(await list(reopened.revision),eventId,reopened.revision,items)));
         state=await readFinal(reopened.revision);
         ensure(same(saved,state)&&state.approved&&!state.available&&
           reopened.record.adminWork.approval.at===new Date(state.at).toISOString());
         Object.assign(input,reopened);
       }
       input.finalApproval={available:state.available,approved:state.approved,at:state.at,...(isStaff?{staff:true}:{})};
     }else ensure(!approval&&!previous);
     const finish=async()=>{
       ensure(valid(until));
       // Only the server-resolved original staff order can request progress.
       // A separate amendment assignment is required even for a final approver.
       if(tx.amendmentProgress&&input.corrections.verified&&input.snapshot.kind==='Approved Submission'&&
          !input.exceptions.length&&!input.accounts&&!input.grid&&
          (input.finalApproval.staff||!input.finalApproval.available&&!input.finalApproval.approved)&&
          ![o.sale_id,o.client_id].some(id=>/^(QA-|HIST-TEST-|(YEG|PL)-9000[0-9]{3}$)/i.test(id.trim()))){
         const a=await tx.amendmentProgress([...args,input.revision]);
         if(a!==null){
           ensure(a.scope===selection.scopeId&&a.event===eventId&&a.adminRevision===input.revision);
           observe(a.until);
           const {revision,answered,finalized,proposed,stage}=a;
           ensure(Number.isSafeInteger(revision)&&revision>=0&&Number.isInteger(answered)&&answered>=0&&answered<=45&&
             typeof finalized==='boolean'&&(!finalized||answered===45)&&Number.isInteger(proposed)&&proposed>=0&&proposed<=2&&
             ['assessment','proposed','uploaded','prepared'].includes(stage)&&
             (stage==='assessment'?proposed===0:finalized&&proposed>0)&&
             revision>=answered+Number(finalized)+proposed+Number(answered>0));
           input.amendment={revision,answered,finalized,proposed,stage};
           if(stage==='assessment'&&!finalized&&tx.amendmentStep&&sealAssessment){
             const result=await assignedAssessment({tx,args,scope:selection.scopeId,staffGrid:input.staffGrid,staffStc:input.staffStc,
               original:projectSignedRow(signedSource,pinned.row.contractDepositCents),
               revision:input.revision,corrections:c,progress:a,seal:sealAssessment,action:step?.assessment});
             if(result){
               input.assessment={binding:result.binding,revision:result.revision,items:result.items};
               input.amendment.revision=result.revision;
               input.amendment.answered=result.answered;
             }
           }
         }
       }
       if(step){ensure(input.assessment);await confirm();}
       ensure(valid(until));
       return {input,until,actor:who.actor,provider:who.providerSessionId,assignment:selection.scopeId};
     };
     if(input.finalApproval.staff){
       ensure(!price&&!grid);
       if(input.finalApproval.approved)await assignedGrid(tx,args,input,staff);
       else ensure(!staff);
       if(input.staffGrid?.stage===6)await assignedStc(tx,args,input,stc,selection.scopeId,sealAssessment);
       else ensure(!stc);
       if(input.finalApproval.approved)await assignedAccounts(tx,args,input,accounts);
       else ensure(!accounts);
       if(approval||staff||stc||accounts)await confirm();
       return finish();
     }
     ensure(!staff&&!stc&&!accounts);
     if(price)ensure(input.finalApproval.approved&&price.revision===input.revision&&price.confirmed==='yes'&&
       Object.keys(price).sort().join(',')==='confirmed,id,operation,prior,revision,source'&&
       uuid(price.id)&&(price.prior===null||uuid(price.prior))&&
       typeof price.source==='string'&&/^[a-f0-9]{64}$/.test(price.source));
     if(input.finalApproval.approved&&typeof tx.qaAccounts==='function'){
       const read=()=>tx.qaAccounts([...args,input.revision,'read',null,null,null]);
       if(price){
         ensure(valid(until));
         const saved=await tx.qaAccounts([...args,input.revision,
           price.operation==='accountsConfirm'?'confirm':'withdraw',price.source,price.prior,price.id]);
         ensure(saved?.prior===price.id&&saved.source===price.source&&saved.confirmed===(price.operation==='accountsConfirm'));
         input.accounts=await read();
         ensure(same(saved,input.accounts));
       }else input.accounts=await read();
     }else ensure(!price);
     if(input.finalApproval.approved&&typeof tx.qaGrid==='function'){
       const read=()=>tx.qaGrid([...args,input.revision,'read',null,null]);
       input.grid=await read();
       if(grid){
         ensure(input.grid&&grid.revision===input.revision&&typeof grid.source==='string'&&
           /^[a-f0-9]{64}$/.test(grid.source)&&valid(until));
         const shape=Object.keys(grid).sort().join(',');
         if(grid.operation==='gridFile'){
           ensure(shape==='kind,operation,revision,source'&&grid.source===input.grid.source&&
             ['application','approval'].includes(grid.kind));
           const f=await tx.qaGrid([...args,input.revision,'file-'+grid.kind,grid.source,null]);
           ensure(input.grid.files.some(d=>d.kind===f.kind&&d.digest===f.digest&&d.filename===f.filename));
           input.gridFile=f;
         }else{
           const doc=['application','approval'].includes(grid.step);
           ensure(grid.confirmed==='yes'&&uuid(grid.id)&&
             shape==='confirmed,id,operation,'+(doc?'proof,':'')+'revision,source,step'&&
             (doc?typeof grid.proof==='string'&&grid.proof===gridProof(input,grid.step,grid.source):
               ['email','sms'].includes(grid.step)));
           const saved=await tx.qaGrid([...args,input.revision,grid.step,grid.source,grid.id]);
           input.grid=await read();
           ensure(saved?.history.at(-1)?.id===grid.id&&same(input.grid,saved));
         }
       }
     }else ensure(!grid);
     if(decision||issue||approval||price||grid)await confirm();
     return finish();
   });
  }catch{throw Error('Admin selection unavailable');}
 };
}
