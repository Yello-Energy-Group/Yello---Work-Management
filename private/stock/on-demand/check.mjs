import {generateKeyPair,SignJWT} from 'jose';
import {verifyWork} from './identity.mjs';
import {vercelStock} from '../../../scripts/review/stock-client.mjs';
import assert from 'node:assert/strict';
const {publicKey,privateKey}=await generateKeyPair('RS256');
const team='yello-energy-group',iss='https://oidc.vercel.com/'+team;
const claims={iss,sub:'owner:'+team+':project:yello-work-management:environment:preview',aud:'https://vercel.com/'+team,
 owner_id:'team_HwzO0aKWirdTSL3lJWudD9t1',project_id:'prj_MkdAVfXzjF9SKk0CL7qDzWIOr5Iy',deployment_id:'dpl_FictionalPreviewOnly01234',environment:'preview'};
const make=(overrides={})=>new SignJWT({...claims,...overrides}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('1m').sign(privateKey);
const keys=new Map([[iss,publicKey]]);
const pass=await make(),verify=t=>verifyWork(t,claims.deployment_id,keys);
assert.ok(await verify(pass)>Date.now());
for(const c of [{project_id:'different'},{deployment_id:'dpl_AnotherPreview0000000'},{environment:'production'},{owner_id:'other'},{aud:'other'}])
 await assert.rejects(verify(await make(c)));
const env={WORK_CRM_HOSTED_ORIGIN:'https://yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app',WORK_CRM_SUPABASE_PROJECT_REF:'bbkgwqoigmznxirztkii',
 VERCEL_ENV:'preview',VERCEL_DEPLOYMENT_ID:claims.deployment_id,VERCEL_PROJECT_ID:claims.project_id};
assert.throws(()=>vercelStock({...env,VERCEL_ENV:'production'}));
const old=globalThis.fetch;
let n=0;
try{
 globalThis.fetch=async(url,opts)=>{
  n++;assert.equal(url,'https://yello-work-stock-test-preview-yello-energy-group.vercel.app/v1/accounts-stock');
  assert.equal(opts.redirect,'error');assert.equal(opts.headers['x-work-identity'],pass);
  assert.equal(opts.headers['x-vercel-trusted-oidc-idp-token'],pass);
  assert.equal(opts.headers.cookie,undefined);assert.equal(opts.headers.authorization,undefined);
  assert.deepEqual(JSON.parse(opts.body),{check:'stock-v1'});
  return Response.json({state:'identity'});
 };
 const send=vercelStock(env),req={headers:{host:'yello-work-management-git-patrick-han-ba116d-yello-energy-group.vercel.app',cookie:'Fictional',authorization:'Fictional'}};
 await assert.rejects(send({check:'stock-v1'},req));
 req.headers['x-vercel-oidc-token']=pass;
 assert.equal((await send({check:'stock-v1'},req)).state,'identity');
 assert.equal(n,1);
}finally{globalThis.fetch=old}
console.log('PASS exact Work preview identity, independent project/environment/owner/deployment checks, one fixed destination, no session forwarding');
