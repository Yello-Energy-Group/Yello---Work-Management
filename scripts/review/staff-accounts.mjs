// Server-only. Derive every amount and the crossover digest from the saved
// submission and the replayed Admin decision. No browser-supplied amounts.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {keys,sha,uuid} from './staff-grid.mjs';
function need(ok){if(!ok)throw Error('Accounts confirmation unavailable or stale');}

// This first protected lane only accepts a direct sale with explicit no-extras
// amounts. Name-only extra lines cannot prove quantity or signed line value.
export function signedPrices(input){
 const p=input.record.contracts.at(-1)?.price,s=input.snapshot;
 need(Number.isSafeInteger(input.sourceVersion)&&input.sourceVersion>0&&
   input.record.saleSubmissions?.at(-1)?.version===input.sourceVersion&&
   input.record.contracts.at(-1)?.version===1&&s.kind==='Approved Submission'&&s.outstanding.length===0&&
   ['Cash','Bank','Bank + Cash'].includes(s.paymentMethod)&&s.extras.length===0);
 const cents=key=>{
   const v=p[key],n=Math.round(v*100);
   need(typeof v==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=99999999999999&&n/100===v);
   return n;
 };
 const total=cents('Total Price'),stc=cents('STC Value'),ofp=cents('OFP Price'),
   discount=cents('Discount Applied'),deposit=cents('Deposit'),balance=cents('OFP Balance'),
   extras=cents('Total Extras'),included=cents('Extras Included / Discount'),
   extra=cents('Extra Balance'),final=cents('Final OFP Balance');
 need(total===s.priceCents&&stc===s.stcCents&&ofp===s.ofpCents&&p['OFP Pay Mode']===s.paymentMethod&&
   balance===total-stc-discount-deposit&&extras===0&&included===0&&extra===0&&final===balance+extra);
 return {total,stc,ofp,discount,deposit,balance,extras,included,extra,final,method:s.paymentMethod};
}

// Preserve the existing private crossover writer's double JSON encoding.
// No finance or extra arrangements are eligible in this first staff workflow.
export function staffPricing(input){
  signedPrices(input);
  const r=input.record,o=r.contracts.at(-1),a=r.adminWork;
  need(o.version===1&&a.version===o.version&&a.approval?.at&&!o.finance&&
    Array.isArray(o.extras)&&o.extras.length===0&&r.crossover?.extras===undefined);
  const stamp=JSON.stringify([o.version,a.approval.at,{Price:o.price,Finance:o.finance,Extras:o.extras}]);
  return createHash('sha256').update(JSON.stringify(stamp)).digest('hex');
}

export async function assignedAccounts(tx,args,input,action){
  let digest;
  try{digest=staffPricing(input);}
  catch{
    // An incomplete historic price must not hide the rest of the approved job.
    need(!action);
    return;
  }
  const call=(op='read',source=null,prior=null,id=null)=>
    tx.staffAccounts([...args,input.revision,op,source,prior,id,digest]);
  const current=await call();
  if(!action){input.staffAccounts=current;return;}
  need(current&&keys(action,'confirmed,id,operation,prior,revision,source')&&action.confirmed==='yes'&&
    action.revision===input.revision&&uuid(action.id)&&(action.prior===null||uuid(action.prior))&&
    sha(action.source)&&action.source===current.source&&
    ['staffAccountsConfirm','staffAccountsWithdraw'].includes(action.operation));
  const confirm=action.operation==='staffAccountsConfirm';
  if(current.prior!==action.id)need(current.prior===action.prior&&current.confirmed!==confirm);
  const saved=await call(confirm?'confirm':'withdraw',action.source,action.prior,action.id);
  need(saved?.prior===action.id&&saved.confirmed===confirm&&saved.source===action.source);
  input.staffAccounts=await call();
  need(same(saved,input.staffAccounts));
}
