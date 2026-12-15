import {readFile} from 'node:fs/promises';
import {createServer as createHttpServer} from 'node:http';
import {createServer as createHttpsServer} from 'node:https';
import {isAssignedInvoiceId,projectAssignedInvoices} from './assigned-invoices.mjs';
import {hostedAccessApp} from './hosted-access-app.mjs';
import {parseNativeRoute} from './native-read-routes.mjs';
import {createProtectedNativeUi} from './protected-native-ui.mjs';

const cookieName='__Host-wm-session';
const cookieAttributes='Path=/; Secure; HttpOnly; SameSite=Strict';
const formLimit=4096;
const restrictedRoutes=/^\/(?:api\/(?:job-management|job-workspace|clients|rep-clients|activity|completed-projects|grid-approvals\/history)|qa\/jobs)(?:\/[\w-]+)?$/;
const unavailableWorkspaces=new Set(['/projects','/project-management','/job-management','/release-inbox',
  '/sales-management','/current-sales-orders','/grid-management','/grid-history','/completed-sales']);
const invoiceApi='/api/assigned-invoices';
export const hostedProviderVersion='wm-hosted-provider-v1';
const providerMethods=['signIn','verifySession','revokeSession','readAssignedInvoices'];
const loginErrors=new Map([
  ['/auth/login?error=invalid',[400,'Enter a valid email and password.']],
  ['/auth/login?error=denied',[401,'Sign-in was denied.']],
  ['/auth/login?error=unavailable',[503,'Sign-in is temporarily unavailable.']],
]);
const assets=new Map([
  ['/hosted-invoices.js','text/javascript; charset=utf-8'],
  ['/assigned-invoices.js','text/javascript; charset=utf-8'],
  ['/payment-display.js','text/javascript; charset=utf-8'],
  ['/crm-standards.js','text/javascript; charset=utf-8'],
  ['/grid-model.js','text/javascript; charset=utf-8'],
  ['/styles.css','text/css; charset=utf-8'],
  ['/sales.css','text/css; charset=utf-8'],
  ['/grid.css','text/css; charset=utf-8'],
  ['/management.css','text/css; charset=utf-8'],
  ['/payments.css','text/css; charset=utf-8'],
]);
// Finance assets each require a live session read. Keep the initial stylesheet
// fan-out to one request so the module graph stays within the four RPC slots.
const financeStyles=[...assets].filter(([,type])=>type.startsWith('text/css')).map(([path])=>path);
const bundlePath='/invoice-styles.css';
assets.set(bundlePath,'text/css; charset=utf-8');
const securityHeaders={
  'Cache-Control':'private, no-store',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy':'same-origin',
  'X-Content-Type-Options':'nosniff',
};
const signOut=mount=>'<form method="post" action="'+mount+'/auth/logout"><button class="sales-button" type="submit">Sign out</button></form>';

function send(response,status,type,body,headers={}){
  response.writeHead(status,{...securityHeaders,'Content-Type':type,...headers});
  response.end(body);
}

function json(response,status,body){
  send(response,status,'application/json; charset=utf-8',JSON.stringify(body));
}

function page(body,finance=false,mount=''){
  const styles='<link rel="stylesheet" href="'+mount+bundlePath+'">';
  return '<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Work Management | Yello Energy Group</title>'+(finance?styles+'<script type="module" src="'+mount+'/hosted-invoices.js"></script>':'')+
    '</head><body>'+body+'</body></html>';
}

function html(response,status,body,finance=false,mount=''){
  send(response,status,'text/html; charset=utf-8',page(body,finance,mount));
}

function loginPage(response,status=200,message='',mount=''){
  html(response,status,'<main><h1>Work Management sign-in</h1>'+(message?'<p role="alert">'+message+'</p>':'')+
    '<form method="post" action="'+mount+'/auth/login"><label>Email <input name="email" type="email" autocomplete="username" required></label>'+
    '<label>Password <input name="password" type="password" autocomplete="current-password" required></label>'+
    '<button type="submit">Sign in</button></form></main>',false,mount);
}

function redirect(response,to,cookie){
  send(response,303,'text/plain; charset=utf-8','',cookie?{Location:to,'Set-Cookie':cookie}:{Location:to});
}

function methodNotAllowed(response,allow){
  send(response,405,'text/plain; charset=utf-8','Method not allowed.',{Allow:allow});
}

function headerIs(request,name,value){
  const headers=request.headersDistinct[name];
  return headers?.length===1&&headers[0]===value;
}

function isSessionId(value){
  return typeof value==='string'&&value.match(/^[A-Za-z0-9_-]{32,256}$/)?.[0]===value;
}

