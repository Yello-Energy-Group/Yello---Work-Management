import {attachEvidence} from './admin-grid.js';
export const stcGroups={
  "STC Check": [
    "STC Status",
    "Year",
    "Install Date",
    "STC Sign Date",
    "STC Submission Date",
    "STC Approved Date",
    "STC Points"
  ],
  "Client Details": [
    "Legal Name",
    "ABN",
    "Phone",
    "Email",
    "Installation Address"
  ],
  "Site Details": [
    "NMI",
    "Site Type",
    "Building Type",
    "Height",
    "Phase Type"
  ],
  "Installation Details": [
    "System Type",
    "Installation Type",
    "Grid Connection",
    "Upgrade Details",
    "Additional System Details",
    "Replacement Details",
    "Location of New Panels"
  ],
  "Product Details": [
    "PV Manufacturer",
    "Panel Model",
    "No Of Panels",
    "System Size",
    "Battery Manufacturer",
    "Battery Model",
    "No Of Battery",
    "Battery Size",
    "Inverter Manufacturer",
    "Inverter Model",
    "No Of Inverter",
    "Inverter Size"
  ],
  "Designer & Installer": [
    "Allocated Electrician",
    "Designer",
    "Installer",
    "Accreditation Number",
    "Electrical Licence Number"
  ],
  "STC Progress": [
    "Bridgeselect Application Reference",
    "Supporting Evidence",
    "Follow-up Notes"
  ]
};
export const stcSources={
  "STC Status": "STC Board",
  "Year": "Current Sales Order",
  "Install Date": "Job Managment",
  "STC Sign Date": "STC Board",
  "STC Submission Date": "STC Board",
  "STC Approved Date": "STC Board",
  "STC Points": "STC Board",
  "Legal Name": "Current Sales Order",
  "ABN": "Current Sales Order",
  "Phone": "Current Sales Order",
  "Email": "Current Sales Order",
  "Installation Address": "Current Sales Order",
  "NMI": "Current Sales Order",
  "Site Type": "Current Sales Order",
  "Building Type": "Current Sales Order",
  "Height": "Current Sales Order",
  "Phase Type": "Current Sales Order",
  "System Type": "Current Sales Order",
  "Installation Type": "What is this one?",
  "Grid Connection": "What is this one?",
  "Upgrade Details": "Current Sales Order",
  "Additional System Details": "System Input",
  "Replacement Details": "What is this one?",
  "Location of New Panels": "System Input",
  "PV Manufacturer": "Inventory Board",
  "Panel Model": "Inventory Board",
  "No Of Panels": "Current Sales Order",
  "System Size": "Current Sales Order",
  "Battery Manufacturer": "Inventory Board",
  "Battery Model": "Inventory Board",
  "No Of Battery": "Current Sales Order",
  "Battery Size": "Current Sales Order",
  "Inverter Manufacturer": "Inventory Board",
  "Inverter Model": "Inventory Board",
  "No Of Inverter": "Current Sales Order",
  "Inverter Size": "Current Sales Order",
  "Allocated Electrician": null,
  "Designer": "System Autofill",
  "Installer": "System Autofill",
  "Accreditation Number": "New Board Autofill",
  "Electrical Licence Number": "New Board Autofill",
  "Bridgeselect Application Reference": null,
  "Supporting Evidence": null,
  "Follow-up Notes": null
};
const stages=['New Order','Application Done','STC Signed','STC Applied','STC Approved','STC Traded'];
const electricians=['Matthew','Shane','Scott','Other'];
export const stcReady=w=>Boolean(w.grid?.gridApproved && w.gridNotice);
export const stcBoard={
  title:'STC Management',icon:'document',description:'Prepare BridgeSelect details and follow the STC application.',
  sections:[...Object.keys(stcGroups),'Activity'],statuses:['Waiting for Grid confirmation',...stages],
  columns:['Year','Install Date','STC Sign Date','STC Submission Date','STC Approved Date','STC Points'],
  status(w){return stcReady(w)?w.stc?.status||'New Order':'Waiting for Grid confirmation';},
  value(r,c){
    const w=r.adminWork||{},s=w.stc||{},f=r.fields;
    if(c==='Year')return String(f['Sale Date']||f['Sales Date']||'').slice(0,4);
    if(c==='Install Date')return r.projectCompletion?.installDate;
    if(c==='STC Status')return this.status(w);
    if(c==='Allocated Electrician'||c==='Designer'||c==='Installer')return s.electricianName;
    if(c==='Bridgeselect Application Reference')return s.reference;
    if(c==='Supporting Evidence')return r.documents.find(d=>d.id===s.proof)?.name;
    if(c==='Follow-up Notes')return s.followUp;
    if(c==='STC Points')return s.points;
    if(c.endsWith('Date')&&c.startsWith('STC'))return s[c];
    if(stcSources[c]==='Current Sales Order')return f[({'Phone':'Contact 1','Email':'Email 1','Installation Address':'Location'})[c]||c];
    return undefined;
  },
  update(r,w,b,actor,at){
    if(!stcReady(w))throw Error('Grid approval and its sent client confirmation are required.');
    const s=w.stc??={};
    if(b.operation==='accountsSTC'){
      if(!s.reference)throw Error('Record the application first.');
      let last=stages.indexOf(s.status);
      for(const [index,key] of ['STC Sign Date','STC Submission Date','STC Approved Date'].entries()){
        const date=b[key];
        if(!date)continue;
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Choose a valid date.');
        if(last<index+1)throw Error('Record the preceding STC milestone first.');
        const previous=['','STC Sign Date','STC Submission Date'][index];
        if(previous && date<s[previous])throw Error('STC dates must be in workflow order.');
        s[key]=date;last=Math.max(last,index+2);
      }
      if(b.traded==='yes'){if(last<4)throw Error('Record approval before trading.');last=5;(w.finished??={}).stc=at;}
      s.status=stages[last];s.followUp=String(b.followUp||'').trim().slice(0,3000);return 'Accounts updated STC milestones';
    }
    if(b.operation==='lockElectrician'){
      if(!s.reference||!s.proof||!s.electricianName||b.confirmed!=='yes'||s.lockedElectrician)throw Error('Confirm the recorded electrician, reference and supporting evidence first.');
      s.lockedElectrician=s.electricianName;
      s.lockedBy=actor;s.lockedAt=at;
      return 'Electrician locked for Systems review';
    }
    if(b.operation==='electrician'){
      if(!electricians.includes(b.electrician))throw Error('Choose an allocated electrician.');
      const name=b.electrician==='Other'?String(b.other||'').trim():b.electrician;
      if(!name||name.length>100)throw Error('Enter the allocated electrician’s name.');
      if(s.reference)attachEvidence(r,w,b.proof,'BridgeSelect correction evidence');
      if(name!==s.electricianName){delete s.lockedElectrician;delete s.lockedBy;delete s.lockedAt;}
      s.electrician=b.electrician;s.electricianName=name;return 'Electrician, designer and installer recorded';
    }
    if(b.operation==='createSTC'){
      const ref=String(b.reference||'').trim();
      if(!ref||ref.length>150||!s.electricianName)throw Error('Allocate the electrician and enter the BridgeSelect reference.');
      attachEvidence(r,w,b.proof,'STC supporting evidence');
      if(ref!==s.reference||s.proof!==b.proof){delete s.lockedElectrician;delete s.lockedBy;delete s.lockedAt;}
      s.reference=ref;s.proof=b.proof;s.status??='Application Done';s.createdAt??=at;return 'BridgeSelect reference and evidence saved';
    }
    if(b.operation==='notifySTC'&&s.reference&&!s.notified&&b.confirmed==='yes'){
      s.notified={at,actor};return 'Admin recorded the third client notification and SMS as sent';
    }
    throw Error('Select an available STC action.');
  }
};
