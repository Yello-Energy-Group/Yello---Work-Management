import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {documentPage,renderDocument,inspectProposal} from '../hosted-document.mjs';
import {boundedTransport} from '../hosted-access-runtime.mjs';
const selection={nativeSessionId:'fictional',actorId:'actor',providerSessionId:'provider',boardId:'18440106270',itemId:'32'};
const data=Buffer.from('%PDF-fictional');
const tool=async (cmd,args)=>{
  if(cmd==='pdfsig'){
    assert.deepEqual(args,['-nocert','-no-ocsp','-']);
    return Buffer.from('Signature #1:\n  - Signer: confidential\n  - Total document signed\n  - Signature Validation: Signature is Valid.\n');
  }
  return Buffer.from('Signed by confidential · DocuSign');
};
assert.deepEqual(await inspectProposal(Buffer.from('%PDF-/ByteRange'),tool),
  {signature:'integrity-only',hint:'DocuSign',acceptance:'page 1'});
assert.equal((await inspectProposal(data,tool)).signature,'review');
assert.equal((await inspectProposal(data,async()=>Buffer.from('File does not contain any signatures'))).signature,'not-detected');
assert.equal((await inspectProposal(data,async()=>{throw Error();})).signature,'no-byte-range');
const report=await inspectProposal(data,async cmd=>Buffer.from(cmd==='pdfsig'?'File does not contain any signatures':
  'Pylontech\fSignature Certificate Reference number: AAAA BBBB CCCC DDDD EEEE Signed on 01 Jan 2020 IP address: confidential'));
assert.equal(report.hint,'none (certificate, reference, dated wording, audit wording)');
const file={...selection,slot:1,digest:createHash('sha256').update(data).digest('hex'),
  bytes:data.length,content:data.toString('base64'),object:null};
const jpeg=Buffer.from('ffd8ffe0ffd9','hex');
const run=async cmd=>cmd==='pdfinfo'?Buffer.from('Pages: 2\nEncrypted: no\n'):jpeg;
const render=(bytes,page)=>renderDocument(bytes,page,run);
const read=(row,page=1)=>documentPage({rpc:async()=>row,exchange:async()=>({status:200,ok:true,body:data})},
  selection,1,page,render);
assert.deepEqual(await read(file,2),{slot:1,page:2,pages:2,image:jpeg.toString('base64')});
const object={...file,content:null,object:'0001.pdf'};
assert.deepEqual(await read(file),await read(object));
for(const change of [{bytes:0},{digest:'a'.repeat(64)},{boardId:'18440106617'},{itemId:'10'},{slot:2},
  {providerSessionId:'retired'},{nativeSessionId:'other'},{actorId:'other'},{object:'../0001.pdf'},{content:'bad'}])
  await assert.rejects(read({...object,...change}),{status:503});
for(const n of [0,3,501,1.1])await assert.rejects(read(file,n),{status:503});
await assert.rejects(render(Buffer.from('unrecognised'),1));
await assert.rejects(renderDocument(data,1,async()=>Buffer.from('Pages: 1\nEncrypted: yes')));
await assert.rejects(render(jpeg,2));
const transport=boundedTransport('https://example.invalid',async()=>new Response(data),500);
const path='/storage/v1/object/authenticated/wm-private-sample-20261216/0001.pdf';
assert.deepEqual((await transport(path,{method:'GET'},'document')).body,data);
await assert.rejects(transport(path+'?url',{method:'GET'},'document'));
console.log('Fictional attachment scope, integrity, format, transport and page limits passed.');
