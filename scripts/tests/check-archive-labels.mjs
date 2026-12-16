// Offline DOM check for the archive-only renderers. No startup or network.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {archiveRoutes,archiveHash,archiveItemId,parseHash,recordApiPath} from '../../public/db-routes.js';
import {formatCrmDate,crmYear} from '../../public/crm-standards.js';

class Element {
  children=[];
  constructor(tag){this.tag=tag;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  addEventListener(type,fn){this[type]=fn;}
  setAttribute(key,value){this[key]=value;}
  click(){if(this.tag==='a'&&this.download)downloaded=this.download;}
  add(tag){const child=new Element(tag);this.append(child);return child;}
  createTHead(){return this.add('thead');}
  createTBody(){return this.add('tbody');}
  insertRow(){return this.add('tr');}
  insertCell(){return this.add('td');}
  find(tag){return [this,...this.children.flatMap(child=>child.find(tag))].filter(el=>el.tag===tag);}
  querySelector(tag){return this.find(tag)[0];}
  get text(){return [this.textContent,...this.children.map(child=>child.text)].join(' ');}
}
const source=await readFile(new URL('../../public/db-app.js',import.meta.url),'utf8');
function section(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a);
  return source.slice(a,b);
}
let payload,path,downloaded;
const render=runInNewContext([
  section('const node=','const money='),section('const show=','function clear('),
  section('function table(','function select('),section('function pager(','function register('),
  'archivedRecords'
].join('\n'),{
  Node:Element,document:{createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})},
  FormData:class {constructor(form){return new URLSearchParams({client:
    form.find('input').find(el=>el.type==='search').value});}},
  archiveRoutes,archiveHash,archiveItemId,recordApiPath,crmYear,formatCrmDate,
  valid:()=>true,request:async(_,url)=>{path=url;return payload;},
  URL,Blob,atob,setTimeout:fn=>fn()
});
const parse=hash=>parseHash(hash,'management',false,{completedSales:true,gridHistory:true});
for(const [archive,{boardId,endpoint}] of Object.entries(archiveRoutes)){
  const sale=archive==='completedSales',home=archiveHash(archive);
  const first={boardId,itemId:'90000000000000000001',...(sale?{year:2025,saleDate:'2024-03-01'}:{approvalNumber:'00072'})};
  const second={boardId,itemId:'90000000000000000002',clientName:'  '};
  const items=[first,second],labels=['Item '+first.itemId+' · '+(sale?'1 March 2024':'Approval 00072'),'Item '+second.itemId];
  payload={records:[],count:0};
  assert.match((await render(parse(home))).text,/No archive records available/);
  payload={records:items,count:2};
  const list=await render(parse(home));
  assert.equal(path,endpoint);
  assert.match(list.text,/Client names are unavailable/);
  if(sale)assert.equal(list.find('summary')[0]['aria-label'],'Archive year');
  assert.doesNotMatch(list.text,/NMI|Client name not recorded|undefined/);
  const links=list.find('a');
  assert.deepEqual(links.map(link=>link.textContent),labels);
  for(const [index,link] of links.entries()){
    const record=items[index],route=parse(link.href);
    assert.equal(route.archive,archive);assert.equal(route.id,record.itemId);
    payload={record};
    const detail=await render(route);
    assert.equal(path,endpoint+'/'+record.itemId);
    assert.equal(detail.querySelector('h2').textContent,labels[index]);
    assert.equal(detail.querySelector('a').href,home);
    assert.match(detail.text,/Client name unavailable/);
    assert.doesNotMatch(detail.text,/Historical attachments/);
    payload={record,attachments:{total:4,sampled:2}};
    const partial=await render(route);
    assert.match(partial.text,/2 of 4 files imported/);
    assert.deepEqual(partial.find('button').map(b=>b.textContent),['View file 1','View file 2']);
    payload={slot:2,page:1,pages:2,image:'/9j/2Q=='};
    const press=label=>partial.find('button').find(b=>b.textContent===label).onclick();
    await press('View file 2');
    assert.equal(path,'/api/archive-page/'+archive+'/'+record.itemId+'/2/1');
    assert.equal(partial.querySelector('img').alt,'File 2, page 1');
    payload.page=2;
    await press('Next page');
    assert.equal(partial.querySelector('img').alt,'File 2, page 2');
    downloaded=null;
    await press('Download page (JPEG)');
    assert.equal(downloaded,'archive-file-2-page-2.jpg');
    payload={error:'expired'};
    await press('Previous page');
    assert.equal(partial.find('img').length,0);
    assert.match(partial.text,/Page unavailable/);
    press('Close');
    assert.doesNotMatch(partial.text,/Page unavailable/);
    payload={record,attachments:{total:4,sampled:0}};
    assert.equal((await render(route)).find('button').length,0);
    payload={record,attachments:{total:0,sampled:0}};
    assert.match((await render(route)).text,/No file references recorded/);
    payload={record:items[1-index]};
    assert.equal((await render(route)).find('h2').length,0);
  }
  const input=list.find('input').find(el=>el.type==='search');
  assert.equal(input['aria-label'],'Item ID or label');
  input.value=second.itemId;list.querySelector('form').submit({preventDefault(){}});
  assert.deepEqual(list.find('a').map(a=>a.href),[home+'/'+second.itemId]);
  payload={records:[{...first,clientName:'Example Client'}],count:1};
  assert.equal((await render(parse(home))).querySelector('a').textContent,'Example Client');
}
console.log('Both archive views passed empty, missing-name, search and exact list/detail navigation checks.');
