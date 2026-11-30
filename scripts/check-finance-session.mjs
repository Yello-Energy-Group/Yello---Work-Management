import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import net from 'node:net';

const data=await mkdtemp(path.join(tmpdir(),'wm-finance-session-'));
const stub=path.join(data,'provider.mjs');
await writeFile(stub,`globalThis.fetch=async (input,options)=>{
  const url=new URL(input);
  if(url.origin!=='https://bbkgwqoigmznxirztkii.supabase.co')throw Error('Unexpected origin');
  const token=options.headers.Authorization?.split(' ')[1];
  if(url.pathname.endsWith('/token'))return Response.json({access_token:JSON.parse(options.body).email});
  if(url.pathname.endsWith('/user'))return Response.json({id:token});
  if(url.pathname.endsWith('/logout'))return new Response(null,{status:204});
  if(url.pathname.endsWith('/yello_qa_booked_payments'))return Response.json(token==='finance@example.test'?[{sale_id:'YEG-001262',invoice_no:'QA-INV-001',client_name:'Synthetic QA client',invoice_cents:125050,paid_cents:0}]:[]);
  if(url.pathname.endsWith('/yello_rep_memberships'))return Response.json(token==='rep@example.test'?[{display_name:'QA Rep'}]:[]);
  throw Error('Unexpected provider route');
};`);
const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
const origin='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['--import',pathToFileURL(stub).href,'scripts/serve.mjs'],{env:{...process.env,PORT:String(port),WORK_CRM_REVIEW_DATA_DIR:data,YELLO_APP_ORIGIN:origin,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',WORK_CRM_COLLECTION_RESEND_KEY:''},windowsHide:true,stdio:['ignore','pipe','inherit']});
try{
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server startup failed')})]);
  const get=(route,cookie='')=>fetch(origin+route,{headers:{cookie},redirect:'manual'});
  const login=async email=>{const r=await fetch(origin+'/auth/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({email,password:'dummy'}),redirect:'manual'});assert.equal(r.status,303);return r.headers.get('set-cookie').split(';')[0];};
  assert.equal((await get('/api/payments')).status,401);
  const finance=await login('finance@example.test');
  const list=await (await get('/api/payments',finance)).json();
  assert.equal(list.records[0].balance,125050);assert.equal(list.records[0].amounts.invoiceNo,'QA-INV-001');
  assert.equal((await get('/api/payments/YEG-001262',finance)).status,200);
  assert.equal((await get('/api/clients',finance)).status,403);
  assert.match(await (await get('/',finance)).text(),/Sign out/);
  const logout=await fetch(origin+'/auth/logout',{method:'POST',headers:{cookie:finance,Origin:origin},redirect:'manual'});
  assert.equal(logout.status,303);assert.equal((await get('/api/payments',finance)).status,401);
  const rep=await login('rep@example.test');
  assert.equal((await get('/api/payments',rep)).status,403);
  assert.equal((await get('/api/payments/YEG-001262',rep)).status,403);
  console.log('Finance read, rep access restrictions and sign-out passed using a simulated provider.');
}finally{if(child.exitCode===null){const ended=once(child,'exit');child.kill();await ended;}}
