import {readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const boardId='18440106270';
const file=process.env.WORK_CRM_GRID_APPROVALS_SNAPSHOT
  ||join(tmpdir(),'pylon-work-management',`grid-approvals-${boardId}.json`);

export async function readGridApprovals(){
  let snapshot;
  try{snapshot=JSON.parse(await readFile(file,'utf8'));}
  catch(error){if(error.code==='ENOENT')return null;throw Error('Could not read the Grid & Net Approvals snapshot.');}
  if(snapshot.board?.id!==boardId||!Array.isArray(snapshot.board.columns)||!Array.isArray(snapshot.items)
    ||!snapshot.board.columns.some(column=>column.id==='text_mm99a7ws'&&column.title==='NMI')
    ||snapshot.items.some(item=>!/^\d+$/.test(item.id)||!item.column_values)
    ||new Set(snapshot.items.map(item=>item.id)).size!==snapshot.items.length){
    throw Error('The Grid & Net Approvals snapshot failed source validation.');
  }
  return snapshot;
}
