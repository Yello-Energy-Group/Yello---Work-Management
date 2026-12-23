import {stockProbe} from './review/stock-client.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {formatCrmDate} from '../public/crm-standards.js';
import {AccessError,accessLandings} from './hosted-access-provider.mjs';
import {recordIdPattern} from './hosted-access-result.mjs';
import {hostedSignInPage,hostedSignInStyleSource} from './hosted-sign-in.mjs';

const cookieName='__Host-wm_prototype';
const cookieAttributes='; Secure; HttpOnly; SameSite=Strict; Path=/';
const contentPolicy="default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const idPattern='('+recordIdPattern+')';
const routeMatrix=[
  ['/qa/management','management','html'],
  ['/qa/assigned-lead','lead','html'],
  ['/qa/finance','finance','html'],
  ['/api/clients','management','json'],
  ['/api/rep-clients','rep','json'],
  ['/api/payments','finance','json']
].map(([path,surface,format])=>({path,surface,format,match:new RegExp('^'+path+'(?:/'+idPattern+')?$')}));

const views={
  management:{title:'Work Management records',key:'id',fields:[
    ['Client Name','clientName'],['Sale ID','saleId'],['Lead ID','leadId'],['Status','status']
  ]},
  lead:{title:'Assigned leads',key:'leadId',fields:[
    ['Client Name','clientName'],['Lead ID','leadId'],['Status','status'],['Next Action','nextAction']
  ]},
  finance:{title:'Assigned payments',key:'saleId',fields:[
    ['Client Name','name'],['Sale ID','saleId'],['Booked Date','bookedDate'],['Completed Date','completedDate'],
    ['Total Invoice','totalInvoice'],['Paid','paid'],['Balance','balance'],['Status','status']
  ]}
};
const currency=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
const centsFields=new Set(['totalInvoice','paid','balance']);
const dateFields=new Set(['bookedDate','completedDate','dueDate']);
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
const digest=token=>createHash('sha256').update(token).digest('hex');

function session(request){
  const matches=(request.headers.cookie||'').split(/;\s*/).filter(pair=>pair.startsWith(cookieName+'='));
  const token=matches.length===1?matches[0].slice(cookieName.length+1):'';
  return /^[a-f0-9]{64}$/.test(token)?digest(token):null;
}
function json(response,status,value){
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  response.end(JSON.stringify(value));
}
function redirect(response,target){
  response.writeHead(303,{Location:target});
  response.end();
}
function html(response,body,headOnly,style){
  response.setHeader('Referrer-Policy','same-origin');
  if(style)response.setHeader('Content-Security-Policy',contentPolicy+'; style-src '+style);
  response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  response.end(headOnly?undefined:body);
}
function canonicalPath(request,origin){
  const [path]=request.url.split('?');
  if(request.headers.host!==origin.host||request.headersDistinct.host?.length!==1
    ||!/^\/(?:[A-Za-z0-9._~%-]+\/)*[A-Za-z0-9._~%-]*$/.test(path)
    ||path.split('/').some(part=>part==='.'||part==='..'||/%(?:2e|2f|5c|00)/i.test(part))){
    throw new AccessError(400,'Invalid request.');
  }
  return request.url.includes('?')?null:path;
}
async function signInForm(request){
  if(request.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded'){
    throw new AccessError(415,'Sign-in form required.');
  }
  const chunks=[];
  let size=0;
  for await(const chunk of request){
    size+=chunk.length;
    if(size>8192)throw new AccessError(413,'Sign-in form is too large.');
    chunks.push(chunk);
  }
  let form;
  try{
    const body=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
    decodeURIComponent(body);
    form=new URLSearchParams(body);
  }catch{throw new AccessError(400,'Enter your email and password.');}
  const [email]=form.getAll('email'),[password]=form.getAll('password');
  if(form.size!==2||!email||!password)throw new AccessError(400,'Enter your email and password.');
  return [email,password];
}
function findRoute(path,method){
  if(path==='/api/session'&&method==='GET')return {surface:'session',target:null};
  for(const route of routeMatrix){
    if(method!=='GET'&&!(route.format==='html'&&method==='HEAD'))continue;
    const match=route.match.exec(path);
    if(match)return {...route,surface:route.surface+(match[1]?'-detail':'-list'),target:match[1]||null,view:route.surface};
  }
  return {surface:'denied',target:null};
}
function renderView(route,identity,data){
  const view=views[route.view],detail=route.target!==null;
  const records=detail?[data]:data;
  const fields=route.view==='finance'&&detail
    ?[...view.fields,['Invoice Number','invoiceNo'],['Due Date','dueDate']]:view.fields;
  const header=fields.map(([label])=>'<th scope="col">'+label+'</th>').join('');
  const rows=records.map(record=>{
    const id=record[view.key];
    if(typeof id!=='string'||!new RegExp('^'+idPattern+'$').test(id))throw Error('Invalid record reference');
    const cells=fields.map(([,key],index)=>{
      const value=record[key]??record.amounts?.[key];
      const formatted=centsFields.has(key)?currency.format(value/100):dateFields.has(key)?formatCrmDate(value):value;
      const text=escape(formatted);
      return '<td>'+(!detail&&index===0?'<a href="'+route.path+'/'+id+'">'+text+'</a>':text)+'</td>';
    });
    return '<tr>'+cells.join('')+'</tr>';
  }).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    +'<title>'+view.title+' | Work Management</title></head><body><header>Work Management'
    +'<form method="post" action="/auth/logout"><button type="submit">Sign out</button></form></header>'
    +'<main><h1>'+view.title+'</h1><p>'+escape(identity.actor)+'</p>'
    +(detail?'<p><a href="'+route.path+'">Back to register</a></p>':'')
    +(rows?'<table><thead><tr>'+header+'</tr></thead><tbody>'+rows+'</tbody></table>':'<p>No records available.</p>')
    +'</main></body></html>';
}
function accessDenied(status){
  switch(status){
    case 'signed_out':return new AccessError(401,'Work Management sign-in required.');
    case 'forbidden':return new AccessError(403,'Work Management access denied.');
    case 'missing':return new AccessError(404,'Record not found.');
    default:return new AccessError(503,'Work Management is unavailable.');
  }
}

