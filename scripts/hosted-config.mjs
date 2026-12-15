const testProjectRef='bbkgwqoigmznxirztkii';
const testSupabaseUrl='https://'+testProjectRef+'.supabase.co';

const incompatibleEnvironment=[
  /^(?:WORK_CRM_)?SUPABASE_(?:SECRET|SERVICE|ADMIN|ACCESS_TOKEN|JWT|API_KEY|DB|ANON_KEY)/i,
  /^(?:(?:WORK_CRM_)?DATABASE_URL|POSTGRES_.+|PGPASSWORD)$/i,
  /^WORK_CRM_(?:REVIEW_|LOCAL_|SEED_|QA_MEMBER_|PAYMENT_REVIEW_AUTHORITY$|PAYMENT_EXAMPLES_PATH$|SALE_SUBMISSIONS_PATH$|.*_SNAPSHOT(?:_|$))/i,
  /^YELLO_APP_ORIGIN$/i,
];

export function readHostedConfig(env){
  if(Object.entries(env).some(([name,value])=>value&&incompatibleEnvironment.some(pattern=>pattern.test(name)))){
    throw Error('Incompatible hosted environment.');
  }

  const origin=env.WORK_CRM_HOSTED_ORIGIN;
  const url=new URL(origin);
  const rawPort=env.PORT??'8080';
  const port=Number(rawPort);
  if(url.protocol!=='https:'||url.origin!==origin||!Number.isInteger(port)||port<1||port>65535||String(port)!==rawPort){
    throw Error('Invalid hosted origin or port.');
  }

  const publishableKey=env.SUPABASE_PUBLISHABLE_KEY;
  const suppliedSessionKey=env.WORK_CRM_SESSION_KEY;
  const sessionKey=Buffer.from(suppliedSessionKey??'','base64url');
  if(env.WORK_CRM_SUPABASE_PROJECT_REF!==testProjectRef||env.SUPABASE_URL!==testSupabaseUrl||
    typeof publishableKey!=='string'||publishableKey.length>256||
    publishableKey.match(/^sb_publishable_[A-Za-z0-9_-]{16,}$/)?.[0]!==publishableKey||
    sessionKey.length!==32||sessionKey.toString('base64url')!==suppliedSessionKey){
    throw Error('Invalid hosted authentication configuration.');
  }

  return Object.freeze({origin,host:url.host,port,projectRef:testProjectRef,supabaseUrl:testSupabaseUrl,publishableKey,sessionKey});
}
