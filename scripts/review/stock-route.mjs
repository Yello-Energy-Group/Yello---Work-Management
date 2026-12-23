import {AccessError} from '../hosted-access-provider.mjs';

// Inject only a private command function. The public server cannot run SQL.
export function stockRoute(command){
 if(typeof command!=='function')throw Error('Missing stock service');
 return async function stock(req,native){
  try{
   const parts=/^\/api\/accounts-stock\/([a-f0-9-]{36})\/([1-9]\d{0,9})\/1$/.exec(req.url);
   if(!parts||typeof native!=='string'||!/^[0-9a-f]{64}$/.test(native)||
     req.headers['sec-fetch-site']!=='same-origin'||req.headers['x-wm-stock']!=='1')throw Error();
   let action={operation:'requirements'};
   if(req.method==='POST'){
    if(req.headers['content-type']!=='application/json'||req.headers['content-encoding'])throw Error();
    let total=0;const chunks=[];
    for await(const chunk of req){total+=chunk.length;if(total>16384)throw Error();chunks.push(chunk)}
    action=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(!['balance','opening','confirm'].includes(action?.operation))throw Error();
   }else if(req.method!=='GET')throw Error();
   const {output,until}=await command(native,parts[1],Number(parts[2]),action,req);
   if(!Number.isSafeInteger(until)||until<=Date.now()||typeof output?.binding!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(output.binding))throw Error();
   const bind=output.binding;
   const text=(s,max=256)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max;
   const qty=n=>Number.isSafeInteger(n)&&n>=0;
   if(['opening','balance'].includes(action.operation)){
    const {index,sku,recorded,units,available}=output;
    if(!qty(index)||index!==action.index||!text(sku,128)||sku!==action.sku||typeof recorded!=='boolean'||
       (recorded&&(!qty(units)||!qty(available)||available>units))||
       (action.operation==='opening'&&(!recorded||units!==action.units)))throw Error();
    return {output:{binding:bind,index,sku,recorded,...(recorded&&{units,available})},until,finance:false};
   }
   if(!text(output.saleId)||!Array.isArray(output.lines)||!output.lines.length)throw Error();
   const lines=output.lines.map(({index,name,group,capacity,quantity},i)=>{
    if(index!==i||!text(name)||!text(group,128)||!(capacity===null||text(capacity,128))||!qty(quantity)||quantity<1)throw Error();
    return {index,name,group,capacity,quantity};
   });
   const {held}=output;
   if(held!==null&&(!Array.isArray(held)||held.length!==lines.length||held.some(x=>!text(x,128))))throw Error();
   if(action.operation==='confirm'&&(!held||JSON.stringify(action.skus)!==JSON.stringify(held)))throw Error();
   if(typeof output.mayReserve!=='boolean'||(!output.mayReserve&&held))throw Error();
   return {output:{binding:bind,saleId:output.saleId,lines,held,mayReserve:output.mayReserve},until,finance:false};
  }catch{throw new AccessError(403,'Stock unavailable for this assignment.')}
 };
}
