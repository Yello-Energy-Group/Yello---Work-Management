// Protected subset of admin-actions.mjs from Work 596f387b45. No approvals or notifications.
import {randomUUID} from 'node:crypto';
import {adminOrderChecks,orderCheckEvidence} from '../../public/admin-order-checklist.js';
export function sold(r){return Boolean(r.contracts?.length && (r.saleSubmissions?.length || r.submissionHistory?.some(h=>h.path==='Approved Submission')));}
export function work(r){return r.adminWork?.version===r.contracts?.at(-1)?.version?r.adminWork:{};}
function event(record,context,source,action,now=new Date().toISOString()){
  record.events.push({id:randomUUID(),at:now,person:context.actor,source,action});record.revision++;record.fields['Last Activity']=now;
}
export function updateAdmin(current,body,context,at=new Date().toISOString()){
  if(context.role!=='management'||current.revision!==body.revision||!sold(current)||
     body.board!=='order'||body.section!=='Order review')throw Error('Admin review unavailable.');
  const {board,operation,section}=body;
  const record=structuredClone(current),version=current.contracts.at(-1).version;
  const previous=work(record);
  if(previous!==record.adminWork && record.adminWork)(record.adminHistory??=[]).push(record.adminWork);
  const w=record.adminWork=Object.assign(previous,{version});
  const actor=context.actor;
  let message;
  if(board==='order'&&operation==='review'&&!w.review&&!w.approval){
    w.review={at,actor};message='Project review started';
  }else if(board==='order'&&section==='Order review'&&operation==='confirmOrderCheck'&&w.review&&!w.approval){
    const item=adminOrderChecks(record).find(check=>check.id===body.item);
    if(!item||typeof body.confirmed!=='boolean')throw Error('Choose a valid order check.');
    const checks=w.orderChecks??={};
    if(body.confirmed){
      const stamp=orderCheckEvidence(record,item,body.documentId);
      if(!stamp)throw Error('Open the correct evidence for this order check.');
      const document=record.documents.find(file=>file.id===body.documentId);
      const page=document.type==='application/pdf'&&Number.isInteger(body.page)&&body.page>0?body.page:null;
      checks[item.id]={stamp,documentId:document.id,page,actor,at};
    }else{
      if(!Object.hasOwn(checks,item.id))throw Error('This item has no saved confirmation.');
      delete checks[item.id];
    }
    message=item.label+(body.confirmed?' confirmed':' confirmation removed');
  }else throw Error('Admin review unavailable.');
  event(record,context,'Order Management',message,at);
  return record;
}
