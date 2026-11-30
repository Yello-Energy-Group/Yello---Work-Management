import {mountJobWorkspace} from './job-workspace.js';

function render(){
  const parts=location.hash.split('/').slice(1);
  mountJobWorkspace(document.querySelector('#rep-jobs'),parts);
}
window.addEventListener('hashchange',render);
render();
