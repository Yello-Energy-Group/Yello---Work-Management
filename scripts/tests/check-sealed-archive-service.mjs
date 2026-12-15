import assert from 'node:assert/strict';
import {createSealedArchivePreparation,createPinnedBatchPreparation,createPinnedArchiveReader} from '../review/sealed-archive-service.mjs';

const sales='18440106617',grid='18440106270',id='90000000000000000000000000000001';
const pinnedVersions={[sales]:'fictional-completed-release',[grid]:'fictional-grid-release'};
const session={token:'fictional-original-user-bearer',actorId:'00000000-0000-4000-8000-000000000001',
  providerSessionId:'00000000-0000-4000-8000-000000000002',nativeSessionId:'a'.repeat(64)};
const grants=new Set([sales,grid]),calls=[];
let mode;

const callbacks={pinnedVersions,
  async authorizeCurrent({token,boardId,...identity}){
    assert.deepEqual({token,...identity},session);
    calls.push(['authority',boardId]);
    return {...identity,boardId,status:grants.has(boardId)?'authorized':'denied'};
  },
  async readVerifiedManifest({boardId,sealedVersion,token}){
    assert.equal(token,session.token);
    calls.push(['manifest',boardId]);
    assert.equal(sealedVersion,pinnedVersions[boardId]);
    if(mode==='unverifiable'&&boardId===grid)throw Error('Fictional source error with private details');
    return {boardId,sealedVersion:mode==='version'&&boardId===grid?'different-fictional-version':sealedVersion,itemIds:[id]};
  },
  async *streamExactItems({boardId,sealedVersion,itemIds,token}){
    assert.equal(token,session.token);
    calls.push(['stream',boardId]);
    assert.deepEqual(itemIds,[id]);
    assert.ok(Object.isFrozen(itemIds));
    yield {boardId:mode==='wrong-board'&&boardId===grid?sales:boardId,sealedVersion,
      itemId:mode==='wrong-item'&&boardId===grid?'42':id,
      fields:boardId===sales?{year:2025,saleDate:'2024-07-31'}:{nmi:'000001',approvalDate:'2024-07-31T14:00:00Z'},
      get raw(){assert.fail('Raw archive payload must remain unread');}};
    if(mode==='revoke'&&boardId===grid)grants.delete(grid);
  },
};
const unavailable=error=>error.message==='Sealed archive preparation is unavailable.'&&!Object.hasOwn(error,'cause');
await assert.rejects(createSealedArchivePreparation(callbacks)(session),unavailable);
assert.deepEqual(calls,[]);

const prepare=createSealedArchivePreparation({...callbacks,enabled:true});
grants.delete(grid);
await assert.rejects(prepare(session),unavailable);
assert.deepEqual(calls.splice(0),[['authority',sales],['authority',grid]]);
grants.add(grid);

for(const fault of ['version','unverifiable','wrong-board','wrong-item','revoke']){
  mode=fault;
  await assert.rejects(prepare(session),unavailable);
  if(['version','unverifiable'].includes(fault))assert.ok(!calls.some(([kind])=>kind==='stream'));
  calls.length=0;
  grants.add(grid);
}
mode=null;
const {completed_sales,grid_history}=await prepare(session);
assert.deepEqual(completed_sales.map(row=>[row.item_id,row.archive_year,row.sale_date]),[[id,2025,'2024-07-31']]);
assert.deepEqual(grid_history.map(row=>[row.item_id,row.nmi,row.approval_date]),[[id,'000001','2024-08-01']]);
assert.deepEqual(calls.slice(-2),[['authority',sales],['authority',grid]]);
let streams=0;
const batch={
  authorizeCurrent:callbacks.authorizeCurrent,
  async readVerifiedManifest({boardId,sealedVersion}){
    const count=boardId===sales?2029:1064;
    const itemIds=Array.from({length:count},(_,i)=>String(9000000+i));
    if(boardId===grid&&mode==='short')itemIds.pop();
    return {boardId,sealedVersion,itemIds,batchId:'monday-six-boards-20261207013800-6a8d45d6',
      ciphertextBytes:5278428,ciphertextSha256:mode==='digest'?'0'.repeat(64):
        '8151c83d423bbbdd05c383943ccd9d9984c842c6bd5cc713207abaed091a87ef'};
  },
  async *streamExactItems({boardId,sealedVersion,itemIds}){
    streams++;
    for(const itemId of itemIds)yield {boardId,sealedVersion,itemId,fields:{}};
  }
};
await assert.rejects(createPinnedBatchPreparation(batch)(session),unavailable);
const pinned=createPinnedBatchPreparation({...batch,enabled:true});
for(mode of ['digest','short']){
  await assert.rejects(pinned(session),unavailable);
  assert.equal(streams,0);
}
mode=null;
const projected=await pinned(session);
assert.deepEqual([projected.completed_sales.length,projected.grid_history.length],[2029,1064]);
assert.equal(createPinnedArchiveReader(batch),undefined);
grants.delete(grid);
let visited=0;
const reader=createPinnedArchiveReader({...batch,enabled:true,
  async *streamExactItems({boardId,sealedVersion,itemIds}){
    assert.equal(boardId,sales);
    for(const itemId of itemIds){
      visited++;
      if(mode==='missing'&&itemId===itemIds.at(-1))continue;
      yield {boardId,sealedVersion,itemId,fields:{year:2025,saleDate:'2024-12-01',roofType:'Tile',
        get attachments(){assert.fail('Unexpected attachment read');}}};
    }
    if(mode==='withdraw')grants.delete(sales);
  }
});
const exact={...session,boardId:sales,itemId:'9000000'};
assert.equal((await reader.read({...exact,boardId:grid})).status,'denied');
assert.equal(visited,0);
const detail=await reader.read(exact);
assert.equal(visited,2029);
assert.equal(detail.records.length,1);
assert.equal(detail.records[0].roofType,'Tile');
assert.equal(detail.records[0].year,2025);
assert.equal(detail.records[0].saleDate,'2024-12-01');
const list=await reader.read({...exact,itemId:null});
assert.equal(list.records.length,2029);
assert.ok(!('roofType' in list.records[0]));
assert.deepEqual((await reader.read({...exact,itemId:'99'})).records,[]);
mode='missing';
await assert.rejects(reader.read(exact),unavailable);
mode='withdraw';
const withdrawn=await reader.read(exact);
assert.equal(withdrawn.status,'denied');
assert.ok(!('records' in withdrawn));
console.log('Fictional sealed archive checks passed for batch pins, membership and independent designations.');
