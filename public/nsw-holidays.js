// Statewide dates and additional days: https://www.nsw.gov.au/about-nsw/public-holidays
// Local holidays and the August bank closure are excluded.
const calendars=new Map();
function buildCalendar(year){
  const days=new Map();
  const date=(month,day)=>new Date(Date.UTC(year,month-1,day));
  const add=(d,name)=>days.set(d.toISOString().slice(0,10),name);
  const shift=(d,n)=>new Date(d.getTime()+86400000*n);
  const weekend=d=>[0,6].includes(d.getUTCDay());
  const nextMonday=d=>shift(d,(8-d.getUTCDay())%7);
  const jan=date(1,1),australia=date(1,26);
  add(jan,"New Year's Day");
  if(weekend(jan))add(nextMonday(jan),"New Year's Day (additional)");
  add(weekend(australia)?nextMonday(australia):australia,'Australia Day');
  // Gregorian Easter Sunday (Meeus/Jones/Butcher).
  const floor=Math.floor,a=year%19,b=floor(year/100),c=year%100;
  const f=floor((b+8)/25),g=floor((b-f+1)/3);
  const h=(19*a+b-floor(b/4)-g+15)%30;
  const l=(32+2*(b%4)+2*floor(c/4)-h-c%4)%7;
  const m=floor((a+11*h+22*l)/451),n=h+l-7*m+114;
  const easter=date(floor(n/31),n%31+1);
  ['Good Friday','Easter Saturday','Easter Sunday','Easter Monday'].forEach((name,i)=>add(shift(easter,i-2),name));
  add(date(4,25),'ANZAC Day');
  if(year===2026||year===2027)add(nextMonday(date(4,25)),'ANZAC Day (additional)');
  add(nextMonday(date(6,8)),"King's Birthday");
  add(nextMonday(date(10,1)),'Labour Day');
  for(const [day,name] of [[25,'Christmas Day'],[26,'Boxing Day']]){
    const d=date(12,day);
    add(d,name);
    if(weekend(d))add(shift(d,2),name+' (additional)');
  }
  return days;
}
export function nswHoliday(iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return;
  const year=Number(iso.slice(0,4));
  if(!calendars.has(year))calendars.set(year,buildCalendar(year));
  return calendars.get(year).get(iso);
}
