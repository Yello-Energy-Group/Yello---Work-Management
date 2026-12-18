import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

// The active server supplies the authenticated selection and expected digest.
// Read in separate transactions so revocation during rendering is visible.
let active=0;
export async function adminDocumentPage({read,renderDocument},selection,page){
  const check=ok=>{if(!ok)throw Error('Admin document unavailable');};
  check(active<2&&Number.isSafeInteger(page)&&page>=1&&page<=500);
  active++;
  let bytes;
  try{
    const {native,actor,provider,root,event,submission,sourceVersion,orderVersion,document,digest}=selection;
    const args=[native,actor,provider,root,event,submission,sourceVersion,orderVersion,document];
    const expected={native,actor,provider,root,event,submission,sourceVersion,orderVersion,document,digest};
    const result=await read([...args,true]);
    const {content,assignment,until,...returned}=result??{};
    check(isDeepStrictEqual(returned,expected)&&typeof assignment==='string'&&assignment.length===36&&
      Number.isSafeInteger(until)&&until>Date.now()&&typeof content==='string'&&content.length<=16777216&&assignment===selection.assignment);
    bytes=Buffer.from(content,'base64');
    check(bytes.length>=100&&bytes.length<=(document===submission?12582912:4194304)&&createHash('sha256').update(bytes).digest('hex')===digest);
    const rendered=await renderDocument(bytes,page);
    check(rendered.page===page&&Number.isInteger(rendered.pages)&&rendered.pages>=page&&
      rendered.pages<=500&&typeof rendered.image==='string'&&rendered.image.length>0);
    const current=await read([...args,false]);
    check(isDeepStrictEqual(current,{...expected,content:null,assignment,until})&&until>Date.now());
    return {page,pages:rendered.pages,image:rendered.image,until};
  }catch{throw Error('Admin document unavailable');}
  finally{bytes?.fill(0);active--;}
}
