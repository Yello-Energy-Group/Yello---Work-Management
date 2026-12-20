// Review only. Invoke with the server's cookie digest and a parsed JSON body.
// No route or grant. The existing database RPC rejects 'bridge' by default.
import {validAccessResult} from '../hosted-access-result.mjs';
import {AccessError,unavailable} from '../hosted-access-provider.mjs';
import {bindingSurface} from '../native-active-reader.mjs';
import {requireStockForAction} from './stock-evidence.mjs';
import {readWorkStock} from './stock-register.mjs';
import {verifySystemsSnapshot} from './staff-systems.mjs';
import {currentProjectsRelease} from './projects-release.mjs';

export const bridgeSignature=['text','uuid','uuid','uuid','int4','int4','uuid','text','uuid','bool'];
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const deny=()=>{throw new AccessError(403,'Work Management access denied.');};
export const validBridgeReply=(values,result)=>values[7]==='cancel'?result===null:uuid(result);

// The private service must authorise this actor, lock the exact order and
// provide a transaction-bound release call. No general table grants to the
// preview role. Cancellation remains available without a stock provider.
export function createBridgeAction({rpc,unseal,verify,exchange,withStockTransaction,readStock=readWorkStock}){
  return async function bridgeAction(nativeId,body){
    if(typeof nativeId!=='string'||!/^[a-f0-9]{64}$/.test(nativeId))deny();
    const {operation,root,sourceVersion,orderVersion,stamp,challenge,confirmation}=body??{};
    const fields=['operation','root','sourceVersion','orderVersion','stamp'];
    if(operation!=='prepare')fields.push('challenge');
    if(operation==='submit')fields.push('confirmation');
    if(!['prepare','cancel','submit'].includes(operation)||Object.getPrototypeOf(body)!==Object.prototype||
       Object.keys(body).length!==fields.length||fields.some(k=>!Object.hasOwn(body,k))||
       !uuid(root)||!uuid(stamp)||!Number.isInteger(sourceVersion)||sourceVersion<1||
       sourceVersion>2147483647||orderVersion!==1||(operation!=='prepare'&&!uuid(challenge))||
       (operation==='submit'&&confirmation!=='YES'))deny();
    let until=Infinity;
    function observe(time){
      if(!Number.isSafeInteger(time)||time<=Date.now())deny();
      until=Math.min(time,until);
    }
    async function binding(previous){
      const args=[nativeId,bindingSurface,null];
      const response=await rpc('read',args);
      if(!validAccessResult('read',args,response)||response.status!=='ok')deny();
      const current=response.binding;
      if(current.id!==nativeId||current.role!=='management'||
        (previous&&Object.keys(current).some(k=>k!=='authExpiresAt'&&previous[k]!==current[k])))deny();
      observe(current.expiresAt);observe(current.providerExpiresAt);
      if(current.authExpiresAt!==null)observe(current.authExpiresAt);
      return {...current};
    }
    try{
      const initial=await binding();
      const token=unseal(initial.token,nativeId);
      const claims=verify(token);
      if(claims.sub!==initial.userId||claims.session_id!==initial.providerId||
        claims.exp*1000!==initial.providerExpiresAt)deny();
      const identity=await exchange('/rest/v1/rpc/wm_identity',{method:'POST',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'},true);
      if(!identity.ok||identity.body?.actor!==initial.userId||identity.body.role!=='management'||
          typeof identity.body.finance!=='boolean')deny();
      observe(identity.body.expiresAt);
      await binding(initial);
      observe(until);
      // The SQL function locks and checks this session and the designation on every action.
      const values=[nativeId,initial.userId,initial.providerId,root,sourceVersion,orderVersion,
        stamp,operation,operation==='prepare'?null:challenge,operation==='submit'];
      let result;
      if(operation==='cancel')result=await rpc('bridge',values);
      else{
        if(typeof withStockTransaction!=='function'||typeof readStock!=='function')deny();
        let checked,started=false;
        result=await withStockTransaction([...values],async(tx,{eventId,sourceId})=>{
          if(started)deny();
          started=true;
          const key={root,eventId,sourceId,sourceVersion,orderVersion};
          const proof=await requireStockForAction(tx,key,{operation,stamp},readStock);
          const revision=await verifySystemsSnapshot(tx,key,stamp);
          observe(until);
          const saved=await tx.bridge([...values]);
          if(!validBridgeReply(values,saved))throw unavailable();
          const current=await requireStockForAction(tx,key,{operation,stamp},readStock);
          if(proof.reservation!==current.reservation)deny();
          if(operation==='submit'){
            const release=await currentProjectsRelease(tx,key);
            if(release.releaseId!==saved||release.readinessStamp!==stamp)deny();
          }else if(revision!==await verifySystemsSnapshot(tx,key,stamp))deny();
          observe(until);
          checked=saved;
          return saved;
        });
        if(!checked||result!==checked)deny();
      }
      if(!validBridgeReply(values,result))throw unavailable();
      await binding(initial);
      observe(until);
      return operation==='prepare'?{challenge:result}:operation==='cancel'?{cancelled:true}:{releaseId:result};
    }catch(error){
      if(error instanceof AccessError&&error.status===403)deny();
      throw unavailable();
    }
  };
}
