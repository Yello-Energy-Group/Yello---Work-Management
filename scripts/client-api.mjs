import {openPermissions,staffName,centralArea,requireGrant,authorizeWorkflow,failure} from './work-permissions.mjs';
import {gridStages} from '../public/grid-stages.js';
import { mkdir,readFile,writeFile,rename } from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClients,project,updateClient,canAccess,event,DOCUMENT_LABELS} from './client-model.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createGridSamples} from '../public/grid-data.js';
import {reconcileRelease,processCrossoverReminders} from './crossover-model.mjs';
import {submitted} from '../public/crossover-policy.js';
import {pdfPreview} from './pdf-preview.mjs';
import {setTimeout as pause} from 'node:timers/promises';
import {canRespond,repDocuments} from './review-corrections.mjs';
import {readCompletedProjects,readProjectEdits,saveProjectEdit,mapProjectRecord,projectDocumentsPath} from './completed-projects.mjs';
import {readGridApprovals} from './grid-approvals.mjs';
import {bookInstall,ensurePayment,paymentView,updatePayment,PAYMENT_FILES} from './payment-model.mjs';
import {readPaymentExamples} from './payment-examples.mjs';
import {currentSchedule,jobHistory,jobSummary,jobVisible,queueBookingDrafts,signOffReviewer,updateJobWorkspace} from './job-workspace.mjs';
import {sampleSaleSubmission,saveSaleSubmission} from './sale-submission.mjs';
const directory=process.env.WORK_CRM_REVIEW_DATA_DIR||fileURLToPath(new URL('../output/client-review/',import.meta.url));
const statePath=path.join(directory,'clients.json');
// Local review identity is configured by the server, never by a browser field.
// Replace this adapter with authenticated Sales CRM identity before production.
const role=process.env.WORK_CRM_REVIEW_ROLE||'management';
const context={role,actor:staffName(process.env.WORK_CRM_REVIEW_USER_ID?.trim().toLowerCase()) || process.env.WORK_CRM_REVIEW_ACTOR||(role==='rep'?'Local Rep Reviewer':'Local Management Reviewer'),rep:process.env.WORK_CRM_REVIEW_REP||'Jack'};
const jobContext={...context,userId:process.env.WORK_CRM_REVIEW_USER_ID?.trim().toLowerCase()};
const paymentRole=process.env.WORK_CRM_PAYMENT_REVIEW_AUTHORITY;
const paymentContext={...context,paymentAuthority:role==='management'&&['accountant','senior-management'].includes(paymentRole)?paymentRole:''};
const paymentExamples=role==='management'?await readPaymentExamples(process.env.WORK_CRM_PAYMENT_EXAMPLES_PATH):[];
let records;
let queue=Promise.resolve();
await mkdir(directory,{recursive:true});
const userId = jobContext.userId;
const legacyReview = !userId && process.env.WORK_CRM_LEGACY_REVIEW === '1';
const permissions = userId ? await openPermissions(directory) : null;

function installRecord(r) {
  return {id:r.id, revision:r.revision, fields:{'Preferred Name':r.fields['Preferred Name'],'Sale ID':r.fields['Sale ID']},
    crossover:{submission:r.crossover?.submission}, jobSchedule:r.jobSchedule, installBooking:r.installBooking, projectCompletion:r.projectCompletion};
}

function salesRecord(r) {
  const {id,fields,contracts,revision,orderStatus,completedAt,submissionHistory,saleSubmissions,saleSubmissionCorrections}=r;
  const versions=[...(saleSubmissions ?? []),...(saleSubmissionCorrections ?? [])];
  const fileIds=new Set(versions.flatMap(snapshot=>(snapshot.documents ?? []).map(file=>file.id)));
  const documents=r.documents.filter(file=>fileIds.has(file.id));
  return {id,fields,contracts,revision,orderStatus,completedAt,submissionHistory,saleSubmissions,saleSubmissionCorrections,documents};
}

