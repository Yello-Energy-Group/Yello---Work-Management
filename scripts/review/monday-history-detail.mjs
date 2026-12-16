import {archiveBoard,projectArchiveField} from '../native-archive-reader.mjs';

// Shared scalar projection. Receipt metadata must come from the trusted loader.
// This does not verify a live table, grant access or bind the sealed archive.
const receipt='98da3e88995f0d109d8bdef46df4cd8d88ee16ed885ddef0bb9df866ad8fda2e';
export const historySource=Object.freeze({table:'wm_monday_history.snapshot_20261216',transferSha256:receipt});
const columns=new Map([
  ['18440106617',[
    ['year','color','Year'],['saleDate','date4','Sales Date'],
    ['historicalRep','status_1','Rep Name'],['systemSize','size','System Size'],
    ['retailer','dropdown','Retailer Name']
  ]],
  ['18440106270',[
    ['status','status','Grid Status'],['provider','dropdown_mkzdf6rq','Grid Provider'],
    ['approvalNumber','text_mkm18srn','Approval Number'],
    ['appliedDate','date4','Grid Applied Date'],['approvalDate','date','Approval Date']
  ]]
]);

export function historyFields(boardId){
  return columns.get(boardId).map(([name])=>name);
}

// The private reader must project before sending anything to the server.
export function projectedHistoryRow(boardId,row){
  if(!columns.has(boardId)||row?.board_id!==boardId||typeof row.item_id!=='string'||
    Object.keys(row).length!==3||!row.fields||typeof row.fields!=='object'||Array.isArray(row.fields))return false;
  const allowed=columns.get(boardId);
  return Object.keys(row.fields).every(id=>allowed.some(([,key])=>key===id));
}

function check(condition){
  if(!condition)throw Error('Archive detail unavailable.');
}

export function reviewMondayDetail(route,snapshot){
  try{
    const boardId=archiveBoard(route), itemId=route.id;
    check(typeof itemId==='string' && columns.has(boardId) &&
      snapshot.table===historySource.table && snapshot.transferSha256===receipt &&
      Array.isArray(snapshot.rows) && snapshot.rows.length===1);
    const [row]=snapshot.rows;
    check(row.board_id===boardId && row.item_id===itemId && row.fields &&
      typeof row.fields==='object' && [null,Object.prototype].includes(Object.getPrototypeOf(row.fields)) &&
      Object.keys(row.fields).length>0);
    const record={boardId,itemId};
    for(const [field,id,title] of columns.get(boardId)){
      const cell=Object.getOwnPropertyDescriptor(row.fields,id);
      if(!cell){record[field]=null;continue;}
      const pair=cell.value;
      check(Array.isArray(pair) && pair.length===2 && pair[0]===title && typeof pair[1]==='string');
      const raw=pair[1].trim();
      if(field==='year' && raw)check(/^[1-9]\d{3}$/.test(raw));
      const value=projectArchiveField(field,!raw?null:field==='year'?Number(raw):raw);
      check(!raw || value!==null);
      record[field]=value;
    }
    return record;
  }catch{throw Error('Archive detail unavailable.');}
}
