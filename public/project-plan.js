import {changes,compareJobs} from './schedule-priority.js';
import {nswHoliday} from './nsw-holidays.js';
import {installStep} from './install-steps.js';
export const teams = {A:['Anil','Pritom','New Guy'],B:['Venus','Kush','Noor']};
export const workloadTypes=['Install','Cable Run','Rectification Team','Rectification Electrician','Warehouse'];
export function workloadType(work){
  if(/^cable run$/i.test(work))return 'Cable Run';
  if(/installation|partial return/i.test(work))return 'Install';
  return work;
}
export const electricDays = {Matt:[1,2,3,5],Shane:[1,2,3,5],Scott:[3,4,5]};
export const sydneyToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function scheduleCutoff(today=sydneyToday()){
  const [year,month,day]=today.split('-').map(Number);
  const last=new Date(Date.UTC(year,month-2,0)).getUTCDate();
  return new Date(Date.UTC(year,month-3,Math.min(day,last))).toISOString().slice(0,10);
}
export function dayPlus(date,n){
  const d=new Date(date+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
const weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
export const monday=date=>dayPlus(date,-((weekday(date)+6)%7));
export const confirmable=(date,today)=>date>=today && date<dayPlus(monday(today),14);
export const dayNotes={
  Open:'Working day',Blocked:'','RDO – Leave':'Annual Leave','RDO – Sick':'Sick Leave',
  'Weather Paid':'Annual Leave','Weather Unpaid':'Contractor technician not paid due to weather',
  'Public Holiday':'Public Holiday','Day Off – No Pay':'Technician day off given'
};
export const leaveTypes={'RDO – Leave':'Annual Leave','RDO – Sick':'Sick Leave','Weather Paid':'Annual Leave','Sick Day':'Sick Leave'};
export const defaultPay={Open:'Paid',Blocked:'Unspecified',RDO:'Annual Leave',Weather:'Paid','Public Holiday':'Paid','Day Off':'No Pay'};
export const payTypes=['Unspecified','Paid','No Pay','Annual Leave','Sick Leave'];
export function rosterFields(open,entry){
  const type=entry?.types?.join(', ');
  const status=open?'Open':type?.startsWith('RDO')||type==='Sick Day'?'RDO':
    type?.startsWith('Weather')?'Weather':type==='Day Off – No Pay'?'Day Off':type||'Blocked';
  const pay=entry?.payType??(type==='Weather Unpaid'?'No Pay':type==='Weather Paid'?'Paid':leaveTypes[type]||defaultPay[status]||'Unspecified');
  return {status,pay};
}
export function rosterLeave(status,pay){
  if(pay==='Annual Leave'||pay==='Sick Leave')return pay;
  if(status==='Weather'&&pay==='Paid')return 'Annual Leave';
}
export function rosterNote(status,pay){
  if(status==='Weather'&&pay==='No Pay')return dayNotes['Weather Unpaid'];
  if(status==='Day Off'&&pay==='No Pay')return dayNotes['Day Off – No Pay'];
  return rosterLeave(status,pay)||dayNotes[status]||'';
}
export const absenceTypes=[...Object.keys(dayNotes).filter(t=>t!=='Open'),'RDO','Sick Day','Weather','Day Off'];
export const rosterColumns=['Matt','Shane','Scott','Team A','Team B'];
export const rosterWorkers=[...Object.keys(electricDays),...teams.A,...teams.B];
export function rosterFor(person){
  const name=String(person).trim().toLowerCase();
  if(name==='matthew')return 'Matt';
  for(const resource of rosterColumns)if(resource.toLowerCase()===name)return resource;
  for(const [team,members] of Object.entries(teams))if(members.some(p=>p.toLowerCase()===name))return 'Team '+team;
  return null;
}
export function rosterOpen(person,date,exceptions={}){
  const resource=rosterFor(person);
  if(!resource)return true;
  const day=exceptions[date]||{};
  const member=rosterWorkers.find(p=>p.toLowerCase()===String(person).trim().toLowerCase());
  if(resource.startsWith('Team ')&&!member)return teams[resource.slice(-1)].every(p=>rosterOpen(p,date,exceptions));
  const override=day[member]||day[resource];
  if(override)return override.open!==false;
  if(nswHoliday(date))return false;
  return (electricDays[resource]||[1,2,3,4,5]).includes(weekday(date));
}
export const isElectrician=p=>Object.keys(electricDays).some(name=>name.toLowerCase()===String(p).trim().toLowerCase());
export function siteKey(record){
  const f=record?.fields||{};
  const address=f['Installation Address']||f['Site Address']||f.Location||f.Address;
  return String(address||'').toLowerCase().replace(/[^a-z0-9/]/g,'');
}
// The planner and lock validation use the same PV headcount.
export function pvProfile(job){
  const tile=/terracotta/i.test(job.roof||'');
  const extra=job.removalCount>0||job.difficultSite||job.extendedElectrical;
  const complex=tile||extra||job.kw>=15||/^complex$/i.test(job.workType);
  const smallTile=tile&&!extra&&job.kw>0&&job.kw<=6.6;
  const size=smallTile||!complex?3:job.kw>=20?6:job.removalCount>=20?5:4;
  return {complex,smallTile,size};
}
export function installDays(job){
  const value=parseInt(job.daysAllowed,10);
  if(value>0&&value<=366)return value;
  if(job.battery)return 1;
  if(job.kw>=30)return 3;
  if(!pvProfile(job).complex&&job.panels>30)return Math.min(366,Math.ceil(job.panels/30));
  return 1;
}
export const installVisit=v=>workloadType(v.work)==='Install';
const visitName=(job,i)=> (job.battery?'Battery':'PV')+' installation · day '+(i+1);

// Older approvals may have saved just the final installation visit.
// Expand the editable copy only. The saved allocation stays intact until lock.
export function editableVisits(job,visits){
  const finish=visits.findIndex(v=>v.work==='Installation');
  const existing=visits.filter(installVisit).length;
  const missing=installDays(job)-existing;
  if(finish<0||missing<=0)return visits;
  const last=visits[finish],result=visits.slice(0,finish);
  let date=last.date;
  for(let i=0;i<missing;i++){
    result.push({...last,date,work:visitName(job,existing+i),
      people:last.people.filter(p=>job.battery||job.extendedElectrical||!isElectrician(p))});
    do{date=dayPlus(date,1);}while([0,6].includes(weekday(date)));
  }
  return [...result,{...last,date},...visits.slice(finish+1)];
}
export const dailyJobLimit=8;
export const fullDayMessage='This date already has 8 jobs. Choose another date.';
export function canShareWorker(work,otherWork){
  return work===otherWork&&(work==='Rectification Team'||work==='Rectification Electrician');
}
export function makePlan(jobs,today,exceptions={}){
  const visits=[],busy=new Map(),scottDays=new Map();
  function add(job,visit){
    const people=visit.people||[];
    const used=busy.get(visit.date)||[];
    used.push({id:job.id,people,work:visit.work});
    busy.set(visit.date,used);
    if(people.includes('Scott')){
      const month=visit.date.slice(0,7),days=scottDays.get(month)||new Set();
      days.add(visit.date);scottDays.set(month,days);
    }
    visits.push({...visit,job});
  }
  for(const job of jobs)for(const visit of job.saved||[])add(job,visit);
  // Protect PV completion slots before filling spare electrical days.
  const rank=j=>j.partial?0:j.priority==='Critical'?1:!j.battery&&j.work.includes('Installation')?2:j.work.includes('Warehouse')&&j.work.length===1?4:3;
  const queue=jobs.filter(j=>j.priority!=='On Hold').sort((a,b)=>rank(a)-rank(b)||compareJobs(a,b));
  for(const job of queue){
    let earliest=job.earliest||today;
    for(const work of job.work){
      const existing=visits.find(v=>v.job.id===job.id&&v.work===work);
      if(existing){earliest=dayPlus(existing.date,1);continue;}
      const battery=job.battery&&work==='Installation';
      const pv=work==='Installation'&&!battery;
      const {complex,smallTile,size}=pvProfile(job);
      const helpers=['Noor','Pritom','New Guy'];
      const extras=size===6?[helpers]:size===5?helpers.map(p=>helpers.filter(other=>p!==other)):helpers.map(p=>[p]);
      const crews=smallTile?[teams.B]:complex?extras.map(extra=>['Venus','Kush','Anil',...extra]):[teams.A,teams.B];
      const duration=work==='Installation'?installDays(job):1;
      if(earliest<today&&!job.sample)earliest=today;
      const previousElectrician=visits.find(v=>v.job.id===job.id&&v.people.some(isElectrician))?.people.find(isElectrician);
      if(previousElectrician?.toLowerCase()==='scott'&&(work==='Rectification Electrician'||pv))continue;
      for(let date=earliest;;date=dayPlus(date,1)){
        const dates=[date];
        const needsDailyElectrician=battery||job.extendedElectrical;
        const daily=previousElectrician||'Matt';
        if(duration>1&&needsDailyElectrician&&!battery&&!electricDays[daily]?.includes(weekday(date)))continue;

        while(dates.length<duration){
          let next=dayPlus(dates.at(-1),1);
          while([0,6].includes(weekday(next))||(needsDailyElectrician&&!electricDays[daily].includes(weekday(next))))next=dayPlus(next,1);
          dates.push(next);
        }
        if(dates.some(d=>(busy.get(d)?.length||0)>=dailyJobLimit))continue;
        const day=busy.get(date)||[];
        const lightest=names=>names.filter(p=>free(p,date)).sort((a,b)=>
          day.filter(v=>v.people.includes(a)).length-day.filter(v=>v.people.includes(b)).length)[0];
        const free=(p,d)=>(!previousElectrician||!isElectrician(p)||previousElectrician.toLowerCase()===p.toLowerCase())&&rosterOpen(p,d,exceptions)&&!busy.get(d)?.some(v=>v.people.includes(p)&&!canShareWorker(work,v.work))&&
          !(job.site&&isElectrician(p)&&visits.some(v=>v.date===d&&v.job.site===job.site&&v.people.some(isElectrician)));
        if(['Rectification Team','Rectification Electrician','Warehouse'].includes(work)){
          let people=[];
          if(work==='Warehouse')people=['Noor','Pritom'].filter(p=>free(p,date));
          else if(work==='Rectification Team')people=[lightest(['Anil','Venus','Kush'])].filter(Boolean);
          else people=[lightest(['Matt','Shane'])].filter(Boolean);
          if(!people.length)continue;
          add(job,{date,people,work,status:'Aligned'});
          earliest=dayPlus(date,1);break;
        }
        if(workloadType(work)==='Cable Run'){
          const helper=['Pritom','Noor'].find(p=>free(p,date));
          if(!helper||!free('Anil',date))continue;
          add(job,{date,people:['Anil',helper],work,status:'Aligned'});
          earliest=dayPlus(date,1);break;
        }
        const finish=dates.at(-1);
        const electricalDates=job.extendedElectrical||battery?dates:[finish];
        const eligible=p=>electricalDates.every(d=>free(p,d))&&
          (p!=='Scott'||electricalDates.every(d=>{
            const month=d.slice(0,7);
            return (scottDays.get(month)?.size||0)+electricalDates.filter(x=>x.startsWith(month)).length<=12;
          }));
        const available=battery?[[]]:crews.filter(group=>dates.every(d=>group.every(p=>free(p,d))));
        if(!available.length)continue;
        const paired=group=>group===teams.B?'Shane':'Matt';
        const crew=available.find(group=>eligible(paired(group)))||available[0];
        const order=crew===teams.B?['Shane','Matt']:['Matt','Shane'];
        if(battery&&!job.work.includes('Rectification Electrician'))order.push('Scott');
        const electrician=order.find(eligible);
        if(!electrician)continue;
        dates.forEach((d,i)=>add(job,{date:d,people:[...(electricalDates.includes(d)?[electrician]:[]),...crew],
          work:d===finish?work:visitName(job,i),status:'Aligned'}));
        earliest=dayPlus(finish,1);break;
      }
    }
  }
  return visits.sort((a,b)=>a.date.localeCompare(b.date));
}

export function releasedJob(r){
  const f=r.fields,s=r.jobSchedule?.submissionId===r.crossover.submission.id?r.jobSchedule:null;
  const date=r.installBooking?.date||s?.date;
  const people=((r.installTeam?.bookingAt===r.installBooking?.at?r.installTeam?.crew:null)||s?.crew||'').split(/[,;+]/).map(v=>v.trim()).filter(Boolean);
  const newBuild=/new build/i.test([f['Building Type'],f['Work Type'],f['Site Type']].join(' '));
  const primary=workloadTypes.find(type=>type.toLowerCase()===String(f['Type of Work']||'').trim().toLowerCase());
  const work=primary&&primary!=='Install'?[primary]:newBuild?['Cable run','Installation']:['Installation'];
  // The training records include examples of secondary work. Real records use their own requests.
  const trainingRequests={'sample-payment-5':['Cable Run'],'sample-payment-6':['Rectification Electrician'],'sample-payment-7':['Rectification Team','Warehouse']};
  const extraWork=r.projectWorkRequests??(r.workflowSample?trainingRequests[r.id]:null)??[];
  for(const type of extraWork){
    if(!workloadTypes.includes(type)||work.some(w=>workloadType(w)===type))continue;
    if(type==='Cable Run')work.unshift('Cable run');
    else work.push(type==='Install'?'Installation':type);
  }
  const order=r.contracts?.at(-1);
  const scope=[f['Install Notes'],f['Site Instructions / Rep Advice'],...(order?.extras||[]).map(e=>e.name)].join(' ');
  const spec={kw:parseFloat(f['System Size']),roof:f['Roof Type'],removalCount:Number(f['Panels to Remove'])||0,
    workType:f['Work Type'],battery:/battery only/i.test(f['System Type']||order?.systemType),
    panels:(order?.products||[]).filter(p=>/^panels?$/i.test(p.group)).reduce((n,p)=>n+(Number(p.fields?.['No Of Panels'])||0),0),
    extendedElectrical:/large commercial|long cable run|difficult back.?up run/i.test(scope),
    difficultSite:/double (?:cable )?run|poor access|bad access|difficult access|re-?string|panel removal|remove (?:existing |[0-9]+ )?panels/i.test(scope)};
  return {...spec,partial:!!r.partialCompletion,daysAllowed:f['Days Allowed'],site:siteKey(r),priority:r.schedulePause?.submissionId===r.crossover.submission.id?'On Hold':r.schedulePriority||'Normal',promised:f['Promised Installation Date']||f['Promised Install Date'],changes:changes(r),id:r.id,step:installStep(r),revision:r.revision,name:f['Client Name']||f['Preferred Name'],sale:f['Sale ID'],suburb:f.Suburb,email:f['Email 1'],phone:f['Contact 1'],
    entry:r.crossover.submission.at.slice(0,10),work,stock:r.crossover.inventory?.status==='Prepared',
    workType:!spec.battery&&pvProfile(spec).complex?'Complex':spec.workType||(f['System Type']||order?.systemType?'Standard':'Review scope'),
    value:order?.price?.['Total Price'],
    saved:[...(r.projectAllocation?.submissionId===r.crossover.submission.id?r.projectAllocation.visits:[]).filter(v=>!date||v.work!=='Installation'),...(date&&work.includes('Installation')?[{date,people,work:'Installation',status:r.installBooking?'Booked':'Aligned'}]:[])]};
}
