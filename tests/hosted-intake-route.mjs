import assert from 'node:assert/strict';
import {hostedAccessApp} from '../scripts/hosted-access-app.mjs';
import {createProtectedNativeUi} from '../scripts/protected-native-ui.mjs';
import {parseNativeRoute} from '../scripts/native-read-routes.mjs';
const origin=new URL('https://qa.invalid'),calls=[];
const provider={readNative:async(id,route)=>{calls.push(route);return {until:Date.now()+60000,output:{}}}};
const app=hostedAccessApp(origin,provider,{nativeUi:createProtectedNativeUi(provider),nativeRoute:parseNativeRoute});
const key='11111111-1111-4111-8111-111111111111';
const url='/api/admin/'+key+'?sourceVersion=2&orderVersion=1';
async function get(url,site='same-origin'){
 let status;
 await app({url,method:'GET',headers:{host:origin.host,'sec-fetch-site':site,cookie:'__Host-wm_prototype='+'a'.repeat(64)},headersDistinct:{host:[origin.host]}},{setHeader(){},writeHead(n){status=n},end(){}});
 return status;
}
assert.equal(await get('/api/admin'),200);
assert.equal(await get(url),200);
assert.deepEqual(calls[1],{area:'admin',intake:true,id:key,version:{p_sv:2,p_ov:1}});
for(const invalid of [url+'&extra=x',url.replace('orderVersion=1','orderVersion=2'),url.replace('=2','=0'),url.replace('=2','=2147483648'),url.split('?')[0]])assert.ok(await get(invalid)>=400);
assert.equal(await get(url,'cross-site'),403);
assert.deepEqual(calls.slice(2),[null]); // Unversioned path checks session only.
console.log('Admin list and exact detail passed. Six invalid requests denied before order read.');
