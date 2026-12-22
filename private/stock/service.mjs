// Run only on a private host with a dedicated mTLS client and a restricted database login.
import {createServer} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {privateCommand} from './private-command.mjs';
import {evidenceTypes} from '../../private/evidence/run.mjs';
import {pathToFileURL} from 'node:url';
export function stockServer(client,bindingKey,{ca,key,cert,peer}){
 if(!/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(peer)||![ca,key,cert].every(Boolean))throw Error('Invalid service binding');
 const run=privateCommand(client,bindingKey);
 return createServer({ca,key,cert,requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.3',
  requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
  res.setHeader('cache-control','no-store');
  try{
   if(!req.socket.authorized||req.socket.getPeerCertificate().fingerprint256!==peer||
     req.url!=='/v1/accounts-stock'||req.method!=='POST'||req.headers['content-type']!=='application/json'||
     req.headers['content-encoding']||req.headers['transfer-encoding']||!(+req.headers['content-length']<=32768))throw Error();
   const chunks=[];let size=0;
   for await(const part of req){size+=part.length;if(size>32768)throw Error();chunks.push(part)}
   const cmd=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   if(Object.keys(cmd).sort().join()!=='action,actor,native,provider,root,sv,until,version')throw Error();
   const result=await run(cmd);
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(result));
  }catch{res.writeHead(403);res.end()}
 });
}
export async function start(env){
 if(env.WM_STOCK_PRIVATE===undefined)return null;
 const port=Number(env.WM_STOCK_PORT),bindingKey=Buffer.from(env.WM_STOCK_BINDING_KEY??'','base64url');
 if(env.WM_STOCK_PRIVATE!=='enabled'||env.VERCEL||!env.WM_STOCK_PASSWORD||!env.WM_STOCK_DB_CA||
  bindingKey.length!==32||!Number.isInteger(port)||port<1024||port>65535)throw Error();
 const postgres=(await import('postgres')).default;
 const host='db.bbkgwqoigmznxirztkii.supabase.co';
 const db=postgres({host,database:'postgres',port:5432,user:'wm_stock_runner',
  password:env.WM_STOCK_PASSWORD,ssl:{ca:env.WM_STOCK_DB_CA,rejectUnauthorized:true,servername:host,checkServerIdentity:(_,cert)=>checkServerIdentity(host,cert)},
  types:evidenceTypes,prepare:false,fetch_types:false,max:3,connect_timeout:6,debug:false,onnotice:()=>{}});
 const server=stockServer(db,bindingKey,{ca:env.WM_STOCK_CLIENT_CA,key:env.WM_STOCK_KEY,cert:env.WM_STOCK_CERT,peer:env.WM_STOCK_CLIENT_FINGERPRINT});
 server.on('close',()=>db.end({timeout:2}).catch(()=>{}));
 server.on('error',()=>{process.exitCode=1;server.close()});
 return server.listen(port,env.WM_STOCK_BIND??'127.0.0.1');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 start(process.env).catch(()=>{console.error('Private stock service unavailable');process.exitCode=1});
