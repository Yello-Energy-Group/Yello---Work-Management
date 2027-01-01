// Server only. The caller must already have authorised this exact order.
// These are signed requirements, never a stock allocation or Systems approval.
import {signedAdminInput} from './bridge-intake.mjs';
import {signedProductRequirements} from './amendment-source.mjs';
import {supplied} from '../../public/sale-submission-policy.js';

const need=ok=>{if(!ok)throw Error('Signed inventory requirements unavailable');};
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
export async function readInventoryRequirements(tx,{root,eventId,sourceId,sourceVersion,orderVersion}){
  need(uuid(root)&&uuid(eventId)&&uuid(sourceId)&&Number.isSafeInteger(sourceVersion)&&sourceVersion>0&&orderVersion===1);
  const key={root,eventId,sourceId,sourceVersion,orderVersion};
  const {record,snapshot,documents}=await signedAdminInput(tx,key);
  const saleId=record.fields['Sale ID'];
  const [contract]=record.contracts;
  const signed=documents.filter(d=>d.id===sourceId&&d.eventId===eventId);
  need(typeof saleId==='string'&&supplied(saleId)&&record.contracts.length===1&&contract.version===orderVersion&&
    record.saleSubmissions.length===1&&record.saleSubmissions[0].version===sourceVersion&&
    signed.length===1&&/^[a-f0-9]{64}$/.test(signed[0].sha256)&&
    snapshot.kind==='Approved Submission'&&snapshot.outstanding.length===0&&
    !snapshot.extras.length&&!contract.extras.length);
  // Keep duplicate models as separate source lines. Capacity text may refer
  // to a whole system or a unit. It is never an implied unit count or SKU.
  return {...key,saleId,contractDigest:signed[0].sha256,lines:signedProductRequirements(contract,snapshot)};
}
