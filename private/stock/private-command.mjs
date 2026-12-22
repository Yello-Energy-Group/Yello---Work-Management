// Private process only. One database transaction for the entire original-user command.
import {createPrivateStock} from './protected.mjs';
const need=v=>{if(!v)throw Error('Stock unavailable')};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const check=`select session_user=current_user and current_user='wm_stock_runner'
 and current_database()='postgres' and not (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)
 and rolvaliduntil>clock_timestamp() and not exists(select from pg_auth_members where member=r.oid)
 and not exists(select from pg_namespace n where n.nspname in ('wm_access','wm_endpoint','sales_intake','auth')
 and has_schema_privilege(current_user,n.oid,'usage'))
 and not has_schema_privilege(current_user,'wm_stock','create') as allowed from pg_roles r where rolname=current_user`;
export function privateCommand(client,key){
 need(typeof client?.begin==='function'&&Buffer.isBuffer(key)&&key.length===32);
 return async ({native,actor,provider,version,until,root,sv,action})=>{
  need(typeof native==='string'&&/^[a-f0-9]{64}$/.test(native)&&[actor,provider,root].every(uuid)
    &&typeof version==='string'&&/^[1-9][0-9]{0,18}$/.test(version)&&Number.isSafeInteger(until)&&until>Date.now()
    &&Number.isSafeInteger(sv)&&sv>0);
  const context=JSON.stringify({native,actor,provider,version,until,root,sv,op:action.operation,
   id:action.id,sku:action.sku,skus:action.skus});
  const db={transaction:fn=>client.begin(async sql=>{
   await sql.unsafe('set transaction isolation level read committed, read write');
   await sql.unsafe('set local search_path=pg_catalog,pg_temp');
   await sql.unsafe('set local jit=off');
   await sql.unsafe("set local statement_timeout='8s'");
   await sql.unsafe("set local lock_timeout='2s'");
   await sql.unsafe("set local idle_in_transaction_session_timeout='10s'");
   need((await sql.unsafe(check))[0]?.allowed===true);
   await sql.unsafe("select set_config('wm.stock',$1,true) is not null",[context]);
   const tx={query:async(text,args=[])=>{
    // Only fixed workflow statements. The login has no base schema privileges.
    const query=text.replace(/\b(?:auth|wm_access|wm_endpoint|sales_intake)\./g,'wm_stock.')
      .replace("encode(sha256(f.body),'hex')","f.calculated_digest");
    return {rows:Array.from(await sql.unsafe(query,args))};
   }};
   const authenticate=async (dbtx,id)=>{
    need(dbtx===tx&&id===native&&until>Date.now());
    const rows=await sql.unsafe('select actor,provider,grant_version::text from wm_stock.context()');
    need(rows.length===1&&rows[0].actor===actor&&rows[0].provider===provider&&rows[0].grant_version===version);
    return {nativeSessionId:native,actor,providerSessionId:provider,grantVersion:version,until};
   };
   await authenticate(tx,native);
   const out=await fn(tx,authenticate);
   await authenticate(tx,native);
   need(out.until>Date.now());
   return out;
  })};
  return db.transaction((tx,authenticate)=>createPrivateStock({key,authenticate,
    db:{transaction:fn=>fn(tx)}})(native,root,sv,action));
 };
}
