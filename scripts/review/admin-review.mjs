// Server only. Final Admin decisions require an independent designation. No notifications or releases.
import {createHmac} from 'node:crypto';
import {AccessError} from '../hosted-access-provider.mjs';
import {renderDocument} from '../hosted-document.mjs';
import * as admin from '../../public/admin-order-checklist.js';
import {updateAdmin} from './admin-review-action.mjs';
import {bindAdminSelection} from './admin-selection.mjs';
import {adminDocumentPage} from './preview-admin-document.mjs';

function requireReview(ok){if(!ok)throw new AccessError(403,'Admin review unavailable.');}
const routePattern=/^\/api\/admin-review\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/([1-9]\d{0,9})\/1(?:\/file\/([0-4])\/([1-9]\d{0,2}))?$/;
async function readAction(req){
  requireReview(req.headers['content-type']?.split(';')[0]==='application/json'&&!req.headers['content-encoding']);
  const chunks=[];
  let length=0;
  for await(const c of req){
    length+=c.length;
    requireReview(length<=10240);
    chunks.push(c);
  }
  const action=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  requireReview(action&&typeof action==='object'&&!Array.isArray(action)&&Number.isSafeInteger(action.revision)&&
    ['review','confirmOrderCheck','exception','correction','approve','accountsConfirm','accountsWithdraw'].includes(action.operation));
  return action;
}
function project({record:r,exceptions,corrections,finalApproval,accounts}){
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
    canApprove:finalApproval.available,finalApproval,checks,files,exceptions,corrections,...(accounts?{accounts}:{})};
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
        requireReview(input.documents[file].id===document.id);
        return {...base,item,confirmed,documentId:document.id,page:document.type==='application/pdf'?page:null};
      }
      const run=bindAdminSelection({...deps,admin,updateAdmin,db:transport.db,prepareAction,enabled:true});
      const {input,actor,provider,assignment,until}=await run(native,
        {area:'admin',intake:true,id:root,version:{p_sv:sv,p_ov:1}},action);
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
      return {output:{page,pages:rendered.pages,image:rendered.image,proof:proof(input,file,page)},
        until:Math.min(until,rendered.until),finance:false};
    }catch{throw new AccessError(403,'Admin review unavailable.');}
  };
}
