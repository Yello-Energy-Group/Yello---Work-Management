export const commercialSubmissionFields=['Company Name','Business Name','Industry','Position','ABN'];
export const submissionFields={
  client:['Site Type','Preferred Name','Legal Name',...commercialSubmissionFields,'Contact 1','Contact 2','Email 1','Email 2','Location','Suburb','Postcode','Bill Amount'],
  project:['System Type','Connection Type','Building Type','Strata Managed','Phase Type','Roof Type','Height','Site Visit','Remote Site Visit','Site Visit Notes','Remote Visit Notes'],
  grid:['NMI','Grid Provider','Retailer Name','Meter Number','Pole Number','Lot/DP Number'],
  outcome:['Rep Name','Outcome','Status','Status Update Date','Signed Contract Status','Sale Submission Path'],
  price:['Total Price','STC Value','Discount Applied','Deposit','OFP Balance','Total Extras','Extras Included / Discount','Extra Balance','Final OFP Balance','OFP Pay Mode','Payment Notes'],
  finance:['Finance Provider','Finance Status','Application No']
};
const missing=new Set(['','not given','not supplied','optional · not supplied','not selected','not used','awaiting','select yes or no','no instructions recorded']);
export function supplied(value){
  if(Array.isArray(value))return value.some(supplied);
  return value!=null&&(typeof value!=='string'||!missing.has(value.trim().toLowerCase()));
}
export const submissionPaths=['Approved Submission','Management Approval Submission'];