export function hostedAccessApp(origin,provider,{nativeRoute,nativeUi}={}){
  return async (request,response)=>{
    response.setHeader('Cache-Control','private, no-store');
    response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Content-Security-Policy',contentPolicy);
    try{
      const rawPath=canonicalPath(request,origin),method=request.method;
      const path=nativeUi?nativeUi.authAction(request,rawPath):rawPath;
      if(nativeUi&&request.headers.origin!==undefined&&
        (request.headers.origin!==origin.origin||request.headersDistinct.origin?.length!==1))
        throw new AccessError(403,'Same-origin request required.');
      if(nativeUi&&rawPath==='/api/accounts-stock/ready'&&request.method==='GET'&&process.env.VERCEL_ENV==='preview')return stockProbe(request,response);
      const native=nativeRoute?.(request,origin);
      if(native){
        const result=await provider.readNative(session(request),native);
        if(nativeUi){nativeUi.json(response,result);return;}
        const {output,until}=result;
        const body=JSON.stringify(output);
        if(Date.now()>=until)throw accessDenied('signed_out');
        response.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
        response.end(body);
        return;
      }
      const safe=method==='GET'||method==='HEAD';
      if(!safe&&(request.headers.origin!==origin.origin||request.headersDistinct.origin?.length!==1)){
        throw new AccessError(403,'Same-origin request required.');
      }
      const id=session(request);
      if(method==='POST'&&path==='/auth/login'){
        nativeUi?.markTransition(request,response,origin);
        const credentials=await signInForm(request);
        try{
          if(id)await provider.signOut(id);
          response.setHeader('Set-Cookie',cookieName+'='+cookieAttributes+'; Max-Age=0');
          const token=randomBytes(32).toString('hex');
          const newSession=digest(token);
          const role=await provider.signIn(newSession,...credentials);
          let destination=accessLandings[role];
          if(nativeUi){
            try{
              if(!nativeUi.landing(role))throw accessDenied('forbidden');
              const verified=await provider.readNative(newSession,null);
              if(!Number.isSafeInteger(verified?.until)||typeof verified.output?.actor!=='string'||!verified.output.actor)
                throw new AccessError(503,'Work Management is unavailable.');
              if(verified.until<=Date.now())throw accessDenied('signed_out');
              const currentRole=verified.output.role;
              destination=nativeUi.landing(currentRole);
              if(currentRole!==role||!destination)throw accessDenied('forbidden');
            }catch(error){
              await provider.signOut(newSession);
              throw error;
            }
          }else if(!Object.hasOwn(accessLandings,role))throw accessDenied('forbidden');
          response.setHeader('Set-Cookie',cookieName+'='+token+cookieAttributes);
          redirect(response,destination);
        }catch(error){
          if(!nativeUi)throw error;
          nativeUi.rejectSignIn(response,error instanceof AccessError?error.status:503);
        }
        return;
      }
      if(method==='POST'&&path==='/auth/logout'){
        const confirmSignOut=nativeUi?.markTransition(request,response,origin);
        if(id){
          try{await provider.signOut(id);}
          catch(error){
            if(!nativeUi)throw error;
            redirect(response,nativeUi.signOutRetryPath);
            return;
          }
        }
        response.setHeader('Set-Cookie',cookieName+'='+cookieAttributes+'; Max-Age=0');
        confirmSignOut?.();
        redirect(response,'/');
        return;
      }
      if(nativeUi){await nativeUi.handle(request,response,path,id);return;}
      const landing=safe&&(path==='/'||path==='/auth/login');
      const route=landing?{surface:'session',target:null}:findRoute(path,method);
      const result=await provider.read(id,route.surface,route.target);
      if(landing&&result.status==='signed_out'){
        html(response,hostedSignInPage,method==='HEAD',hostedSignInStyleSource);
        return;
      }
      if(result.status!=='ok')throw accessDenied(result.status);
      const {identity,data}=result;
      if(typeof identity?.actor!=='string'||!Object.hasOwn(accessLandings,identity.role)){
        throw accessDenied('forbidden');
      }
      if(landing)redirect(response,accessLandings[identity.role]);
      else if(route.surface==='session')json(response,200,{actor:identity.actor,role:identity.role});
      else if(route.format==='html')html(response,renderView(route,identity,data),method==='HEAD');
      else if(route.format==='json'){
        const output=route.target?{record:data}:{records:data};
        if(route.surface==='finance-list')output.readOnly=true;
        json(response,200,output);
      }else throw accessDenied('forbidden');
    }catch(error){
      if(response.headersSent){response.destroy();return;}
      if(error instanceof AccessError)json(response,error.status,{error:error.message});
      else json(response,503,{error:'Work Management is unavailable.'});
    }
  };
}
