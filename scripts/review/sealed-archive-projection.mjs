import {archiveBoard,projectArchiveField} from '../native-archive-reader.mjs';

const boards=new Map([
  [archiveBoard({area:'archive',archive:'completedSales',id:null}),{
    table:'completed_sales',columns:{clientName:'client_name',year:'archive_year',saleDate:'sale_date',
      historicalRep:'historical_rep',systemSize:'system_size',retailer:'retailer',siteType:'site_type',
      connectionType:'connection_type',roofType:'roof_type',height:'height',phaseType:'phase_type',gridProvider:'grid_provider'},
  }],
  [archiveBoard({area:'archive',archive:'gridHistory',id:null}),{
    table:'grid_history',columns:{clientName:'client_name',status:'status',provider:'provider',nmi:'nmi',
      approvalNumber:'approval_number',appliedDate:'applied_date',approvalDate:'approval_date'},
  }],
]);
const validItemId=id=>typeof id==='string'&&/^[1-9]\d{0,31}$/.test(id);
const validVersion=version=>typeof version==='string'&&version.trim()===version&&version.length>0&&version.length<=240;
const invalid=()=>Error('Sealed archive projection rejected.');

function ownValue(record,field){
  const property=Object.getOwnPropertyDescriptor(record,field);
  if(property&&!Object.hasOwn(property,'value'))throw invalid();
  return property?.value;
}

function requireRecord(value){
  if(value===null||typeof value!=='object')throw invalid();
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==null&&prototype!==Object.prototype)throw invalid();
}

function projectRow(itemId,fields,columns){
  requireRecord(fields);
  const row={item_id:itemId};
  for(const [field,column] of Object.entries(columns)){
    const value=ownValue(fields,field);
    row[column]=projectArchiveField(field,value);
    // Only missing input may produce a missing archive year or date.
    if(row[column]===null&&value!=null&&!(typeof value==='string'&&!value.trim()))throw invalid();
  }
  return row;
}

// The trusted caller supplies independent sealed membership and an authorized item stream.
// This module has no connection to the sealed service, and never yields a partial projection.
export function projectSealedArchives(manifests,items){
  return reconcile(boards,manifests,items);
}

// A single-board request must reconcile its entire manifest before selecting
// an item. Never request the other board merely to satisfy the batch API.
export async function projectOneArchive(boardId,manifest,items){
  const board=boards.get(boardId);
  if(!board)throw invalid();
  const projected=await reconcile(new Map([[boardId,board]]),[manifest],items);
  return projected[board.table].map(row=>({
    boardId,itemId:row.item_id,
    ...Object.fromEntries(Object.entries(board.columns).map(([field,column])=>[field,row[column]]))
  }));
}

async function reconcile(expected,manifests,items){
  try{
    if(!Array.isArray(manifests)||manifests.length!==expected.size)throw invalid();
    const pending=new Map();
    for(const manifest of manifests){
      requireRecord(manifest);
      const boardId=ownValue(manifest,'boardId');
      const sealedVersion=ownValue(manifest,'sealedVersion');
      const itemIds=ownValue(manifest,'itemIds');
      const board=expected.get(boardId);
      if(!board||pending.has(boardId)||!validVersion(sealedVersion)||!Array.isArray(itemIds))throw invalid();
      const missing=new Set();
      for(const id of itemIds){
        if(!validItemId(id)||missing.has(id))throw invalid();
        missing.add(id);
      }
      pending.set(boardId,{board,sealedVersion,missing,rows:[]});
    }

    for await(const item of items){
      requireRecord(item);
      const scope=pending.get(ownValue(item,'boardId'));
      const id=ownValue(item,'itemId');
      if(!scope||scope.sealedVersion!==ownValue(item,'sealedVersion')||!scope.missing.delete(id))throw invalid();
      scope.rows.push(projectRow(id,ownValue(item,'fields'),scope.board.columns));
    }

    const results=[...pending.values()];
    if(results.some(scope=>scope.missing.size))throw invalid();
    return Object.fromEntries(results.map(({board,rows})=>[board.table,rows]));
  }catch{
    throw invalid();
  }
}
