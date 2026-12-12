export function journeyShortcuts(accountId,env=process.env){
  if(!accountId)return false;
  const systems=(env.WORK_CRM_SYSTEMS_USER_IDS||'').split(',').map(id=>id.trim()).filter(Boolean);
  return accountId===env.WORK_CRM_OWNER_USER_ID||systems.includes(accountId);
}
