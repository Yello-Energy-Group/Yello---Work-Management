import {createNativeActiveReader} from './native-active-reader.mjs';
import {parseNativeRoute} from './native-read-routes.mjs';
import {readHostedConfig} from './hosted-config.mjs';
import {hostedAccessApp} from './hosted-access-app.mjs';
import {createDatabaseRpc,databaseConfig,maxJsonReplyBytes} from './hosted-access-db.mjs';
import {createHostedAccessProvider,unavailable} from './hosted-access-provider.mjs';

const broadCredentials=['WORK_CRM_SUPABASE_SECRET_KEY','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY'];

function runtimeConfig(env,worker){
  const value=env.WORK_CRM_HOSTED_ORIGIN;
  const project=env.SUPABASE_URL,ref=env.WORK_CRM_SUPABASE_PROJECT_REF;
  const publishable=env.SUPABASE_PUBLISHABLE_KEY;
  const key=Buffer.from(env.WORK_CRM_SESSION_KEY||'','base64url');
  let origin;
  try{origin=new URL(value);}catch{}
  if(origin?.protocol!=='https:'||origin.origin!==value||!/^[a-z0-9]{1,63}$(?![\s\S])/.test(ref||'')
    ||project!=='https://'+ref+'.supabase.co'||!(/^sb_publishable_[A-Za-z0-9_-]+$/).test(publishable||'')
    ||broadCredentials.some(name=>env[name])||key.length!==32
    ||key.toString('base64url')!==env.WORK_CRM_SESSION_KEY){
    throw Error('Invalid hosted Work Management configuration.');
  }
  return {origin,project,publishable,key,db:databaseConfig(env,ref,worker)};
}

export function boundedTransport(project,request,timeoutMs){
  if(typeof request!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>2147483647){
    throw Error('Invalid hosted Work Management transport.');
  }
  return async (path,options,readJson)=>{
    const binary=readJson==='document';
    if(binary&&(!/^\/storage\/v1\/object\/authenticated\/wm-private-sample-20261216\/\d{4}\.(pdf|jpg|png)$/.test(path)||
      options.method!=='GET'))throw unavailable();
    const limit=binary?4800000:maxJsonReplyBytes;
    const controller=new AbortController();
    const expires=performance.now()+timeoutMs;
    let timer,reader;
    function abortExchange(){
      if(reader)void reader.cancel().catch(()=>{});
      controller.abort();
    }
    function requireTime(){
      controller.signal.throwIfAborted();
      if(performance.now()>=expires){
        abortExchange();
        throw unavailable();
      }
    }
    async function discard(response){
      try{await response?.body?.cancel();}catch{}
    }
    async function exchange(){
      const response=await request(project+path,{...options,redirect:'error',cache:'no-store',
        credentials:'omit',signal:controller.signal});
      try{requireTime();}catch(error){
        void discard(response);
        throw error;
      }
      if(!Number.isInteger(response?.status)||response.status<200||response.status>599
        ||response.ok!==(response.status<300)){
        await discard(response);
        throw unavailable();
      }
      const {status,ok}=response;
      if(binary&&!ok&&response.body){
        // Discard vendor text, object paths and identifiers. Return a fixed category only.
        const stream=response.body.getReader();
        try{
          const {value}=await stream.read();
          const text=new TextDecoder().decode(value?.subarray(0,4096));
          const reason=/permission denied|insufficient privilege/i.test(text)?'permissions':
            /NoSuchBucket|bucket not found/i.test(text)?'bucket':
            /NoSuchKey|object not found|not_found/i.test(text)?'object':
            /invalid.?jwt|invalid.?token|jwt expired/i.test(text)?'identity':
            /database|query|schema/i.test(text)?'database':'unknown';
          requireTime();
          return {status,ok,reason};
        }finally{void stream.cancel().catch(()=>{});}
      }
      if(!ok||!readJson){
        await discard(response);
        requireTime();
        return {status,ok};
      }
      reader=response.body.getReader();
      let buffer=Buffer.alloc(0),bytes=0;
      try{
        while(true){
          const {done,value}=await reader.read();
          requireTime();
          if(done)break;
          if(!(value instanceof Uint8Array)||value.byteLength>limit-bytes){
            abortExchange();
            throw unavailable();
          }
          if(!value.byteLength)continue;
          const end=bytes+value.byteLength;
          if(end>buffer.length){
            const capacity=Math.min(limit,Math.max(1024,end,buffer.length*2));
            const next=Buffer.allocUnsafe(capacity);
            buffer.copy(next,0,0,bytes);
            buffer=next;
          }
          buffer.set(value,bytes);
          bytes=end;
        }
        const body=binary?buffer.subarray(0,bytes):JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,bytes)));
        requireTime();
        return {status,ok,body};
      }finally{
        reader.releaseLock();
        reader=undefined;
      }
    }
    try{
      const deadline=new Promise((_,reject)=>{
        timer=setTimeout(()=>{
          reject(unavailable());
          abortExchange();
        },timeoutMs);
      });
      return await Promise.race([deadline,exchange()]);
    }catch{throw unavailable();}
    finally{clearTimeout(timer);}
  };
}

