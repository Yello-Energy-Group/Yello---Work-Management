import {archiveBoard,archiveDesignation,createExactArchiveAdapter} from '../native-archive-reader.mjs';
import {projectSealedArchives,projectOneArchive} from './sealed-archive-projection.mjs';

const boards=['completedSales','gridHistory'].map(archive=>archiveBoard({area:'archive',archive,id:null}));
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const unavailable=()=>Error('Sealed archive preparation is unavailable.');

// Review-only adapter for src/runtime.mjs at dpl_9ViGHEidpr8dJH36L2g1zRwGsopD.
// Only a trusted verifier inside the service may provide the observed batch facts.
// The digest pins the envelope. It does not establish item identity or authorization.
const batchId='monday-six-boards-20261207013800-6a8d45d6';
const ciphertextSha256='8151c83d423bbbdd05c383943ccd9d9984c842c6bd5cc713207abaed091a87ef';
const counts=Object.freeze({'18440106617':2029,'18440106270':1064});
function pinnedManifest(result,boardId){
  if(result?.batchId!==batchId||result.ciphertextBytes!==5278428||
    result.ciphertextSha256!==ciphertextSha256||result.boardId!==boardId||
    result.sealedVersion!==ciphertextSha256||!Array.isArray(result.itemIds))throw unavailable();
  const itemIds=Object.freeze([...result.itemIds]);
  if(itemIds.length!==counts[boardId]||new Set(itemIds).size!==itemIds.length||
    !itemIds.every(id=>typeof id==='string'&&/^[1-9]\d{0,31}$/.test(id)))throw unavailable();
  return Object.freeze({boardId,sealedVersion:ciphertextSha256,itemIds});
}

// Private trusted-service port. No storage, shared cache, transport or credentials.
export function createPinnedArchiveReader({enabled=false,authorizeCurrent,readVerifiedManifest,streamExactItems}={}){
  if(enabled!==true)return undefined;
  if([authorizeCurrent,readVerifiedManifest,streamExactItems].some(fn=>typeof fn!=='function'))throw unavailable();
  const {authorize}=createExactArchiveAdapter({records:[],authorizeCurrent});
  return Object.freeze({authorize,async read(selection){
    try{
      const {token,actorId,providerSessionId,nativeSessionId,boardId,itemId}=selection;
      if(!boards.includes(boardId)||(itemId!==null&&(typeof itemId!=='string'||!/^[1-9]\d{0,31}$/.test(itemId))))throw unavailable();
      const scope=Object.freeze({token,actorId,providerSessionId,nativeSessionId,boardId});
      const before=await authorize(scope);
      if(before.status!=='authorized')return before;
      const manifest=pinnedManifest(await readVerifiedManifest(Object.freeze({...scope,sealedVersion:ciphertextSha256})),boardId);
      const current=await authorize(scope);
      if(current.status!=='authorized')return current;
      const items=await streamExactItems(Object.freeze({...scope,...manifest}));
      const records=await projectOneArchive(boardId,manifest,items);
      const adapter=createExactArchiveAdapter({records,authorizeCurrent});
      const result=await adapter.read({...scope,itemId});
      const after=await authorize(scope);
      return after.status==='authorized'?result:after;
    }catch{throw unavailable();}
  }});
}
export function createPinnedBatchPreparation({enabled=false,authorizeCurrent,readVerifiedManifest,streamExactItems}={}){
  if(enabled!==true)return async()=>{throw unavailable();};
  if(typeof readVerifiedManifest!=='function')throw unavailable();
  return createSealedArchivePreparation({enabled,authorizeCurrent,streamExactItems,
    pinnedVersions:Object.fromEntries(boards.map(id=>[id,ciphertextSha256])),
    async readVerifiedManifest(scope){
      const result=await readVerifiedManifest(scope);
      return pinnedManifest(result,scope.boardId);
    }
  });
}

// Integration draft only. The source ports belong inside the trusted decryption service.
// The manifest port must verify sealed provenance independently of the exact item stream.
export function createSealedArchivePreparation({enabled=false,pinnedVersions,authorizeCurrent,
  readVerifiedManifest,streamExactItems}={}){
  if(enabled!==true)return async()=>{throw unavailable();};
  if(!pinnedVersions||typeof authorizeCurrent!=='function'||typeof readVerifiedManifest!=='function'||
    typeof streamExactItems!=='function')throw unavailable();
  const pins=boards.map(boardId=>{
    const sealedVersion=Object.hasOwn(pinnedVersions,boardId)?pinnedVersions[boardId]:null;
    if(typeof sealedVersion!=='string'||!sealedVersion||sealedVersion.trim()!==sealedVersion||sealedVersion.length>240){
      throw unavailable();
    }
    return Object.freeze({boardId,sealedVersion});
  });

  return async function prepare(session){
    try{
      const {token,actorId,providerSessionId,nativeSessionId}=session;
      if(typeof token!=='string'||!token||token.length>12000||typeof actorId!=='string'||!uuid.test(actorId)||
        typeof providerSessionId!=='string'||!uuid.test(providerSessionId)||typeof nativeSessionId!=='string'||
        !/^[a-f0-9]{64}$/.test(nativeSessionId))throw unavailable();
      const scopes=pins.map(({boardId})=>Object.freeze({token,actorId,providerSessionId,nativeSessionId,boardId}));
      async function requireDesignation(scope){
        if(!archiveDesignation(await authorizeCurrent(scope),scope))throw unavailable();
      }

      // A preparation run covers both fixed boards, with separate authority for each board.
      for(const scope of scopes)await requireDesignation(scope);
      const prepared=[];
      for(const [index,pin] of pins.entries()){
        const scope=scopes[index];
        await requireDesignation(scope);
        const verified=await readVerifiedManifest(Object.freeze({...scope,sealedVersion:pin.sealedVersion}));
        if(verified?.boardId!==pin.boardId||verified.sealedVersion!==pin.sealedVersion||!Array.isArray(verified.itemIds)){
          throw unavailable();
        }
        const manifest=Object.freeze({...pin,itemIds:Object.freeze([...verified.itemIds])});
        prepared.push({scope,manifest});
      }

      async function* exactItems(){
        for(const {scope,manifest} of prepared){
          await requireDesignation(scope);
          const records=await streamExactItems(Object.freeze({...scope,sealedVersion:manifest.sealedVersion,itemIds:manifest.itemIds}));
          for await(const record of records){
            if(record?.boardId!==manifest.boardId||record.sealedVersion!==manifest.sealedVersion)throw unavailable();
            yield record;
          }
        }
      }

      const projection=await projectSealedArchives(prepared.map(({manifest})=>manifest),exactItems());
      for(const scope of scopes)await requireDesignation(scope);
      return projection;
    }catch{
      throw unavailable();
    }
  };
}
