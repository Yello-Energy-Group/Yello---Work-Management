import {pathToFileURL} from 'node:url';
import {readHostedConfig} from '../../scripts/hosted-config.mjs';
import {retireHostedAccess} from '../../scripts/hosted-access-runtime.mjs';

const origin='https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app';

export async function batch(env,options){
  try{
    if(env.WORK_CRM_DB_PASSWORD!==undefined||env.VERCEL||env.WORK_CRM_HOSTED_ORIGIN!==origin
      ||!env.WORK_CRM_WORKER_PASSWORD?.trim())throw Error();
    readHostedConfig(env);
    const result=await retireHostedAccess({...env,WORK_CRM_DB_PASSWORD:env.WORK_CRM_WORKER_PASSWORD},options);
    return {status:result.unconfirmed?'incomplete':'ok',...result};
  }catch{
    return {status:'unavailable'};
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const summary=await batch(process.env);
  console.log(JSON.stringify(summary));
  process.exitCode=summary.status==='ok'?0:1;
}