function composeRuntime(config,{fetch:request,createClient,timeoutMs=8000},nativeReader){
  const offline=nativeReader!==undefined;
  const exchange=boundedTransport(config.project,request,timeoutMs);
  const auth=(path,options,readJson)=>exchange(path,{...options,
    headers:{...options.headers,apikey:config.publishable}},readJson);
  const rpc=createDatabaseRpc(config.db,{createClient,timeoutMs,offline});
  return {origin:config.origin,provider:createHostedAccessProvider({auth,rpc,key:config.key,nativeReader})};
}

function runtime(env,worker,{fetch:request=globalThis.fetch,createClient,timeoutMs}={}){
  return composeRuntime(runtimeConfig(env,worker),{fetch:request,createClient,timeoutMs});
}

export function createHostedAccessRuntime(env,options){
  const {origin,provider}=runtime(env,false,options);
  return hostedAccessApp(origin,provider);
}

const disposableHandlers=new WeakMap();
const disposableArchives=new WeakMap();

export function createDisposableAccessHttp(dispatch){
  if(typeof dispatch!=='function')throw Error('Disposable Work Management dispatcher required.');
  const fixture=Object.freeze(Object.create(null));
  disposableHandlers.set(fixture,dispatch);
  return fixture;
}

export function createDisposableArchiveReader(adapter){
  if(typeof adapter?.authorize!=='function'||typeof adapter?.read!=='function')
    throw Error('Explicit disposable Work Management archive reader required.');
  const fixture=Object.freeze(Object.create(null));
  disposableArchives.set(fixture,Object.freeze({authorize:adapter.authorize,read:adapter.read}));
  return fixture;
}

export function createDisposableNativeCapability(env,options){
  const dispatch=disposableHandlers.get(options?.httpFixture);
  if(!env||!dispatch||Object.hasOwn(options,'fetch')||typeof options.createClient!=='function')
    throw Error('Explicit disposable Work Management dependencies required.');
  const config=readHostedConfig(env);
  if(env.WORK_CRM_DB_HOST!=='db.'+config.projectRef+'.supabase.co')
    throw Error('Invalid native Work Management database destination.');
  databaseConfig(env,config.projectRef,false);
  // Validate the expected contract, then pass only disposable destinations to adapters.
  const {origin,sessionKey}=config;
  const offlineConfig={origin:new URL(origin),project:'https://wm-http-rehearsal.invalid',
    publishable:'sb_publishable_disposable_rehearsal',key:sessionKey,
    db:{host:'wm-db-rehearsal.invalid',port:1,user:'wm_preview_app',role:'wm_preview_app',password:'disposable-only'}};
  // The disposable handler receives a route description, never a Fetch URL or Request.
  const request=(target,options)=>{
    const url=new URL(target);
    const route=Object.freeze({__proto__:null,path:url.pathname+url.search});
    return dispatch(route,options);
  };
  const {createClient,timeoutMs,archiveFixture}=options;
  const archiveReader=disposableArchives.get(archiveFixture);
  if(archiveFixture!==undefined&&!archiveReader)throw Error('Explicit disposable Work Management archive reader required.');
  const reader=dependencies=>createNativeActiveReader({...dependencies,archiveReader});
  const {provider}=composeRuntime(offlineConfig,{fetch:request,createClient,timeoutMs},reader);
  return {version:'wm-native-active-v1',signIn:provider.signIn,signOut:provider.signOut,
    readNative:provider.readNative,assignedInvoices:true,...(archiveReader&&{archiveReads:true})};
}

export function createNativeAccessRuntime(env,options){
  const capability=createDisposableNativeCapability(env,options);
  return hostedAccessApp(new URL(env.WORK_CRM_HOSTED_ORIGIN),capability,{nativeRoute:parseNativeRoute});
}

export async function retireHostedAccess(env,options){
  return runtime(env,true,options).provider.retrySignOut();
}