function sessionCookie(request){
  const values=(request.headers.cookie??'').split(';').map(part=>part.trim().split('=')).filter(([name])=>name===cookieName);
  if(!values.length)return null;
  if(values.length===1&&values[0].length===2&&isSessionId(values[0][1]))return values[0][1];
}

async function formData(request,fields){
  const media=request.headersDistinct['content-type'];
  const length=request.headers['content-length'];
  if(media?.length!==1||!/^application\/x-www-form-urlencoded(?:; ?charset=utf-8)?$/i.test(media[0])||
    (length&&Number(length)>formLimit))return null;

  const chunks=[];
  let bytes=0;
  for await(const chunk of request.iterator({destroyOnReturn:false})){
    bytes+=chunk.length;
    if(bytes>formLimit)return null;
    chunks.push(chunk);
  }
  const raw=Buffer.concat(chunks).toString('utf8');
  const pairs=raw?raw.split('&'):[];
  if(pairs.length!==fields.length)return null;
  const values=new Map();
  try{
    for(const pair of pairs){
      const separator=pair.indexOf('=');
      if(separator<1)return null;
      const name=decodeURIComponent(pair.slice(0,separator).replace(/\+/g,' '));
      if(!fields.includes(name)||values.has(name))return null;
      values.set(name,decodeURIComponent(pair.slice(separator+1).replace(/\+/g,' ')));
    }
  }catch{return null;}
  return values;
}

async function changeSession(request,response,path,config,provider,mount){
  const loggingIn=path==='/auth/login';
  if(loggingIn&&request.method==='GET'){loginPage(response,200,'',mount);return;}
  if(request.method!=='POST'){methodNotAllowed(response,loggingIn?'GET, POST':'POST');return;}
  if(!headerIs(request,'origin',config.origin)){json(response,403,{error:'Request origin denied.'});return;}
  const values=await formData(request,loggingIn?['email','password']:[]);
  if(!values){
    response.shouldKeepAlive=false;
    request.resume();
    json(response,400,{error:'Invalid sign-in or sign-out request.'});
    return;
  }

  const previous=sessionCookie(request);
  if(previous===undefined){json(response,400,{error:'Invalid session cookie.'});return;}
  const email=values.get('email');
  const password=values.get('password');
  if(loggingIn&&(email.length>254||!/^[^\s@]+@[^\s@]+$/.test(email)||!password||password.length>1024)){
    redirect(response,mount+'/auth/login?error=invalid');
    return;
  }
  // A replacement must never create a second session while retirement is uncertain.
  const clearCookie=cookieName+'=; '+cookieAttributes+'; Max-Age=0';
  if(previous){
    try{
      if((await provider.revokeSession(previous))?.status!=='revoked')throw Error();
    }catch{
      redirect(response,mount+'/auth/logout/retry');
      return;
    }
  }
  if(!loggingIn){
    redirect(response,mount+'/auth/login',clearCookie);
    return;
  }
  try{
    const result=await provider.signIn({email,password});
    if(result?.status==='denied'){
      redirect(response,mount+'/auth/login?error=denied',previous?clearCookie:undefined);
      return;
    }
    if(result?.status!=='authenticated'||!isSessionId(result.sessionId)||result.sessionId===previous)throw Error();
    redirect(response,mount||'/',cookieName+'='+result.sessionId+'; '+cookieAttributes);
  }catch{redirect(response,mount+'/auth/login?error=unavailable',previous?clearCookie:undefined);}
}

async function authenticatedActor(provider,sessionId){
  if(!sessionId)return null;
  const result=await provider.verifySession(sessionId);
  if(result?.status==='unauthenticated')return null;
  const actor=result?.actorId;
  const role=result?.role;
  if(result?.status!=='verified'||typeof actor!=='string'||!actor||
    actor.length>256||typeof role!=='string'||role.match(/^[a-z][a-z-]{0,31}$/)?.[0]!==role)throw Error();
  return {actorId:actor,role};
}

async function invoiceResponse(response,provider,sessionId,actorId,path){
  const saleId=path===invoiceApi?undefined:path.slice(invoiceApi.length+1);
  if(saleId!==undefined&&!isAssignedInvoiceId(saleId)){
    json(response,404,{error:'Assigned invoice not found.'});
    return;
  }
  try{
    const result=await provider.readAssignedInvoices({sessionId,actorId,saleId});
    if(result?.status==='denied'){json(response,403,{error:'Finance access is required.'});return;}
    if(result?.status==='unauthenticated'){json(response,401,{error:'Sign in to view assigned invoices.'});return;}
    if(result?.status!=='ok')throw Error();
    const records=projectAssignedInvoices(result.rows,saleId);
    if(saleId&&!records.length){json(response,404,{error:'Assigned invoice not found.'});return;}
    json(response,200,saleId?{record:records[0]}:{records,readOnly:true});
  }catch{json(response,503,{error:'Assigned invoices are temporarily unavailable.'});}
}

