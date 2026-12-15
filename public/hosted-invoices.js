const panel=document.querySelector('#module-panel');
const route='#payment-management/assigned-invoices';
const unavailable=['#project-management','#install-management','#job-management','#grid-management','#completed-sales'];
let leaving=false;

function render(){
  if(leaving)return;
  const path=location.hash||route;
  if(path===route||path.startsWith(route+'/')){
    mountAssignedInvoices(panel,true,path===route?[]:path.slice(route.length+1).split('/'));
    return;
  }
  const missingReader=unavailable.some(base=>path===base||path.startsWith(base+'/'));
  const notice=document.createElement('p');
  notice.setAttribute('role','alert');
  notice.className='mg-error';
  notice.textContent=missingReader?'This Work Management reader is unavailable.':'Page not found.';
  panel.replaceChildren(notice);
}

let mountAssignedInvoices;
window.addEventListener('pagehide',()=>{
  leaving=true;
  panel.replaceChildren();
});
window.addEventListener('pageshow',event=>{
  if(event.persisted)location.reload();
});
try{
  ({mountAssignedInvoices}=await import('./assigned-invoices.js'));
  window.addEventListener('hashchange',render);
  render();
}catch{
  if(!leaving){
    const notice=panel.querySelector('[role="status"]');
    if(notice)notice.textContent='Assigned invoices could not load. Please reload.';
  }
}
