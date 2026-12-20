import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {request as requestHttps} from 'node:https';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readHostedConfig} from './hosted-config.mjs';
import {createHostedServer} from './hosted-runtime.mjs';
import {parseNativeRoute,projectNativeRead,allowsNativeRole} from './native-read-routes.mjs';
import {recordedScheduling} from '../public/db-job-progress.js';

const financeAssets=['assigned-invoices.js','crm-standards.js','grid-model.js','grid.css','hosted-invoices.js','management.css','payment-display.js','payments.css','sales.css','styles.css'];
const assets=[...financeAssets,'db-app.js','db-index.html','db-invalidate.js','db-job-progress.js','db-routes.js','sales-management-policy.js','sidebar.js'];
const runtime=['assigned-invoices.mjs','hosted-access-app.mjs','hosted-access-db.mjs','hosted-access-provider.mjs','hosted-access-result.mjs','hosted-access-runtime.mjs','hosted-config.mjs','hosted-provider.mjs','hosted-runtime.mjs','hosted-sign-in.mjs','native-active-reader.mjs','native-archive-reader.mjs','native-order-projections.mjs','native-payment-projection.mjs','native-read-routes.mjs','protected-native-ui.mjs','request-error.mjs','serve-hosted.mjs'];
runtime.push('finance-binding.mjs','hosted-combined-provider.mjs');
runtime.push('hosted-history.mjs','hosted-document.mjs','review/monday-history-detail.mjs');
const serverPolicies=['admin-order-checklist.js','sale-submission-policy.js','order-review-policy.js','crossover-policy.js'];
runtime.push('admin-exchange.mjs','order-review-model.mjs','review-corrections.mjs','sale-submission.mjs');
runtime.push(...['preview-admin-document','preview-admin-order-store','preview-admin-private-store',
  'admin-review-action','admin-review','admin-selection','staff-grid','staff-stc','job-instruction','staff-accounts',
  'assigned-assessment','amendment-assessment','amendment-source','preview-bridge-intake','staff-inventory','stock-evidence','stock-register',
  'admin-order-store','bridge-intake','bridge-accounts','bridge-resolutions','bridge-staff','bridge-staff-events','staff-bridge-input','staff-systems','systems-interface'
].map(name=>'review/'+name+'.mjs'));
const sourceFiles=['package.json','package-lock.json',...[...assets,...serverPolicies].map(name=>'public/'+name),...runtime.map(name=>'scripts/'+name)];
const root=new URL('../',import.meta.url);
const read=async name=>(await readFile(new URL(name,root),'utf8')).replaceAll('\r\n','\n');
const context=(await read('.dockerignore')).trim().split('\n');
assert.deepEqual(context,['**','!.dockerignore','!Dockerfile.vercel','!package.json','!package-lock.json','!public','public/**',
  ...context.filter(line=>line.startsWith('!public/')),'!scripts','scripts/**',...context.filter(line=>line.startsWith('!scripts/'))]);
