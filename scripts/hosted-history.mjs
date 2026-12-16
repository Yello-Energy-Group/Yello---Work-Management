import {createHash} from 'node:crypto';
import {unavailable} from './hosted-access-provider.mjs';
import {createNativeActiveReader} from './native-active-reader.mjs';
import {archiveBoard} from './native-archive-reader.mjs';
import {documentPage} from './hosted-document.mjs';
import {historySource,historyFields,projectedHistoryRow,reviewMondayDetail} from './review/monday-history-detail.mjs';

// SHA-256 of sorted id:digest lines from the independently pinned manifests.
const pins=new Map([
  ['18440106617',[2029,91,'c2672b18fa8a8493c3ec9635c26f23015cf17c5e91df9c018abf662a4bf45ca8']],
  ['18440106270',[1064,29,'0ad0fec20a13d3504d99913bde4d52ffbc866bd0e331f375d117bb2f08f4015c']]
]);
const hash=text=>createHash('sha256').update(text).digest('hex');
function requireOk(value){if(!value)throw unavailable();}
export function hostedHistory(deps){
  return async(id,route,discover=false)=>{
    if(route?.area!=='archive'&&(route||!discover))return createNativeActiveReader(deps)(id,route,discover);
    let attachments,rendered,pageFailure,expiry=Infinity;
    const invoke=async(selection,mode)=>{
      const {nativeSessionId,actorId,providerSessionId,boardId,itemId=null}=selection;
      const scope={actorId,providerSessionId,nativeSessionId,boardId};
      requireOk(pins.has(boardId)&&nativeSessionId===id);
      const body=await deps.rpc('archive',[id,actorId,providerSessionId,boardId,itemId,mode]);
      requireOk(body&&Object.entries(scope).every(([k,v])=>body[k]===v));
      if(body.status==='denied'){
        requireOk(Object.keys(body).length===5);
        return {...scope,status:'denied'};
      }
      requireOk(Number.isSafeInteger(body.until)&&body.until>Date.now()&&body.until<=Date.now()+86400000);
      expiry=Math.min(expiry,body.until);
      if(mode==='check'){
        requireOk(body.status==='authorized'&&Object.keys(body).length===6);
        return {...scope,status:'authorized'};
      }
      const [count,limit,pin]=pins.get(boardId);
      requireOk(body.status==='ok'&&Object.keys(body).length===10&&body.itemId===itemId&&
        body.proof===pin&&Array.isArray(body.rows)&&(itemId===null?body.rows.length===count:body.rows.length<=1));
      const fields=historyFields(boardId);
      const records=body.rows.map(row=>{
        requireOk(projectedHistoryRow(boardId,row)&&(itemId===null||row.item_id===itemId));
        return reviewMondayDetail({area:'archive',archive:route.archive,id:row.item_id},{...historySource,rows:[row]});
      });
      if(itemId===null){
        const lines=records.map(r=>r.itemId+':'+hash(JSON.stringify([historySource.table,
          historySource.transferSha256,boardId,r.itemId,...fields.map(k=>[k,r[k]])])));
        requireOk(hash(lines.sort().join('\n'))===pin);
      }
      if(itemId!==null&&records.length){
        const pair=body.attachments;
        requireOk(pair&&Object.keys(pair).length===2&&Number.isSafeInteger(pair.total)&&
          Number.isSafeInteger(pair.sampled)&&pair.sampled>=0&&pair.total>=pair.sampled&&
          pair.total<=23175&&pair.sampled<=limit);
        attachments={total:pair.total,sampled:pair.sampled};
        if(route.document){
          requireOk(route.document.slot<=pair.sampled);
          try{rendered=await documentPage(deps,selection,route.document.slot,route.document.page);}
          catch(error){pageFailure=error;}
        }
      }else requireOk(body.attachments===null);
      return {...scope,status:'ok',records};
    };
    const archiveReader={authorize:s=>invoke(s,'check'),read:s=>invoke(s,'read')};
    const result=await createNativeActiveReader({...deps,archiveReader})(id,route,discover);
    const until=Math.min(result.until,expiry);
    requireOk(until>Date.now());
    if(!route)return {...result,until};
    if(route.document){
      if(pageFailure)throw pageFailure;
      requireOk(rendered&&result.output.record?.itemId===route.id);
      return {until,finance:result.finance,output:rendered};
    }
    const fields=['boardId','itemId',...historyFields(archiveBoard(route))];
    const trim=r=>Object.fromEntries(fields.map(k=>[k,r[k]]));
    const output=route.id===null?{records:result.output.records.map(trim),count:result.output.count}:
      {record:trim(result.output.record),attachments};
    return {...result,until,output};
  };
}
