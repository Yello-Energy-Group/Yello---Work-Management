import assert from 'node:assert/strict';
import {createCipheriv,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {batch} from './run.mjs';

const key=randomBytes(32),ref='bbkgwqoigmznxirztkii';
const env={WORK_CRM_HOSTED_ORIGIN:'https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app',
  WORK_CRM_SUPABASE_PROJECT_REF:ref,SUPABASE_URL:'https://'+ref+'.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_disposable_offline',
  WORK_CRM_SESSION_KEY:key.toString('base64url'),WORK_CRM_WORKER_PASSWORD:'fictional',
  WORK_CRM_DB_HOST:'db.'+ref+'.supabase.co'};
const cli=spawnSync(process.execPath,[fileURLToPath(new URL('./run.mjs',import.meta.url))],
  {env:{},encoding:'utf8'});
assert.equal(cli.status,1);
assert.equal(cli.stdout.trim(),'{"status":"unavailable"}');
assert.equal(cli.stderr,'');

function entry(){
  const id=randomBytes(32).toString('hex'),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(id));
  return {id,token:Buffer.concat([iv,cipher.update('fictional'),cipher.final(),cipher.getAuthTag()]).toString('base64url')};
}
let connections=0,attempts=0,failFinish=false;
const pending=[entry(),entry()];
const options={
  createClient(config){
    connections++;
    assert.equal(config.user,'wm_preview_worker');
    assert.equal(config.password,'fictional');
    return {end(){},begin:fn=>fn({typed:x=>x,async unsafe(sql,args){
      if(sql.startsWith('select pg_catalog.set_config'))return [];
      if(sql.includes('wm_access.wm_access_pending('))return [{overflow:false,payload:JSON.stringify(pending)}];
      assert.ok(sql.includes('wm_access.wm_access_finish('));
      if(failFinish)throw Error('fictional private failure');
      const index=pending.findIndex(x=>x.id===args[0]);
      assert.ok(index>=0);
      if(args[1]==='true')pending.splice(index,1);
      return [{acknowledged:true}];
    }})};
  },
  async fetch(url,init){
    assert.equal(url,env.SUPABASE_URL+'/auth/v1/logout?scope=local');
    assert.equal(init.headers.Authorization,'Bearer fictional');
    attempts++;
    return attempts===1?{ok:false,status:503}:{ok:true,status:204};
  }
};
for(const change of [{WORK_CRM_DB_PASSWORD:'web'},{WORK_CRM_WORKER_PASSWORD:''},{VERCEL:'1'},
  {WORK_CRM_HOSTED_ORIGIN:'https://other.invalid'},{SUPABASE_SERVICE_ROLE_KEY:'invalid'},
  {WORK_CRM_SUPABASE_PROJECT_REF:'other',SUPABASE_URL:'https://other.supabase.co',WORK_CRM_DB_HOST:'db.other.supabase.co'}]){
  assert.deepEqual(await batch({...env,...change},options),{status:'unavailable'});
}
assert.equal(connections,0);
assert.deepEqual(await batch(env,options),{status:'incomplete',leased:2,confirmed:1,unconfirmed:1});
failFinish=true;
assert.deepEqual(await batch(env,options),{status:'incomplete',leased:1,confirmed:0,unconfirmed:1});
failFinish=false;
assert.deepEqual(await batch(env,options),{status:'ok',leased:1,confirmed:1,unconfirmed:0});
assert.deepEqual(await batch(env,options),{status:'ok',leased:0,confirmed:0,unconfirmed:0});
assert.equal(attempts,4);
console.log('Private worker passed configuration isolation, mixed results, failed acknowledgement, recovery and idle checks.');
