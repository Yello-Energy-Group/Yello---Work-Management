import {createHash} from 'node:crypto';
import {historySource} from './monday-history-detail.mjs';
import {unavailable} from '../hosted-access-provider.mjs';

// Only the digests are in source. Supply the private bytes through trusted
// server storage. Never use a path, filename or expected hash from a request.
const pins=new Map([
  ['18440106617','9fc47cf2ab06fa3bab4d155a92ff7e776acec185ea9b1315791f0a751edaea51'],
  ['18440106270','5fb1319b05e5c0b82d74c31d9751c781d2f08affe97d85ece49d3923f3d0c389']
]);

export function pinnedManifest(loadPrivateBytes){
  if(typeof loadPrivateBytes!=='function')throw unavailable();
  return async ({boardId,table,transferSha256})=>{
    try{
      if(!pins.has(boardId)||table!==historySource.table||
        transferSha256!==historySource.transferSha256)throw unavailable();
      const bytes=Buffer.from(await loadPrivateBytes(boardId));
      if(createHash('sha256').update(bytes).digest('hex')!==pins.get(boardId))throw unavailable();
      const verified=JSON.parse(bytes.toString('utf8'));
      if(verified.boardId!==boardId||verified.table!==table||verified.transferSha256!==transferSha256||
        verified.source.ok!==true||verified.source.version!==verified.source.final||
        verified.entries.length!==verified.source.count)throw unavailable();
      return {boardId,table,transferSha256,entries:verified.entries};
    }catch{throw unavailable();}
  };
}
