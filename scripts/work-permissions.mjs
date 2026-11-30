import path from 'node:path';

const areas = ['admin', 'projects', 'finance', 'company'];
const central = areas.flatMap(area => ['dashboards', 'reports'].map(section => section + '/' + area));
const editable = ['admin-management', 'project-management', 'finance-management'];
const operational = [...editable, 'rectification-workmode', 'sales-management', 'activity-logs'];
export const keys = [...central, ...operational];
const everyone = [...areas];
const people = {
  vick: ['Vick Negi', everyone, operational],
  vinita: ['Vinita Negi', everyone, operational],
  nidhi: ['Nidhi Gupta', everyone, operational],
  nivaa: ['Nivaa', ['admin', 'company'], ['admin-management','activity-logs']],
  reginald: ['Reginald Autar', ['projects'], ['project-management','rectification-workmode','activity-logs']],
  sam: ['Sam Hasan', ['projects'], ['project-management','rectification-workmode','activity-logs']],
  daniel: ['Daniel Singh', ['finance'], ['finance-management','activity-logs']],
  rick: ['Rick Nigham', [], ['activity-logs']],
  jack: ['Jack Khan', [], []], phillip: ['Phillip Le', [], []], nathan: ['Nathan Sharma', [], []],
  jay: ['Jay Chamath', [], []], frank: ['Frank', [], []]
};

export function staffName(id) { return Object.hasOwn(people,id) ? people[id][0] : ''; }

function defaults(id) {
  const [, departments, sections] = people[id];
  const grants = {};
  for (const key of central) if (departments.includes(key.split('/')[1])) grants[key] = 'view';
  for (const key of sections) grants[key] = ['vick','nidhi'].includes(id) && editable.includes(key) ? 'edit' : 'view';
  return {grants, superAdmin:id === 'vick', version:0};
}

export async function openPermissions(directory) {
  const {DatabaseSync} = await import('node:sqlite');
  const db = new DatabaseSync(path.join(directory, 'work-permissions.sqlite'));
  db.exec('PRAGMA busy_timeout=5000');
  db.exec('CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, settings TEXT NOT NULL, version INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY, actor TEXT, subject TEXT, settings TEXT, at TEXT)');
  const get = id => {
    if (!Object.hasOwn(people, id)) return {grants:{}, superAdmin:false, version:0};
    const row = db.prepare('SELECT settings,version FROM grants WHERE id=?').get(id);
    return row ? {...JSON.parse(row.settings), version:row.version} : defaults(id);
  };
  const list = () => Object.entries(people).map(([id,[name,departments]]) => ({
    id, name, ...get(id), choices:keys.filter(key => !central.includes(key) || departments.includes(key.split('/')[1]))
  }));
  function save(actor, target, body) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!get(actor).superAdmin || target === actor) throw failure(403, 'Only a Super Admin can change another user’s permissions.');
      if (!Object.hasOwn(people,target)) throw failure(404,'Unknown staff profile.');
      if (get(target).version !== body.version) throw failure(409,'Permissions changed. Reload and try again.');
      const {grants, superAdmin} = body;
      if (!grants || typeof grants !== 'object' || Array.isArray(grants) || typeof superAdmin !== 'boolean') throw failure(400,'Invalid permissions.');
      for (const [key,level] of Object.entries(grants)) {
        if (!keys.includes(key) || (central.includes(key) && !people[target][1].includes(key.split('/')[1])) ||
            !(level === 'view' || (level === 'edit' && editable.includes(key)))) throw failure(400,'Invalid permission for this user.');
      }
      const settings = JSON.stringify({grants,superAdmin});
      db.prepare('INSERT INTO grants VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings,version=excluded.version')
        .run(target,settings,body.version + 1);
      db.prepare('INSERT INTO changes(actor,subject,settings,at) VALUES(?,?,?,?)').run(actor,target,settings,new Date().toISOString());
      db.exec('COMMIT');
      return get(target);
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return {get,list,save,editable};
}

export function failure(status,message) { return Object.assign(new Error(message), {status}); }

export function centralArea(section,tab) {
  if (section === 'dashboards' && tab === 'company-view' || section === 'reports' && tab === 'company-reports') return 'company';
  return ['projects','admin','finance'].includes(tab) ? tab : null;
}

export function requireGrant(access, key, edit=false) {
  const level = access.grants[key];
  if (level !== 'edit' && (level !== 'view' || edit)) throw failure(403,'Access denied for this workspace.');
}

export function authorizeWorkflow(access, section, write, action, documents) {
  const check = (key, edit=write) => requireGrant(access,key,edit);
  switch (section) {
    case 'activity': return check('activity-logs');
    case 'grid-approvals': return check('admin-management');
    case 'sales-orders':
    case 'completed-projects': return check('sales-management');
    case 'inventory-summary': return check('finance-management');
    case 'payments': return check(write && !documents && action === 'full-completion' ? 'project-management' : 'finance-management');
    case 'job-management': return check('project-management');
    case 'job-workspace':
      if (write && action === 'schedule') return check('project-management');
      break;
    case 'clients':
      if (!write) return check('admin-management');
      if (documents || action === 'save-grid-review' || /^(crossover|review|correction)-/.test(action)) return check('admin-management');
      break;
  }
  throw failure(403,'Access denied for this workspace.');
}
