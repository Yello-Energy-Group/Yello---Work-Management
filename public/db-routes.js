export const orderPages = {client:'Client Details',project:'Project Details',grid:'Grid Details',documents:'Documents',products:'Products',price:'Price',outcome:'Outcome'};
export const labels = {'sales-management':'Sales Orders','assigned-records':'Assigned Records','job-management':'Eligible Jobs','job-source':'Signed job source','release-inbox':'Release Inbox',
  'job-crossover-check':'Job Crossover Check','activity-logs':'Activity Logs','payment-management':'Payment Register','completed-sales':'Completed Sales',
  'grid-management':'Grid History','sales-dashboard':'Sales Dashboard','admin-management':'Admin Management','finance-management':'Finance Management'};
export const jobpackLabels = {'front-jobs-pick':'System Job Schedule','job-scheduling':'Project Job Schedule'};
export const menus = {management:['sales-dashboard','sales-management','admin-management','job-management','release-inbox','finance-management','activity-logs','completed-sales'],
  administration:['admin-management'],rep:['assigned-records','job-management'],projects:['job-management','release-inbox'],finance:['finance-management']};
const ids=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const archiveItemId=/^[1-9]\d{0,31}$/;
export const archiveRoutes={
  completedSales:{section:'completed-sales',path:'completed-sales',endpoint:'/api/completed-projects',boardId:'18440106617'},
  gridHistory:{section:'grid-management',page:'history',path:'grid-management/history',endpoint:'/api/grid-approvals/history',boardId:'18440106270'},
};
export function archiveHash(archive,id) {
  return '#'+archiveRoutes[archive].path+(id?'/'+id:'');
}
export function routeHash(section,record,page) {
  const id=record?.id || record?.root;
  const parts=[section];
  if(section==='activity-logs')parts.push(page || 'all');
  const invoice=section==='payment-management' && page!=='signed-orders';
  if(section==='payment-management')parts.push(invoice?'register':page);
  if(id)parts.push(id);
  if(id && ['sales-management','assigned-records','job-crossover-check','release-inbox','job-source'].includes(section))parts.push(page || 'client');
  if(!id || invoice)return '#'+parts.join('/');
  return '#'+parts.join('/')+'?'+new URLSearchParams({sourceVersion:record.sourceVersion,orderVersion:record.orderVersion});
}
export function parseHash(hash,role,finance=false,archives) {
  const [raw,query='']=hash.slice(1).split('?');
  let [section,first,second,third,...extra]=raw.split('/');
  if(!section)section=menus[role][0];
  if(extra.length || third)throw Error('Route unavailable.');
  if(section==='dashboards' && first==='finance')return {redirect:'#payment-management/register'};
  if(section==='admin-management')return {redirect:'#job-crossover-check'};
  if(section==='finance-management')return {redirect:'#payment-management/register'};
  if(section==='dashboard'&&first==='sales')section='sales-dashboard';
  if(section==='payment-management' && !first)
    return {redirect:'#payment-management/'+(role==='management'&&!finance?'signed-orders':'register')};
  if(section==='payment-management' && first==='register')return {section,id:second,area:'payments'};
  const archive=section==='completed-sales'?'completedSales':section==='grid-management'&&first==='history'?'gridHistory':null;
  if(archive){
    const {section,page,path}=archiveRoutes[archive],id=archive==='completedSales'?first:second;
    if(hash.includes('?')||raw!==path+(id?'/'+id:'')||(id!==undefined&&!archiveItemId.test(id)))
      throw Error('Archive record unavailable.');
    if(role!=='management'||archives?.[archive]!==true)return {section,page,unavailable:true};
    return {section,page,archive,id};
  }
  if(section==='sales-management'&&first==='completed')return {section:'completed-sales',unavailable:true};
  const pars=new URLSearchParams(query),vs=['sourceVersion','orderVersion'].map(key=>pars.get(key));
  if(vs.some(v=>v!==null) && (vs.some(v=>!/^([1-9]\d{0,9})$/.test(v||'') || Number(v)>2147483647) || [...pars.keys()].length!==2))throw Error('Signed version unavailable.');
  const version=vs[0]===null?'':'?'+new URLSearchParams({sourceVersion:vs[0],orderVersion:vs[1]});
  if(section==='install-management'){
    if(!Object.hasOwn(jobpackLabels,first) || !['projects','management'].includes(role) || (second&&!ids.test(second)))
      return {section,unavailable:true};
    if (Boolean(second)!==Boolean(version) || (query&&!version))
      throw Error('Signed Jobpack order or version unavailable.');
    return {section,page:first,id:second,version,area:'job-management',jobpack:true};
  }
  if(section==='payment-management'){
    if(first!=='signed-orders' || role!=='management')return {section,unavailable:true};
    if((query&&!version) || (second&&!ids.test(second)) || Boolean(second)!==Boolean(version))
      throw Error('Signed payment order or version unavailable.');
    return {section,id:second,area:'clients',version,signedPayments:true};
  }
  let id=first,page=second;
  if(section==='activity-logs'){
    const tab=['all','communication'].includes(first);
    id=tab?second:first;page=tab?first:'all';
  }
  if(section==='job-source'&&!id)throw Error('Select a signed job source.');
  if(id&&!ids.test(id))throw Error('Record unavailable.');
  if(id&&page==='activity'&&section==='sales-management')return {redirect:'#activity-logs/all/'+id+version};
  const areas={'sales-management':'clients','sales-dashboard':'clients','assigned-records':'rep-clients','job-crossover-check':'admin',
    'activity-logs':'activity','job-source':'job-workspace','job-management':'job-workspace','release-inbox':'job-management'};
  if(!Object.hasOwn(areas,section))return {section,unavailable:true};
  return {section,id,page,version,area:areas[section]};
}
export function recordApiPath(route) {
  if(route.archive)return archiveRoutes[route.archive].endpoint+(route.id?'/'+route.id:'');
  const path='/api/'+route.area+(route.id?'/'+route.id:'');
  if(route.jobpack)return path+(route.id?route.version+'&':'?')+'view=jobpack';
  const version=route.version||'';
  const view=route.signedPayments?'payment-facts':route.section==='job-management'?'workspace':null;
  if (!view) return path+version;
  const params=new URLSearchParams(version);
  params.set('view',view);
  return path+'?'+params;
}
export function matchRecordedSalesVersions(records,versions) {
  const unavailable=()=>Error('Selected sales order versions are unavailable. Refresh the Sales Dashboard.');
  if(!Array.isArray(records))throw unavailable();
  const byId=new Map(records.map(record=>[record.id,record]));
  if(byId.size!==records.length||new Set(versions.map(({id})=>id)).size!==versions.length)throw unavailable();
  return versions.map(({id,sv,ov})=>{
    const record=byId.get(id);
    if(!record||record.sourceVersion!==sv||record.orderVersion!==ov)throw unavailable();
    return record;
  });
}

export function opaqueSaleId(value) {
  const bytes=new TextEncoder().encode(value);
  let binary='';for(const n of bytes)binary+=String.fromCharCode(n);
  return '~'+btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
