import {createServer} from 'node:http';
import {checkServerIdentity} from 'node:tls';
import {pathToFileURL} from 'node:url';
import postgres from 'postgres';
import {verifyWork} from './identity.mjs';
import {privateCommand} from './private/stock/private-command.mjs';
import {evidenceTypes} from './private/evidence/run.mjs';
import {workDeployment,enabled} from './release.mjs';
const need=v=>{if(!v)throw Error('Unavailable')};
const host='aws-1-ap-southeast-2.pooler.supabase.com';
export function stockDb(env){
 const bindingKey=Buffer.from(env.STOCK_BINDING_KEY??'','base64url');
 need(env.STOCK_DB_PASSWORD&&bindingKey.length===32&&env.STOCK_DB_CA);
 const client=postgres({host,port:6543,database:'postgres',user:'wm_stock_runner.bbkgwqoigmznxirztkii',
  password:env.STOCK_DB_PASSWORD,ssl:{ca:env.STOCK_DB_CA,rejectUnauthorized:true,checkServerIdentity:(_,cert)=>checkServerIdentity(host,cert)},
  connect_timeout:5,idle_timeout:8,max:1,prepare:false,fetch_types:false,debug:false,onnotice:()=>{},types:evidenceTypes});
 return {run:privateCommand(client,bindingKey),async ready(){
  const [row]=await client.unsafe(`select current_user='wm_stock_runner' and current_user=session_user
    and current_database()='postgres' and not exists(select from wm_stock.context())
    and not exists(select from pg_namespace where nspname in ('auth','wm_endpoint','sales_intake','wm_access')
      and has_schema_privilege(current_user,oid,'usage')) and not has_schema_privilege(current_user,'wm_stock','create')
    and exists(select from pg_roles where rolname=current_user and rolcanlogin and rolvaliduntil>now()
      and not (rolcreaterole or rolsuper or rolbypassrls or rolcreatedb or rolreplication)) as ok`);
  need(row?.ok===true);
 }};
}
export function handler(env){
 let db;
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json');
  let status=403;
  try{
   need(env.VERCEL_ENV==='preview'&&env.VERCEL_PROJECT_ID==='prj_m2GxPqTuVzReU9yuRkupx3qX7byZ'&&env.VERCEL_REGION==='syd1');
   need(req.method==='POST'&&req.url==='/v1/accounts-stock'&&req.headers['content-type']==='application/json'&&
    !req.headers['content-encoding']&&req.headersDistinct['x-work-identity']?.length===1);
   const exp=await verifyWork(req.headers['x-work-identity'],workDeployment);
   const chunks=[];let bytes=0;
   for await(const b of req){bytes+=b.length;need(bytes<=32768);chunks.push(b)}
   const cmd=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   const ping=cmd?.check==='stock-v1'&&Object.keys(cmd).length===1;
   if(ping&&!enabled){res.end('{"state":"identity"}');return}
   need(enabled&&exp>Date.now());
   status=503;db??=stockDb(env);
   if(ping){await db.ready();res.end('{"state":"connected"}');return}
   status=403;
   need(Object.keys(cmd).sort().join()==='action,actor,native,provider,root,sv,until,version');
   const result=await db.run(cmd);need(exp>Date.now()&&result.until>Date.now());
   res.end(JSON.stringify(result));
  }catch{res.writeHead(status);res.end('{}')}
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT??8080);
 createServer({requestTimeout:13000,headersTimeout:5000},handler(process.env)).listen(port,'0.0.0.0');
}
