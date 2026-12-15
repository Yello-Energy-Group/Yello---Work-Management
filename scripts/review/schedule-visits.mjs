// Offline reference only. The trusted source must supply a complete, scoped
// snapshot and independently verified evidence. This is not an access check.
import {sydneyEvidenceDay} from './evidence-day.mjs';
const positive = n => Number.isSafeInteger(n) && n > 0;
const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
const day = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
function requireValid(ok) {
  if (!ok) throw new Error('Visit data unavailable');
}
const linkage = ['scheduleId','rootId','sourceVersion','orderVersion','releaseId','readinessStamp'];
const kinds = new Map([['proposed','schedule'],['confirmed','booking'],
  ['completed','completion'],['cancelled','cancellation']]);

export function reviewVisitDay(scope, snapshot, date, resourceId = null) {
  requireValid(day(date) && (resourceId === null || uuid(resourceId)) &&
    scope.releaseCurrent === true && positive(scope.sourceVersion) && positive(scope.orderVersion) &&
    ['scheduleId','rootId','releaseId','readinessStamp'].every(k => uuid(scope[k])) &&
    snapshot.complete === true && linkage.every(k => snapshot[k] === scope[k]) &&
    Array.isArray(snapshot.heads) && Array.isArray(snapshot.visits) && Array.isArray(snapshot.evidence));
  const heads = new Map(), current = new Map(), proofs = new Map(), seen = new Set();
  for (const h of snapshot.heads) {
    requireValid(uuid(h.visitId) && positive(h.revision) && !heads.has(h.visitId));
    heads.set(h.visitId,h.revision);
  }
  for (const proof of snapshot.evidence) {
    requireValid(uuid(proof.id) && !proofs.has(proof.id) && linkage.every(k => proof[k] === scope[k]));
    proofs.set(proof.id,proof);
  }
  for (const v of snapshot.visits) {
    const key = v.visitId + '/' + v.revision;
    requireValid(linkage.every(k => v[k] === scope[k]) && uuid(v.visitId) &&
      positive(v.revision) && v.revision <= heads.get(v.visitId) && !seen.has(key));
    seen.add(key);
    if (v.revision === heads.get(v.visitId)) current.set(v.visitId,v);
  }
  requireValid(current.size === heads.size);
  const result = [], assignments = new Set();
  for (const v of current.values()) {
    const proof = proofs.get(v.evidenceId);
    requireValid(kinds.has(v.state) && typeof v.work === 'string' && v.work.trim() &&
      proof?.verified === true && proof.kind === kinds.get(v.state) &&
      proof.visitId === v.visitId && proof.revision === v.revision &&
      proof.work === v.work && proof.date === v.date && uuid(proof.actorId) &&
      typeof proof.at === 'string' && day(proof.at.slice(0,10)) &&
      /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$/.test(proof.at));
    if (v.state === 'cancelled') {
      requireValid(v.date === null && v.assignment === null && proof.assignmentId === null &&
        Array.isArray(proof.resourceIds) && proof.resourceIds.length === 0);
      continue;
    }
    requireValid(day(v.date));
    if (v.state === 'completed') requireValid(v.date <= sydneyEvidenceDay(proof.at));
    const a = v.assignment;
    requireValid(proof.assignmentId === (a?.id ?? null) && Array.isArray(proof.resourceIds));
    if (a === null) requireValid(proof.resourceIds.length === 0);
    if (a !== null) {
      requireValid(a?.visitId === v.visitId && a.revision === v.revision && a.date === v.date &&
        uuid(a.id) && Array.isArray(a.resourceIds) && a.resourceIds.length > 0 &&
        a.resourceIds.every(uuid) && new Set(a.resourceIds).size === a.resourceIds.length &&
        !assignments.has(a.id) && proof.resourceIds.length === a.resourceIds.length &&
        a.resourceIds.every(id => proof.resourceIds.includes(id)));
      assignments.add(a.id);
    }
    if (date !== v.date || (resourceId !== null && !a?.resourceIds.includes(resourceId))) continue;
    result.push({...Object.fromEntries(linkage.map(k => [k, scope[k]])),
      visitId:v.visitId,revision:v.revision,work:v.work,state:v.state,date:v.date,
      assignmentId:a?.id ?? null,resourceIds:a ? [...a.resourceIds] : [],
      evidenceId:proof.id,actorId:proof.actorId,at:proof.at});
  }
  return result;
}
