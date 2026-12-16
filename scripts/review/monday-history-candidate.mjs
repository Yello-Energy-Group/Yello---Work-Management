// Local preflight only. No environment switch, file lookup, network or role grant.
import {createCombinedProvider} from '../hosted-combined-provider.mjs';
import {createHostedAccessProvider,unavailable} from '../hosted-access-provider.mjs';
import {historySource} from './monday-history-detail.mjs';
import {pinnedManifest} from './monday-history-proof.mjs';
import {historyProvider} from './monday-history-provider.mjs';

export async function prepareHistoryCandidate(dependencies,{enabled=false,loadPrivateBytes,attachmentCounts=false}={}){
  if(typeof enabled!=='boolean')throw unavailable();
  const base=createCombinedProvider(dependencies);
  if(base.nativeAccess.archiveReads!==false)throw unavailable();
  if(!enabled)return base;
  const verify=pinnedManifest(loadPrivateBytes);
  for(const [boardId,count] of [['18440106617',2029],['18440106270',1064]]){
    const {entries}=await verify({...historySource,boardId});
    if(entries.length!==count||new Set(entries.map(e=>e.id)).size!==count||
      entries.some(e=>typeof e.id!=='string'||!/^[1-9]\d{0,31}$/.test(e.id)||
        typeof e.digest!=='string'||!/^[0-9a-f]{64}$/.test(e.digest)))throw unavailable();
  }
  // Reverify the selected manifest at read time. The committed provider
  // retains the sign-in, retirement, session and assigned-invoice paths.
  const {auth,rpc,key}=dependencies;
  const {readNative}=createHostedAccessProvider({auth,rpc,key,
    nativeReader:historyProvider({enabled:true,loadPrivateBytes,attachmentCounts})});
  if(typeof readNative!=='function')throw unavailable();
  return Object.freeze({...base,nativeAccess:Object.freeze({...base.nativeAccess,readNative,archiveReads:true})});
}