assert.deepEqual(context.filter(line=>line.startsWith('!')&&!['!.dockerignore','!Dockerfile.vercel','!public','!scripts'].includes(line)).map(line=>line.slice(1)).sort(),sourceFiles.toSorted());
const recipe=(await read('Dockerfile.vercel')).replace(/\\\n\s*/g,' ');
const copies=recipe.split('\n').filter(line=>line.startsWith('COPY ')).flatMap(line=>{
  assert.match(line,/^COPY --chown=node:node /);
  return line.split(/\s+/).slice(2,-1);
});
assert.deepEqual(copies.sort(),sourceFiles.toSorted());
assert.match(recipe,/^FROM node:22-bookworm-slim$/m);
assert.match(recipe,/apt-get install -y --no-install-recommends poppler-utils/);
assert.match(recipe,/^RUN npm ci --omit=dev --ignore-scripts$/m);
assert.match(recipe,/^ENV PORT=8080\nEXPOSE 8080\nUSER node\nCMD \["node", "scripts\/serve-hosted\.mjs"\]$/m);
const manifest=JSON.parse(await read('package.json'));
const lock=JSON.parse(await read('package-lock.json'));
assert.deepEqual(manifest.dependencies,{postgres:'4.2.0'});
assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies);
assert.equal(lock.packages['node_modules/postgres'].version,'4.2.0');
for(const from of assets.filter(name=>name.endsWith('.js'))){
  for(const [,dependency] of (await read('public/'+from)).matchAll(/^\s*(?:import|export) .+ from '\.\/([^']+)'/gm)){
    assert.ok(assets.includes(dependency),from+' dependency omitted from context');
  }
}
for(const from of sourceFiles.filter(name=>/\.m?js$/.test(name))){
  for(const [,dependency] of (await read(from)).matchAll(/(?:from |import\()['"](\.\.?\/[^'"]+)['"]/g)){
    const path=new URL(dependency,new URL(from,root)).href.slice(root.href.length);
    assert.ok(sourceFiles.includes(path),from+' dependency omitted from context');
  }
}
for(const [,path] of (await read('public/db-index.html')).matchAll(/(?:src|href)="\/([^"]+)"/g)){
  assert.ok(assets.includes(path),'Native HTML asset omitted from context');
}
assert.ok(!sourceFiles.some(name=>/fixture|\/tests\/|client-api|revocation-store|start-local|serve-native-hosted|sample-orders|client-model|admin-actions|bridge-action|bridge-evidence|staff-systems-store|systems-capture/i.test(name)));
for(const reader of ['bridge-staff-events','staff-bridge-input','staff-systems','systems-interface','staff-inventory','stock-evidence','stock-register'])await import('./review/'+reader+'.mjs');
console.log('Protected Docker context contains the explicit Finance and native read dependency graph, non-root launcher and locked dependency.');
if(process.argv.length===3&&process.argv[2]==='--package-only')process.exit(0);

if(process.argv[2]==='--jobpack-status'){
  const id='00000000-0000-4000-8000-000000000901';
  const job={id,saleId:'WM-SALE-903',sourceVersion:2,orderVersion:3,releaseCurrent:true,
    signed:{clientName:'Synthetic Job',ofpCents:0,products:[]}};
  const scheduled={...job,jobStatus:'Scheduled',jobFacts:[{kind:'schedule',sourceVersion:2,orderVersion:3}]};
  assert.equal(recordedScheduling(scheduled),'Scheduled');
  for(const change of [{releaseCurrent:false},{orderVersion:4},{sourceVersion:1},{jobFacts:[]},{jobStatus:'Install Booked'}])
    assert.equal(recordedScheduling({...scheduled,...change}),'Unavailable');
  for(const kind of ['Approved Submission','Management Approval Submission']){
    const data={count:1,records:[{...job,signed:{...job.signed,kind}}]};
    for(const suffix of ['?view=payment-facts','/'+id+'?view=payment-facts&sourceVersion=2&orderVersion=3']){
      const route=parseNativeRoute({method:'GET',url:'/api/clients'+suffix},'https://example.test');
      assert.equal(allowsNativeRole(route,'rep'),false);
      const result=await projectNativeRead(route,'management',data);
      const row=route.id?result.record:result.records[0];
      assert.equal(row.submission,kind);
      assert.equal(row.ofpCents,0);
      assert.ok(!Object.hasOwn(row,'paid'));
    }
  }
  for(const suffix of ['?view=jobpack','/'+id+'?view=jobpack&sourceVersion=2&orderVersion=3']){
    const route=parseNativeRoute({method:'GET',url:'/api/job-management'+suffix},'https://example.test');
    for(const role of ['rep','projects','finance'])assert.equal(allowsNativeRole(route,role),false);
    const read=overrides=>projectNativeRead(route,'management',{count:1,records:[{...job,...overrides}]});
    for(const jobStatus of ['Scheduled','Ready to Schedule','Install Booked','Ready for sign-off','Closed',null]){
      const output=await read({jobStatus});
      const row=route.id?output.record:output.records[0];
      assert.equal(row.scheduleStatus,['Scheduled','Ready to Schedule'].includes(jobStatus)?jobStatus:null);
      assert.ok(!Object.hasOwn(row,'bookedDate'));
    }
    await assert.rejects(read({releaseCurrent:false}));
    if(route.id)await assert.rejects(read({orderVersion:4}));
  }
  console.log('Jobpack list and detail verified for current release, exact version and Management scope.');
  process.exit(0);
}

