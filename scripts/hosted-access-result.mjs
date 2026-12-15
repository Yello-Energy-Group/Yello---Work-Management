import {isRole} from './hosted-access-provider.mjs';

export const recordIdPattern='[A-Za-z0-9][A-Za-z0-9-]{0,63}';
const recordIdRegex=new RegExp('^'+recordIdPattern+'$');
const text=value=>typeof value==='string';
const recordId=value=>text(value)&&recordIdRegex.test(value);
const cents=value=>Number.isInteger(value)&&value>=-2147483648&&value<=2147483647;
const emptyList=value=>Array.isArray(value)&&value.length===0;
const sessionId=value=>text(value)&&/^[a-f0-9]{64}$/.test(value);
const encryptedToken=value=>text(value)&&/^[A-Za-z0-9_-]{39,16384}$/.test(value);
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const nullableText=value=>value===null||text(value);
function nullableDate(value){
  if(value===null)return true;
  if(!text(value)||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

function shape(value,fields){
  return isObject(value)&&Object.keys(value).length===Object.keys(fields).length
    &&Object.entries(fields).every(([key,valid])=>Object.hasOwn(value,key)&&valid(value[key]));
}

const lead={leadId:recordId,clientName:text,status:text,nextAction:text};
const scopes={
  management:{role:'management',target:'id',fields:{id:recordId,leadId:recordId,saleId:recordId,
    clientName:text,status:text}},
  lead:{role:'rep',target:'leadId',fields:lead},
  rep:{role:'rep',target:'id',fields:{...lead,id:recordId}},
  finance:{role:'finance',target:'saleId',fields:{id:recordId,saleId:recordId,name:text,
    bookedDate:nullableDate,completedDate:nullableDate,totalInvoice:cents,paid:cents,balance:cents,status:text,
    amounts:value=>shape(value,{invoiceNo:nullableText,dueDate:nullableDate}),
    receipts:emptyList,flags:emptyList,snapshot:value=>value===true}}
};
const actor=value=>text(value)&&value.trim().length>0;
const identity=value=>shape(value,{actor,role:isRole});
const ok=value=>value==='ok';
const uuid=value=>text(value)&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const milliseconds=value=>Number.isSafeInteger(value)&&value>0;
const activeBinding=value=>shape(value,{
  id:sessionId,actor,role:isRole,userId:uuid,providerId:uuid,
  grantVersion:value=>text(value)&&/^[1-9]\d{0,18}$/.test(value),
  expiresAt:milliseconds,providerExpiresAt:milliseconds,
  authExpiresAt:value=>value===null||milliseconds(value),token:encryptedToken
});

function validRead(surface,target,value){
  if(surface==='native-active-read')return target===null&&(
    (['signed_out','forbidden'].includes(value?.status)&&shape(value,{status:text}))||
    shape(value,{status:ok,binding:activeBinding})
  );
  if(['signed_out','forbidden','missing'].includes(value?.status)){
    return shape(value,{status:text});
  }
  if(surface==='session')return target===null&&shape(value,{status:ok,identity});
  const match=/^(management|lead|rep|finance)-(list|detail)$/.exec(surface);
  if(!match)return false;
  const [,scope,kind]=match;
  const projection=scopes[scope];
  const row=record=>shape(record,projection.fields)&&(scope!=='finance'||record.id===record.saleId);
  const data=kind==='list'
    ?records=>target===null&&Array.isArray(records)&&records.every(row)
    :record=>recordId(target)&&row(record)&&record[projection.target]===target;
  return shape(value,{status:ok,identity:entry=>identity(entry)&&entry.role===projection.role,data});
}

export function validAccessResult(name,values,value){
  switch(name){
    case 'open':return value===null||isRole(value);
    case 'read':return validRead(values[1],values[2],value);
    case 'retire':return value===null||encryptedToken(value);
    case 'pending':return Array.isArray(value)&&value.length<=8
      &&value.every(entry=>shape(entry,{id:sessionId,token:encryptedToken}));
    default:return false;
  }
}
