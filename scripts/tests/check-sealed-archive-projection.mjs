import assert from 'node:assert/strict';
import {projectSealedArchives} from '../review/sealed-archive-projection.mjs';

const sales='18440106617',grid='18440106270';
const first='90000000000000000000000000000001',second='90000000000000000000000000000002';
const salesManifest={boardId:sales,sealedVersion:'fictional-sales-revision',itemIds:[first,second]};
const gridManifest={boardId:grid,sealedVersion:'fictional-grid-revision',itemIds:[first,second]};
const manifests=[salesManifest,gridManifest];
const sale={boardId:sales,itemId:first,sealedVersion:salesManifest.sealedVersion,fields:{
  clientName:'Fictional sale',year:2024,saleDate:'2023-07-31',roofType:'Tile',
  get attachments(){assert.fail('Attachment data must remain unread');},
}};
const missingSale={...sale,itemId:second,fields:{clientName:'Fictional sale without a date',year:null,saleDate:null}};
const gridItem={boardId:grid,itemId:first,sealedVersion:gridManifest.sealedVersion,fields:{
  clientName:'Fictional Grid',nmi:'0000042',approvalNumber:'QA-01',appliedDate:'2024-07-31 14:00:00',approvalDate:'2024-07-31T14:00:00Z',
  get sourceRecord(){assert.fail('The source record must remain unread');},
}};
const otherGrid={...gridItem,itemId:second,fields:{nmi:'0000042',approvalNumber:'QA-01',appliedDate:null,approvalDate:'2024-08-03'}};
const items=[gridItem,sale,otherGrid,missingSale];
async function* stream(entries){yield* entries;}
const results=await projectSealedArchives(manifests,stream(items));
assert.deepEqual(results,{
  completed_sales:[
    {item_id:first,client_name:'Fictional sale',archive_year:2024,sale_date:'2023-07-31',historical_rep:null,system_size:null,
      retailer:null,site_type:null,connection_type:null,roof_type:'Tile',height:null,phase_type:null,grid_provider:null},
    {item_id:second,client_name:'Fictional sale without a date',archive_year:null,sale_date:null,historical_rep:null,system_size:null,
      retailer:null,site_type:null,connection_type:null,roof_type:null,height:null,phase_type:null,grid_provider:null},
  ],
  grid_history:[
    {item_id:first,client_name:'Fictional Grid',status:null,provider:null,nmi:'0000042',approval_number:'QA-01',
      applied_date:'2024-07-31',approval_date:'2024-08-01'},
    {item_id:second,client_name:null,status:null,provider:null,nmi:'0000042',approval_number:'QA-01',
      applied_date:null,approval_date:'2024-08-03'},
  ],
});

const rejected=error=>error.message==='Sealed archive projection rejected.'&&!Object.hasOwn(error,'cause');
for(const invalidItems of [
  [...items,sale],items.slice(1),[{...sale,itemId:undefined},...items],
  [{...sale,itemId:'90000000000000000000000000000003'},...items],
  [{...sale,boardId:'123'},...items],[{...sale,sealedVersion:'incorrect-fictional-version'},...items],
  [{...gridItem,fields:{appliedDate:'2024-02-30'}},...items],
  [{...gridItem,fields:{nmi:42}},...items],
])await assert.rejects(projectSealedArchives(manifests,stream(invalidItems)),rejected);
for(const invalidManifests of [[salesManifest],[salesManifest,{...gridManifest,boardId:sales}],
  [salesManifest,{...gridManifest,itemIds:[first,first]}]]){
  await assert.rejects(projectSealedArchives(invalidManifests,stream(items)),rejected);
}
await assert.rejects(projectSealedArchives(manifests,(async function*(){
  yield sale;
  throw Error('Synthetic private stream failure must not be included in errors');
})()),rejected);
console.log('Fictional two-board projection passed exact membership, column and recorded date checks.');
