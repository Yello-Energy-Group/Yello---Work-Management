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
args=sys.argv[1:-1]+["/proc/self/fd/"+str(fd)]
if sys.argv[1]=="/usr/bin/pdftotext": args.append("-")
os.execv(sys.argv[1],args)
`;
function run(command,args,bytes,max){
  return new Promise((resolve,reject)=>{
    const pdf=['pdfinfo','pdftoppm','pdfsig','pdftotext'].includes(command);
    const argv=pdf?['-I','-B','-c',pdfScript,'/usr/bin/'+command,...args]:args;
    const child=spawn('/usr/bin/prlimit',['--as=402653184','--cpu=4',pdf?'--fsize=4800000':'--fsize=0','--core=0',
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
    child.on('close',code=>{
      const data=Buffer.concat(chunks);
      if(command==='pdfsig'&&code===2&&/does not contain any signatures/i.test(data.toString()))return resolve(data);
      return code===0&&length>0&&length<=max?resolve(data):reject(unavailable());
    });
    child.stdin.end(bytes);
  });
}

// QA triage only. Never return PDF text, certificate names or raw tool output.
// Neither the result nor visible acceptance wording authorises a sale.
export async function inspectProposal(bytes,execute=run){
  let signature=bytes.includes('/ByteRange')?'review':'no-byte-range',hint='unavailable',acceptance='unavailable';
  try{
    const info=(await execute('pdfsig',['-nocert','-no-ocsp','-'],bytes,65536)).toString();
    const signatures=info.match(/^Signature #\d+:/gm)??[];
    if(!signatures.length&&/does not contain any signatures/i.test(info)&&!bytes.includes('/ByteRange'))signature='not-detected';
    else if(signatures.length){
      signature='review';
      if((info.match(/^\s*- Signature Validation: Signature is Valid\.\s*$/gm)??[]).length===signatures.length&&
        /^\s*- Total document signed\s*$/im.test(info)&&bytes.includes('/ByteRange'))signature='integrity-only';
    }
  }catch{/* Keep the original view usable if inspection fails. */}
  try{
    const text=(await execute('pdftotext',['-f','1','-l','100','-'],bytes,800000)).toString();
    if(text.trim()){
      hint=['DocuSign','PandaDoc','Dropbox Sign','HelloSign','Adobe Acrobat Sign','OpenSolar','Pylon','SolarPlus','SignNow','DocuSeal'].filter(name=>new RegExp('\\b'+name+'\\b','i').test(text)).join(', ')||'none';
      // Only fixed classifications. Do not emit any reference, contact or signature text.
      const clean=text.replace(/\s+/g,' ');
      const certificate=/signature certificate|certificate of (?:completion|signature)|signature audit trail/i.test(clean);
      const markers=[
        /(?:getpylon\.com|pylon\.solar|powered by pylon\b)/i.test(clean)&&'Pylon branding',
        certificate&&'certificate',
        /reference (?:number|no\.?)\s*:?\s*(?:[A-Z0-9]{4}[ -]){4}[A-Z0-9]{4}\b/i.test(clean)&&'reference',
        /(?:\bsigned\b|\baccepted\b|signature date)\s*(?:by\s+.{0,80}?\s+)?(?:on\s+)?[: -]*\d{1,4}[ ./-](?:\d\d?|[a-z]{3,9})[ ./-]\d{2,4}\b/i.test(clean)&&'dated wording',
        /(?:IP address|recipient verification|signature request|signed via)/i.test(clean)&&'audit wording',
        /(?:\bsale id|\bclient id|\blead id)\s*:?\s*[a-z0-9-]{3,}\b/i.test(clean)&&'CRM label',
      ].filter(Boolean);
      if(markers.length)hint+=' ('+markers.join(', ')+')';
      const index=text.split('\f').findIndex(page=>/\b(?:signed by|accepted by|date signed|signed electronically|electronically signed|date of acceptance)\b/i.test(page));
      acceptance=index<0?'not-detected':'page '+(index+1);
    }
  }catch{/* Do not disclose errors or PDF data. */}
  return {signature,hint,acceptance};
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
    if(file.proposalCheck===true&&boardId==='18440106617'&&page===1&&data.subarray(0,5).toString()==='%PDF-')
      return {slot,...output,inspection:await inspectProposal(data)};
    return {slot,...output};
  }catch{throw new AccessError(503,stage+' unavailable.');}
  finally{active--;}
}
