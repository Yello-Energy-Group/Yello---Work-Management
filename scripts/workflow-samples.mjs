import {createClients} from './client-model.mjs';
import {sampleSaleSubmission,saveSaleSubmission} from './sale-submission.mjs';
import {ensurePayment} from './payment-model.mjs';
import {samplePaymentClients} from './payment-examples.mjs';
import {createSampleOrders} from '../public/sample-orders.js';
import {reviewItems,reviewSignature} from '../public/order-review-policy.js';
import {sourceStamp,verificationStamp,bridgeColumns,CHECKS,stampFor,bridgeCallStamp,releaseStamp,productLines,ready,bridgeSummary,checkState} from '../public/crossover-policy.js';

const installationNames=['Harriet Jones','William Boyd','Olivia Grey','Benjamin Stone','Sophie Walker','Jacob Reid','Charlotte Lee','George Hill','Emily Tran','Samuel Khan','Audrey Fox','Joshua Hall','Georgia West','Daniel Zhang','Mila Taylor','Lachlan Moore','Alice Patel','Elliot Brown','Eva Cooper','Alexander Wilson'];

export function sampleWorkflowClients(installation=false){
  const base=samplePaymentClients();
  const examples=installation?installationNames.map((name,i)=>{
    const id=String(8001+i);
    return {...base[i%base.length],name,id:'preview-install-'+id,saleId:'YEG-I'+id,clientId:'CID-I'+id,
      email:name.toLowerCase().replace(' ','.')+'@example.invalid'};
  }):base;
  const orders=createSampleOrders(examples.map(p=>p.name));
  for(const [i,o] of orders.entries()){
    const p=examples[i];
    o.id=p.id;
    if(installation){
      p.address=(17+i)+' '+['Wattle Street','Hill Road','Banksia Place','Rose Avenue','Lake Street'][i%5]+', '+o.fields.Suburb;
      o.fields['Deal ID']='DEAL-I'+(8001+i);
      o.fields['Work Type']=i%5===0?'Complex':'Standard';
      if(i%5===0)o.fields['Roof Type']='Terracotta';
      o.fields['Contact 1']='04XX XXX '+String(101+i);
    }
    Object.assign(o.fields,{'Client ID':p.clientId,'Sale ID':p.saleId,'Sales Date':p.createdAt,'Last Update':p.updatedAt,'Location':p.address,'Email 1':p.email,'OFP Pay Mode':p.sourcePaymentType});
  }
  return createClients({soldPreview:true,orders}).map((initial,i)=>{
    const p=examples[i],day=p.createdAt,at=day+'T09:00:00+11:00',by='Sample reviewer';
    const rack=initial.contracts[0].products.find(p=>p.group==='Racking');
    if(rack)rack.fields['No Of Racking Kits']=1;
    const price=initial.contracts[0].price;
    Object.assign(price,{'OFP Balance':p.amounts.base/100,'Extra Balance':p.amounts.extra/100,'STC Value':p.amounts.stc/100,'Total Price':p.total/100});
    const [r]=saveSaleSubmission([initial],sampleSaleSubmission(initial));
    r.workflowSample=true;
    r.reviewRequired=true;
    r.gridReview={id:r.id,fields:{...r.fields,'Grid Status':'Grid Waiting'},files:[],events:[]};
    if(!installation&&i===0)return r;
    r.adminWork={version:1,review:{at,actor:by},approval:{at,actor:by}};
    ensurePayment(r);
    Object.assign(r.payment,{createdAt:at,allocationStatus:p.allocationStatus,paidFrequency:p.paidFrequency,cashSplit:p.cashSplit,bankSplit:p.bankSplit});
    if(!installation&&i===1)return r;
    r.adminWork.grid={gridApplied:day};
    if(!installation&&i===2)return r;
    r.adminWork.grid.gridApproved=day;
    Object.assign(r.gridReview.fields,{'Grid Status':'Grid Approved','Approval Number':'DEMO-GRID-'+(i+1),'Approval Date':day,'Grid Applied Date':day});
    r.adminWork.stc={createdAt:at,lockedElectrician:'Sample electrician'};
    const evidence={owner:by,completedAt:at,reference:'DEMO-'+(i+1)};
    r.crossover={reviews:{},interactions:[],inventory:{...evidence,status:'Prepared',lines:productLines(r).map(l=>({quantity:l.quantity,packed:l.quantity,matched:true}))},
      stc:{...evidence,platform:'Sample platform',creator:by},extras:{items:r.contracts[0].extras.map(()=>({...evidence,organised:true}))}};
    r.crossover.accounts={by,at,stamp:sourceStamp(r,'pricing')};
    if(!installation&&i===3)return r;
    const items=reviewItems(r);
    const answers=Object.fromEntries(items.map(item=>[item.id,{state:'Checked',at,by,note:'Fictional training evidence'}]));
    r.documentReview={rounds:[{id:r.id+'-review',items,answers,firstFindings:answers,drafts:{},startedAt:at,finalizedAt:at,score:100,signature:reviewSignature(r)}]};
    for(const key of CHECKS)r.crossover.reviews[key]={at,by,stamp:stampFor(r,key)};
    r.crossover.systemsChecks=Object.fromEntries(bridgeColumns.slice(0,8).map(([k])=>[k,{by,at,id:r.id+'-'+k,stamp:verificationStamp(r,k)}]));
    r.crossover.repCall={at,by,note:'Sample scope confirmed',stamp:bridgeCallStamp(r)};
    if(!ready(r))throw Error(JSON.stringify([r.id,bridgeSummary(r),checkState(r,'inventory').errors,productLines(r).map(l=>[l.group,l.quantity])]));
    const submission={workflow:'cross-bridge',independent:true,id:r.id+'-release',at,by,version:1,stamp:releaseStamp(r)};
    Object.assign(r.crossover,{submission,release:{...submission},submissions:[submission],status:'Approved'});
    if(installation||i===4)return r;
    r.jobSchedule={at,by,date:day,crew:'Demo installation crew',submissionId:submission.id};
    if(i===5)return r;
    r.installBooking={at,by,date:day};
    if(i===6)return r;
    r.projectCompletion={at,by,installDate:day,evidence:'Sample installation completion'};
    Object.assign(r.payment,{invoice:{at,by,orderVersion:1,amounts:{...r.payment.details},files:[]},sent:{at,date:day,by,reference:'DEMO invoice'}});
    const paid=i>=8?p.totalInvoice:p.paid;
    r.payment.receipts.push({kind:'client',at,by,paidOn:day,amount:paid,reference:r.id+'-receipt'});
    if(i>=8)r.payment.receipts.push({kind:'stc',at,by,paidOn:day,amount:p.amounts.stc,reference:r.id+'-stc'});
    if(i===9){
      r.adminWork.meter={installConfirmed:true,meterApplied:day,adminCompletion:{at,actor:by}};
      r.adminWork.finished={meter:at};
      r.jobSignOff={at,by,text:'Fictional completed project',orderVersion:1,completionAt:at};
    }
    return r;
  });
}