function viewClient(r,view,access,sales=false) {
  const result = project(r,view);
  if (!result) return result;
  if (sales) return salesRecord(result);
  if (!access) return result;
  // Return workflow data separately from the deferred Job Management conversations.
  for (const key of ['jobInstructions','jobConversation','jobSignOff']) delete result[key];
  if (!access.grants['activity-logs']) result.events = [];
  if (!access.grants['admin-management']) {
    for (const key of ['gridReview','documentReview','reviewCorrections','revisionShares','crossover','paymentHandoff']) delete result[key];
  }
  return result;
}

async function overviewJobs(area) {
  const selected = records.filter(r => {
    if (area === 'projects') return jobVisible(r);
    if (area === 'finance') return r.installBooking || r.payment || r.crossover?.packingSlip;
    return r.contracts.length || jobVisible(r) || (area === 'admin' && r.gridReview);
  });
  const rows = selected.map(r => ({client:r.fields['Preferred Name'], sale:r.fields['Sale ID']}));
  if (area === 'admin' || area === 'company') {
    const grid = await readGridApprovals();
    for (const item of grid?.items ?? []) rows.push({client:item.name, sale:'',source:'Grid register'});
  }
  if (area === 'company') {
    const archive = await readCompletedProjects();
    for (const item of archive?.items ?? []) rows.push({client:item.name,sale:'',source:'Completed Sales'});
  }
  return rows;
}

try{records=JSON.parse(await readFile(statePath,'utf8'));}catch{
  records=createClients();
  for(const record of records)if(record.contracts.length){const id=randomUUID();const content=Buffer.from(`FICTIONAL SIGNED CONTRACT EXAMPLE\n${record.fields['Sale ID']}\nFor layout review only. Not a real signed agreement.`);await writeFile(path.join(directory,id),content);record.documents.push({id,label:'Signed Contract',name:'Sample signed contract.txt',type:'text/plain',bytes:content.length,at:record.fields['Last Activity']});}
  for(const record of records.filter(record=>record.contracts.length))records=saveSaleSubmission(records,sampleSaleSubmission(record));
  await writeFile(statePath,JSON.stringify(records));
}
async function persist(next){
  const temp=statePath+'.tmp';await writeFile(temp,JSON.stringify(next));
  for(let attempt=0;;attempt++){
    try{await rename(temp,statePath);break;}
    catch(error){if(!['EPERM','EACCES','EBUSY'].includes(error.code)||attempt>=5)throw error;await pause(40*2**attempt);}
  }
  records=next;
}
const savedSubmissionPath=process.env.WORK_CRM_SALE_SUBMISSIONS_PATH;
if(savedSubmissionPath){
  const snapshots=JSON.parse((await readFile(savedSubmissionPath,'utf8')).replace(/^\uFEFF/,''));
  if(!Array.isArray(snapshots))throw Error('The Sale Submission import must contain a list of saved snapshots.');
  const next=snapshots.reduce(saveSaleSubmission,records);
  if(next!==records)await persist(next);
}
const gridSeeds=createGridSamples();
if(records.some(r=>!r.gridReview)){
  for(const r of records)if(!r.gridReview)r.gridReview=gridSeeds.find(g=>g.id===r.id);
  await persist(records);
}
let reopened=false;
for(const record of records){if(record.contracts.length&&!record.reviewRequired){record.reviewRequired=true;reopened=true;}const revision=record.revision;reconcileRelease(record,context,event);if(ensurePayment(record)||revision!==record.revision)reopened=true;}
if(reopened)await persist(records);
const reminderContext={role:'management',actor:'System 24-Hour Reminder'};
export async function runCrossoverTimers(now=Date.now()){
  if(context.role!=='management')return;
  const task=queue.then(async()=>{
    const next=structuredClone(records);let changed=false;
    for(const record of next){const revision=record.revision;processCrossoverReminders(record,reminderContext,event,now);if(record.revision!==revision)changed=true;}
    if(changed)await persist(next);
  });
  queue=task.catch(()=>{});return task;
}
await runCrossoverTimers();
const reminderTimer=setInterval(()=>{runCrossoverTimers().catch(error=>console.error('Crossover reminder persistence failed:',error.message));},60000);
reminderTimer.unref();
function json(response,status,value){response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(value));}
async function readBody(request){if(Object.hasOwn(request,'workBody'))return request.workBody;let result='',length=0;for await(const chunk of request){length+=chunk.length;if(length>12*1024*1024)throw Error('Request too large. Limit files to 8 MB.');result+=chunk;}return request.workBody=JSON.parse(result||'{}');}
function readAttachment(body,labels=DOCUMENT_LABELS){
  if(!labels.includes(body.label))throw Error('Choose an approved document label.');
  if(typeof body.content!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.content))throw Error('Invalid file content.');
  const bytes=Buffer.from(body.content,'base64');
  if(!bytes.length||bytes.length>8*1024*1024)throw Error('Choose a non-empty file up to 8 MB.');
  const types={'.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.txt':'text/plain'};
  const name=String(body.name||'').slice(0,180),type=types[path.extname(name).toLowerCase()];
  if(!type)throw Error('Use PDF, PNG, JPG or TXT for this review.');
  return {bytes,document:{id:randomUUID(),label:body.label,name,type,bytes:bytes.length,at:new Date().toISOString()}};
}