const portProbe=createServer().listen(0,'127.0.0.1');
await once(portProbe,'listening');
const {port}=portProbe.address();
await new Promise((complete,reject)=>portProbe.close(error=>error?reject(error):complete()));
const origin='https://127.0.0.1:'+port;
const projectRef='bbkgwqoigmznxirztkii';
const appEnv={
  PORT:String(port),
  WORK_CRM_HOSTED_ORIGIN:origin,
  WORK_CRM_SUPABASE_PROJECT_REF:projectRef,
  SUPABASE_URL:'https://'+projectRef+'.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:'sb_publishable_SYNTHETIC_shapes_only',
  WORK_CRM_SESSION_KEY:Buffer.alloc(32,0x21).toString('base64url'),
};
const config=readHostedConfig(appEnv);
assert.equal(config.origin,origin);
assert.equal(config.port,port);
assert.equal(readHostedConfig({...appEnv,PORT:undefined}).port,8080);
assert.equal(config.sessionKey.length,32);
for(const invalid of [
  {PORT:'00080'},{PORT:'65536'},{PORT:'0'},{PORT:'0x50'},{PORT:'80\n'},{PORT:' 80'},
  {WORK_CRM_HOSTED_ORIGIN:'http://127.0.0.1'},{WORK_CRM_HOSTED_ORIGIN:origin+'/'},
  {WORK_CRM_HOSTED_ORIGIN:origin+'/app'},{WORK_CRM_HOSTED_ORIGIN:'https://user@127.0.0.1:'+port},
  {WORK_CRM_SUPABASE_PROJECT_REF:'synthetic-other-project'},{SUPABASE_URL:appEnv.SUPABASE_URL+'/'},
  {SUPABASE_PUBLISHABLE_KEY:'sb_secret_synthetic_only'},{SUPABASE_PUBLISHABLE_KEY:appEnv.SUPABASE_PUBLISHABLE_KEY+'\n'},
  {WORK_CRM_SESSION_KEY:appEnv.WORK_CRM_SESSION_KEY+'='},{WORK_CRM_SESSION_KEY:'invalid'},
  {SUPABASE_SERVICE_ROLE_KEY:'synthetic-denied'},{WORK_CRM_SUPABASE_SECRET_KEY:'synthetic-denied'},
  {DATABASE_URL:'synthetic-denied'},{YELLO_APP_ORIGIN:origin},{WORK_CRM_QA_MEMBER_ID:'synthetic-denied'},
  {WORK_CRM_REVIEW_DATA_DIR:'synthetic-denied'},{WORK_CRM_GRID_HISTORY_SNAPSHOT:'synthetic-denied'},
  {WORK_CRM_PAYMENT_EXAMPLES_PATH:'synthetic-denied'},{WORK_CRM_SALE_SUBMISSIONS_PATH:'synthetic-denied'},
]){
  assert.throws(()=>readHostedConfig({...appEnv,...invalid}));
}
assert.throws(()=>createHostedServer(config,{version:'unsupported'}));

