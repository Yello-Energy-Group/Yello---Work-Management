export const gridDocumentLabels=['Grid Approval Letter','Electricity Bill','Meter ID','Grid Application Screenshot','Meter Work Proof'];
export const meterReasons=['Old analog meter requires a smart meter upgrade','Meter board upgraded from single to three phase'];
export const confirmationSources=['Retailer contact','Platform update'];
export const meterApplicationSources=['Email','Portal','Application'];
export const meterRequestTypes=['Remote Configuration','Meter Swap'];
export const meterAcknowledgement='I confirm installation is complete and payment received before submitting the net meter application.';
export const gridSections=['Grid Approval','Confirmation','Meter Work','Documents','Activity'];
const previousSections=['Grid Approval Work','Installation and Payment Confirmation','Net Meter Application'];
export const sectionName=name=>gridSections[previousSections.indexOf(name)]??name;
export const hasGridDates=state=>Boolean(state.sourceDates?.installDate && state.sourceDates?.paymentDate);

export function sourceDocumentLabel(name){
  let text=String(name??'');
  try{text=decodeURIComponent(text);}catch{}
  text=text.replace(/[_-]+/g,' ');
  if(/meter work proof/i.test(text))return gridDocumentLabels[4];
  if(/electricity bill|power bill|energy bill/i.test(text))return gridDocumentLabels[1];
  if(/meter (id|pic|photo)\b/i.test(text))return gridDocumentLabels[2];
  if(/grid approval|connection approval|approval letter/i.test(text))return gridDocumentLabels[0];
  if(/(?:net meter|meter application).*screenshot/i.test(text))return gridDocumentLabels[4];
  if(/grid application.*screenshot/i.test(text))return gridDocumentLabels[3];
  return '';
}

export function meterRequired(state){
  if(state.existingPV==='no')return state.dcSystem!=='no';
  if(state.existingPV==='yes')return Boolean(state.reasons?.length);
  return null;
}

export function stageTwoConfirmed(state){
  return Boolean(state.installConfirmed && state.paymentConfirmed);
}

function requireValue(condition,message){
  if(!condition)throw Error(message);
}
function date(value){
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}

