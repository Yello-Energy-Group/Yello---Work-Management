import {boards,eligible,work} from '../public/admin-model.js';
import {event} from './client-model.mjs';

export function updateAdmin(current,body,context){
  if(context.role!=='management')throw Error('Admin access is required.');
  if(body.operation==='accountsSTC'&&!['accountant','senior-management'].includes(context.paymentAuthority))throw Error('Accounts permission is required.');
  if(current.revision!==body.revision)throw Error('This job changed. Reopen it before saving.');
  const {board,operation,section}=body;
  if(!Object.hasOwn(boards,board)||!eligible(current,board)||!boards[board].sections.includes(section))throw Error('This work is unavailable for the current order.');
  const record=structuredClone(current),version=current.contracts.at(-1).version;
  const previous=work(record);
  if(previous!==record.adminWork && record.adminWork)(record.adminHistory??=[]).push(record.adminWork);
  const w=record.adminWork=Object.assign(previous,{version});
  const at=new Date().toISOString(),actor=context.actor;
  let message;
  if(operation==='note'){
    const note=String(body.note||'').trim();
    if(!note||note.length>3000)throw Error('Enter a note of up to 3,000 characters.');
    (w.notes??=[]).push({board,section,note,at,actor});message='Section note saved';
  }else if(board==='order'&&operation==='review'&&!w.review&&!w.approval){
    w.review={at,actor};message='Project review started';
  }else if(board==='order'&&operation==='approve'&&w.review&&!w.approval){
    if(body.confirmed!=='yes'||record.reviewCorrections?.some(c=>c.status!=='Resolved'))throw Error('Review the signed project and resolve outstanding corrections before approving.');
    w.approval={at,actor};message='Project approved for downstream boards';
  }else if(board==='order'&&operation==='welcome'&&w.approval&&!w.welcome){
    if(body.confirmed!=='yes')throw Error('Confirm the welcome email and SMS were sent.');
    w.welcome={at,actor};(w.finished??={}).order=at;message='Admin recorded welcome email and SMS as sent';
  }else if(boards[board].update){message=boards[board].update(record,w,body,actor,at);}
  else throw Error('This action is unavailable.');
  event(record,context,boards[board].title,message,at);
  return record;
}
