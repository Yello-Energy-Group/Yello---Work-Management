import {createRemoteJWKSet,decodeJwt,jwtVerify} from 'jose';
const team='yello-energy-group',work='yello-work-management';
const trusted=new Map(['https://oidc.vercel.com','https://oidc.vercel.com/'+team].map(iss=>
 [iss,createRemoteJWKSet(new URL(iss+'/.well-known/jwks'),{timeoutDuration:3500})]));
const deny=()=>{throw Error('Unexpected Work identity')};
export async function verifyWork(jwt,expected,keys=trusted){
 if(typeof jwt!=='string'||jwt.length>12288||!/^dpl_[A-Za-z0-9]{16,48}$/.test(expected??''))deny();
 const {iss}=decodeJwt(jwt);
 if(!trusted.has(iss)||!keys.has(iss))deny();
 const {payload:p}=await jwtVerify(jwt,keys.get(iss),{
  issuer:iss,audience:'https://vercel.com/'+team,subject:'owner:'+team+':project:'+work+':environment:preview',
  requiredClaims:['iat','exp','deployment_id','environment','project_id','owner_id'],algorithms:['RS256','ES256']});
 if(p.owner_id!=='team_HwzO0aKWirdTSL3lJWudD9t1'||p.project_id!=='prj_MkdAVfXzjF9SKk0CL7qDzWIOr5Iy'||p.environment!=='preview'||
    p.deployment_id!==expected||!Number.isSafeInteger(p.iat)||p.iat>Date.now()/1000+30||p.exp<=p.iat)deny();
 return p.exp*1000;
}
