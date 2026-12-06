// Run against a disposable preview-admin instance with Chrome remote debugging.
import assert from 'node:assert/strict';
const port=Number(process.env.ADMIN_BROWSER_DEBUG_PORT||9316);
const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
const tab=tabs.find(t=>t.type==='page'&&t.url.startsWith('http://127.0.0.1:3160/'));
assert(tab,'Open the disposable Admin preview first.');
const ws=new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
let seq=0;const pending=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}};
async function evaluate(expression){
 const id=++seq;const result=new Promise(resolve=>pending.set(id,resolve));
 ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
 const response=await result;if(response.result?.exceptionDetails)throw Error(response.result.exceptionDetails.exception?.description||'Page evaluation failed');
 return response.result?.result?.value;
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(expression){for(let i=0;i<80;i++){if(await evaluate(expression))return;await delay(80);}throw Error('Timed out: '+expression);}
try{
 for(const board of ['order','grid','stc','meter']){
   await evaluate("location.hash='"+board+"-management'");
   await wait("document.querySelector('.adm-scroll tbody tr a') && document.title.startsWith('"+(board==='stc'?'STC':board[0].toUpperCase()+board.slice(1))+"')");
   const count=await evaluate("document.querySelectorAll('.adm-scroll tbody tr').length");assert(count>0);
   await evaluate("document.querySelector('.adm-scroll tbody tr a').click()");
   await wait("document.querySelector('.adm-detail article form[data-op=note]')");
   await evaluate("Array.from(document.querySelectorAll('[data-section]')).find(b=>b.textContent.endsWith('Activity')).click()");
   const token='Preview check '+Date.now();
   await evaluate("document.querySelector('[name=note]').value="+JSON.stringify(token)+";document.querySelector('[data-op=note]').requestSubmit()");
   await wait("document.querySelector('article').textContent.includes("+JSON.stringify(token)+") && document.querySelector('[role=status]').textContent==='Saved.'");
   await evaluate("location.reload()");await delay(220);
   await wait("document.querySelector('.adm-detail [data-section]')");
   await evaluate("Array.from(document.querySelectorAll('[data-section]')).find(b=>b.textContent.endsWith('Activity')).click()");
   await wait("document.querySelector('article').textContent.includes("+JSON.stringify(token)+")");
   console.log(board+': '+count+' rows, opened record, saved and reloaded section note');
 }
 await evaluate("location.hash='grid-management/completed-orders'");
 await wait("document.querySelector('.adm-register-tabs a[aria-current=page]')?.hash==='#grid-management/completed-orders' && document.querySelector('.adm-scroll tbody tr a')");
 assert.equal(await evaluate("Boolean(document.querySelector('.adm-kpis'))"),false);
 await evaluate("document.querySelector('.adm-scroll tbody tr a').click()");
 await wait("document.querySelector('.adm-statusbar')?.textContent.includes('Client notified')");
 assert.equal(await evaluate("document.querySelector('.adm>a').hash"),'#grid-management/completed-orders');
 await evaluate("location.hash='grid-management'");
 await wait("Array.from(document.querySelectorAll('.adm tbody tr')).some(r=>r.cells[1].textContent==='New Order')");
 await evaluate("Array.from(document.querySelectorAll('.adm tbody tr')).find(r=>r.cells[1].textContent==='New Order').querySelector('a').click()");
 await wait("document.querySelector('form[data-op=gridApplied]')");
 await evaluate(`(()=>{
   const form=document.querySelector('form[data-op=gridApplied]'),files=new DataTransfer();
   files.items.add(new File(['Sample only'],'sample.png',{type:'image/png'}));form.elements.proof.files=files.files;
   form.requestSubmit();
 })()`);
 await wait("document.querySelector('dialog[open]')");
 await evaluate("document.querySelector('dialog button[value=cancel]').click()");
 await wait("!document.querySelector('dialog')");
 assert(await evaluate("document.querySelector('.adm-statusbar').textContent.includes('New Order')"));
 assert(await evaluate("document.querySelector('[name=proof]').files.length===1"));
 console.log('Completed Grid return route and cancelled status change verified.');
}finally{ws.close();}
