import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {AccessError,unavailable} from './hosted-access-provider.mjs';
import {hostedSignInPage,hostedSignInStyleSource} from './hosted-sign-in.mjs';
import {readSaleKey} from './native-payment-projection.mjs';
import {parseArchiveRoute} from './native-archive-reader.mjs';

const javascript='text/javascript; charset=utf-8';
const stylesheet='text/css; charset=utf-8';
const assets=new Map([
  ...['db-app.js','db-invalidate.js','db-routes.js','db-job-progress.js','sidebar.js','sales-management-policy.js','crm-standards.js']
    .map(name=>['/'+name,javascript]),
  ...['styles.css','sales.css','management.css','payments.css'].map(name=>['/'+name,stylesheet]),
]);
const index=new URL('../public/db-index.html',import.meta.url);
const nativeMeta='<meta name="wm-protected-native" content="1">';
const loginPage=hostedSignInPage.replace('</head>',nativeMeta+'<script src="/db-invalidate.js" defer></script></head>')
  .replace('</main>','<p data-wm-auth-recovery role="status" hidden>Sign-in or sign-out could not be confirmed. '+
    '<a href="/auth/logout/retry">Retry sign-out</a></p></main>');
const accessUnavailablePage=loginPage.replace('<h1>Sign in</h1>',
  '<h1>Work Management unavailable</h1><p role="alert">Work Management access is temporarily unavailable.</p>')
  .replace(/<form[\s\S]*<\/form>/,'<p><a href="/" data-wm-reload>Check access</a></p>');
const signOutRetryPath='/auth/logout/retry';
const signOutRetryPage=loginPage.replace('Work Management sign-in','Work Management sign-out').replace(/<main>[\s\S]*<\/main>/,
  '<main><h1>Sign-out unavailable</h1><p role="alert">Sign-out could not be confirmed.</p>'+
  '<form method="post" action="/auth/logout"><button type="submit">Retry sign-out</button></form></main>');
const policy="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const unavailableRead=/^\/(?:api\/(?:rep-clients|admin|activity|note-receipts|completed-projects|grid-approvals)(?:\/.*)?|qa(?:\/.*)?)$/;
const archive=/^\/api\/(?:completed-projects|grid-approvals)(?:\/|$)/;
const opaqueUUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const authActions=new Set(['/auth/login','/auth/logout']);
const signInFailures=new Map([
  [401,{path:'/auth/login?error=credentials',message:'Email or password was not accepted.'}],
  [403,{path:'/auth/login?error=access',message:'Work Management access denied.'}],
  [503,{path:'/auth/login?error=unavailable',message:'Sign-in is temporarily unavailable.'}],
]);
const signInErrorPages=new Map([...signInFailures].map(([status,{path,message}])=>[path,{status,message}]));

function send(response,type,body,{head=false,login=false,status=200}={}){
  response.setHeader('Referrer-Policy','same-origin');
  response.setHeader('Content-Security-Policy',login?policy.replace("style-src 'self'","style-src 'self' "+hostedSignInStyleSource):policy);
  response.writeHead(status,{'Content-Type':type});
  response.end(head?undefined:body);
}

function sendNativeJson(response,result,{assignedInvoices}){
  const content=JSON.stringify(result.output);
  const remaining=result.until-Date.now();
  if(!Number.isSafeInteger(remaining)||remaining<=0)throw new AccessError(401,'Sign-in required.');
  response.writeHead(200,{'Content-Type':'application/json; charset=utf-8',
    'X-WM-Display-Ms':String(remaining),'X-WM-Finance':assignedInvoices&&result.finance===true?'1':'0'});
  response.end(content);
}

function authAction(request,path){
  if(request.method!=='POST'||path!==null)return path;
  const [raw,query]=request.url.split('?');
  if(!authActions.has(raw))return path;
  if(request.url.indexOf('?')!==request.url.lastIndexOf('?') || !query)
    throw new AccessError(400,'Invalid sign-in or sign-out request.');
  const params=new URLSearchParams(query),values=params.getAll('wm_transition');
  if(params.size!==1||values.length!==1||!opaqueUUID.test(values[0])||query!=='wm_transition='+values[0])
    throw new AccessError(400,'Invalid sign-in or sign-out request.');
  return raw;
}

