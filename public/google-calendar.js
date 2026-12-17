import {CRM_TIME_ZONE} from './crm-standards.js';
import {dayPlus} from './project-plan.js';

const scope='https://www.googleapis.com/auth/calendar.events.owned.readonly';
const eventsEndpoint='https://www.googleapis.com/calendar/v3/calendars/primary/events';
const dayFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:CRM_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
const timeFormat=new Intl.DateTimeFormat('en-GB',{timeZone:CRM_TIME_ZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function googleAgenda(events,month){
  const first=month+'-01',next=dayPlus(first,32).slice(0,7)+'-01';
  return events.flatMap(event=>{
    if(event.status==='cancelled')return [];
    const allDay=Boolean(event.start?.date);
    const start=new Date(event.start?.dateTime),end=new Date(event.end?.dateTime);
    if(!allDay&&(!Number.isFinite(+start)||!Number.isFinite(+end)))return [];
    const firstDate=allDay?event.start.date:dayFormat.format(start);
    const lastDate=allDay?dayPlus(event.end?.date||dayPlus(firstDate,1),-1):dayFormat.format(new Date(Math.max(+start,+end-1)));
    const entries=[];
    for(let date=firstDate<first?first:firstDate;date<=lastDate&&date<next;date=dayPlus(date,1)){
      const time=allDay||date!==firstDate?'00:00':timeFormat.format(start);
      entries.push({date,time,text:event.summary||'Busy',google:true,hint:allDay?'All day':date===firstDate?time:'Continues'});
    }
    return entries;
  });
}

let googleLibrary;
function loadGoogleLibrary(){
  if(!googleLibrary)googleLibrary=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>resolve(window.google.accounts.oauth2);
    script.onerror=()=>{script.remove();reject(Error('Google Calendar sign-in could not load.'));};
    document.head.append(script);
  }).catch(error=>{googleLibrary=undefined;throw error;});
  return googleLibrary;
}

export function googleCalendar(button,sync,disconnect,status,changed){
  const clientId=document.querySelector('meta[name="google-calendar-client-id"]')?.content;
  let accessToken,expires,month='',events=[],request,loadedAt=0,expiryTimer,tokenClient,closed=false;
  const supported=Boolean(clientId);
  function setStatus(message){status.textContent=message;}
  function clear(message){
    request?.abort();request=undefined;clearTimeout(expiryTimer);
    accessToken=undefined;events=[];month='';loadedAt=0;
    button.hidden=false;sync.hidden=true;disconnect.hidden=true;
    setStatus(message);changed();
  }
  function activate(day){
    if(!supported){setStatus('Calendar sync needs administrator setup.');return;}
    button.hidden=false;button.disabled=true;
    loadGoogleLibrary().then(oauth=>{
      if(closed)return;
      tokenClient=oauth.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
        callback:response=>{
          if(closed)return;
          if(!response.access_token||!oauth.hasGrantedAllScopes(response,scope)){
            clear('Google Calendar access was not granted.');return;
          }
          accessToken=response.access_token;
          expires=Date.now()+Number(response.expires_in)*1000;
          clearTimeout(expiryTimer);
          expiryTimer=setTimeout(()=>clear('Google Calendar session expired. Connect again to sync.'),Math.max(0,expires-Date.now()));
          button.hidden=true;sync.hidden=false;disconnect.hidden=false;load(day(),true);
        },error_callback:()=>setStatus('Google Calendar sign-in did not finish.')});
      button.disabled=false;
    }).catch(error=>{setStatus(error.message);button.disabled=false;});
    button.onclick=()=>{
      if(tokenClient)tokenClient.requestAccessToken({prompt:'select_account'});
      else activate(day);
    };
    sync.onclick=()=>load(day(),true);
    disconnect.onclick=()=>{
      const token=accessToken;
      clear('Google Calendar disconnected.');
      if(token)window.google.accounts.oauth2.revoke(token);
    };
  }
  async function load(day,force=false){
    if(!accessToken)return;
    if(Date.now()>=expires){clear('Google Calendar session expired. Connect again to sync.');return;}
    const target=day.slice(0,7);
    if(!force&&month===target&&(request||Date.now()-loadedAt<60000))return;
    request?.abort();
    const controller=new AbortController();request=controller;
    if(month!==target){month=target;events=[];}
    const start=target+'-01',end=dayPlus(start,32).slice(0,7)+'-01';
    const query=new URLSearchParams({timeMin:dayPlus(start,-1)+'T00:00:00Z',timeMax:dayPlus(end,1)+'T00:00:00Z',
      singleEvents:'true',timeZone:CRM_TIME_ZONE,maxResults:'250',fields:'nextPageToken,items(status,summary,start,end)'});
    sync.disabled=true;setStatus('Syncing Google Calendar…');
    try{
      const found=[];
      do{
        const response=await fetch(eventsEndpoint+'?'+query,{headers:{Authorization:'Bearer '+accessToken},
          cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
        if(controller.signal.aborted)return;
        if(response.status===401){clear('Google Calendar session expired. Connect again to sync.');return;}
        if(!response.ok)throw Error('Could not sync Google Calendar.');
        const page=await response.json();found.push(...(page.items||[]));
        if(page.nextPageToken)query.set('pageToken',page.nextPageToken);else query.delete('pageToken');
      }while(query.has('pageToken'));
      if(controller.signal.aborted)return;
      events=googleAgenda(found,target);loadedAt=Date.now();setStatus('Google Calendar synced.');changed();
    }catch{
      if(!controller.signal.aborted){loadedAt=Date.now();setStatus('Could not sync Google Calendar. Try Sync now.');}
    }finally{
      if(request===controller){request=undefined;sync.disabled=false;}
    }
  }
  return {activate,load,events:()=>events,reset:()=>clear(''),close(){closed=true;clear('');}};
}