const work=await mkdtemp(join(tmpdir(),'wm-protected-context-'));
const file=filename=>join(work,filename);
const own={
  sale_id:'YEG-002001',client_name:'Synthetic Finance Client',booked_date:'2026-06-09',completed_date:null,
  invoice_no:'SYNTHETIC-OWN-001',due_date:'2026-12-31',invoice_cents:125050,paid_cents:0,email:'PRIVATE-FIELD-CANARY',
};
const missing={...own,sale_id:'YEG-002002',invoice_no:'SYNTHETIC-NO-DUE',due_date:null,invoice_cents:null,paid_cents:null};
const foreign={...own,sale_id:'WM-SALE-903',invoice_no:'SYNTHETIC-OTHER',client_name:'Outside assignment'};
const invoicePath='/api/assigned-invoices';
const invoiceUrl=invoicePath+'/'+own.sale_id;
const nativeHash='/#payment-management/assigned-invoices';
const accounts=new Map([
  ['finance@example.test',{actorId:'finance-a',role:'finance',rows:[own,missing]}],
  ['other@example.test',{actorId:'finance-b',role:'finance',rows:[foreign]}],
  ['empty@example.test',{actorId:'finance-c',role:'finance',rows:[]}],
  ['sales@example.test',{actorId:'sales-a',role:'rep',rows:[]}],
]);
const sessions=new Map();
const reads=[];
let signInCalls=0;
const password='synth-login-only';
let mode;
const provider={
  version:'wm-hosted-provider-v1',
  async signIn(input){
    signInCalls++;
    assert.deepEqual(Object.keys(input).sort(),['email','password']);
    if(mode==='login-outage')throw Error('PRIVATE-PROVIDER-CANARY');
    if(input.password!==password||!accounts.has(input.email))return {status:'denied'};
    const sessionId=randomBytes(32).toString('base64url');
    sessions.set(sessionId,accounts.get(input.email));
    return {status:'authenticated',sessionId};
  },
  async verifySession(sessionId){
    if(mode==='session-outage')throw Error('PRIVATE-PROVIDER-CANARY');
    const actor=sessions.get(sessionId);
    return actor?{status:'verified',actorId:actor.actorId,role:actor.role}:{status:'unauthenticated'};
  },
  async revokeSession(sessionId){
    if(mode==='revoke-outage')throw Error('PRIVATE-PROVIDER-CANARY');
    sessions.delete(sessionId);
    return {status:'revoked'};
  },
  async readAssignedInvoices(input){
    reads.push(input);
    const actor=sessions.get(input.sessionId);
    if(!actor)return {status:'unauthenticated'};
    assert.equal(actor.actorId,input.actorId);
    if(mode==='role-transition')actor.role='rep';
    if(actor.role!=='finance')return {status:'denied'};
    if(mode==='read-outage')throw Error('PRIVATE-PROVIDER-CANARY');
    if(mode==='foreign-response')return {status:'ok',rows:[foreign]};
    if(mode==='duplicate-response')return {status:'ok',rows:[own,own]};
    if(mode==='malformed-field')return {status:'ok',rows:[{...own,client_name:{secret:'PRIVATE-FIELD-CANARY'}}]};
    return {status:'ok',rows:actor.rows.filter(row=>!input.saleId||row.sale_id===input.saleId)};
  },
};