export function advanceGrid(current,body,actor,at,submittedLabels=[]){
  const next={...current};
  const has=label=>next.documents?.some(d=>(sourceDocumentLabel(d.label)||d.label)===label)||submittedLabels.includes(label);
  const note=String(body.note??'').trim();
  requireValue(note.length<=3000,'Keep the note within 3,000 characters.');
  if(body.action!=='note')requireValue(!next.closed,'This Grid job has been completed.');
  if(['install','payment','acknowledgeMeter','meterApplied','close','closeExempt'].includes(body.action))requireValue(hasGridDates(next),'Waiting for the installation date from Projects and the payment date from Accounts.');
  let message;
  switch(body.action){
    case 'note':
      requireValue(note,'Enter an Admin note.');
      message='Admin note';break;
    case 'urgent':
    case 'normal':
      requireValue(!next.gridApplied&&['Urgent','New Order'].includes(next.stage||'New Order'),'Priority can only change before the grid application.');
      next.stage=body.action==='urgent'?'Urgent':'New Order';
      message='Grid Status changed to '+next.stage;break;
    case 'setup':
      requireValue(!next.meterApplied,'Meter requirements are locked after submission.');
      requireValue(['yes','no'].includes(body.existingPV),'Confirm whether the client has existing PV.');
      requireValue(Array.isArray(body.reasons)&&body.reasons.every(r=>meterReasons.includes(r)),'Choose a listed meter exception.');
      requireValue(['','Standard','Complex'].includes(body.approvalType),'Choose a valid work type.');
      next.existingPV=body.existingPV;
      next.reasons=body.existingPV==='yes'?[...new Set(body.reasons)]:[];
      next.approvalType=body.approvalType;
      if(!next.gridApplied)next.stage=body.urgent?'Urgent':'New Order';
      message='Application requirements saved';break;
    case 'gridApplied':
      requireValue(!next.gridApplied&&has(gridDocumentLabels[3]),'Attach the submitted grid application screenshot first.');
      next.gridApplied=at;next.stage='Grid Applied';message='Grid application submitted';break;
    case 'gridApproved':
      requireValue(next.gridApplied&&!next.gridApproved,'Record the grid application before confirming approval.');
      requireValue(has(gridDocumentLabels[0]),'Attach the Grid Approval Letter before confirming grid approval.');
      next.gridApproved=at;message='Grid approval confirmed';break;
    case 'install':
      requireValue(!next.installConfirmed,'Installation already confirmed.');
      requireValue(date(next.sourceDates.installDate)&&next.sourceDates.installDate<=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date(at)),'Enter the completed installation date, today or earlier.');
      next.installDate=next.sourceDates.installDate;next.installConfirmed=at;
      next.stage=next.paymentConfirmed?'Payment Approved':'Install Approved';message='Installation confirmed complete';break;
    case 'payment':
      requireValue(!next.paymentConfirmed,'Payment already confirmed.');
      requireValue(date(next.sourceDates.paymentDate)&&next.sourceDates.paymentDate<=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date(at)),'Enter the date payment was received, today or earlier.');
      next.paymentDate=next.sourceDates.paymentDate;
      next.paymentConfirmed=at;
      if(next.installConfirmed)next.stage='Payment Approved';
      message='Client payment confirmed received';break;
    case 'acknowledgeMeter':
      requireValue(stageTwoConfirmed(next)&&meterRequired(next)===true,'Confirm installation, payment and meter requirements first.');
      requireValue(!next.meterApplied&&!next.meterAcknowledgement&&body.acknowledged==='yes','Tick the acknowledgement before continuing.');
      next.meterAcknowledgement={actor,at,text:meterAcknowledgement};
      message=meterAcknowledgement;break;
    case 'meterApplied':
      requireValue(next.gridApproved,'Confirm grid approval before recording a meter application.');
      requireValue(next.meterAcknowledgement,'Save the Admin acknowledgement before submitting the net meter application.');
      requireValue(stageTwoConfirmed(next),'Admin must confirm both completed installation and received payment.');
      requireValue(meterRequired(next)===true,'Confirm that a net meter application is required.');
      requireValue(!next.meterApplied&&has(gridDocumentLabels[4]),'Attach Meter Work Proof before recording the net meter application.');
      requireValue(date(body.appliedDate)&&body.appliedDate<=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney'}).format(new Date(at)),'Enter the meter application date, today or earlier.');
      requireValue(meterApplicationSources.includes(body.applicationSource),'Choose the application source.');
      requireValue(meterRequestTypes.includes(body.requestType),'Choose the type of request.');
      next.meterApplication={appliedDate:body.appliedDate,source:body.applicationSource,requestType:body.requestType};
      if(body.meterInstallDate){
        requireValue(date(body.meterInstallDate),'Enter a valid meter install date.');
        next.meterApplication.installDate=body.meterInstallDate;
      }
      next.meterApplied=at;next.stage='Meter Applied';message='Net meter application submitted';break;
    case 'closeExempt':
      requireValue(stageTwoConfirmed(next)&&meterRequired(next)===false&&!next.meterApplied,'Confirm installation, payment and the existing-PV exemption first.');
      requireValue(confirmationSources.includes(body.source)&&note,'Record retailer or platform confirmation that meter work is unnecessary.');
      next.confirmationSource=body.source;next.closed=at;next.stage='Completed';message='Existing-PV exemption confirmed · Grid job completed';break;
    case 'close':
      requireValue(stageTwoConfirmed(next)&&next.meterApplied,'Record both confirmations and the net meter application first.');
      requireValue(confirmationSources.includes(body.source)&&date(body.meterDate)&&note,'Enter the retailer or platform, confirmed meter installation date and confirmation details.');
      next.confirmationSource=body.source;next.meterDate=body.meterDate;next.closed=at;next.stage='Meter Approved';message='Meter installation date confirmed · Grid job completed';break;
    default:throw Error('Choose a Grid workflow action.');
  }
  const section=body.action==='note'?sectionName(body.section??'Activity'):null;
  if(section)requireValue(gridSections.includes(section),'Choose a Grid section for this note.');
  next.history=[...(current.history??[]),{at,actor,message,note,...(section?{section}:{})}];
  return next;
}