function markTransition(request,response,origin){
  const transition=new URL(request.url,origin).searchParams.get('wm_transition');
  const flags='; Secure; SameSite=Strict; Path=/';
  const finish=response.writeHead.bind(response);
  let signedOut=false;
  response.writeHead=(...args)=>{
    const generation=randomUUID();
    response.appendHeader('Set-Cookie','wm_generation_'+origin.port+'='+generation+flags);
    if(transition){
      response.appendHeader('Set-Cookie','wm_done_'+origin.port+'_'+transition+'=1'+flags);
      if(signedOut)response.appendHeader('Set-Cookie','wm_signed_out_'+origin.port+'_'+transition+'='+generation+flags+'; Max-Age=60');
    }
    return finish(...args);
  };
  return ()=>{signedOut=true;};
}

async function documentSession(capability,id){
  const waitMs=15_000;
  const expires=Date.now()+waitMs;
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(unavailable()),waitMs);});
  let session;
  try{
    session=await Promise.race([capability.readNative(id,null),deadline]);
  }catch(error){
    if(Date.now()>=expires)throw unavailable();
    throw error;
  }finally{clearTimeout(timer);}
  if(Date.now()>=expires)throw unavailable();
  return session;
}

function paymentRoute(path){
  if(path==='/api/payments')return {area:'payments',id:null};
  const match=/^\/api\/payments\/([A-Za-z0-9_~-]+)$/.exec(path);
  if(!match)throw new AccessError(404,'Assigned invoice not found.');
  try{return {area:'payments',id:readSaleKey(match[1])};}
  catch{throw new AccessError(404,'Assigned invoice not found.');}
}

