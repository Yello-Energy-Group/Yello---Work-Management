// Server only. Final Admin decisions require an independent designation. No notifications or releases.
import {createHmac} from 'node:crypto';
import {AccessError} from '../hosted-access-provider.mjs';
import {renderDocument} from '../hosted-document.mjs';
import * as admin from '../../public/admin-order-checklist.js';
import {updateAdmin} from './admin-review-action.mjs';
import {bindAdminSelection} from './admin-selection.mjs';
import {assessmentPageProof,approvalPageProof,stcComparisonProof} from './assigned-assessment.mjs';
import {adminDocumentPage} from './preview-admin-document.mjs';
import {inspectUpload} from './staff-grid.mjs';
import {inspectStc,stcPageProof} from './staff-stc.mjs';

function requireReview(ok){if(!ok)throw new AccessError(403,'Admin review unavailable.');}
const routePattern=/^\/api\/admin-review\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/([1-9]\d{0,9})\/1(?:\/file\/([0-7])\/([1-9]\d{0,2}))?$/;
async function readAction(req){
  requireReview(req.headers['content-type']?.split(';')[0]==='application/json'&&!req.headers['content-encoding']);
  const chunks=[];
  let length=0;
  for await(const c of req){
    length+=c.length;
    requireReview(length<=4194304+10240);
    chunks.push(c);
  }
  const action=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  requireReview(action&&typeof action==='object'&&!Array.isArray(action)&&Number.isSafeInteger(action.revision)&&
    (length<=10240||action.operation==='staffGrid'&&['application','approval'].includes(action.step)||
      action.operation==='staffStc'&&['createSTC','electrician'].includes(action.step)&&action.payload?.file)&&
    ['review','confirmOrderCheck','exception','correction','approve','staffApprove','staffGrid','staffGridFile','amendmentStep',
      'accountsConfirm','accountsWithdraw','gridFile','gridSimulation','staffStc','staffStcFile',
      'staffAccountsConfirm','staffAccountsWithdraw'].includes(action.operation));
  return action;
}
function project({record:r,exceptions,corrections,finalApproval,accounts,grid,staffGrid,staffStc,staffAccounts,amendment,assessment}){
  const w=r.adminWork;
  const files=r.documents.map(({label,name,type},index)=>({index,label,name,type}));
  const checks=admin.adminOrderChecks(r).map(item=>{
    const saved=admin.savedOrderCheck(r,item);
    // Correct the old rep-upload display label without changing a stored evidence stamp.
    const values=item.id==='price'&&!Object.hasOwn(r.contracts.at(-1).price,'OFP Price')
      ?item.values.map(([k,v])=>[k==='OFP Balance'?'OFP Price':k,v]):item.values;
    return {id:item.id,label:item.label,values,sections:item.sections??[],confirmed:Boolean(saved),
      file:saved?r.documents.findIndex(d=>d.id===saved.documentId):null,page:saved?.page??null,at:saved?.at??null};
  });
  return {revision:r.revision,startedAt:w?.review?.at??null,approved:finalApproval.approved,
    canApprove:finalApproval.available,finalApproval,checks,files,exceptions,corrections,
    ...(accounts?{accounts}:{}),...(grid?{grid}:{}),...(staffGrid?{staffGrid}:{}),...(staffStc?{staffStc}:{}),
    ...(staffAccounts?{staffAccounts}:{}),...(amendment?{amendment}:{}),...(assessment?{assessment}:{})};
}
export function createAdminReview(deps,transport,key){
  return async function review(req,native){
    try{
      const route=routePattern.exec(req.url);
      requireReview(route&&Number(route[2])<=2147483647&&req.headers['sec-fetch-site']==='same-origin'&&
        req.headers['x-wm-admin-review']==='1'&&(req.method==='GET'||(req.method==='POST'&&route[3]===undefined)));
      const root=route[1],sv=Number(route[2]);
      const action=req.method==='POST'?await readAction(req):null;
      const proof=(input,file,page)=>createHmac('sha256',key).update(JSON.stringify([
        'wm-admin-page-v1',native,root,input.eventId,input.sourceId,sv,input.revision,
        input.documents[file].id,input.documents[file].sha256,page,input.corrections?.verified?input.corrections.sequence:null
      ])).digest('base64url');
      function prepareAction(input,a){
        const {operation,revision,item,confirmed,file,page}=a;
        const base={board:'order',section:'Order review',operation,revision};
        const only=(...keys)=>requireReview(Object.keys(a).every(k=>['operation','revision',...keys].includes(k)));
        if(operation==='review'){only();return base;}
        requireReview(operation==='confirmOrderCheck'&&typeof confirmed==='boolean'&&typeof item==='string');
        if(!confirmed){only('item','confirmed');return {...base,item,confirmed};}
        only('item','confirmed','file','page','proof','correctionSequence');
        requireReview(Number.isInteger(file)&&file>=0&&file<input.documents.length&&
          Number.isSafeInteger(page)&&page>=1&&page<=500&&a.proof===proof(input,file,page));
        const document=input.record.documents[file];
        requireReview(input.documents[file].id===document.id&&
          !['Electricity Bill','Identification','Battery Location'].includes(document.label));
        return {...base,item,confirmed,documentId:document.id,page:document.type==='application/pdf'?page:null};
      }
      const gridProof=(input,kind,source)=>createHmac('sha256',key).update(JSON.stringify([
        'wm-qa-grid-page-v1',native,root,input.eventId,input.sourceId,sv,input.revision,kind,source,
        input.grid.files.find(f=>f.kind===kind).digest
      ])).digest('base64url');
      const sealAssessment=fields=>createHmac('sha256',key).update(JSON.stringify(['wm-assessment-v1',...fields])).digest('base64url');
      const run=bindAdminSelection({...deps,admin,updateAdmin,db:transport.db,prepareAction,gridProof,sealAssessment,enabled:true});
      const selection={area:'admin',intake:true,id:root,version:{p_sv:sv,p_ov:1}};
      if(action?.operation==='staffGrid')await inspectUpload(action,()=>run(native,selection));
      if(action?.operation==='staffStc')await inspectStc(action,()=>run(native,selection));
      const {input,actor,provider,assignment,until}=await run(native,selection,action);
      if(['gridFile','staffGridFile','staffStcFile'].includes(action?.operation)){
        const stc=action.operation==='staffStcFile',staff=stc||action.operation==='staffGridFile';
        const document=stc?input.staffStcFile:staff?input.staffGridFile:input.gridFile;
        const {source,content,digest}=document,kind=stc?document.id:document.kind;
        const comparisonItems=v=>staff&&v.assessment?.revision>0&&
          (stc?v.staffStc?.lockedAt&&v.staffStc.proof?.id===kind:kind==='approval')
          ?v.assessment.items.filter(i=>i.state===null&&(stc||i.itemId==='grid-approval')):[];
        const items=comparisonItems(input),assessmentProofs=[];
        let assessmentProof=null,lockProof=null;
        // Reuse the normal one-page renderer and its concurrency, byte and digest checks.
        const expected={native,actor,provider,root,event:input.eventId,submission:input.sourceId,assignment,
          sourceVersion:sv,orderVersion:1,document:kind,digest};
        const read=async args=>{
          if(!args.at(-1)){
            const fresh=await run(native,selection);
            const current=stc?fresh.input.staffStc:staff?fresh.input.staffGrid:fresh.input.grid;
            requireReview(fresh.actor===actor&&fresh.provider===provider&&fresh.assignment===assignment&&
              current?.source===source&&fresh.input.eventId===input.eventId&&fresh.until>Date.now()&&
              (stc?[current.proof,current.correction].some(d=>d?.id===kind&&d.digest===digest):
                current.files.some(d=>d.kind===kind&&d.digest===digest)));
            const freshItems=comparisonItems(fresh.input);
            for(const item of items){
              const {itemId,binding}=item;
              if(!freshItems.some(i=>i.itemId===itemId&&i.binding===binding))continue;
              if(stc){
                const proof=stcComparisonProof(current,item,action.page,sealAssessment);
                if(proof)assessmentProofs.push({itemId,proof});
              }else assessmentProof=approvalPageProof(current,item,action.page,sealAssessment);
            }
            if(stc&&current.proof?.id===kind&&!current.lockedAt&&fresh.input.revision===input.revision&&
              fresh.input.corrections.sequence===input.corrections.sequence)
              lockProof=stcPageProof([native,actor,provider,root,input.eventId],assignment,fresh.input,source,action.page,sealAssessment);
          }
          return {...expected,content:args.at(-1)?content:null,until};
        };
        const rendered=await adminDocumentPage({read,renderDocument},expected,staff?action.page:1);
        if(staff){
          const {page,pages,image}=rendered;
          return {output:{page,pages,image,...(assessmentProof?{assessmentProof}:{}),
            ...(assessmentProofs.length?{assessmentProofs}:{}),...(lockProof?{lockProof}:{})},until,finance:false};
        }
        requireReview(rendered.pages===1);
        return {output:{page:1,pages:1,image:rendered.image,proof:gridProof(input,kind,source)},until,finance:false};
      }
      if(route[3]===undefined){
        // The scoped document reader returns the earliest assignment and session
        // cutoff. Ask for metadata only, including after a save, before display.
        const signed=input.documents[0];
        requireReview(signed?.id===input.sourceId);
        const meta=await transport.read([native,actor,provider,root,input.eventId,input.sourceId,sv,1,signed.id,false]);
        requireReview(meta?.assignment===assignment&&meta.digest===signed.sha256&&meta.content===null&&
          Number.isSafeInteger(meta.until)&&meta.until>Date.now());
        return {output:project(input),until:Math.min(until,meta.until),finance:false};
      }
      const file=Number(route[3]),page=Number(route[4]),d=input.documents[file];
      requireReview(d&&input.record.documents[file]?.id===d.id);
      const rendered=await adminDocumentPage({read:transport.read,renderDocument},
        {native,actor,provider,root,event:input.eventId,submission:input.sourceId,assignment,
         sourceVersion:sv,orderVersion:1,document:d.id,digest:d.sha256},page);
      const assessmentProofs=[];
      if(input.assessment?.revision>0)for(const item of input.assessment.items){
        if(item.state!==null)continue;
        const token=assessmentPageProof(input,item,file,page,sealAssessment);
        if(token)assessmentProofs.push({itemId:item.itemId,proof:token});
      }
      return {output:{page,pages:rendered.pages,image:rendered.image,proof:proof(input,file,page),
          ...(assessmentProofs.length?{assessmentProofs}: {})},
        until:Math.min(until,rendered.until),finance:false};
    }catch{throw new AccessError(403,'Admin review unavailable.');}
  };
}
