const calendar=new Intl.DateTimeFormat('en-CA',{
  timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'
});

// Compare actual events with their evidence, never derive a missing event date.
export function sydneyEvidenceDay(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value))return null;
  const local=value.slice(0,10);
  const instant=new Date(value);
  if(new Date(local+'T00:00:00Z').toJSON()?.slice(0,10)!==local||!Number.isFinite(instant.getTime()))return null;
  const parts=Object.fromEntries(calendar.formatToParts(instant).map(p=>[p.type,p.value]));
  return [parts.year,parts.month,parts.day].join('-');
}