export function createProtectedNativeUi(capability,{financeEntry=false}={}){
  const assignedInvoices=capability.assignedInvoices===true;
  const archiveReads=Object.hasOwn(capability,'archiveReads')?capability.archiveReads:false;
  if(typeof archiveReads!=='boolean')throw Error('Invalid protected Work Management archive capability.');
  const plain='text/html; charset=utf-8';
  const json=(response,result)=>sendNativeJson(response,result,{assignedInvoices});
  const login=financeEntry?loginPage.replace('</main>','<p><a href="/finance">Assigned Invoices sign-in</a></p></main>'):loginPage;
  function signIn(response,head,failure){
    const body=failure?login.replace('</h1>','</h1><p role="alert">'+failure.message+'</p>'):login;
    send(response,plain,body,{head,login:true,status:failure?.status??200});
  }

  return {
    authAction,markTransition,json,signOutRetryPath,
    landing:role=>role==='projects'&&capability.projectVisits&&capability.projectRoster?'/#install-management/job-scheduling':role==='rep'?'/#job-management':role==='management'?'/':null,
    rejectSignIn(response,status){
      const {path}=signInFailures.get(status)??signInFailures.get(503);
      response.writeHead(303,{Location:path});
      response.end();
    },
    async handle(request,response,path,id){
      const head=request.method==='HEAD';
      const get=request.method==='GET';
      const asset=assets.get(path);
      const shell=path==='/'||path==='/index.html';
      if((get||head)&&asset){
        return send(response,asset,head?undefined:await readFile(new URL('../public'+path,import.meta.url)),{head});
      }
      const signInFailure=signInErrorPages.get(request.url);
      if((get||head)&&(path==='/auth/login'||signInFailure))return signIn(response,head,signInFailure);
      if((get||head)&&path===signOutRetryPath)return send(response,plain,signOutRetryPage,{head,login:true,status:503});
      if((get||head)&&shell){
        let session;
        try{session=await documentSession(capability,id);}
        catch(error){
          if(error instanceof AccessError&&error.status===401)return signIn(response,head);
          if(error instanceof AccessError&&error.status===403)
            return signIn(response,head,{status:403,message:signInFailures.get(403).message});
          return send(response,plain,accessUnavailablePage,{head,login:true,status:503});
        }
        const body=head?undefined:(await readFile(index,'utf8')).replace('</head>',nativeMeta+'</head>');
        if(Date.now()>=session.until)return signIn(response,head);
        return send(response,plain,body,{head});
      }
      if(get&&path==='/api/session'){
        const session=await capability.readNative(id,null,archiveReads);
        const {actor,role}=session.output;
        if(typeof actor!=='string'||!actor||(!['management','rep'].includes(role)&&!(role==='projects'&&capability.projectVisits&&capability.projectRoster)))
          throw new AccessError(503,'Work Management is unavailable.');
        const archives={};
        if(archiveReads&&role==='management'&&session.archives){
          for(const key of ['completedSales','gridHistory']){
            if(Object.hasOwn(session.archives,key)&&session.archives[key]===true)archives[key]=true;
          }
        }
        const archiveCapability=Object.keys(archives).length?{archives}:{};
        return json(response,{...session,output:{actor,role,protectedReadOnly:true,...archiveCapability,
          ...(role==='management'&&capability.accountsStock&&{accountsStock:true}),
          ...(role==='projects'&&{visitPlanning:true,crewRoster:true}),
          ...(role==='management'&&capability.systemsReview?{systemsReview:true}:{}),
          ...(role==='management'&&capability.jobInstruction?{jobInstructions:true}:{})}});
      }
      if(path?.startsWith('/api/accounts-stock/')&&request.url===path&&capability.accountsStock)
        return json(response,await capability.accountsStock(request,id));
      if(path?.startsWith('/api/project-visits/')&&request.url===path&&capability.projectVisits)
        return json(response,await capability.projectVisits(request,id));
      if(path?.startsWith('/api/project-roster/')&&request.url===path&&capability.projectRoster)
        return json(response,await capability.projectRoster(request,id));
      if(path?.startsWith('/api/systems-review/')&&path===request.url&&capability.systemsReview){
        return json(response,await capability.systemsReview(request,id));
      }
      if(path?.startsWith('/api/job-instruction/')&&path===request.url&&capability.jobInstruction){
        return json(response,await capability.jobInstruction(request,id));
      }
      if(get&&(path==='/api/payments'||path?.startsWith('/api/payments/'))){
        if(!assignedInvoices)throw new AccessError(503,'Assigned invoices are temporarily unavailable.');
        return json(response,await capability.readNative(id,paymentRoute(path)));
      }
      if(path?.startsWith('/api/admin-review/')&&path===request.url&&capability.adminReview){
        return json(response,await capability.adminReview(request,id));
      }
      const intake=get&&/^\/api\/admin(?:\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\?sourceVersion=([1-9]\d{0,9})&orderVersion=1)?$/.exec(request.url);
      // The hosted router leaves query-bearing paths null. Only the exact versioned URL above qualifies.
      if(intake&&(intake[1]?path===null:path==='/api/admin')){
        if(request.headers['sec-fetch-site']!=='same-origin'||Number(intake[2])>2147483647)
          throw new AccessError(403,'New orders unavailable.');
        return json(response,await capability.readNative(id,{area:'admin',intake:true,id:intake[1]??null,
          version:{p_sv:intake[1]?Number(intake[2]):null,p_ov:intake[1]?1:null}}));
      }
      const history=get&&archiveReads&&path===request.url&&
        /^\/api\/reconciled-history\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/1\/1$/.exec(path);
      if(history){
        if(request.headers['sec-fetch-site']!=='same-origin'||request.headers['x-wm-history']!=='1')
          throw new AccessError(403,'History unavailable.');
        return json(response,await capability.readNative(id,{area:'clients',id:history[1],
          version:{p_sv:1,p_ov:1},view:'payment-facts',reconciled:true}));
      }
      const proposal=get&&archiveReads&&path===request.url&&
        /^\/api\/proposal-page\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/1\/1\/([1-9]\d{0,2})$/.exec(path);
      if(proposal){
        if(request.headers['sec-fetch-site']!=='same-origin'||request.headers['x-wm-page']!=='1'||
           +proposal[2]>500)throw new AccessError(403,'Document unavailable.');
        return json(response,await capability.readNative(id,{area:'clients',id:proposal[1],
          version:{p_sv:1,p_ov:1},proposalPage:+proposal[2]}));
      }
      const file=get&&archiveReads&&path===request.url&&
        /^\/api\/archive-page\/(completedSales|gridHistory)\/([1-9]\d{0,31})\/([1-9]\d?)\/([1-9]\d{0,2})$/.exec(path);
      if(file){
        if(request.headers['sec-fetch-site']!=='same-origin'||request.headers['x-wm-page']!=='1'||
           +file[4]>500)throw new AccessError(403,'Document unavailable.');
        return json(response,await capability.readNative(id,{area:'archive',archive:file[1],id:file[2],
          document:{slot:+file[3],page:+file[4]}}));
      }
      const archiveRoute=parseArchiveRoute(request);
      if(archiveRoute&&archiveReads)return json(response,await capability.readNative(id,archiveRoute));
      if(get&&unavailableRead.test(path??'')){
        const session=await capability.readNative(id,null);
        if(archive.test(path)&&session.output.role!=='management')throw new AccessError(403,'Work Management access denied.');
        throw new AccessError(503,'This Work Management reader is unavailable.');
      }
      if(!get&&!head&&(path?.startsWith('/api/')||authActions.has(path)))
        throw new AccessError(405,'Operation unavailable.');
      throw new AccessError(404,'Not found.');
    }
  };
}
