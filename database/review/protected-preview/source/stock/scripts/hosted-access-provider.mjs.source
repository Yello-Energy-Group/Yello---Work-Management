import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

export class AccessError extends Error {
  constructor(status,message){super(message);this.status=status;}
}

export const accessLandings=Object.freeze({
  management:'/qa/management',rep:'/qa/assigned-lead',finance:'/qa/finance'
});
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export const isRole=role=>typeof role==='string'&&(role==='projects'||Object.hasOwn(accessLandings,role));
const rejected=()=>new AccessError(401,'Sign-in was rejected.');
export const unavailable=()=>new AccessError(503,'Work Management is unavailable.');

function verifiedTimes(token){
  if(typeof token!=='string'||token.length>12000||!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)){
    throw rejected();
  }
  let claims;
  try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));}
  catch{throw rejected();}
  const now=Date.now();
  if(!claims||typeof claims.sub!=='string'||!uuid.test(claims.sub)
    ||typeof claims.session_id!=='string'||!uuid.test(claims.session_id)
    ||!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.exp)
    ||claims.iat<0||claims.iat*1000>now+60000||claims.exp<=claims.iat
    ||!Number.isFinite(new Date(claims.exp*1000).getTime())||claims.exp*1000<=now){
    throw rejected();
  }
  return claims;
}

export function createHostedAccessProvider({auth,rpc,key,nativeReader}){
  function encrypt(token,id){
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id));
    return Buffer.concat([iv,cipher.update(token,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64url');
  }
  function decrypt(value,id){
    const bytes=Buffer.from(value,'base64url');
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');
  }
  const bearer=token=>({Authorization:'Bearer '+token});
  const logout=token=>auth('/auth/v1/logout?scope=local',{method:'POST',headers:bearer(token)});

  async function retireAtProvider(id,encryptedToken){
    if(encryptedToken===null)return;
    let confirmed;
    try{confirmed=(await logout(decrypt(encryptedToken,id))).status===204;}
    catch{return;/* A transient provider failure leaves retirement material queued. */}
    await rpc('finish',[id,confirmed]);
    return confirmed;
  }

  return {
    ...(nativeReader&&{readNative:nativeReader({rpc,unseal:decrypt,verify:verifiedTimes,exchange:auth})}),
    async signIn(id,email,password){
      const result=await auth('/auth/v1/token?grant_type=password',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})
      },true);
      if([400,401,403].includes(result.status))throw rejected();
      if(!result.ok||!isObject(result.body)||typeof result.body.access_token!=='string'
        ||result.body.access_token.length===0)throw unavailable();
      const {access_token:token}=result.body;
      const claims=verifiedTimes(token);
      try{
        const response=await auth('/auth/v1/user',{method:'GET',headers:bearer(token)},true);
        if([400,401,403].includes(response.status))throw rejected();
        if(!response.ok||!isObject(response.body)||typeof response.body.id!=='string'
          ||!uuid.test(response.body.id))throw unavailable();
        if(response.body.id!==claims.sub)throw rejected();
        const expires=new Date(Math.min(claims.exp*1000,Date.now()+3599000));
        if(expires.getTime()<=Date.now())throw rejected();
        const role=await rpc('open',[id,claims.sub,claims.session_id,new Date(claims.iat*1000).toISOString(),
          new Date(claims.exp*1000).toISOString(),expires.toISOString(),encrypt(token,id)]);
        if(role===null)throw new AccessError(403,'Work Management access denied.');
        return role;
      }catch(error){
        try{await logout(token);}catch{/* The unadmitted login has no application session. */}
        throw error;
      }
    },
    async read(id,surface,target){
      return id?rpc('read',[id,surface,target]):{status:'signed_out'};
    },
    async signOut(id){
      const encryptedToken=await rpc('retire',[id]);
      try{await retireAtProvider(id,encryptedToken);}
      catch{/* The application session is already retired and the worker can retry. */}
    },
    async retrySignOut(){
      const pending=await rpc('pending',[]);
      const results=await Promise.allSettled(pending.map(({id,token})=>retireAtProvider(id,token)));
      const confirmed=results.filter(r=>r.status==='fulfilled'&&r.value===true).length;
      return {leased:pending.length,confirmed,unconfirmed:pending.length-confirmed};
    }
  };
}
