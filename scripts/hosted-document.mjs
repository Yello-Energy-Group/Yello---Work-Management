import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {AccessError,unavailable} from './hosted-access-provider.mjs';

// Isolated renderer. No user paths, temporary files, credentials or inherited app environment.
const imageScript=`
import io,sys,warnings
from PIL import Image,ImageOps
warnings.simplefilter("error",Image.DecompressionBombWarning)
Image.MAX_IMAGE_PIXELS=32000000
with Image.open(io.BytesIO(sys.stdin.buffer.read()),formats=["JPEG","PNG"]) as src:
    if getattr(src,"n_frames",1)!=1: raise ValueError()
    src.thumbnail((1600,1600))
    rgb=ImageOps.exif_transpose(src).convert("RGB")
    rgb.info.clear()
    rgb.save(sys.stdout.buffer,"JPEG",quality=88)
`;
// Give Poppler seekable input without persisting private documents on disk.
const pdfScript=`
import os,sys,resource
fd=os.memfd_create("page",0)
with os.fdopen(fd,"wb",closefd=False) as out:
    out.write(sys.stdin.buffer.read())
os.lseek(fd,0,os.SEEK_SET)
resource.setrlimit(resource.RLIMIT_FSIZE,(0,0))
os.execv(sys.argv[1],sys.argv[1:-1]+["/proc/self/fd/"+str(fd)])
`;
function run(command,args,bytes,max){
  return new Promise((resolve,reject)=>{
    const pdf=command==='pdfinfo'||command==='pdftoppm';
    const argv=pdf?['-I','-B','-c',pdfScript,'/usr/bin/'+command,...args]:args;
    const child=spawn('/usr/bin/prlimit',['--as=402653184','--cpu=4',pdf?'--fsize='+Math.min(bytes.length,12582912):'--fsize=0','--core=0',
      '--','/usr/bin/python3',...argv],{cwd:'/tmp',env:{LANG:'C',HOME:'/nonexistent'},
      stdio:['pipe','pipe','ignore'],timeout:5500,killSignal:'SIGKILL'});
    const chunks=[];
    let length=0;
    const fail=()=>{child.kill('SIGKILL');reject(unavailable());};
    child.on('error',fail);
    child.stdin.on('error',fail);
    child.stdout.on('error',fail);
    child.stdout.on('data',chunk=>{
      length+=chunk.length;
      if(length>max)return fail();
      chunks.push(chunk);
    });
    child.on('close',code=>code===0&&length>0&&length<=max?resolve(Buffer.concat(chunks)):reject(unavailable()));
    child.stdin.end(bytes);
  });
}

