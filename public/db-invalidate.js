(() => {
  const protectedNative=Boolean(document.querySelector('meta[name="wm-protected-native"]'));
  const waitMs=15_000;
  const prefix='wm-auth-transition-'+location.port+'-';
  const donePrefix='wm_done_'+location.port+'_';
  const confirmationPrefix='wm_signed_out_'+location.port+'_';
  const recoveryKey='wm-native-recovery-'+location.port;
  const generationCookie='wm_generation_'+location.port;
  const operationId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const channel=new BroadcastChannel('wm-session');
  const cookie=name=>document.cookie.split(/;\s*/).find(part=>part.startsWith(name+'='))?.slice(name.length+1);
  const expireCookie=name=>{document.cookie=name+'=; Max-Age=0; SameSite=Strict; Path=/';};
  window.wmGeneration=()=>cookie(generationCookie)||'';
  let observed=window.wmGeneration();
  let previousState='idle';

  function announce(kind) {
    window.dispatchEvent(new Event(kind==='start'?'wm-session-change':'wm-session-complete'));
    channel.postMessage(kind);
  }
  function operations() {
    return Object.keys(localStorage).filter(key=>key.startsWith(prefix)&&(!protectedNative||operationId.test(key.slice(prefix.length))));
  }
  function arrived(key) {
    return document.cookie.split(/;\s*/).includes(donePrefix+key.slice(prefix.length)+'=1');
  }
  function expired(value) {
    if(value.startsWith('expired:'))return true;
    const time=Number(value.replace(/^(?:login|logout|retry):/,''));
    return !Number.isSafeInteger(time)||time<=0||Date.now()-time>=waitMs;
  }
  function transitionState() {
    let pending=false;
    for(const key of operations()){
      const value=localStorage.getItem(key);
      if(value===null)continue;
      if(value.startsWith('guard:')){
        if(arrived(key))return 'expired';
      }else{
        if(expired(value))return 'expired';
        pending=true;
      }
    }
    return pending?'pending':'idle';
  }
  function forget(key) {
    localStorage.removeItem(key);
    expireCookie(donePrefix+key.slice(prefix.length));
  }
  function expirePending() {
    for(const key of operations()){
      const value=localStorage.getItem(key);
      if(value===null)continue;
      if(value.startsWith('guard:')){
        if(arrived(key))localStorage.setItem(key,value.slice('guard:'.length));
      }else if(!value.startsWith('expired:')&&expired(value)){
        localStorage.setItem(key,'expired:'+value);
      }
    }
  }
  function completeRecovery() {
    let recovery;
    try{recovery=JSON.parse(sessionStorage.getItem(recoveryKey));}
    catch{return false;}
    if(!recovery||!operationId.test(recovery.id)||!/^retry:\d+$/.test(recovery.value)||!Array.isArray(recovery.expired))return false;
    const key=prefix+recovery.id;
    const stored=localStorage.getItem(key);
    const delayed=stored==='expired:'+recovery.value;
    if((stored!==recovery.value&&!delayed)||!arrived(key))return false;
    const proof=cookie(confirmationPrefix+recovery.id);
    const confirmed=proof&&operationId.test(proof)&&proof===window.wmGeneration();
    if(delayed&&!confirmed)return false;
    if(confirmed){
      for(const entry of recovery.expired){
        if(!Array.isArray(entry)||entry.length!==3)continue;
        const [prior,value,observedDone]=entry;
        if(typeof prior!=='string'||typeof value!=='string'||typeof observedDone!=='boolean'||
          !prior.startsWith(prefix)||!operationId.test(prior.slice(prefix.length))||!value.startsWith('expired:')||
          localStorage.getItem(prior)!==value)continue;
        const couldBeSignIn=!/^expired:(?:logout|retry):/.test(value);
        if(couldBeSignIn&&!observedDone)localStorage.setItem(prior,'guard:'+value);
        else forget(prior);
      }
    }
    sessionStorage.removeItem(recoveryKey);
    expireCookie(confirmationPrefix+recovery.id);
    forget(key);
    return true;
  }

  if(protectedNative)window.wmAuthTransition=transitionState;
  window.wmChanging=()=>protectedNative?transitionState()!=='idle':operations().some(key=>!arrived(key));
  function completed() {
    let changed=false;
    if(protectedNative){
      expirePending();
      changed=completeRecovery();
    }
    for(const key of operations()){
      const value=localStorage.getItem(key);
      if(arrived(key)&&(!protectedNative||(value!==null&&!expired(value)&&!value.startsWith('retry:')))){
        forget(key);
        changed=true;
      }
    }
    const next=window.wmGeneration();
    const state=protectedNative?transitionState():'idle';
    const notice=document.querySelector('[data-wm-auth-recovery]');
    if(notice)notice.hidden=state!=='expired';
    const stateChanged=state!==previousState;
    const generationChanged=next!==observed;
    previousState=state;
    observed=next;
    if(stateChanged&&state!=='idle')announce('start');
    else if(changed||generationChanged||stateChanged)announce('complete');
  }
  channel.onmessage=e=>window.dispatchEvent(new Event(e.data==='start'?'wm-session-change':'wm-session-complete'));
  window.addEventListener('storage',e=>{
    if(e.key?.startsWith(prefix))window.dispatchEvent(new Event(e.newValue===null?'wm-session-complete':'wm-session-change'));
  });
  document.addEventListener('submit',event=>{
    const action=new URL(event.target.action,location.href);
    if((protectedNative&&action.origin!==location.origin)||!['/auth/login','/auth/logout'].includes(action.pathname))return;
    if(protectedNative&&action.pathname==='/auth/login'&&window.wmChanging()){
      event.preventDefault();
      completed();
      return;
    }
    const operation=crypto.randomUUID();
    const started=String(Date.now());
    let value=protectedNative?(action.pathname==='/auth/login'?'login:':'logout:')+started:started;
    if(protectedNative&&location.pathname==='/auth/logout/retry'&&action.pathname==='/auth/logout'){
      expirePending();
      const snapshot=operations().map(key=>[key,localStorage.getItem(key),arrived(key)])
        .filter(([,value])=>value?.startsWith('expired:'));
      if(snapshot.length){
        value='retry:'+started;
        sessionStorage.setItem(recoveryKey,JSON.stringify({id:operation,value,expired:snapshot}));
      }
    }
    action.searchParams.set('wm_transition',operation);
    event.target.action=action.href;
    localStorage.setItem(prefix+operation,value);
    announce('start');
  });
  if(protectedNative){
    const retry=document.querySelector('[data-wm-reload]');
    if(retry){
      retry.href=location.href;
      retry.addEventListener('click',event=>{
        if(event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
        event.preventDefault();
        location.reload();
      });
    }
  }
  // Also observe a completed response if its submitting tab was closed before its next page loaded.
  setInterval(completed,500);
  completed();
})();
