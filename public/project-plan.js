import {installStep} from './install-steps.js';
export const teams = {A:['Anil','Lucas','Mahmood'],B:['Venus','Kush','Noor']};
export const electricDays = {Matt:[1,2,3,5],Shane:[1,2,3,5],Scott:[3,4,5]};
export const sydneyToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function dayPlus(date,n){
  const d=new Date(date+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
const weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
export const monday=date=>dayPlus(date,-((weekday(date)+6)%7));
export const confirmable=(date,today)=>date>=today && date<dayPlus(monday(today),14);
export function makePlan(jobs,today){
  const visits=[],busy=new Map(),scottDays=new Map();
  function add(job,visit){
    const people=visit.people||[];
    const used=busy.get(visit.date)||new Set();
    for(const person of people)used.add(person);
    busy.set(visit.date,used);
    if(people.includes('Scott')){
      const month=visit.date.slice(0,7),days=scottDays.get(month)||new Set();
      days.add(visit.date);scottDays.set(month,days);
    }
    visits.push({...visit,job});
  }
  for(const job of jobs)for(const visit of job.saved||[])add(job,visit);
  const queue=[...jobs].sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent)||Number(!!b.stock)-Number(!!a.stock)||a.entry.localeCompare(b.entry)||a.id.localeCompare(b.id));
  for(const job of queue){
    let earliest=job.earliest||today;
    for(const work of job.work){
      const existing=visits.find(v=>v.job.id===job.id&&v.work===work);
      if(existing){earliest=dayPlus(existing.date,1);continue;}
      const battery=job.battery&&work==='Installation';
      const both=job.kw>=15&&job.kw<=25&&!battery&&work==='Installation';
      const choices=battery?[['Scott'],['Matt',...teams.A],['Shane',...teams.B]]:both?[['Matt',...teams.A,...teams.B]]:[['Matt',...teams.A],['Shane',...teams.B]];
      let date=earliest;
      for(;;date=dayPlus(date,1)){
        const candidates=battery&&(scottDays.get(date.slice(0,7))?.size||0)<12 ? choices.slice(0,1) : choices;
        const people=candidates.find(([e,...crew])=>electricDays[e].includes(weekday(date))&&
          (e!=='Scott'||(scottDays.get(date.slice(0,7))?.size||0)<12)&&
          [e,...crew].every(p=>!busy.get(date)?.has(p)));
        if(!people)continue;
        add(job,{date,people,work,status:'Aligned'});earliest=dayPlus(date,1);break;
      }
    }
  }
  return visits.sort((a,b)=>a.date.localeCompare(b.date));
}

export function releasedJob(r){
  const f=r.fields,s=r.jobSchedule?.submissionId===r.crossover.submission.id?r.jobSchedule:null;
  const date=r.installBooking?.date||s?.date;
  const people=((r.installTeam?.bookingAt===r.installBooking?.at?r.installTeam?.crew:null)||s?.crew||'').split(/[,;+]/).map(v=>v.trim()).filter(Boolean);
  return {id:r.id,step:installStep(r),revision:r.revision,name:f['Client Name']||f['Preferred Name'],sale:f['Sale ID'],suburb:f.Suburb,email:f['Email 1'],phone:f['Contact 1'],
    entry:r.crossover.submission.at.slice(0,10),work:/new build/i.test([f['Building Type'],f['Work Type'],f['Site Type']].join(' '))?['Cable run','Installation']:['Installation'],stock:r.crossover.inventory?.status==='Prepared',
    battery:/battery only/i.test(f['System Type']),kw:parseFloat(f['System Size']),value:r.contracts?.at(-1)?.price?.['Total Price'],
    saved:[...(r.projectAllocation?.submissionId===r.crossover.submission.id?r.projectAllocation.visits:[]).filter(v=>!date||v.work!=='Installation'),...(date?[{date,people,work:'Installation',status:r.installBooking?'Booked':'Aligned'}]:[])]};
}
