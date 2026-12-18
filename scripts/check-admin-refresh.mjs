import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/db-app.js',import.meta.url),'utf8');
class Element {
  children=[];
  constructor(tag,text){this.tag=tag;this.text=text;}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(key,value){this[key]=value;}
  async decode(){assert(this.src.startsWith('data:image/jpeg;base64,'));}
}
const node=(tag,text)=>new Element(tag,text);
const button=(label,click)=>Object.assign(node('button',label),{click});
const route={section:'job-crossover-check',area:'admin',id:'test',version:'?sourceVersion=1&orderVersion=1'};
const record={id:route.id,sourceVersion:1,orderVersion:1};
const checks=['contract','client','grid','equipment','price','instructions'].map(id=>({id,label:id,values:[],sections:[]}));
const state={revision:2,checks,startedAt:1,approved:false,canApprove:false,exceptions:[],
  files:[{index:0,label:'Signed Contract'},{index:1,label:'Meter Pic'}]};
let reads=0,deny=false,failFile=false;
async function request(view,path,opts){
  assert.equal(opts.method,undefined);
  if(deny)throw Error('Access ended');
  if(!path.includes('/file/'))return structuredClone(state);
  assert(path.endsWith('/file/1/1'));
  if(failFile)throw Error('File unavailable');
  reads++;
  return {page:1,pages:1,image:'/9j/'+reads,proof:'proof-'+reads};
}
const run=vm.runInNewContext(source.slice(source.indexOf('async function assignedProjectReview'),source.indexOf('function order(route,r,'))+
  '\nassignedProjectReview',{node,button,request,valid:()=>true,details:()=>node('dl')});
const render=async current=>{
  const host=node('section'),reviewPosition={current};
  await run(host,{...route,reviewPosition},record,1);
  return {reviewPosition,items:host.children[0]?.children??[]};
};
const first=await render();
await first.items.find(el=>el.text==='instructions · To check').click();
// Each redraw replaces the group's children.
const host=node('section'),reviewPosition=first.reviewPosition;
await run(host,{...route,reviewPosition},record,1);
assert(host.children[0].children.some(el=>el.text?.includes('No instructions were saved')));
await host.children[0].children.find(el=>el.text==='Meter Pic').click();
const prior=reviewPosition.current;
assert.deepEqual(Object.keys(prior).sort(),['check','file','label','page','revision']);
const reopened=await render(prior);
assert.equal(reads,2);
assert.equal(reopened.items.find(el=>el.tag==='img').src,'data:image/jpeg;base64,/9j/2');
assert(reopened.items.some(el=>el.text==='instructions · To check'&&el['aria-pressed']==='true'));
assert(!(await render({...prior,revision:1})).items.some(el=>el.tag==='img'));
assert(!(await render({...prior,label:'Other'})).items.some(el=>el.tag==='img'));
failFile=true;
assert(!(await render(prior)).items.some(el=>el.tag==='img'));
deny=true;
assert.equal((await render(prior)).items.length,0);
assert.equal(reads,2);
console.log('PASS fresh evidence, missing instructions, changed revision, changed file and revocation');
