import {createHash} from 'node:crypto';
import {createNativeActiveReader} from '../native-active-reader.mjs';
import {archiveBoard} from '../native-archive-reader.mjs';
import {unavailable} from '../hosted-access-provider.mjs';
import {historySource,historyFields,reviewMondayDetail,projectedHistoryRow} from './monday-history-detail.mjs';

const boards=new Map([['18440106617',2029],['18440106270',1064]]);
const validId=id=>typeof id==='string' && /^[1-9]\d{0,31}$/.test(id);
const matches=(value,boardId)=>value?.table===historySource.table &&
  value.transferSha256===historySource.transferSha256 && value.boardId===boardId;

// The independent manifest covers ordered scalar values, including explicit nulls.
export function detailDigest(record){
  const data=[historySource.table,historySource.transferSha256,record.boardId,record.itemId,
    ...historyFields(record.boardId).map(name=>[name,record[name]])];
  return createHash('sha256').update(JSON.stringify(data),'utf8').digest('hex');
}

// The manifest sees only the fixed source. An optional original-user RPC
// receives its session separately, never through the source metadata.
export function reviewHistoryFactory({enabled=false,authorizeCurrent,verifiedManifest,readSnapshot}={}){
  if(enabled!==true)return undefined;
  if([authorizeCurrent,verifiedManifest,readSnapshot].some(f=>typeof f!=='function'))throw unavailable();
  const archiveReader={
    authorize:scope=>authorizeCurrent(scope),
    async read(selection){
      const {actorId,providerSessionId,nativeSessionId,boardId,itemId}=selection;
      if(!boards.has(boardId)||(itemId!==null&&!validId(itemId)))throw unavailable();
      const source=Object.freeze({...historySource,boardId});
      const manifest=await verifiedManifest(source);
      if(!matches(manifest,boardId)||!Array.isArray(manifest.entries)||
        manifest.entries.length!==boards.get(boardId))throw unavailable();
      const expected=new Map();
      for(const {id,digest} of manifest.entries){
        if(!validId(id)||expected.has(id)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw unavailable();
        expected.set(id,digest);
      }
      const result={actorId,providerSessionId,nativeSessionId,boardId,status:'ok',records:[]};
      if(itemId!==null&&!expected.has(itemId))return result;
      const response=await readSnapshot(Object.freeze({...source,itemId}),selection);
      if(!matches(response,boardId)||response.itemId!==itemId||!Array.isArray(response.rows)||
        response.rows.length!==(itemId===null?expected.size:1))throw unavailable();
      const archive=boardId==='18440106617'?'completedSales':'gridHistory';
      for(const row of response.rows){
        if(!projectedHistoryRow(boardId,row))throw unavailable();
        const id=row.item_id;
        if(!expected.has(id)||(itemId!==null&&id!==itemId))throw unavailable();
        const record=reviewMondayDetail({area:'archive',archive,id},{...historySource,rows:[row]});
        if(detailDigest(record)!==expected.get(id))throw unavailable();
        expected.delete(id);
        result.records.push(record);
      }
      if(itemId===null&&expected.size)throw unavailable();
      return result;
    }
  };
  return dependencies=>{
    const native=createNativeActiveReader({...dependencies,archiveReader});
    return async (id,route,discoverArchives=false)=>{
      if(route?.area!=='archive')return native(id,route,discoverArchives);
      const fixed=Object.freeze({...route});
      const fields=['boardId','itemId',...historyFields(archiveBoard(fixed))];
      const result=await native(id,fixed);
      // Native validation fills absent fields with null. Omit even those keys.
      const trim=row=>Object.fromEntries(fields.map(key=>[key,row[key]]));
      const output=fixed.id===null?{records:result.output.records.map(trim),count:result.output.count}:
        {record:trim(result.output.record)};
      return {...result,output};
    };
  };
}
