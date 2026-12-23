import {stockClient} from './review/stock-client.mjs';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {readHostedConfig} from './hosted-config.mjs';
import {loadHostedProvider} from './hosted-provider.mjs';
import {createHostedServer,hostedProviderVersion} from './hosted-runtime.mjs';
import {createDisposableNativeCapability} from './hosted-access-runtime.mjs';

export async function startHostedWorkManagement(env,{disposable,financeFixture,tls}={}){
  const config=readHostedConfig(env);
  const stockCommand=stockClient(env,config);
  if(stockCommand!==null&&disposable)
    throw Error('Invalid private stock command.');
  if(financeFixture!==undefined&&(!disposable||financeFixture?.version!==hostedProviderVersion))
    throw Error('Explicit disposable Work Management Finance provider required.');
  let provider;
  if(disposable){
    const nativeAccess=createDisposableNativeCapability(env,disposable);
    provider=financeFixture?{...financeFixture,nativeAccess}:nativeAccess;
  }else{
    provider=await loadHostedProvider(config,{
      WORK_CRM_ADMIN_REVIEW:env.WORK_CRM_ADMIN_REVIEW,
      WORK_CRM_JOB_INSTRUCTION:env.WORK_CRM_JOB_INSTRUCTION,
      WORK_CRM_SYSTEMS_REVIEW:env.WORK_CRM_SYSTEMS_REVIEW,
      WORK_CRM_PROJECTS_SUBMIT:env.WORK_CRM_PROJECTS_SUBMIT,
      WORK_CRM_PROJECT_PLANNING:env.WORK_CRM_PROJECT_PLANNING,
      WORK_CRM_ACCOUNTS_INTAKE:env.WORK_CRM_ACCOUNTS_INTAKE,
      WORK_CRM_PROTECTED_READS:env.WORK_CRM_PROTECTED_READS,
      WORK_CRM_DB_HOST:env.WORK_CRM_DB_HOST,
      WORK_CRM_DB_PASSWORD:env.WORK_CRM_DB_PASSWORD,
      WORK_CRM_DB_TLS_CA:env.WORK_CRM_DB_TLS_CA
    },{stockCommand});
    if(provider?.version!==hostedProviderVersion)throw Error('Invalid protected Work Management provider.');
  }
  const server=createHostedServer(config,provider,{tls});
  const listening=once(server,'listening');
  server.listen(config.port,disposable?'127.0.0.1':'0.0.0.0');
  await listening;
  return server;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{await startHostedWorkManagement(process.env);}
  catch{
    console.error('Protected Work Management startup is unavailable.');
    process.exitCode=1;
  }
}