async function sendAttachment(response,store,document){
  const bytes=await readFile(path.join(store,document.id));
  response.writeHead(200,{'Content-Type':document.type,'Content-Disposition':`inline; filename="${document.name.replace(/[^a-zA-Z0-9 ._-]/g,'_')}"`,'Content-Security-Policy':"sandbox; default-src 'none'",'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  response.end(bytes);
}

async function sendInvoiceDraft(response,record){
  const invoice=record.payment.invoice;
  const encode=value=>Buffer.from(value).toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
  const boundary=`work-crm-${randomUUID()}`;
  const subject=Buffer.from(`Invoice and documents for ${record.fields['Sale ID']}`).toString('base64');
  const message=encode(`Hello ${record.fields['Preferred Name']||''},\r\n\r\nPlease find your invoice, CCEW and Owner Manual attached.\r\n\r\nThank you,\r\nYello Energy Group`);
  const attachments=await Promise.all(invoice.files.map(async file=>{
    const name=`${file.label} - ${file.name}`.replace(/[^a-zA-Z0-9 ._-]/g,'_');
    return [`--${boundary}`,`Content-Type: ${file.type}`,`Content-Disposition: attachment; filename="${name}"`,'Content-Transfer-Encoding: base64','',encode(await readFile(path.join(directory,file.id)))];
  }));
  const email=['X-Unsent: 1',`To: ${invoice.recipient}`,`Subject: =?UTF-8?B?${subject}?=`,'MIME-Version: 1.0',`Content-Type: multipart/mixed; boundary="${boundary}"`,'',`--${boundary}`,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',message,...attachments.flat(),`--${boundary}--`,''].join('\r\n');
  response.writeHead(200,{'Content-Type':'message/rfc822','Content-Disposition':'attachment; filename="client-invoice.eml"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  response.end(email);
}
export async function handleClients(request,response,url){
  if(!url.pathname.startsWith('/api/'))return false;
  try{
    if(!['management','rep'].includes(context.role)){json(response,403,{error:'No authorised review role configured.'});return true;}
    if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(request.headers.host||'')){json(response,403,{error:'Local review only.'});return true;}
    if(request.headers.origin&&request.headers.origin!==`http://${request.headers.host}`){json(response,403,{error:'Cross-origin requests are not allowed.'});return true;}
    const access = permissions?.get(userId);
    const [, , resource, target, extra] = url.pathname.split('/');
    const write = request.method !== 'GET';
    if (url.pathname === '/api/session' && !write) {
      json(response,200,{...context,userId,access:access ?? null,legacyReview,mode:'Local review identity'});
      return true;
    }
    if (resource === 'permissions') {
      if (!access?.superAdmin) throw failure(403,'Super Admin permission required.');
      if (!target && !write) json(response,200,{people:permissions.list(),editable:permissions.editable});
      else if (target && !extra && request.method==='PUT' && request.headers['content-type']?.startsWith('application/json')) {
        json(response,200,permissions.save(userId,target,await readBody(request)));
      } else throw failure(405,'Method not allowed.');
      return true;
    }
    if (resource === 'dashboards' || resource === 'reports') {
      const area = centralArea(resource,target);
      if (!area || extra || write) throw failure(404,'View unavailable.');
      requireGrant(access ?? {grants:{}},resource+'/'+area);
      json(response,200,{jobs:await overviewJobs(area)});
      return true;
    }
    if (!legacyReview) {
      if (!access) throw failure(403,'Select a named local review identity on the server.');
      let action;
      if (write) {
        if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) throw failure(405,'Method not allowed.');
        action = (await readBody(request))?.action;
      }
      authorizeWorkflow(access,resource,write,action,extra==='documents');
      if (resource==='inventory-summary' && !write) {
        json(response,200,{jobs:records.filter(r=>r.contracts.length).map(r=>({
          client:r.fields['Preferred Name'],sale:r.fields['Sale ID'],packingSlip:r.crossover?.packingSlip?.id ?? ''
        }))});
        return true;
      }
    }
    const activityRoute=url.pathname.match(/^\/api\/activity(?:\/([\w-]+))?$/);
    if(activityRoute){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      if(request.method!=='GET'){json(response,405,{error:'Activity history is read-only.'});return true;}
      const id=activityRoute[1];
      const selected=records.filter(r=>!id||r.id===id);
      if(!id||/^\d+$/.test(id)){
        const [snapshot,edits]=await Promise.all([readCompletedProjects(),readProjectEdits()]);
        for(const item of snapshot?.items??[]){
          if(id?item.id===id:edits[item.id]?.events?.length)selected.push(mapProjectRecord(snapshot,item,edits[item.id]));
        }
      }
      const events=selected.flatMap(r=>jobHistory(r)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
      json(response,200,{events,client:id?selected[0]?.fields['Preferred Name']:undefined});return true;
    }
    const payRoute=url.pathname.match(/^\/api\/payments(?:\/([\w-]+)(\/documents(?:\/([0-9a-f-]{36}))?|\/invoice-email)?)?$/);
    if(payRoute){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      const [,id,childRoute,docId]=payRoute;
      const documents=childRoute?.startsWith('/documents');
      if(request.method==='GET'){
        if(!id){json(response,200,{records:records.filter(r=>r.installBooking||r.projectCompletion||r.payment?.sent||r.payment?.receipts?.length).map(paymentView).filter(Boolean),examples:paymentExamples,authority:paymentContext.paymentAuthority,missingRecords:records.filter(r=>!r.payment&&r.installBooking&&submitted(r)).length});return true;}
        const example=paymentExamples.find(r=>r.id===id);
        if(example&&!childRoute){json(response,200,{record:example});return true;}
        const record=records.find(r=>r.id===id&&r.payment&&(r.installBooking||r.projectCompletion||r.payment.sent||r.payment.receipts.length));
        if(!record){json(response,404,{error:'Payment record not found.'});return true;}
        if(childRoute==='/invoice-email'){
          if(!record.payment.invoice||!submitted(record)||paymentView(record).missing.length){json(response,409,{error:'A current prepared package and handover are required.'});return true;}
          await sendInvoiceDraft(response,record);
        }else if(documents){
          const file=record.payment.documents.find(d=>d.id===docId);
          if(file)await sendAttachment(response,directory,file);
          else json(response,404,{error:'Payment attachment not found.'});
        }else json(response,200,{record:paymentView(record),authority:paymentContext.paymentAuthority});
        return true;
      }
      if(request.method!=='POST'||!id||docId||childRoute==='/invoice-email'){json(response,405,{error:'Method not allowed.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
      const body=await readBody(request);
      const job=queue.then(async()=>{
        const current=records.find(r=>r.id===id);
        if(!current?.payment||!(current.installBooking||current.projectCompletion||current.payment.sent||current.payment.receipts.length))throw Error('Payment record not found.');
        let next;
        if(documents){
          if(body.revision!==current.revision)throw Error('The record changed. Refresh before attaching a file.');
          if(current.payment.invoice)throw Error('Withdraw the unsent invoice package before replacing files.');
          const {bytes,document}=readAttachment(body,PAYMENT_FILES);
          await writeFile(path.join(directory,document.id),bytes,{mode:0o600});
          next=structuredClone(current);next.payment.documents.push(document);
          next.payment.history.push({at:document.at,actor:context.actor,action:`${document.label} attached`});
          event(next,context,'Payment Management',`${document.label} attached.`,document.at);
        }else if(body.action==='full-completion'){
          if(current.revision!==body.revision||!submitted(current)||current.projectCompletion)throw Error('Only a current released job can be marked complete. Refresh before trying again.');
          const evidence=typeof body.evidence==='string'?body.evidence.trim().slice(0,1000):'';
          if(!evidence)throw Error('Completion evidence or reference is required.');
          next=structuredClone(current);
          const at=new Date().toISOString();
          next.projectCompletion={at,by:context.actor,evidence};
          next.payment.history.push({at,actor:context.actor,action:'Full project completion recorded'});
          event(next,context,'Project Completion','Full project completion recorded.',at);
        }else next=updatePayment(current,body,paymentContext,event);
        await persist(records.map(record=>record.id===id?next:record));
        return access && body.action==='full-completion' && !documents ? {revision:next.revision} : paymentView(next);
      });
      queue=job.catch(()=>{});json(response,200,{record:await job,authority:paymentContext.paymentAuthority});return true;
    }
    const gridPath=url.pathname.match(/^\/api\/grid-approvals(?:\/(\d+))?$/);
    if(gridPath){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      const snapshot=await readGridApprovals();
      if(!snapshot){json(response,404,{error:'Grid snapshot unavailable.'});return true;}
      const file=path.join(directory,'grid-register-fields.json');
      const load=async()=>{
        try{return JSON.parse(await readFile(file,'utf8'));}
        catch(error){if(error.code==='ENOENT')return {};throw error;}
      };
      if(request.method==='GET'&&!gridPath[1]){
        const entries=await load();
        for(const item of snapshot.items)item.workflow=entries[item.id]??{};
        json(response,200,snapshot);return true;
      }
      if(request.method!=='POST'||!gridPath[1]){json(response,405,{error:'Method not allowed.'});return true;}
      const id=gridPath[1];
      if(!snapshot.items.some(item=>item.id===id)){json(response,404,{error:'Unknown grid job.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON required.'});return true;}
      const {approvalType,installDate,stage,previous}=await readBody(request);
      if((stage!==undefined&&stage!==''&&!gridStages.includes(stage))||!['','Standard','Complex'].includes(approvalType)||typeof installDate!=='string'||(installDate&&
        (!/^\d{4}-\d{2}-\d{2}$/.test(installDate)||!Number.isFinite(Date.parse(installDate))||new Date(installDate).toISOString().slice(0,10)!==installDate))){
        json(response,400,{error:'Choose a valid approval type and install date.'});return true;
      }
      const job=queue.then(async()=>{
        const entries=await load(),current=entries[id]??{};
        if(current.installDate!==previous?.installDate||current.approvalType!==previous?.approvalType||current.stage!==previous?.stage)return false;
        entries[id]={approvalType,installDate,stage:stage??current.stage};
        await writeFile(file+'.tmp',JSON.stringify(entries),{mode:0o600});
        await rename(file+'.tmp',file);
        return entries[id];
      });
      queue=job.catch(()=>{});
      const saved=await job;
      if(saved)json(response,200,saved);
      else json(response,409,{error:'This record changed. Reload before saving.'});
      return true;
    }
    const projectRoute=url.pathname.match(/^\/api\/completed-projects(?:\/(\d+)(\/(?:documents)(?:\/([0-9a-f-]{36}))?)?)?$/);
    if(projectRoute){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      const [,id,documents,docId]=projectRoute;
      const [snapshot,edits]=await Promise.all([readCompletedProjects(),readProjectEdits()]);
      if(!id&&request.method==='GET'){
        json(response,200,{records:snapshot?.items.map(item=>mapProjectRecord(snapshot,item,edits[item.id]))??[],available:!!snapshot});return true;
      }
      const item=snapshot?.items.find(row=>row.id===id);
      if(!item){json(response,404,{error:'Project record not found.'});return true;}
      if(request.method==='GET'){
        const record=mapProjectRecord(snapshot,item,edits[id],{detail:true});
        if(documents){
          const document=record.documents.find(file=>file.id===docId);
          if(document)await sendAttachment(response,projectDocumentsPath,document);
          else json(response,404,{error:'File not found.'});
        }else json(response,200,{record});
        return true;
      }
      if(request.method!=='POST'||docId){json(response,405,{error:'Method not allowed.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
      const body=await readBody(request);
      const job=queue.then(async()=>{
        const latest=await readProjectEdits();
        const base=mapProjectRecord(snapshot,item);
        const current=mapProjectRecord(snapshot,item,latest[id]);
        let updated;
        if(documents){
          if(body.revision!==current.revision)throw Error('This record changed. Refresh before uploading.');
          const {bytes,document}=readAttachment(body);
          await mkdir(projectDocumentsPath,{recursive:true});
          await writeFile(path.join(projectDocumentsPath,document.id),bytes,{mode:0o600});
          updated=structuredClone(current);updated.documents.push(document);
          event(updated,context,'Document',`${document.label} attached: ${document.name}.`);
        }else{
          if(!['save-profile','add-note'].includes(body.action))throw Error('This action requires a verified Sales CRM order.');
          updated=updateClient(current,body,context);
        }
        await saveProjectEdit(latest,base,updated);
        updated.archive=mapProjectRecord(snapshot,item,undefined,{detail:true}).archive;
        return updated;
      });
      queue=job.catch(()=>{});json(response,200,{record:await job});return true;
    }
    await runCrossoverTimers();
    const workspaceRoute=url.pathname.match(/^\/api\/job-workspace(?:\/([\w-]+))?$/);
    if(workspaceRoute){
      const id=workspaceRoute[1];
      const accessible=r=>jobVisible(r)&&canAccess(r,context);
      if(!id){
        if(request.method!=='GET'){json(response,405,{error:'Method not allowed.'});return true;}
        json(response,200,{jobs:records.filter(accessible).map(jobSummary),role:context.role});return true;
      }
      const detail=r=>({...jobSummary(r),role:context.role,signOffReviewer:signOffReviewer(jobContext),conversation:r.jobConversation??[],instructions:r.jobInstructions??[],timeline:jobHistory(r,context.role)});
      if(request.method==='GET'){
        const record=records.find(r=>r.id===id&&accessible(r));
        if(!record){json(response,404,{error:'Job not found.'});return true;}
        json(response,200,{job:detail(record)});return true;
      }
      if(request.method!=='POST'){json(response,405,{error:'Method not allowed.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
      const body=await readBody(request);
      const task=queue.then(async()=>{
        const record=records.find(r=>r.id===id&&accessible(r));
        if(!record)throw Error('Job not found.');
        const next=updateJobWorkspace(record,body,jobContext,event);
        await persist(records.map(r=>r.id===id?next:r));
        return access && body.action==='schedule' ? {revision:next.revision} : detail(next);
      });
      queue=task.catch(()=>{});json(response,200,{job:await task});return true;
    }
    const bookingRoute=url.pathname.match(/^\/api\/job-management\/([\w-]+)\/booking$/);
    if(bookingRoute){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      if(request.method!=='POST'){json(response,405,{error:'Method not allowed.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
      const id=bookingRoute[1],body=await readBody(request);
      const job=queue.then(async()=>{
        const current=records.find(r=>r.id===id);
        if(!current)throw Error('Job not found.');
        if((!current.installBooking||current.jobSchedule)&&!currentSchedule(current))throw Error('Save a current schedule before confirming the client booking.');
        const next=bookInstall(current,body,context,event);
        queueBookingDrafts(next);
        await persist(records.map(r=>r.id===id?next:r));
        return access ? installRecord(next) : project(next,context);
      });
      queue=job.catch(()=>{});json(response,200,{record:await job});return true;
    }
    if(url.pathname==='/api/job-management'){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      if(request.method!=='GET'){json(response,405,{error:'Read-only job inbox.'});return true;}
      json(response,200,{records:records.filter(submitted).map(r=>access ? installRecord(r) : project(r,context))});return true;
    }
    const match=url.pathname.match(/^\/api\/(clients|rep-clients|sales-orders)(?:\/([^/]+))?(?:\/documents(?:\/([^/]+))?)?$/);
    if(!match){json(response,404,{error:'Not found.'});return true;}
    const [,kind,id,docId]=match;
    const salesEndpoint=kind==='sales-orders';
    if(salesEndpoint && write) throw failure(405,'Sales orders are read-only.');
    let view=kind==='rep-clients'?{...context,role:'rep'}:context;
    if(!id){if(request.method!=='GET'){json(response,405,{error:'Client creation is only allowed through lead generation.'});return true;}json(response,200,{records:records.map(r=>viewClient(r,view,access,salesEndpoint)).filter(Boolean)});return true;}
    const record=records.find(r=>r.id===id);
    if(context.role==='management'&&url.searchParams.get('view')==='rep'&&record&&request.method==='GET')view={...context,role:'rep',rep:record.fields['Rep Name']};
    if(!record||!canAccess(record,view)){json(response,404,{error:'Client not found or outside your permitted records.'});return true;}
    if(request.method==='GET'){
      if(docId && salesEndpoint && !salesRecord(record).documents.some(file=>file.id===docId)) throw failure(404,'File unavailable.');
      if(docId&&view.role==='rep'&&!repDocuments(record).some(d=>d.id===docId)){json(response,404,{error:'File not available in the rep view.'});return true;}
      if(docId&&url.searchParams.has('preview')){
        const document=record.documents.find(d=>d.id===docId);if(!document||document.type!=='application/pdf')throw Error('Choose an attached PDF.');
        const mode=url.searchParams.get('preview');if(!['info','page'].includes(mode))throw Error('Invalid preview request.');
        let preview;
        try{preview=await pdfPreview(directory,document.id,mode,Number(url.searchParams.get('page')||1));}
        catch{throw Error('PDF preview unavailable. Check that the file is readable and not password-protected, or use Open File.');}
        if(mode==='info')json(response,200,preview);else{response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(preview);}return true;
      }
      if(docId){const document=record.documents.find(d=>d.id===docId);if(!document){json(response,404,{error:'File not found.'});return true;}await sendAttachment(response,directory,document);return true;}
      json(response,200,{record:viewClient(record,view,access,salesEndpoint)});return true;
    }
    if(request.method!=='POST'||kind==='rep-clients'){json(response,405,{error:'This endpoint is read-only.'});return true;}
    if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
    const body=await readBody(request);
    const job=queue.then(async()=>{
      const current=records.find(r=>r.id===id);let updated;
      if(url.pathname.endsWith('/documents')){
        const repUpload=context.role==='rep';
        if(repUpload&&(!canRespond(current,current.reviewCorrections?.find(c=>c.id===body.correctionId),context)||body.label!=='Other'||body.gridFileId))throw Error('Rep uploads are limited to evidence for their assigned open revision response.');
        if(body.revision!==current.revision)throw Error('This record changed. Refresh before uploading.');
        const {bytes,document}=readAttachment(body);
        const gridSource=body.gridFileId?current.gridReview?.files.find(f=>f.id===body.gridFileId&&!f.sample):null;
        if(body.gridFileId&&(!gridSource||(body.label==='Grid + Meter File'&&gridSource.group!=='grid')))throw Error('Choose a genuine Grid source attachment.');
        await writeFile(path.join(directory,document.id),bytes);
        updated=structuredClone(current);updated.documents.push(document);
        if(repUpload)updated.documents.at(-1).responseForCorrectionId=body.correctionId;
        if(gridSource)updated.documents.at(-1).gridSourceFileId=gridSource.id;
        event(updated,context,'Document',`${document.label} attached: ${document.name}.`);
      }else updated=updateClient(current,body,context);
      reconcileRelease(updated,context,event);
      ensurePayment(updated);
      await persist(records.map(r=>r.id===id?updated:r));return updated;
    });
    queue=job.catch(()=>{});const updated=await job;json(response,200,{record:viewClient(updated,view,access)});
  }catch(error){json(response,error.status || 400,{error:error.message});}
  return true;
}
