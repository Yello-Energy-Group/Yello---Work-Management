import { randomBytes } from 'node:crypto';

const login = '<!doctype html><meta charset="utf-8"><title>Work Management sign-in</title><main><h1>Work Management sign-in</h1><form action="/auth/login" method="post"><p><label>Email <input name="email" type="email" autocomplete="username" required></label></p><p><label>Password <input name="password" type="password" autocomplete="current-password" required></label></p><button>Sign in</button></form></main>';

const sessions = new Map();
const lifetime = 60 * 60 * 1000;
const cleanup = setInterval(() => {
  for (const [key, session] of sessions) if (session.until <= Date.now()) sessions.delete(key);
}, 60000);
cleanup.unref();

const project='https://bbkgwqoigmznxirztkii.supabase.co';
export async function readAssignedPayments(token,key,saleId) {
  const query=new URLSearchParams({select:'sale_id,client_name,booked_date,completed_date,invoice_no,due_date,invoice_cents,paid_cents',order:'sale_id.asc'});
  if(saleId)query.set('sale_id','eq.'+saleId);
  const response=await fetch(project+'/rest/v1/yello_qa_booked_payments?'+query,{headers:{apikey:key,Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Finance register unavailable.');
  const rows=await response.json();
  if(!Array.isArray(rows))throw Error('Unexpected register response.');
  return rows;
}

export function createGate(port, env = process.env) {
  const cookieName='wm_qa_session_'+port;
  const origin='http://127.0.0.1:'+port;
  const endpoint=project;
  const apiKey=env.SUPABASE_PUBLISHABLE_KEY;
  const configured=env.YELLO_APP_ORIGIN===origin && /^sb_publishable_[A-Za-z0-9_-]+$/.test(apiKey||'');
  const attributes = '; HttpOnly; SameSite=Strict; Path=/';
  async function provider(route, init) {
    return fetch(endpoint + '/auth/v1/' + route, {...init, redirect:'error', signal:AbortSignal.timeout(5000),
      headers:{apikey:apiKey, 'Content-Type':'application/json', ...init.headers}});
  }
  async function identify(token) {
    const result = await provider('user', {headers:{Authorization:'Bearer ' + token}});
    if (!result.ok) return {status:result.status === 401 || result.status === 403 ? 401 : 503};
    const user = await result.json();
    return {context:{actor:user.id,token},display:user.email?.split('@')[0]||user.id};

  }
  return async function authorize(req, res, url) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    const deny = (status, message) => {
      res.writeHead(status, {'Content-Type':'application/json'});
      res.end(JSON.stringify({error:message}));
      return null;
    };
    if ('http://' + req.headers.host !== origin) return deny(403,'Invalid host.');
    if (!['GET','HEAD'].includes(req.method) && req.headers.origin !== origin) return deny(403,'Same-origin request required.');
    const key = (req.headers.cookie || '').split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1);
    const redirect = () => {res.writeHead(303,{Location:'/'});res.end();return null;};
    if (url.pathname === '/auth/logout' && req.method === 'POST') {
      const previous=sessions.get(key);
      sessions.delete(key);
      if(previous)await provider('logout?scope=local',{method:'POST',headers:{Authorization:'Bearer '+previous.token}}).catch(()=>{});
      res.setHeader('Set-Cookie', cookieName + '=; Max-Age=0' + attributes);
      return redirect();
    }
    if (!configured) return deny(503,'Work Management QA authentication is not configured.');
    try {
      if (url.pathname === '/auth/login' && req.method === 'POST') {
        if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') return deny(415,'Form required.');
        let length=0; const chunks=[];
        for await (const chunk of req) {
          length+=chunk.length;
          if(length>8192) return deny(413,'Form too large.');
          chunks.push(chunk);
        }
        const form=new URLSearchParams(Buffer.concat(chunks).toString());
        const result=await provider('token?grant_type=password',{method:'POST',body:JSON.stringify({email:form.get('email'),password:form.get('password')})});
        if(!result.ok) return deny(result.status >= 500 ? 503 : 401,'Sign-in unavailable or credentials rejected.');
        const {access_token:token}=await result.json();
        if(typeof token!=='string' || !token) return deny(401,'Invalid provider session.');
        const identity=await identify(token);
        if(!identity.context) return deny(identity.status,'Work Management access denied.');
        sessions.delete(key);
        const id=randomBytes(32).toString('hex');
        const rows=await readAssignedPayments(token,apiKey);
        const manager=env.WORK_CRM_QA_MEMBER_ROLE==='management' && env.WORK_CRM_QA_MEMBER_ID===identity.context.actor;
        let role=manager?'management':'finance';
        if(!manager&&!rows.length){
          const memberships=await fetch(project+'/rest/v1/yello_rep_memberships?select=display_name&limit=1',{headers:{apikey:apiKey,Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
          if(!memberships.ok)return deny(503,'Cannot verify workspace membership.');
          if(!(await memberships.json()).length)return deny(403,'No Work Management QA assignment.');
          role='rep';
        }
        sessions.set(id,{token,role,actor:identity.context.actor,display:identity.display,until:Date.now()+lifetime});
        res.setHeader('Set-Cookie',cookieName+'='+id+attributes);
        res.writeHead(303,{Location:role==='rep'?'/qa/assigned-lead':role==='management'?'/':'/#payment-management'});res.end();return null;
      }
      const session=sessions.get(key);
      if(!session || session.until<=Date.now()) {
        if((url.pathname==='/' || url.pathname==='/index.html') && req.method==='GET') {
          res.writeHead(401,{'Content-Type':'text/html; charset=utf-8'});res.end(login);return null;
        }
        return deny(401,'Sign in to Work Management.');
      }
      const identity=await identify(session.token);
      if(!identity.context) {
        if(identity.status!==503) sessions.delete(key);
        return deny(identity.status,'Work Management access denied.');
      }
      const online=[...sessions.values()].filter(s=>s.until>Date.now()).map(s=>({id:s.actor,label:s.display+' · '+({rep:'Sales',finance:'Accounts',management:'Work CRM'})[s.role]}));
      return {...identity.context,role:session.role,online};
    } catch {return deny(503,'Identity provider unavailable.');}
  };
}
