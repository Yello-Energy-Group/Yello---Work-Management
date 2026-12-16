import {historySource} from './monday-history-detail.mjs';
import {pinnedManifest} from './monday-history-proof.mjs';
import {reviewHistoryFactory} from './monday-history-reader.mjs';
import {unavailable} from '../hosted-access-provider.mjs';

// Only for the private, fixed, original-user exchange supplied by hosted access.
// Does not change the startup loader or activate a route.
export function historyProvider({enabled=false,loadPrivateBytes,attachmentCounts=false}={}){
  if(enabled!==true)return undefined;
  const verifiedManifest=pinnedManifest(loadPrivateBytes);
  return scopedHistoryProvider(verifiedManifest,attachmentCounts);
}

export function scopedHistoryProvider(verifiedManifest,attachmentCounts=false){
  if(typeof attachmentCounts!=='boolean')throw unavailable();
  return dependencies=>async (id,route,discover=false)=>{
    // Per request only. Never retain counts across users, items or concurrent calls.
    let evidence;
    const call=async (selection,authorizeOnly)=>{
      const {token,nativeSessionId,boardId,actorId,providerSessionId}=selection;
      const itemId=authorizeOnly?null:selection.itemId;
      const detail=attachmentCounts&&!authorizeOnly&&itemId!==null;
      const result=await dependencies.exchange(detail?'/rest/v1/rpc/wm_history_20261216_detail':'/rest/v1/rpc/wm_history_20261216_exact',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({p_native_id:nativeSessionId,p_board_id:boardId,p_item_id:itemId,
          ...(detail?{}:{p_authorize_only:authorizeOnly})})
      },true);
      const body=result?.body;
      if(result?.ok!==true||result.status!==200||body?.actorId!==actorId||
        body.providerSessionId!==providerSessionId||body.nativeSessionId!==nativeSessionId||
        body.boardId!==boardId)throw unavailable();
      if(authorizeOnly)return body;
      if(body.status!=='ok'||body.itemId!==itemId||!Array.isArray(body.rows)||
        Object.keys(body).length!==(detail?8:7)||!Object.hasOwn(body,'itemId'))throw unavailable();
      if(detail){
        const pair=body.attachments;
        if(!pair||Object.keys(pair).length!==2||!Number.isSafeInteger(pair.total)||
          !Number.isSafeInteger(pair.sampled)||pair.sampled<0||pair.sampled>pair.total||
          pair.total>23175||pair.sampled>(boardId==='18440106617'?91:29))throw unavailable();
        evidence={boardId,itemId,total:pair.total,sampled:pair.sampled};
      }
      return {...historySource,boardId,itemId,rows:body.rows};
    };
    const read=reviewHistoryFactory({enabled:true,verifiedManifest,
      authorizeCurrent:selection=>call(selection,true),
      readSnapshot:(source,selection)=>{
        if(source.itemId!==selection.itemId||source.boardId!==selection.boardId)throw unavailable();
        return call(selection,false);
      }
    })(dependencies);
    const result=await read(id,route,discover);
    // Native reader has now rechecked session, grant, board and pinned item.
    if(evidence){
      const {boardId,itemId,total,sampled}=evidence;
      if(result.output.record?.boardId!==boardId||result.output.record.itemId!==itemId)throw unavailable();
      return {...result,output:{...result.output,attachments:{total,sampled}}};
    }
    return result;
  };
}
