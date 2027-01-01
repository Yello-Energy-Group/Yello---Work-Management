import {changes,locks,signature} from '../public/schedule-priority.js';
import {crewError,teamException} from '../public/schedule-rules.js';
import {workspace,recipients,taskRecipients} from './personal-workspace.mjs';
import {taskAssigneeLabels} from '../public/task-workspace-policy.js';
import {dashboardData,dashboardScope,dashboardActivity} from './manager-dashboard.mjs';
import {bridgeApproval,bridgeSummary} from '../public/crossover-policy.js';
import {installStep} from '../public/install-steps.js';

import {canShareWorker,dailyJobLimit,fullDayMessage,editableVisits,installVisit,isElectrician,siteKey,scheduleCutoff,makePlan,releasedJob,sydneyToday,payTypes,rosterLeave,leaveTypes,absenceTypes,rosterColumns,rosterWorkers,rosterOpen} from '../public/project-plan.js';
import {collectionPlan,collectionEmail,emailConfigured,submitCollectionEmail} from './payment-collections.mjs';
import {advanceGrid,gridDocumentLabels,sourceDocumentLabel} from '../public/grid-completion.js';
import {gridStage} from '../public/grid-stages.js';
import { mkdir,readFile,writeFile,rename,unlink } from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClients,project,updateClient,canAccess,event,DOCUMENT_LABELS} from './client-model.mjs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createGridSamples} from '../public/grid-data.js';
import {reconcileRelease,processCrossoverReminders} from './crossover-model.mjs';
import {submitted,installationApproved} from '../public/crossover-policy.js';
import {pdfPreview} from './pdf-preview.mjs';
import {setTimeout as pause} from 'node:timers/promises';
import {canRespond,repDocuments} from './review-corrections.mjs';
import {readCompletedProjects,readProjectEdits,saveProjectEdit,mapProjectRecord,projectDocumentsPath} from './completed-projects.mjs';
import {readGridApprovals} from './grid-approvals.mjs';
import {settledPaymentDate} from '../public/payment-date.js';
import {updateAdmin} from './admin-actions.mjs';
import {bookInstall,ensurePayment,paymentView,updatePayment,PAYMENT_FILES} from './payment-model.mjs';
import {sampleWorkflowClients} from './workflow-samples.mjs';
import {readPaymentExamples} from './payment-examples.mjs';
import {currentSchedule,jobHistory,jobSummary,jobVisible,queueBookingDrafts,signOffReviewer,updateJobWorkspace} from './job-workspace.mjs';
import {sampleSaleSubmission,saveSaleSubmission} from './sale-submission.mjs';
const directory=process.env.WORK_CRM_REVIEW_DATA_DIR||fileURLToPath(new URL('../output/client-review/',import.meta.url));
const statePath=path.join(directory,'clients.json');
// Local review identity is configured by the server, never by a browser field.
// Replace this adapter with authenticated Sales CRM identity before production.
const role=process.env.WORK_CRM_REVIEW_ROLE||'management';
const context={role,actor:process.env.WORK_CRM_REVIEW_ACTOR||(role==='rep'?'Local Rep Reviewer':'Local Management Reviewer'),rep:process.env.WORK_CRM_REVIEW_REP||'Jack'};
const paymentRole=process.env.WORK_CRM_PAYMENT_REVIEW_AUTHORITY;
const paymentFile=process.env.WORK_CRM_PAYMENT_EXAMPLES_PATH||path.join(directory,'payment-register.json');
const paymentExamples=role==='management'?await readPaymentExamples(paymentFile).catch(error=>{
  if(error.code==='ENOENT'&&!process.env.WORK_CRM_PAYMENT_EXAMPLES_PATH)return [];
  throw error;
}):[];
let records;
const rosterFile=path.join(directory,'roster-exceptions.json');
const dayReasonsFile=path.join(directory,'jobpack-day-reasons.json');
let dayReasons={};
try{dayReasons=JSON.parse(await readFile(dayReasonsFile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
let rosterExceptions={};
try{rosterExceptions=JSON.parse(await readFile(rosterFile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
let queue=Promise.resolve();
await mkdir(directory,{recursive:true});
try{records=JSON.parse(await readFile(statePath,'utf8'));}catch{
  records=createClients();
  for(const record of records)if(record.contracts.length){const id=randomUUID();const content=Buffer.from(`FICTIONAL SIGNED CONTRACT EXAMPLE\n${record.fields['Sale ID']}\nFor layout review only. Not a real signed agreement.`);await writeFile(path.join(directory,id),content);record.documents.push({id,label:'Signed Contract',name:'Sample signed contract.txt',type:'text/plain',bytes:content.length,at:record.fields['Last Activity']});}
  for(const record of records.filter(record=>record.contracts.length))records=saveSaleSubmission(records,sampleSaleSubmission(record));
  await writeFile(statePath,JSON.stringify(records));
}
async function persist(next){
  for(const record of next)ensurePayment(record);
  const temp=statePath+'.tmp';await writeFile(temp,JSON.stringify(next));
  for(let attempt=0;;attempt++){
    try{await rename(temp,statePath);break;}
    catch(error){if(!['EPERM','EACCES','EBUSY'].includes(error.code)||attempt>=5)throw error;await pause(40*2**attempt);}
  }
  records=next;
}
const localPreview=role==='management' && !process.env.YELLO_APP_ORIGIN && Number(process.env.PORT||3114)!==3114 && !process.env.WORK_CRM_REVIEW_DATA_DIR;
if(localPreview){
  const existing=new Set(records.map(r=>r.id));
  const missing=[...sampleWorkflowClients(),...sampleWorkflowClients(true)].filter(r=>!existing.has(r.id));
  if(missing.length)await persist([...missing,...records]);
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
function checkSiteElectrician(visits){
  if(new Set(visits.flatMap(v=>v.people.filter(isElectrician))).size>1)
    throw Error('Only one electrician can be assigned across this job’s visits.');
}
function checkCrewAvailability(records,id,date,crew,work){
  const jobsToday=new Set();
  const assigned=new Set(String(crew||'').toLowerCase().split(/[,;+]/).map(s=>s.trim()).filter(Boolean));
  const electricians=[...assigned].filter(isElectrician);
  if(electricians.length>1)throw Error('Only one electrician can be allocated to a site.');
  const site=electricians.length&&siteKey(records.find(r=>r.id===id));
  for(const person of assigned)if(!rosterOpen(person,date,rosterExceptions))
    throw Error('This worker is off roster. Ask the Projects Manager to reopen the day in Team Availability.');
  for(const other of records){
    if(other.id===id||!submitted(other)||other.projectCompletion)continue;
    for(const visit of releasedJob(other).saved){
      if(visit.date===date){
        jobsToday.add(other.id);
        if(jobsToday.size>=dailyJobLimit)throw Error(fullDayMessage);
      }
      if(site&&visit.date===date&&visit.people.some(isElectrician)&&siteKey(other)===site)
        throw Error('An electrician is already allocated to this site on that date.');
      if(visit.date===date&&!canShareWorker(work,visit.work)&&visit.people.some(p=>assigned.has(p.toLowerCase()))){
        throw Error('A crew member already has a visit on that date. Review the calendar before saving.');
      }
    }
  }
}

export async function runCrossoverTimers(now=Date.now()){
  if(context.role!=='management')return;
  const task=queue.then(async()=>{
    const next=structuredClone(records);let changed=false;
    for(const record of next){const revision=record.revision;processCrossoverReminders(record,reminderContext,event,now);if(record.revision!==revision)changed=true;}
    if(changed)await persist(next);
    if(!emailConfigured())return;
    for(const current of records){
      if(!current.payment)continue;
      const view=paymentView(current);
      const plan=collectionPlan(current,view,now);
      if(plan.state!=='Due')continue;
      const record=structuredClone(current);
      const message=collectionEmail(record,view,plan,now);
      (record.payment.collectionEmails??=[]).push(message);
      const actor={actor:'Debt collection scheduler'};
      event(record,actor,'Payment Management','Collection email '+message.number+' submission started',message.at);
      const save=()=>persist(records.map(r=>r.id===record.id?structuredClone(record):r));
      await save();
      try{
        message.providerId=await submitCollectionEmail(message);
        message.status='Accepted by provider';
      }catch{
        message.status='Check email submission';
      }
      event(record,actor,'Payment Management','Collection email '+message.number+' — '+message.status);
      await save();
      break;
    }
  });
  queue=task.catch(()=>{});return task;
}
await runCrossoverTimers();
const reminderTimer=setInterval(()=>{runCrossoverTimers().catch(error=>console.error('Crossover reminder persistence failed:',error.message));},60000);
reminderTimer.unref();
function json(response,status,value){response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(value));}
async function readBody(request){let result='',length=0;for await(const chunk of request){length+=chunk.length;if(length>12*1024*1024)throw Error('Request too large. Limit files to 8 MB.');result+=chunk;}return JSON.parse(result||'{}');}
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
const localContext=context;
export async function handleClients(request,response,url,identity){
  const userId=process.env.WORK_CRM_REVIEW_USER_ID?.trim().toLowerCase();
  const context=identity||{...localContext,systemsReview:role==='management'&&
    (userId==='systems'||userId==='vick'||(!userId&&localPreview))};
  const jobContext=identity?context:{...context,userId:process.env.WORK_CRM_REVIEW_USER_ID?.trim().toLowerCase()};
  const scheduleManager=context.role==='management'&&(identity?
    dashboardScope(context)==='company'||(process.env.WORK_CRM_PROJECTS_MANAGER_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean).includes(context.actor):
    localPreview&&(!userId||['vick','projects-manager'].includes(userId)));
  const canOpenDay=context.role==='management'&&(identity?
    (process.env.WORK_CRM_PROJECTS_MANAGER_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean).includes(context.actor):
    localPreview&&userId==='projects-manager');
  const accountsCheck=context.role==='management'&&(identity
    ? (process.env.WORK_CRM_ACCOUNTS_REVIEW_USER_IDS||'').split(',').map(v=>v.trim()).filter(Boolean).includes(context.actor)
    : (!userId&&localPreview)||['accountant','senior-management'].includes(paymentRole));
  const paymentContext={...context,accountsCheck,paymentAuthority:!identity&&context.role==='management'&&['accountant','senior-management'].includes(paymentRole)?paymentRole:''};
  if(!url.pathname.startsWith('/api/'))return false;
  try{
    const sharedTasks=!!identity&&['rep','finance'].includes(context.role)&&url.pathname==='/api/personal-workspace';
    if(!sharedTasks&&!['management','rep'].includes(context.role)){json(response,403,{error:'No authorised review role configured.'});return true;}
    if(request.headers.origin&&request.headers.origin!==`http://${request.headers.host}`){json(response,403,{error:'Cross-origin requests are not allowed.'});return true;}
    if(url.pathname==='/api/dashboard-activity'||url.pathname==='/api/manager-dashboard'||url.pathname==='/api/personal-workspace'){
      const personal=url.pathname==='/api/personal-workspace';
      if(request.method!=='GET'&&!(personal&&request.method==='POST')){json(response,405,{error:'Read only.'});return true;}
      const scope=dashboardScope(identity?paymentContext:{...paymentContext,actor:userId||context.actor,companyPreview:localPreview&&(!userId||userId==='vick')});
      if(!scope&&!(personal&&identity)){json(response,403,{error:'No dashboard assignment.'});return true;}
      if(url.pathname==='/api/dashboard-activity'){
        const events=dashboardActivity(scope,url.searchParams.get('view'),records.filter(r=>canAccess(r,context)).flatMap(r=>jobHistory(r)));
        if(!events)json(response,403,{error:'Dashboard access denied.'});
        else json(response,200,{events});
        return true;
      }
      if(personal){
        const actor=identity?context.actor:userId||context.actor;
        if(!actor){json(response,403,{error:'Sign in first.'});return true;}
        const preview=localPreview&&!identity;
        const demo=preview?taskAssigneeLabels.map((label,index)=>({id:'demo-task-'+(index+1),label})):[];
        const legacyDemo=preview?[{id:'demo-sales',label:'Sales · Demo'},{id:'demo-accounts',label:'Accounts · Demo'},{id:'demo-work',label:'Work CRM · Demo'}]:[];
        const people=recipients(actor,scope,process.env,identity?.online||[...demo,...legacyDemo]);
        const assignees=taskRecipients(actor,preview?demo:people);
        const tasksOnly=!scope||context.role==='rep'||(context.role==='finance'&&!identity?.financeRows);
        const ref=url.searchParams.get('attachment');
        if(ref){
          const item=workspace(directory,actor,people).items.find(i=>i.kind==='task'?i.attachments?.some(file=>file.ref===ref):
            !tasksOnly&&i.kind==='note'&&i.attachment?.ref===ref);
          if(!item){json(response,404,{error:'Attachment unavailable.'});return true;}
          const attachment=item.kind==='task'?item.attachments.find(file=>file.ref===ref):item.attachment;
          const bytes=await readFile(path.join(directory,item.kind+'-'+ref));
          response.writeHead(200,{'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff',
            'Cache-Control':'no-store','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(attachment.name)});
          response.end(bytes);return true;
        }
        const input=request.method==='POST'?await readBody(request):undefined;
        try{
          const links=[];
          if(tasksOnly&&input&&(!['task','list','notice'].includes(input.kind)||input.url&&!input.action)){json(response,403,{error:'Task access only.'});return true;}
          let boardRows=[];
          if(identity?.financeRows){
            boardRows=identity.financeRows;
            links.push(...boardRows.map(t=>t.url));
          }else if(!tasksOnly){
            const visible=records.filter(r=>canAccess(r,context));
            const payments=['finance','systems','company'].includes(scope)?visible.map(paymentView).filter(Boolean):[];
            boardRows=dashboardData(scope,visible.map(r=>project(r,paymentContext)),payments,rosterExceptions).rows;
            links.push(...boardRows.map(t=>t.url));
          }
          const result=workspace(directory,actor,people,input,links,{rows:boardRows,scope:tasksOnly?null:scope,assignees});
          if(tasksOnly){
            const tasks=new Set(result.items.filter(i=>i.kind==='task').map(i=>i.id));
            result.items=result.items.filter(i=>['task','list'].includes(i.kind)||i.kind==='notice'&&tasks.has(i.source)).map(i=>({...i,url:''}));
          }
          for(const item of result.items){
            if(item.url&&!links.includes(item.url))item.url='';
            if(item.kind==='notice')delete item.key;
          }
          json(response,200,{...result,assignees,preview:!identity});
        }catch(e){
          if(e.cause!=='workspace')throw e;
          json(response,409,{error:e.message});
        }
        return true;
      }
      const visible=records.filter(r=>canAccess(r,context));
      const payments=['finance','systems','company'].includes(scope)?visible.map(paymentView).filter(Boolean):[];
      json(response,200,dashboardData(scope,visible.map(r=>project(r,paymentContext)),payments,rosterExceptions));return true;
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
        if(!id){json(response,200,{records:records.map(paymentView).filter(Boolean),examples:paymentExamples,emailConfigured:emailConfigured(),authority:paymentContext.paymentAuthority,missingRecords:records.filter(r=>!r.payment&&r.installBooking&&submitted(r)).length});return true;}
        const example=paymentExamples.find(r=>r.id===id);
        if(example&&!childRoute){json(response,200,{record:example});return true;}
        const record=records.find(r=>r.id===id&&r.payment);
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
        if(!current?.payment)throw Error('Payment record not found.');
        let next;
        if(documents){
          if(body.revision!==current.revision)throw Error('The record changed. Refresh before attaching a file.');
          if(current.payment.invoice)throw Error('Withdraw the unsent invoice package before replacing files.');
          const {bytes,document}=readAttachment(body,PAYMENT_FILES);
          await writeFile(path.join(directory,document.id),bytes,{mode:0o600});
          next=structuredClone(current);next.payment.documents.push(document);
          next.payment.history.push({at:document.at,actor:context.actor,action:`${document.label} attached`});
          event(next,context,'Payment Management',`${document.label} attached.`,document.at);
        }else if(['partial-completion','full-completion'].includes(body.action)){
          if(current.revision!==body.revision||!installationApproved(current)||installStep(current)!=='installation')throw Error('Only a current released job can be marked complete. Refresh before trying again.');
          const evidence=typeof body.evidence==='string'?body.evidence.trim().slice(0,1000):'';
          if(!evidence)throw Error('Completion evidence or reference is required.');
          next=structuredClone(current);
          const at=new Date().toISOString();
          const partial=body.action==='partial-completion';
          if(partial && (!current.installBooking || current.partialCompletion))throw Error('A booked job without a previous partial completion is required.');
          if(partial)next.partialCompletion={at,by:context.actor,evidence};
          else{
            const installDate=body.installDate;
            if(installDate && (!/^\d{4}-\d{2}-\d{2}$/.test(installDate)||new Date(installDate).toJSON()?.slice(0,10)!==installDate||installDate>new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date(at))))throw Error('Enter the completed installation date, today or earlier.');
            next.projectCompletion={at,by:context.actor,evidence,installDate};
          }
          const action=partial?'Partial installation completion recorded':'Full project completion recorded';
          next.payment.history.push({at,actor:context.actor,action});
          event(next,context,'Project Completion',action+'.',at);
        }else next=updatePayment(current,body,paymentContext,event);
        await persist(records.map(record=>record.id===id?next:record));
        return paymentView(next);
      });
      queue=job.catch(()=>{});json(response,200,{record:await job,authority:paymentContext.paymentAuthority});return true;
    }
    const gridPath=url.pathname.match(/^\/api\/grid-approvals(?:\/(\d+)(?:\/documents\/([0-9a-f-]{36}))?)?$/);
    if(gridPath){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      const snapshot=await readGridApprovals();
      if(!snapshot){json(response,404,{error:'Grid snapshot unavailable.'});return true;}
      const file=path.join(directory,'grid-register-fields.json');
      const linkedRecords=item=>{
        const ids=new Set([item.saleId,...(Array.isArray(item.column_values.connect_boards_mkm196vf)?item.column_values.connect_boards_mkm196vf.map(r=>String(r.id)):[])].filter(Boolean));
        return records.filter(r=>ids.has(r.fields['Sale ID']));
      };
      const sourceDates=item=>{
        const linked=linkedRecords(item);
        if(linked.length!==1)return {};
        const record=linked[0];
        return {installDate:record.projectCompletion?.installDate,paymentDate:settledPaymentDate(record.payment)};
      };
      const submittedDocuments=item=>{
        const linked=linkedRecords(item);
        return linked.flatMap(record=>(record.saleSubmissions?.at(-1)?.documents??[]).flatMap(doc=>{
          const label=sourceDocumentLabel(doc.label)||sourceDocumentLabel(doc.name);
          const local=record.documents.some(d=>d.id===doc.id);
          const url=local?`/api/clients/${encodeURIComponent(record.id)}/documents/${encodeURIComponent(doc.id)}`:doc.url;
          return label&&url&&(local||url.startsWith('https://'))?[{name:doc.name,label,url}]:[];
        }));
      };
      const load=async()=>{
        try{return JSON.parse(await readFile(file,'utf8'));}
        catch(error){if(error.code==='ENOENT')return {};throw error;}
      };
      if(request.method==='GET'&&!gridPath[1]){
        const entries=await load();
        for(const item of snapshot.items){item.workflow={...entries[item.id],sourceDates:sourceDates(item)};item.submittedDocuments=submittedDocuments(item);}
        json(response,200,snapshot);return true;
      }
      const id=gridPath[1];
      const item=snapshot.items.find(item=>item.id===id);
      if(!item){json(response,404,{error:'Unknown grid job.'});return true;}
      if(request.method==='GET'&&gridPath[2]){
        const doc=(await load())[id]?.documents?.find(doc=>doc.id===gridPath[2]);
        if(!doc){json(response,404,{error:'File unavailable.'});return true;}
        await sendAttachment(response,directory,doc);return true;
      }
      if(request.method!=='POST'||gridPath[2]){json(response,405,{error:'Method not allowed.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON required.'});return true;}
      const body=await readBody(request);
      const job=queue.then(async()=>{
        const entries=await load(),current={...entries[id],sourceDates:sourceDates(item)};
        if(body.revision!==(current.revision??0))return false;
        const at=new Date().toISOString();
        if(!['attach','note'].includes(body.action)&&(item.group?.title==='Completed'||item.column_values.status==='Completed'||gridStage({...item,workflow:current})==='Meter Done'))throw Error('This Grid job has been completed.');
        if(['urgent','normal'].includes(body.action)&&!['New Order','Urgent'].includes(gridStage({...item,workflow:current})))throw Error('Priority can only change on a new or urgent job.');
        let upload;
        if(body.action==='attach'||(body.action==='meterApplied'&&body.content)){
          if(body.action==='meterApplied')body.label='Meter Work Proof';
          if(body.label==='Net Meter Application Screenshot')body.label='Meter Work Proof';
          upload=readAttachment(body,gridDocumentLabels);
          const type=upload.document.type;
          const image=type==='image/png'?upload.bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':type==='image/jpeg'&&upload.bytes.subarray(0,3).toString('hex')==='ffd8ff';
          if(!image&&(type!=='application/pdf'||upload.bytes.subarray(0,5).toString()!=='%PDF-'))throw Error('Choose a PDF, PNG or JPG with matching file contents.');
          if((body.label.endsWith('Screenshot')||body.label==='Meter Work Proof')&&!image)throw Error('Choose a PNG or JPG screenshot.');
          entries[id]={...current,documents:[...(current.documents??[]),upload.document],history:[...(current.history??[]),{actor:context.actor,at,message:'Attached '+body.label,note:upload.document.name}]};
        }
        if(body.action!=='attach'){
          const labels=submittedDocuments(item).map(d=>d.label);
          for(const match of String(item.column_values.files??'').matchAll(/https:\/\/yelloenergy\.monday\.com\/protected_static\/[^,\s]+/g))labels.push(sourceDocumentLabel(match[0].split('/').pop()));
          entries[id]=advanceGrid(upload?entries[id]:current,body,context.actor,at,labels);
        }
        entries[id].revision=(current.revision??0)+1;
        if(upload)await writeFile(path.join(directory,upload.document.id),upload.bytes,{flag:'wx',mode:0o600});
        try{
          await writeFile(file+'.tmp',JSON.stringify(entries),{mode:0o600});
          await rename(file+'.tmp',file);
        }catch(error){if(upload)await unlink(path.join(directory,upload.document.id));throw error;}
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
    if(url.pathname==='/api/systems-inbox'){
      const count=context.systemsReview?records.filter(r=>{
        if(!canAccess(r,context)||!bridgeApproval(r))return false;
        const {sent,states}=bridgeSummary(r);
        return !sent&&states.some(v=>v==='Pending'||v==='Resubmitted');
      }).length:0;
      json(response,200,{count});return true;
    }
    if(url.pathname==='/api/journey-access'){json(response,200,{shortcuts:!identity&&context.role==='management'&&['vick','systems'].includes(jobContext.userId)});return true;}
    if(url.pathname==='/api/session'){json(response,200,{...context,mode:'Local sample review — production identity and Sales CRM connection pending'});return true;}
    const workspaceRoute=url.pathname.match(/^\/api\/job-workspace(?:\/([\w-]+))?$/);
    if(workspaceRoute){
      const id=workspaceRoute[1];
      const accessible=r=>jobVisible(r)&&(context.assigned
        ?context.assigned.has(r.fields['Lead ID'])
        :canAccess(r,context));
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
        if(['schedule-action','schedule-note','schedule-priority','schedule-draft','front-jobs-pick','schedule','unlock-schedule','handover-install'].includes(body.action)&&!installationApproved(record))
          throw Error('A current Systems Manager release is required before installation work.');
        const cutoff=scheduleCutoff();
        if(body.action==='unlock-schedule'&&currentSchedule(record)?.date<cutoff)throw Error('Schedules older than two months are read-only.');
        if(['schedule-action','schedule-note','schedule-priority','schedule-draft','front-jobs-pick','schedule','unlock-schedule'].includes(body.action)&&!scheduleManager&&identity&&!['projects','company'].includes(dashboardScope(paymentContext)))
          throw Error('Only Projects or Company can change schedules.');
        if(['front-jobs-pick','schedule','schedule-draft'].includes(body.action)&&record.schedulePriority==='On Hold')throw Error('Remove the hold in List View before scheduling.');
        const limited=changes(record)>=3;
        if(body.action==='schedule-action'){
          if(record.projectCompletion||record.partialCompletion||record.installHandover)throw Error('Installation has already started.');
          if(body.command!=='Resume'&&(!record.projectAllocation?.visits?.length||record.projectAllocation.visits.some(v=>v.date<cutoff)))throw Error('Choose a current allocation.');
          if(limited&&body.command!=='Resume'&&!scheduleManager&&record.managerRelease?.submissionId!==record.crossover.submission.id)throw Error('Manager unlock required before another change.');
        }
        if(record.schedulePause?.submissionId===record.crossover.submission.id&&['front-jobs-pick','schedule','schedule-draft'].includes(body.action))throw Error('Resume scheduling first.');
        if(body.action==='unlock-schedule'&&limited&&!scheduleManager)throw Error('A Projects Manager or Company manager must unlock this job.');
        if(['schedule','schedule-draft'].includes(body.action)){
          if(record.installBooking||record.projectCompletion)throw Error('Booked or completed jobs cannot be edited.');
          if(limited&&(currentSchedule(record)?.reason||record.managerRelease?.submissionId!==record.crossover.submission.id))throw Error('Manager unlock required before another change.');
        }
        if(body.action==='schedule-note'&&(!record.projectAllocation?.visits?.some(v=>v.date>=cutoff)||record.projectCompletion||
          record.projectPick?.submissionId!==record.crossover.submission.id))throw Error('Select a current approved job to edit notes.');
        if(body.action==='schedule-draft'){
          if(context.role!=='management'||body.revision!==record.revision||record.projectPick?.submissionId!==record.crossover.submission.id)throw Error('Refresh the approved job before editing.');
          const visits=editableVisits(releasedJob(record),record.projectAllocation?.visits||[]);
          if(!Array.isArray(body.visits)||!visits.length||body.visits.length!==visits.length)throw Error('Review the proposed visits.');
          const draft=body.visits.map((v,i)=>{
            const base=visits[i];
            if(!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||new Date(v.date).toJSON()?.slice(0,10)!==v.date||!Array.isArray(v.people)||v.people.some(p=>!rosterWorkers.includes(p))||new Set(v.people).size!==v.people.length)throw Error('Check draft date and workers.');
            if((base.date<cutoff||v.date<cutoff)&&signature([base])!==signature([{...base,date:v.date,people:v.people}]))throw Error('Older visits are read-only.');
            if(v.date>=cutoff)checkCrewAvailability(records,id,v.date,v.people.join(','),base.work);
            return {date:v.date,people:v.people,work:base.work,confirmed:v.confirmed===true};
          });
          checkSiteElectrician(draft);
          if(new Set(draft.map(v=>v.date)).size!==draft.length)throw Error('Keep visits on separate dates.');
          const next=structuredClone(record);
          next.scheduleDraft={submissionId:record.crossover.submission.id,visits:draft,by:context.actor,at:new Date().toISOString()};
          next.revision++;
          await persist(records.map(r=>r.id===id?next:r));
          return {...detail(next),scheduleDraft:next.scheduleDraft};
        }
        const next=updateJobWorkspace(record,body,jobContext,event);
        if((body.action==='unlock-schedule'||body.action==='schedule-action'&&scheduleManager&&body.command!=='Resume')&&limited)next.managerRelease={by:context.actor,submissionId:record.crossover.submission.id};
        if(['front-jobs-pick','schedule'].includes(body.action)){
          const jobs=records.filter(r=>installationApproved(r)&&!r.projectCompletion).map(releasedJob);
          let current=makePlan(jobs,sydneyToday(),rosterExceptions).filter(v=>v.job.id===id)
            .map(({date,work,people})=>({date,work,people}));
          if(!current.length)throw Error('No current proposal. Refresh the schedule.');
          const submissionId=record.crossover.submission.id;
          if(body.action==='front-jobs-pick'){
            checkSiteElectrician(current);
            if(JSON.stringify(current)!==JSON.stringify(body.proposal))throw Error('The proposal changed. Refresh and review the new allocation.');
            next.projectPick.proposal=current;
            next.projectAllocation={submissionId,visits:current.map(v=>({...v,status:'Aligned'}))};
          }else{
            current=editableVisits(releasedJob(record),current);
            const dates=body.visitDates;
            if(current.filter(installVisit).length>1&&current.some((v,i)=>installVisit(v)&&v.date>=cutoff&&body.confirmedDays?.[i]!==dates?.[i]))
              throw Error('Confirm each installation day and crew before locking.');
            if(!Array.isArray(dates)||dates.length!==current.length)throw Error('Review all visit dates before locking.');
            const overrides=[];
            const revised=current.map((visit,i)=>{
              const date=dates[i];
              if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toJSON()?.slice(0,10)!==date)
                throw Error('Choose valid visit dates.');
              if(visit.date<cutoff||date<cutoff){
                if(date!==visit.date||!current.some(v=>v.date>=cutoff)||
                    (body.visitCrews!==undefined&&JSON.stringify(body.visitCrews[i])!==JSON.stringify(visit.people)))
                  throw Error('Dates before '+cutoff+' are read-only.');
                return {...visit,status:'Aligned'};
              }
              if(i&&date<=dates[i-1])throw Error('Keep visits in sequence on separate dates.');
              const job=jobs.find(j=>j.id===id);
              const people=body.visitCrews===undefined?visit.people:body.visitCrews?.[i];
              const exception=teamException(job,visit,people);
              if(exception){
                if(body.confirmTeamException!==true)throw Error('Confirm the team exception before locking. '+exception);
                overrides.push({date,work:visit.work,exception});
              }else{
                const problem=crewError(job,visit,people);
                if(problem)throw Error(problem);
              }
              if(people.includes('Scott')){
                const days=new Set(jobs.filter(j=>j.id!==id).flatMap(j=>j.saved).filter(v=>v.people.includes('Scott')&&v.date.startsWith(date.slice(0,7))).map(v=>v.date));
                if(days.size>=12)throw Error('Scott has reached his monthly allocation.');
              }
              checkCrewAvailability(records,id,date,people.join(','),visit.work);
              return {...visit,people,date,status:'Aligned'};
            });
            if(overrides.length)next.jobSchedule.teamExceptions=overrides;
            checkSiteElectrician(revised);
            const finish=revised.find(v=>v.work==='Installation')||revised.at(-1);
            if(body.date!==finish.date||body.crew!==finish.people.join(', '))throw Error('Review the current crew and completion date.');
            next.projectAllocation={submissionId,visits:revised};
            next.projectPick=record.projectPick?.submissionId===submissionId?{...record.projectPick,proposal:record.projectPick.proposal||current}:{submissionId,proposal:current};
            const previous=locks(record).at(-1)?.visits||current;
            (next.scheduleHistory??=[]).push({...next.jobSchedule,previous,visits:revised});
            delete next.scheduleDraft;
            delete next.managerRelease;
          }
        }
        await persist(records.map(r=>r.id===id?next:r));
        return body.action==='schedule-note'?{...detail(next),scheduleNote:next.scheduleNotes.at(-1)}:detail(next);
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
        if(current.schedulePause?.submissionId&&current.schedulePause.submissionId===current.crossover?.submission?.id)throw Error('Resume and lock this job before booking.');
        if(!installationApproved(current))throw Error('Systems Manager approval is required before booking.');
        if((!current.installBooking||current.jobSchedule)&&!currentSchedule(current))throw Error('Save a current schedule before confirming the client booking.');
        const locked=currentSchedule(current);
        if(locked?.reason&&locked.date!==body.date)throw Error('Change the date and lock it with a reason in Project Job Schedule first.');
        const next=bookInstall(current,body,context,event);
        const bookedJob=releasedJob(current);
        const work=bookedJob.work.includes('Installation')?'Installation':bookedJob.work.at(-1);
        checkCrewAvailability(records,id,body.date,currentSchedule(current)?.crew,work);
        queueBookingDrafts(next);
        await persist(records.map(r=>r.id===id?next:r));
        return project(next,context);
      });
      queue=job.catch(()=>{});json(response,200,{record:await job});return true;
    }
    if(url.pathname==='/api/jobpack-day-reasons'){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      if(request.method!=='POST'){json(response,405,{error:'Use POST to record a reason.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
      const {date,reason,previous}=await readBody(request);
      if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toJSON()?.slice(0,10)!==date||
        typeof reason!=='string'||!reason.trim()||reason.trim().length>500)throw Error('Enter a valid date and a reason of up to 500 characters.');
      const task=queue.then(async()=>{
        if(date<scheduleCutoff())throw Error('Dates older than two months are read-only.');
        if((dayReasons[date]?.at||'')!==previous)throw Error('This reason has changed. Refresh the register before editing.');
        const entry={reason:reason.trim(),by:context.actor||context.userId||context.role,at:new Date().toISOString()};
        const next={...dayReasons,[date]:entry};
        await writeFile(dayReasonsFile+'.tmp',JSON.stringify(next),{mode:0o600});
        await rename(dayReasonsFile+'.tmp',dayReasonsFile);
        dayReasons=next;
        return entry;
      });
      queue=task.catch(()=>{});json(response,200,{entry:await task});return true;
    }
    if(url.pathname==='/api/roster-exceptions'){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      if(request.method!=='POST'){json(response,405,{error:'Use POST to approve a day.'});return true;}
      if(!request.headers['content-type']?.startsWith('application/json')){json(response,415,{error:'JSON is required.'});return true;}
      if(identity&&!canOpenDay&&!['projects','company'].includes(dashboardScope(paymentContext)))throw Error('Only Projects or Company can confirm availability.');
      const {resource,date,reason:note,open=true,previous,types,payType}=await readBody(request);
      if(payType!==undefined&&(!payTypes.includes(payType)||!Array.isArray(types)))throw Error('Choose a valid pay type.');
      if(types!==undefined&&(!Array.isArray(types)||types.some(t=>!absenceTypes.includes(t))||new Set(types).size!==types.length||open!==(types.length===0)))
        throw Error('Choose Open or one or more absence reasons.');
      const reason=types&&typeof note==='string'&&!note.trim()?types.join(', ')||'Open':note;
      if(![...rosterColumns,...rosterWorkers].includes(resource)||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toJSON()?.slice(0,10)!==date||
          (date<sydneyToday()&&payType===undefined)||typeof open!=='boolean'||typeof reason!=='string'||!reason.trim()||reason.trim().length>500)
        throw Error('Check the worker, date and note.');
      const task=queue.then(async()=>{
        const day=rosterExceptions[date]||{},old=day[resource];
        if(previous!==undefined&&previous!==(old?.at||''))throw Error('Availability changed. Refresh and confirm again.');
        if(types===undefined&&open===rosterOpen(resource,date,rosterExceptions))throw Error('This worker already has that availability.');
        const leaveType=payType?rosterLeave(types[0]||'Open',payType):types?.map(t=>leaveTypes[t]).find(Boolean);
        const entry={open,...(payType?{payType}:{}),...(leaveType?{leaveType}:{}),...(types?{types,note:note.trim()}:{}),reason:reason.trim(),by:context.actor||context.userId||context.role,at:new Date().toISOString()};
        if(old){
          const {history=[],...prior}=old;
          entry.history=[...history,prior];
        }
        const next={...rosterExceptions,[date]:{...day,[resource]:entry}};
        if(!canOpenDay&&rosterWorkers.some(p=>!rosterOpen(p,date,rosterExceptions)&&rosterOpen(p,date,next)))
          throw Error('Only the Projects Manager can reopen a worker’s day in Team Availability.');
        if(open&&!rosterOpen(resource,date,next))throw Error('Check individual workers in Team Availability first.');
        if(!open){
          for(const r of records.filter(r=>submitted(r)&&!r.projectCompletion)){
            const conflict=releasedJob(r).saved.some(v=>v.date===date&&v.people.some(p=>rosterOpen(p,date,rosterExceptions)&&!rosterOpen(p,date,next)));
            if(conflict)throw Error('Already assigned to '+(r.fields['Client Name']||r.fields['Sale ID'])+'. Reassign the job before blocking this day.');
          }
        }
        await writeFile(rosterFile+'.tmp',JSON.stringify(next),{mode:0o600});
        await rename(rosterFile+'.tmp',rosterFile);
        rosterExceptions=next;
        return next;
      });
      queue=task.catch(()=>{});json(response,200,{rosterExceptions:await task});return true;
    }
    if(url.pathname==='/api/job-management'){
      if(context.role!=='management'){json(response,403,{error:'Management permission is required.'});return true;}
      if(request.method!=='GET'){json(response,405,{error:'Read-only job inbox.'});return true;}
      json(response,200,{canOpenDay,rosterExceptions,dayReasons,records:records.filter(installationApproved).map(r=>({...project(r,context),scheduleManager}))});return true;
    }
    const match=url.pathname.match(/^\/api\/(clients|rep-clients)(?:\/([^/]+))?(?:\/documents(?:\/([^/]+))?)?$/);
    if(!match){json(response,404,{error:'Not found.'});return true;}
    const [,kind,id,docId]=match;
    let view=kind==='rep-clients'?{...context,role:'rep'}:paymentContext;
    if(!id){if(request.method!=='GET'){json(response,405,{error:'Client creation is only allowed through lead generation.'});return true;}json(response,200,{records:records.map(r=>project(r,view)).filter(Boolean)});return true;}
    const record=records.find(r=>r.id===id);
    if(context.role==='management'&&url.searchParams.get('view')==='rep'&&record&&request.method==='GET')view={...context,role:'rep',rep:record.fields['Rep Name']};
    if(!record||!canAccess(record,view)){json(response,404,{error:'Client not found or outside your permitted records.'});return true;}
    if(request.method==='GET'){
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
      json(response,200,{record:project(record,view)});return true;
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
      }else updated=body.action==='admin-work'?updateAdmin(current,body,paymentContext):updateClient(current,body,paymentContext);
      reconcileRelease(updated,context,event);
      ensurePayment(updated);
      await persist(records.map(r=>r.id===id?updated:r));return updated;
    });
    queue=job.catch(()=>{});const updated=await job;json(response,200,{record:project(updated,view)});
  }catch(error){json(response,400,{error:error.message});}
  return true;
}