export async function renderDocument(bytes,page,execute=run){
  if(!Number.isSafeInteger(page)||page<1||page>500)throw unavailable();
  let pages=1,image;
  if(bytes.subarray(0,5).toString()==='%PDF-'){
    const info=(await execute('pdfinfo',['-'],bytes,65536)).toString();
    pages=Number(info.match(/^Pages:\s+(\d+)\s*$/m)?.[1]);
    if(!Number.isInteger(pages)||pages<page||pages>500||!/^Encrypted:\s+no\s*$/m.test(info))throw unavailable();
    image=await execute('pdftoppm',['-f',String(page),'-l',String(page),'-singlefile',
      '-scale-to','1600','-jpeg','-jpegopt','quality=88','-'],bytes,2500000);
  }else{
    if(page!==1||!(bytes.subarray(0,3).toString('hex')==='ffd8ff'||
      bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'))throw unavailable();
    image=await execute('python3',['-I','-B','-c',imageScript],bytes,2500000);
  }
  if(image.subarray(0,3).toString('hex')!=='ffd8ff'||image.subarray(-2).toString('hex')!=='ffd9')throw unavailable();
  return {page,pages,image:image.toString('base64')};
}

let active=0;
export async function documentPage(deps,selection,slot,page,render=renderDocument){
  if(active>=2||!Number.isSafeInteger(slot)||slot<1||slot>91)throw unavailable();
  active++;
  let stage='File lookup';
  try{
    const {nativeSessionId,actorId,providerSessionId,boardId,itemId,token}=selection;
    const args=[nativeSessionId,actorId,providerSessionId,boardId,itemId,String(slot)];
    const file=await deps.rpc('document',args);
    stage='File verification';
    if(file?.nativeSessionId!==nativeSessionId||file.actorId!==actorId||
       file.providerSessionId!==providerSessionId||file.boardId!==boardId||file.itemId!==itemId||
       file.slot!==slot||!Number.isSafeInteger(file.bytes)||file.bytes<1||file.bytes>4800000||
       typeof file.digest!=='string'||!/^[0-9a-f]{64}$/.test(file.digest))throw unavailable();
    let data;
    if(file.object===null&&typeof file.content==='string'){
      data=Buffer.from(file.content,'base64');
    }else if(file.content===null&&typeof file.object==='string'&&/^\d{4}\.(pdf|png|jpg)$/.test(file.object)){
      stage='Private storage';
      const result=await deps.exchange('/storage/v1/object/authenticated/wm-private-sample-20261216/'+file.object,
        {method:'GET',headers:{Authorization:'Bearer '+token}},'document');
      if(result?.status!==200||!result.ok||!Buffer.isBuffer(result.body)){
        if([400,404].includes(result?.status))stage='Stored file';
        if([401,403].includes(result?.status))stage='Storage authorization';
        if(result?.reason==='permissions')stage='Storage permission';
        if(result?.reason==='bucket')stage='Storage bucket';
        if(result?.reason==='identity')stage='Storage identity';
        if(result?.reason==='database')stage='Storage query';
        if(result?.reason==='object')stage='Private object';
        throw unavailable();
      }
      data=result.body;
    }else throw unavailable();
    stage='Integrity check';
    if(data.length!==file.bytes||createHash('sha256').update(data).digest('hex')!==file.digest)throw unavailable();
    stage='Page rendering';
    const output=await render(data,page);
    return {slot,...output};
  }catch{throw new AccessError(503,stage+' unavailable.');}
  finally{active--;}
}

const signedKeys=['nativeSessionId','actorId','providerSessionId','root','until','bytes','digest','content','submission','receipt','event','assignment'];
const signedUuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function signedBytes(file,args){
  if(!file||Object.keys(file).length!==signedKeys.length||!signedKeys.every(k=>Object.hasOwn(file,k))||
     !signedKeys.slice(0,4).every((k,i)=>file[k]===args[i])||
     ![file.submission,file.receipt,file.event].every(v=>typeof v==='string'&&signedUuid.test(v))||
     ![file.digest,file.assignment].every(v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v))||
     !Number.isSafeInteger(file.until)||file.until<=Date.now()||file.until>Date.now()+86400000||
     !Number.isSafeInteger(file.bytes)||file.bytes<100||file.bytes>12582912||
     typeof file.content!=='string'||file.content.length!==Math.ceil(file.bytes/3)*4)throw unavailable();
  const data=Buffer.from(file.content,'base64');
  if(data.length!==file.bytes||data.toString('base64')!==file.content||
     data.subarray(0,5).toString()!=='%PDF-'||createHash('sha256').update(data).digest('hex')!==file.digest)
    throw unavailable();
  return data;
}

export async function proposalPage({rpc,exchange},args,token,page,render=renderDocument){
  if(active>=2||!Number.isSafeInteger(page)||page<1||page>500)throw unavailable();
  active++;
  try{
    const file=await rpc('proposal',args);
    if(file&&Object.hasOwn(file,'content')){
      const data=signedBytes(file,args);
      const {pages,image}=await render(data,page);
      const current=await rpc('proposal',args);
      if(!current||Object.keys(current).length!==signedKeys.length||
         signedKeys.some(k=>current[k]!==file[k])||file.until<=Date.now())throw unavailable();
      return {until:file.until,output:{slot:1,page,pages,image}};
    }
    if(!Number.isSafeInteger(file.until)||file.until<=Date.now()||file.until>Date.now()+86400000||
       !Number.isSafeInteger(file.bytes)||file.bytes<5||file.bytes>4800000||
       !/^[0-9]{4}\.pdf$/.test(file.object)||![file.digest,file.proof].every(v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)))throw unavailable();
    const response=await exchange('/storage/v1/object/authenticated/wm-private-sample-20261216/'+file.object,
      {method:'GET',headers:{Authorization:'Bearer '+token,'x-wm-proposal':file.proof}},'document');
    const data=response?.body;
    if(!response?.ok||response.status!==200||!Buffer.isBuffer(data)||data.length!==file.bytes||
       data.subarray(0,5).toString()!=='%PDF-'||createHash('sha256').update(data).digest('hex')!==file.digest)
      throw new AccessError(503,'Private storage unavailable.');
    const {pages,image}=await render(data,page);
    const current=await rpc('proposal',args);
    if(Object.keys(file).some(k=>file[k]!==current[k])||file.until<=Date.now())throw unavailable();
    return {until:file.until,output:{slot:1,page,pages,image}};
  }finally{active--;}
}
