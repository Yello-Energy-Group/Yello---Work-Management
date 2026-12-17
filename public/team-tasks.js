import {personalWorkspace} from './personal-workspace.js';

const root=document.querySelector('.team-inbox');
function selectPane(pane){
  root.dataset.pane=pane;
  for(const button of root.querySelectorAll('[data-inbox]'))button.setAttribute('aria-pressed',button.dataset.inbox===pane);
}
for(const button of root.querySelectorAll('[data-inbox]'))button.onclick=()=>selectPane(button.dataset.inbox);
const desk=personalWorkspace(root,selectPane);
async function refresh(){
  await desk.refresh({scope:'tasks'},{key:'tasks',rows:[]});
  root.querySelector('header [role=status]').textContent=root.querySelector('.personal').hidden?'Sign in to access your tasks.':'';
}
root.querySelector('[data-back]').onclick=()=>document.referrer.startsWith(location.origin+'/')?history.back():location.assign('/');
root.querySelector('[data-refresh]').onclick=refresh;
await refresh();
desk.mine();
setInterval(()=>{if(!document.hidden)refresh();},20000);
