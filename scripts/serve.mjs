import {financeDashboard} from './manager-dashboard.mjs';
import {journeyShortcuts} from './journey-access.mjs';
import http from 'node:http';
import {createGate,readAssignedPayments} from './work-auth.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleClients } from './client-api.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const port = Number(process.env.PORT || 3114);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const signedInMode=port===3114 || Boolean(process.env.YELLO_APP_ORIGIN);
const authorize=createGate(port);
const calendarClientId=(process.env.WORK_CRM_GOOGLE_CALENDAR_CLIENT_ID||'').trim();
const calendarConfigured=/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(calendarClientId);
const server = http.createServer(async (request, response) => {
  try {
    const apiUrl=new URL(request.url,'http://localhost');
    if(signedInMode){
      const identity=await authorize(request,response,apiUrl);
      if(!identity)return;
      const json=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(data));};
      if(apiUrl.pathname.startsWith('/api/') || apiUrl.pathname.startsWith('/qa/')){
        if(apiUrl.pathname==='/api/personal-workspace'){
          let financeRows;
          if(identity.role==='finance'){
            try{
              financeRows=financeDashboard(await readAssignedPayments(identity.token,process.env.SUPABASE_PUBLISHABLE_KEY)).rows;
            }catch{json(503,{error:'Assigned payments unavailable.'});return;}
          }
          await handleClients(request,response,apiUrl,{actor:identity.actor,role:identity.role,online:identity.online,financeRows,systemsReview:journeyShortcuts(identity.actor)});
          return;
        }
        if(apiUrl.pathname==='/api/journey-access'){json(200,{shortcuts:journeyShortcuts(identity.actor)});return;}
        if(apiUrl.pathname==='/qa/assigned-lead' && identity.role==='rep' && request.method==='GET'){
          const result=await fetch('https://bbkgwqoigmznxirztkii.supabase.co/rest/v1/yello_rep_leads?select=lead_id,client_display_name,lead_status,next_action&order=lead_id.asc',{headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+identity.token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
          if(!result.ok){json(503,{error:'Assigned leads unavailable.'});return;}
          const rows=await result.json();
          const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
          response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
          response.end('<!doctype html><title>Assigned leads | Work Management</title><main><h1>Assigned leads</h1><a href="/qa/jobs">My Jobs</a> · <a href="/tasks.html">Team tasks</a><ul>'+rows.map(r=>'<li>'+[r.lead_id,r.client_display_name,r.lead_status,r.next_action].map(escape).join(' · ')+'</li>').join('')+'</ul><form method="post" action="/auth/logout"><button>Sign out</button></form></main>');return;
        }
        if(identity.role==='rep' && apiUrl.pathname==='/qa/jobs' && request.method==='GET'){
          response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});
          response.end(await readFile(path.join(root,'rep-jobs.html')));return;
        }
        if(identity.role==='rep' && /^\/api\/job-workspace(?:\/[\w-]+)?$/.test(apiUrl.pathname)){
          const headers={apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+identity.token};
          let assigned;
          try{
            const result=await fetch('https://bbkgwqoigmznxirztkii.supabase.co/rest/v1/yello_rep_leads?select=lead_id&order=lead_id.asc',{headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
            if(!result.ok)throw Error();
            assigned=new Set((await result.json()).map(row=>row.lead_id).filter(id=>typeof id==='string'&&id));
          }catch{json(503,{error:'Assigned jobs unavailable.'});return;}
          await handleClients(request,response,apiUrl,{role:'rep',actor:identity.actor,assigned});return;
        }
        if(identity.role==='management' && await handleClients(request,response,apiUrl,{actor:identity.actor,role:'management',rep:'',systemsReview:journeyShortcuts(identity.actor)}))return;
        if(identity.role==='finance'&&apiUrl.pathname==='/api/manager-dashboard'&&request.method==='GET'){
          try{
            const rows=await readAssignedPayments(identity.token,process.env.SUPABASE_PUBLISHABLE_KEY);
            json(200,financeDashboard(rows));
          }catch{json(503,{error:'Assigned payments unavailable.'});}
          return;
        }
        const pay=apiUrl.pathname.match(/^\/api\/payments(?:\/([\w-]+))?$/);
        if(!pay || identity.role!=='finance'){json(403,{error:'Your account does not have access to this workspace.'});return;}
        if(request.method!=='GET'){json(403,{error:'Finance QA access is read-only.'});return;}
        try{
          const rows=await readAssignedPayments(identity.token,process.env.SUPABASE_PUBLISHABLE_KEY,pay[1]);
          if(!rows.length){json(pay[1]?404:403,{error:'No assigned Finance QA payment records.'});return;}
          const records=rows.map(r=>({id:r.sale_id,saleId:r.sale_id,name:r.client_name,bookedDate:r.booked_date,
            completedDate:r.completed_date,totalInvoice:r.invoice_cents,paid:r.paid_cents,balance:r.invoice_cents-r.paid_cents,
            status:'Invoice on file',amounts:{invoiceNo:r.invoice_no,dueDate:r.due_date},receipts:[],flags:[],snapshot:true}));
          json(200,pay[1]?{record:records[0]}:{records,readOnly:true});
        }catch{json(503,{error:'Finance QA register unavailable.'});}
        return;
      }
    }else if(await handleClients(request,response,apiUrl))return;
    if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return; }
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const target = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!target.startsWith(root) || !types[path.extname(target)]) { response.writeHead(404); response.end('Not found'); return; }
    const content = await readFile(target);
    const shell=signedInMode && target===path.join(root,'index.html');
    const googleCalendar=shell&&calendarConfigured;
    const policy=googleCalendar
      ? "default-src 'self'; img-src 'self' data:; style-src 'self' https://accounts.google.com/gsi/style; script-src 'self' https://accounts.google.com/gsi/client; connect-src 'self' https://accounts.google.com/gsi/ https://www.googleapis.com; frame-src https://accounts.google.com/gsi/; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
      : "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
    response.writeHead(200, { 'Content-Type': types[path.extname(target)], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':policy,...(googleCalendar?{'Cross-Origin-Opener-Policy':'same-origin-allow-popups'}:{}) });
    const signOut='<form method="post" action="/auth/logout"><button class="sales-button" type="submit">Sign out</button></form>';
    const head=googleCalendar?'<meta name="google-calendar-client-id" content="'+calendarClientId+'">':'';
    response.end(request.method==='HEAD'?undefined:shell?content.toString().replace('</head>',head+'</head>').replace('</header>',signOut+'</header>').replace('No live job data connected','Signed-in QA workspace'):content);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 400);
    response.end(error.code === 'ENOENT' ? 'Not found' : 'Bad request');
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Work Management: http://127.0.0.1:${port}`));