let server;
try{
  const marker=file('listen-attempted');
  const observer=file('startup-observer.mjs');
  await writeFile(observer,"import {Server} from 'node:net';\nimport {writeFileSync} from 'node:fs';\n"+
    "Server.prototype.listen=function(){writeFileSync("+JSON.stringify(marker)+",'unexpected');throw Error();};\n");
  const launcher=fileURLToPath(new URL('scripts/serve-hosted.mjs',root));
  for(const env of [{},appEnv,{...appEnv,SUPABASE_SERVICE_ROLE_KEY:'synthetic-denied'}]){
    const child=spawnSync(process.execPath,['--import',pathToFileURL(observer).href,launcher],{cwd:work,env,encoding:'utf8',timeout:5000});
    assert.ifError(child.error);
    assert.equal(child.status,1);
    assert.equal(child.stdout,'');
    assert.equal(child.stderr,'Protected Work Management startup is unavailable.\n');
    assert.deepEqual(await readdir(work),['startup-observer.mjs']);
  }
  console.log('Normal executable refused invalid config and unavailable provider before any socket bind or local state creation.');

  const cert=spawnSync(process.env.WM_SYNTHETIC_OPENSSL||'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',file('tls.key'),'-out',file('tls.crt')],{encoding:'utf8',timeout:5000});
  assert.ifError(cert.error);
  assert.equal(cert.status,0);
  const tls={key:await readFile(file('tls.key')),cert:await readFile(file('tls.crt'))};
  server=createHostedServer(config,provider,{tls});
  server.listen(config.port,'127.0.0.1');
  await once(server,'listening');
  assert.equal(server.address().address,'127.0.0.1');
  const request=(path,{method='GET',headers={},body}={})=>new Promise((complete,reject)=>{
    const req=requestHttps(origin+path,{method,headers:{...headers,...(body!==undefined?{'Content-Length':Buffer.byteLength(body)}:{})},
      rejectUnauthorized:false,agent:false},response=>{
      const buffers=[];
      response.on('data',chunk=>buffers.push(chunk));
      response.on('end',()=>complete({status:response.statusCode,headers:response.headers,body:Buffer.concat(buffers).toString()}));
      response.on('error',reject);
    });
    req.on('error',reject);
    req.end(body);
  });
  const form=(path,body,headers={})=>request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...headers},body});
  const credentials=(email,secret=password)=>new URLSearchParams({email,password:secret}).toString();
  const login=async email=>{
    const response=await form('/auth/login',credentials(email));
    assert.equal(response.status,303);
    assert.equal(response.headers.location,'/');
    const [cookie]=response.headers['set-cookie'];
    assert.match(cookie,/^__Host-wm-session=[A-Za-z0-9_-]+; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
    return cookie.split(';')[0];
  };
  const get=(path,cookie)=>request(path,{headers:cookie?{Cookie:cookie}:{}});
  const expect=async (result,status)=>{
    const response=await result;
    assert.equal(response.status,status);
    assert.equal(response.headers['cache-control'],'private, no-store');
    assert.doesNotMatch(response.body,/PRIVATE-(?:FIELD|PROVIDER)-CANARY|clients\.json|Local shell|No live job data connected/);
    return response;
  };

  assert.equal((await expect(get('/'),303)).headers.location,'/auth/login');
  await expect(get('/auth/login'),200);
  for(const path of [invoicePath,invoiceUrl,'/assigned-invoices.js','/api/job-management'])await expect(get(path),401);
  await expect(request('/',{headers:{Host:'wrong.invalid','X-Forwarded-Host':config.host}}),400);
  await expect(request('/auth/login',{headers:{'X-Forwarded-Host':'wrong.invalid','X-Forwarded-Proto':'http'}}),200);
  await expect(form('/auth/login',credentials('finance@example.test'),{Origin:'https://wrong.invalid','X-Forwarded-Proto':'https'}),403);
  await expect(request('/auth/login',{method:'POST',body:credentials('finance@example.test')}),403);
  for(const body of [credentials('finance@example.test')+'&email=other@example.test',
    credentials('finance@example.test')+'&role=finance', 'email=%GG&password='+password,'x'.repeat(4097)]){
    await expect(form('/auth/login',body),400);
  }
  await expect(form('/auth/login',credentials('finance@example.test'),{'Content-Type':'text/plain'}),400);
  const expectLoginError=async (body,error,status)=>{
    const response=await expect(form('/auth/login',body),303);
    assert.equal(response.headers.location,'/auth/login?error='+error);
    await expect(get(response.headers.location),status);
  };
  await expectLoginError(credentials('invalid','wrong'),'invalid',400);
  await expectLoginError(credentials('finance@example.test','wrong'),'denied',401);
  mode='login-outage';
  await expectLoginError(credentials('finance@example.test'),'unavailable',503);
  mode=undefined;

  const finance=await login('finance@example.test');
  const other=await login('other@example.test');
  const empty=await login('empty@example.test');
  const sales=await login('sales@example.test');
  const shell=(await expect(get('/',finance),200)).body;
  assert.deepEqual([...shell.matchAll(/href="([^"]+\.css)"/g)].map(m=>m[1]),['/invoice-styles.css']);
  assert.match(shell,/Loading assigned invoices/);
  await expect(get('/invoice-styles.css'),401);
  await expect(get('/invoice-styles.css',sales),403);
  const styles=(await expect(get('/invoice-styles.css',finance),200)).body;
  assert.equal(styles.replaceAll('\r\n','\n'),(await Promise.all(
    ['styles','sales','grid','management','payments'].map(name=>read('public/'+name+'.css')))).join('\n'));
  const list=JSON.parse((await expect(get(invoicePath,finance),200)).body);
  assert.equal(list.readOnly,true);
  assert.deepEqual(list.records.map(row=>row.saleId),[own.sale_id,missing.sale_id]);
  assert.deepEqual(list.records.map(row=>row.amounts.dueDate),[own.due_date,null]);
  assert.equal(list.records[0].paid,0);
  assert.equal(Object.hasOwn(list.records[0],'balance'),false);
  const detail=JSON.parse((await expect(get(invoiceUrl,finance),200)).body);
  assert.deepEqual(detail.record,list.records[0]);
  assert.deepEqual(reads.at(-1),{sessionId:finance.slice(finance.indexOf('=')+1),actorId:'finance-a',saleId:own.sale_id});
  await expect(get(invoiceUrl,other),404);
  await expect(get(invoicePath+'/'+foreign.sale_id,other),200);
  await expect(get(invoicePath+'/'+foreign.sale_id,finance),404);
  await expect(get(invoicePath+'/YEG-999999',finance),404);
  await expect(get(invoicePath+'/YEG-123',finance),404);
  await expect(get(invoicePath+'/WM-SALE-9030',other),404);
  await expect(get(invoicePath+'/WM-LEAD-903',other),404);
  assert.deepEqual(JSON.parse((await expect(get(invoicePath,empty),200)).body),{records:[],readOnly:true});
  for(const route of ['/',invoicePath,invoiceUrl,'/assigned-invoices.js'])await expect(get(route,sales),403);
  for(const route of ['/api/job-management','/api/job-workspace/YEG-002001','/api/clients','/api/grid-approvals/history/13556013267',
    '/api/completed-projects/13556013267','/qa/jobs','/projects','/job-management'])await expect(get(route,finance),503);
  for(const route of ['/api/finance-write','/app.js','/payments.js','/sample-orders.js','/scripts/serve.mjs','/.env','/api/payments'])await expect(get(route,finance),404);
  for(const asset of financeAssets)await expect(get('/'+asset,finance),200);
  await expect(get('/db-app.js',finance),404);
  assert.equal((await expect(request('/hosted-invoices.js',{method:'HEAD',headers:{Cookie:finance}}),200)).body,'');
  const beforeMutation=reads.length;
  for(const route of ['/api/roster-exceptions','/api/jobpack-day-reasons']){
    await expect(get(route),404);
    await expect(get(route,finance),404);
    await expect(form(route,'synthetic-schedule-write',{'Cookie':finance}),404);
  }
  await expect(form(invoiceUrl,'',{'Cookie':finance}),405);
  await expect(form('/api/job-management','',{'Cookie':finance}),405);
  await expect(form('/api/job-workspace/YEG-002001','',{'Cookie':finance}),405);
  assert.equal(reads.length,beforeMutation);

  await expect(get(invoiceUrl,finance+'; '+other),401);
  await expect(get(invoiceUrl,'__Host-wm-session='+randomBytes(32).toString('base64url')),401);
  for(const failure of ['foreign-response','duplicate-response','malformed-field','read-outage','session-outage']){
    mode=failure;
    await expect(get(invoiceUrl,finance),503);
  }
  const actor=accounts.get('finance@example.test');
  actor.role='rep';
  mode=undefined;
  await expect(get(invoiceUrl,finance),403);
  actor.role='finance';
  mode='role-transition';
  await expect(get(invoiceUrl,finance),403);
  mode=undefined;
  await expect(get(invoiceUrl,finance),403);
  actor.role='finance';
  await expect(get(invoiceUrl,finance),200);

  await expect(get('/auth/logout',finance),405);
  await expect(form('/auth/logout','',{Cookie:finance+'; '+other}),400);
  await expect(form('/auth/logout','',{Cookie:finance,Origin:'https://wrong.invalid'}),403);
  mode='revoke-outage';
  const failedLogout=await expect(form('/auth/logout','',{Cookie:finance}),303);
  assert.equal(failedLogout.headers.location,'/auth/logout/retry');
  assert.equal(failedLogout.headers['set-cookie'],undefined);
  assert.match((await expect(get(failedLogout.headers.location,finance),503)).body,/Sign-out could not be confirmed/);
  await expect(get(invoiceUrl,finance),200);
  mode=undefined;
  const logout=await expect(form('/auth/logout','',{Cookie:finance}),303);
  assert.equal(logout.headers.location,'/auth/login');
  assert.deepEqual(logout.headers['set-cookie'],['__Host-wm-session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0']);
  for(const path of [invoicePath,invoiceUrl,'/assigned-invoices.js'])await expect(get(path,finance),401);
  assert.equal((await expect(get('/',finance),303)).headers.location,'/auth/login');
  await expect(get(invoicePath+'/'+foreign.sale_id,other),200);
  console.log('HTTPS verified strict Host and Origin, protected list/detail/assets, exact assignment, role expiry at read, outages and revoked cookie replay.');

  const {WM_QA_PLAYWRIGHT,WM_QA_CHROMIUM}=process.env;
  assert.ok(WM_QA_PLAYWRIGHT&&WM_QA_CHROMIUM,'Set the Playwright ESM and Chromium executable paths.');
  const {chromium}=await import(pathToFileURL(resolve(WM_QA_PLAYWRIGHT)).href);
  const browser=await chromium.launch({executablePath:WM_QA_CHROMIUM,headless:true,ignoreDefaultArgs:['--disable-back-forward-cache']});
  try{
    const newPage=async ()=>{
      const context=await browser.newContext({ignoreHTTPSErrors:true});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      return context.newPage();
    };
    const submitForm=async (page,label,path)=>{
      const [submission]=await Promise.all([
        page.waitForResponse(response=>response.url()===origin+path&&response.request().method()==='POST'),
        page.getByRole('button',{name:label}).click(),
      ]);
      assert.equal(submission.status(),303);
      assert.equal((await submission.request().allHeaders()).origin,origin);
    };
    const browserLogin=async (page,email)=>{
      await page.goto(origin+nativeHash);
      await page.getByRole('heading',{name:'Work Management sign-in'}).waitFor();
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(password);
      await submitForm(page,'Sign in','/auth/login');
    };

    const invalid=await newPage();
    await invalid.goto(origin+'/auth/login');
    await invalid.getByLabel('Email').fill('finance@example.test');
    await invalid.getByLabel('Password').fill('incorrect');
    const beforeDenial=signInCalls;
    await submitForm(invalid,'Sign in','/auth/login');
    await invalid.getByText('Sign-in was denied.').waitFor();
    assert.equal(invalid.url(),origin+'/auth/login?error=denied');
    await invalid.reload();
    await invalid.getByText('Sign-in was denied.').waitFor();
    assert.equal(signInCalls,beforeDenial+1);

    const page=await newPage();
    await browserLogin(page,'finance@example.test');
    await page.getByRole('heading',{name:'Assigned Invoices'}).waitFor();
    const browserCookie=(await page.context().cookies(origin)).find(cookie=>cookie.name==='__Host-wm-session');
    assert.ok(browserCookie?.httpOnly&&browserCookie.secure);
    assert.equal(browserCookie.sameSite,'Strict');
    const exactBrowserCookie=browserCookie.name+'='+browserCookie.value;
    await expect(get(invoiceUrl,exactBrowserCookie),200);
    const count=page.locator('.pm-count');
    assert.equal(await count.textContent(),'2 of 2 assigned invoices');
    await page.getByLabel('Invoice due month').selectOption({label:'December 2026'});
    await page.getByRole('button',{name:'Submit'}).click();
    assert.equal(await count.textContent(),'1 of 2 assigned invoices');
    assert.match(await page.locator('tbody').textContent(),/31 December 2026/);
    await page.getByLabel('Invoice due month').selectOption({label:'No due date recorded'});
    await page.getByRole('button',{name:'Submit'}).click();
    assert.equal(await count.textContent(),'1 of 2 assigned invoices');
    assert.equal(await page.locator('tbody tr td:nth-child(6)').textContent(),'—');
    await page.getByRole('row').filter({hasText:missing.sale_id}).getByRole('link').click();
    await page.getByRole('heading',{name:'Assigned Invoice',exact:true}).waitFor();
    assert.equal(page.url(),origin+nativeHash+'/'+missing.sale_id);
    assert.doesNotMatch(await page.locator('#module-panel').textContent(),/Balance|SYNTHETIC-OWN-001/);
    await page.goto(origin+nativeHash+'/'+foreign.sale_id);
    await page.getByText('Assigned invoice not found.').waitFor();
    await page.goto(origin+'/#job-management');
    await page.getByText('This Work Management reader is unavailable.').waitFor();
    mode='read-outage';
    await page.goto(origin+nativeHash);
    await page.getByText('Assigned invoices are temporarily unavailable.').waitFor();
    mode=undefined;
    await page.goto(origin+nativeHash+'/'+own.sale_id);
    await page.getByText(own.invoice_no,{exact:true}).waitFor();

    const lifecycle=await page.evaluate(()=>{
      dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
      return document.querySelector('#module-panel').textContent;
    });
    assert.equal(lifecycle,'');
    await Promise.all([
      page.waitForEvent('framenavigated',frame=>frame===page.mainFrame()),
      page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))),
    ]);
    await page.getByText(own.invoice_no,{exact:true}).waitFor();

    await submitForm(page,'Sign out','/auth/logout');
    await page.getByRole('heading',{name:'Work Management sign-in'}).waitFor();
    assert.equal((await page.context().cookies(origin)).some(cookie=>cookie.name==='__Host-wm-session'),false);
    await expect(get(invoiceUrl,exactBrowserCookie),401);
    await page.goBack({waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'Work Management sign-in'}).waitFor();
    assert.equal(await page.getByText(own.invoice_no,{exact:true}).count(),0);
    await page.goto(origin+nativeHash+'/'+own.sale_id);
    await page.getByRole('heading',{name:'Work Management sign-in'}).waitFor();
    assert.equal(await page.getByText(own.invoice_no,{exact:true}).count(),0);

    const denied=await newPage();
    await browserLogin(denied,'sales@example.test');
    await denied.getByText('Finance access is required.').waitFor();
    assert.equal(await denied.getByRole('heading',{name:'Assigned Invoices'}).count(),0);
    const deniedCookie=(await denied.context().cookies(origin)).find(cookie=>cookie.name==='__Host-wm-session');
    await expect(get(invoiceUrl,deniedCookie.name+'='+deniedCookie.value),403);
    const nothing=await newPage();
    await browserLogin(nothing,'empty@example.test');
    await nothing.getByText('0 of 0 assigned invoices').waitFor();
    console.log('Chromium verified native Finance search/counts and detail, empty and denied UI, page lifecycle, logout and Back reopening.');
  }finally{await browser.close();}
}finally{
  if(server?.listening)await new Promise((complete,reject)=>server.close(error=>error?reject(error):complete()));
  await rm(work,{recursive:true,force:true});
}
