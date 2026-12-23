import {boundedTransport} from './hosted-access-runtime.mjs';
import {createAdminTransport,createDatabaseRpc,databaseConfig} from './hosted-access-db.mjs';
import {createCombinedProvider} from './hosted-combined-provider.mjs';

// The launcher validates the test project before passing only scoped settings.
export async function loadHostedProvider(config,settings,{stockCommand=null}={}){
  if(settings?.WORK_CRM_PROTECTED_READS!=='enabled')
    throw Error('The protected Work Management provider is unavailable.');
  const transport=boundedTransport(config.supabaseUrl,globalThis.fetch,8000);
  const auth=(path,options,readJson)=>transport(path,{...options,
    headers:{...options.headers,apikey:config.publishableKey}},readJson);
  const projectPlanning=settings.WORK_CRM_PROJECT_PLANNING==='enabled';
  const intake=settings.WORK_CRM_ACCOUNTS_INTAKE;
  if(![undefined,'enabled','disabled'].includes(intake)||(intake==='enabled'&&!projectPlanning))throw Error('Invalid Accounts intake configuration.');
  const rpc=createDatabaseRpc(databaseConfig(settings,config.projectRef,false),{projectPlanning});
  await rpc('readiness',[]);
  const archiveTrial=config.projectRef==='bbkgwqoigmznxirztkii'&&
    config.origin==='https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app';
  const adminTransport=archiveTrial&&settings.WORK_CRM_ADMIN_REVIEW==='enabled'
    ?createAdminTransport(databaseConfig(settings,config.projectRef,false),{enabled:true}):null;
  if(projectPlanning&&!archiveTrial)throw Error('Unexpected Projects preview.');
  const projectDb=projectPlanning?createAdminTransport(databaseConfig(settings,config.projectRef,false),{enabled:true}).db:null;
  if(stockCommand!==null&&(!archiveTrial||typeof stockCommand!=='function'))throw Error('Unexpected stock configuration.');
  const provider=createCombinedProvider({auth,rpc,projectDb,stockCommand,key:config.sessionKey,assignedInvoices:true,accounts:intake==='enabled',archiveTrial,adminTransport,
    systemsReview:!!adminTransport&&settings.WORK_CRM_SYSTEMS_REVIEW==='enabled',
    projectsSubmit:!!adminTransport&&settings.WORK_CRM_PROJECTS_SUBMIT==='enabled',
    jobInstructions:!!adminTransport&&settings.WORK_CRM_JOB_INSTRUCTION==='enabled'});
  if(!Object.hasOwn(provider,'nativeAccess')||provider.nativeAccess?.version!=='wm-native-active-v1'||
    provider.nativeAccess.archiveReads!==archiveTrial)throw Error('Incomplete protected Work Management provider.');
  return provider;
}