function handleRequest(config,provider,mount=''){
  return async (request,response)=>{
    try{
      if(!headerIs(request,'host',config.host)){json(response,400,{error:'Invalid request host.'});return;}
      const raw=request.url;
      const path=mount&&raw===mount?'/':mount&&raw.startsWith(mount+'/')?raw.slice(mount.length):raw;
      if(path==='/auth/login'||path==='/auth/logout'){await changeSession(request,response,path,config,provider,mount);return;}
      const loginError=loginErrors.get(path);
      if(loginError||path==='/auth/logout/retry'){
        if(request.method!=='GET'){methodNotAllowed(response,'GET');return;}
        if(loginError)loginPage(response,...loginError,mount);
        else html(response,503,'<main><h1>Sign-out unavailable</h1><p>Sign-out could not be confirmed.</p>'+signOut(mount)+'</main>',false,mount);
        return;
      }

      const invoice=raw===path&&(path===invoiceApi||path.startsWith(invoiceApi+'/'));
      const asset=assets.get(path);
      const shell=path==='/';
      const pathname=path.split('?',1)[0];
      const unavailablePage=unavailableWorkspaces.has(pathname);
      const unavailable=restrictedRoutes.test(pathname)||unavailablePage;
      if(!invoice&&!asset&&!shell&&!unavailable){json(response,404,{error:'Not found.'});return;}
      if(request.method!=='GET'&&!(asset&&request.method==='HEAD')){
        methodNotAllowed(response,asset?'GET, HEAD':'GET');
        return;
      }

      const sessionId=sessionCookie(request);
      const actor=await authenticatedActor(provider,sessionId);
      if(!actor){
        if(shell||unavailablePage)redirect(response,mount+'/auth/login');
        else json(response,401,{error:'Sign in to Work Management.'});
        return;
      }
      if(unavailable){json(response,503,{error:'This Work Management reader is unavailable.'});return;}
      if(actor.role!=='finance'){
        if(shell)html(response,403,'<main><h1>Work Management</h1><p>Finance access is required.</p>'+signOut(mount)+'</main>',false,mount);
        else json(response,403,{error:'Finance access is required.'});
        return;
      }
      if(invoice){await invoiceResponse(response,provider,sessionId,actor.actorId,path);return;}
      if(asset){
        const content=path===bundlePath
          ?(await Promise.all(financeStyles.map(file=>readFile(new URL('../public'+file,import.meta.url),'utf8')))).join('\n')
          :await readFile(new URL('../public'+path,import.meta.url));
        send(response,200,asset,request.method==='HEAD'?undefined:content);
        return;
      }
      html(response,200,'<header class="topbar"><strong>Work Management</strong>'+signOut(mount)+'</header>'+
        '<main><div class="page-heading"><h1>Payment Management</h1></div><section class="module-content" aria-label="Assigned invoices">'+
        '<div id="module-panel"><p role="status">Loading assigned invoices…</p>'+
        '<a href="'+(mount||'/')+'">Reload assigned invoices</a></div></section></main><noscript>Enable JavaScript to use Assigned Invoices.</noscript>',true,mount);
    }catch{
      if(response.headersSent)response.destroy();
      else json(response,503,{error:'Work Management is temporarily unavailable.'});
    }
  };
}

const nativeVersion='wm-native-active-v1';
const nativeMethods=['signIn','signOut','readNative'];

function nativeHandler(config,provider,financeEntry=false){
  if(provider?.version!==nativeVersion||nativeMethods.some(method=>typeof provider[method]!=='function')||
    typeof provider.assignedInvoices!=='boolean')throw Error('Invalid protected Work Management provider.');
  return hostedAccessApp(new URL(config.origin),provider,{
    nativeRoute:parseNativeRoute,nativeUi:createProtectedNativeUi(provider,{financeEntry})
  });
}

function protectedHandler(config,provider){
  if(provider?.version!==hostedProviderVersion)return nativeHandler(config,provider);
  if(providerMethods.some(method=>typeof provider[method]!=='function'))throw Error('Invalid protected Work Management provider.');
  if(!Object.hasOwn(provider,'nativeAccess'))return handleRequest(config,provider);
  const native=nativeHandler(config,provider.nativeAccess,true);
  const finance=handleRequest(config,provider,'/finance');
  return (request,response)=>{
    const path=request.url.split('?',1)[0];
    const useFinance=path==='/finance'||path.startsWith('/finance/')||path===invoiceApi||path.startsWith(invoiceApi+'/');
    return (useFinance?finance:native)(request,response);
  };
}

export function createHostedServer(config,provider,{tls}={}){
  const handler=protectedHandler(config,provider);
  return tls?createHttpsServer(tls,handler):createHttpServer(handler);
}
