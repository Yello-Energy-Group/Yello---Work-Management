import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {posix} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const base='../../../';
const path=p=>new URL(p,import.meta.url);
const read=p=>readFileSync(path(p),'utf8').replaceAll('\r','');
const files=new Map();
const entry=process.argv[2],active=process.argv[3]==='enabled';
assert.match(entry,/^dpl_[A-Za-z0-9]{16,48}$/);
const release="export const workDeployment='"+entry+"';\nexport const enabled="+active+";\n";
files.set('release.mjs',release);
function visit(p){
 if(files.has(p))return;
 assert(/^(public\/|private\/|scripts\/)[a-zA-Z0-9/_.-]+\.m?js$/.test(p)&&!p.includes('..')||['server.mjs','identity.mjs'].includes(p),p);
 const body=read(p.includes('/')?base+p:p);
 files.set(p,body);
 for(const [,name] of body.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"]([^'"]+)['"]/g)){
  if(name.startsWith('node:')||name==='postgres'||name==='jose')continue;
  assert(name.startsWith('.'),name);visit(posix.join(posix.dirname(p),name));
 }
}
visit('server.mjs');
for(const p of ['package.json','package-lock.json'])files.set(p,read(p));
files.set('vercel.json','{"regions":["syd1"]}\n');
files.set('Dockerfile.vercel','FROM node:22-bookworm-slim\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm ci --omit=dev --ignore-scripts\nCOPY --chown=node:node . ./\nENV PORT=8080\nEXPOSE 8080\nUSER node\nCMD ["node","server.mjs"]\n');
const manifest=[];
for(const [file,body] of files){
 assert(!/check-|fixture|\.sql$|\.env|sample-|node_modules|^private\/stock\/service/.test(file),file);
 mkdirSync(new URL('.',path('bundle/'+file)),{recursive:true});
 writeFileSync(path('bundle/'+file),body);
 manifest.push({file,sha:createHash('sha1').update(body).digest('hex'),size:Buffer.byteLength(body)});
}
writeFileSync(path('manifest.json'),JSON.stringify(manifest,null,2));
await import('./bundle/server.mjs');
console.log('Dedicated preview package loaded',entry,active,manifest.length);
