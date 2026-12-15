import {historySource} from './monday-history-detail.mjs';
import {pinnedManifest} from './monday-history-proof.mjs';
import {reviewHistoryFactory} from './monday-history-reader.mjs';
import {unavailable} from '../hosted-access-provider.mjs';

// Only for the private, fixed, original-user exchange supplied by hosted access.
// Does not change the startup loader or activate a route.
export function historyProvider({enabled=false,loadPrivateBytes}={}){
  if(enabled!==true)return undefined;
  const verifiedManifest=pinnedManifest(loadPrivateBytes);
  return dependencies=>{
    const call=async (selection,authorizeOnly)=>{
      const {token,nativeSessionId,boardId,actorId,providerSessionId}=selection;
      const itemId=authorizeOnly?null:selection.itemId;
      const result=await dependencies.exchange('/rest/v1/rpc/wm_history_20261216_exact',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({p_native_id:nativeSessionId,p_board_id:boardId,p_item_id:itemId,
          p_authorize_only:authorizeOnly})
      },true);
      const body=result?.body;
      if(result?.ok!==true||result.status!==200||body?.actorId!==actorId||
        body.providerSessionId!==providerSessionId||body.nativeSessionId!==nativeSessionId||
        body.boardId!==boardId)throw unavailable();
      if(authorizeOnly)return body;
      if(body.status!=='ok'||body.itemId!==itemId||!Array.isArray(body.rows)||
        Object.keys(body).length!==7)throw unavailable();
      return {...historySource,boardId,itemId,rows:body.rows};
    };
    return reviewHistoryFactory({enabled:true,verifiedManifest,
      authorizeCurrent:selection=>call(selection,true),
      readSnapshot:(source,selection)=>{
        if(source.itemId!==selection.itemId||source.boardId!==selection.boardId)throw unavailable();
        return call(selection,false);
      }
    })(dependencies);
  };
}
