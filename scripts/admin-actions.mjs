import {boards,eligible,work} from '../public/admin-model.js';
import {event} from './client-model.mjs';
import {adminOrderChecks,orderCheckEvidence,savedOrderCheck} from '../public/admin-order-checklist.js';

export function updateAdmin(current,body,context,at=new Date().toISOString()){
  if(context.role!=='management')throw Error('Admin access is required.');
  if(body.operation==='accountsSTC'&&!['accountant','senior-management'].includes(context.paymentAuthority))throw Error('Accounts permission is required.');
  if(current.revision!==body.revision)throw Error('This job changed. Reopen it before saving.');
  const {board,operation,section}=body;
  if(!Object.hasOwn(boards,board)||!eligible(current,board)||!boards[board].sections.includes(section))throw Error('This work is unavailable for the current order.');
  const record=structuredClone(current),version=current.contracts.at(-1).version;
  const previous=work(record);
  if(previous!==record.adminWork && record.adminWork)(record.adminHistory??=[]).push(record.adminWork);
  const w=record.adminWork=Object.assign(previous,{version});
  const actor=context.actor;
  let message;
  if(operation==='note'){
    const note=String(body.note||'').trim();
    if(!note||note.length>3000)throw Error('Enter a note of up to 3,000 characters.');
    (w.notes??=[]).push({board,section,note,at,actor});message='Section note saved';
  }else if(board==='order'&&operation==='review'&&!w.review&&!w.approval){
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
  }else if(board==='order'&&operation==='approve'&&w.review&&!w.approval){
    if(body.confirmed!=='yes'||record.reviewCorrections?.some(c=>c.status!=='Resolved'))throw Error('Review the signed project and resolve outstanding corrections before approving.');
    if(!adminOrderChecks(record).every(item=>savedOrderCheck(record,item)))throw Error('Confirm each current order check before approving.');
    w.approval={at,actor};message='Project approved for downstream boards';
  }else if(board==='order'&&operation==='welcome'&&w.approval&&!w.welcome){
    if(body.confirmed!=='yes')throw Error('Confirm the welcome email and SMS were sent.');
    w.welcome={at,actor};(w.finished??={}).order=at;message='Admin recorded welcome email and SMS as sent';
  }else if(boards[board].update){message=boards[board].update(record,w,body,actor,at);}
  else throw Error('This action is unavailable.');
  event(record,context,boards[board].title,message,at);
  return record;
}
