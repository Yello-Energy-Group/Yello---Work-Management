// Server only. Returned record contains private signed fields and evidence stamps.
// Bound sessions, corrections, and the Admin model are private service dependencies.
import {isDeepStrictEqual as same} from 'node:util';
import {projectSignedRow} from './bridge-intake.mjs';
import {command,fingerprint} from './admin-order-store.mjs';

const ensure=ok=>{if(!ok)throw Error('Admin action unavailable or stale');};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function privateAdminStore({db,verifySession,verifyCorrections,admin,updateAdmin}){
  return async function run(session,{root,eventId},body=null){
    ensure(sha(session)&&uuid(root)&&uuid(eventId));
    const action=structuredClone(body);
    return db.transaction(async tx=>{
      const identity=async()=>{
        const s=await verifySession(tx,session,{root,eventId});
        ensure(s?.nativeSessionId===session&&uuid(s.actor)&&uuid(s.providerSessionId)&&
          s.role==='management'&&Number.isSafeInteger(s.until)&&s.until>Date.now());
        return {actor:s.actor,provider:s.providerSessionId,role:s.role};
      };
      const who=await identity();
      async function rpc(op,prior,item=null,doc=null,page=null){
        const {rows}=await tx.query('select wm_access.wm_admin_order($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as result',
          [session,who.actor,who.provider,root,eventId,op,prior?.revision??null,prior?.scopeId??null,
           prior?.sourceKey??null,prior?.digest??null,item,doc,page,op==='check'||op==='approve']);
        ensure(rows.length===1);
        const x=rows[0].result,o=x?.order;
        ensure(o?.root_id===root&&o.event_id===eventId&&o.order_version===1&&uuid(o.source_id)&&
          uuid(x.scopeId)&&sha(x.sourceKey)&&Array.isArray(x.history)&&x.history.length===x.revision);
        const input=projectSignedRow(o);
        const digest=fingerprint(input,o,admin);
        if(prior){
          const e=x.history.at(-1);
          ensure(x.scopeId===prior.scopeId&&x.sourceKey===prior.sourceKey&&digest===prior.digest&&
            x.revision===prior.revision+1&&same(x.history.slice(0,-1),prior.history)&&e.actor===who.actor&&
            e.operation===op&&e.item===item&&e.document_id===doc&&e.page===page);
        }
        let r=input.record;
        for(const e of x.history){
          ensure(e.evidence_digest===digest&&e.revision===r.revision+1&&uuid(e.action_id)&&uuid(e.actor)&&
            ['review','approve','check','remove'].includes(e.operation));
          r=updateAdmin(r,command(e.operation,r.revision,e.item,e.document_id,e.page),
            {actor:e.actor,role:'management'},new Date(e.happened_at).toISOString());
          r.events.at(-1).id=e.action_id;
          ensure(r.revision===e.revision);
        }
        return {...x,digest,input:{...input,revision:r.revision,record:r}};
      }
      // The corrections owner must lock this exact event in the same transaction
      // and explicitly corroborate that no open corrections block this approval.
      async function cleared(x){
        const o=x.order;
        const verdict=await verifyCorrections(tx,{root,eventId,sourceId:o.source_id,sourceVersion:o.source_version,
          orderVersion:o.order_version,revision:x.revision});
        ensure(verdict?.root===root&&verdict.eventId===eventId&&verdict.sourceId===o.source_id&&
          verdict.sourceVersion===o.source_version&&verdict.orderVersion===o.order_version&&
          verdict.revision===x.revision&&verdict.openCount===0&&verdict.verified===true);
      }
      let x=await rpc('open');
      if(action!==null){
        ensure(action.board==='order'&&action.section==='Order review'&&action.revision===x.revision&&
          ['review','approve','confirmOrderCheck'].includes(action.operation)&&
          Object.keys(action).every(k=>['board','section','revision','operation','item','confirmed','page','documentId'].includes(k)));
        const op=action.operation==='confirmOrderCheck'?(action.confirmed?'check':'remove'):action.operation;
        const next=updateAdmin(x.input.record,action,{actor:who.actor,role:who.role});
        if(op==='approve')await cleared(x);
        const item=['check','remove'].includes(op)?action.item:null;
        const proof=op==='check'?next.adminWork.orderChecks[item]:null;
        if(action.page!=null)ensure(proof&&proof.page===action.page);
        x=await rpc(op,x,item,proof?.documentId??null,proof?.page??null);
      }
      if(x.input.record.adminWork?.approval)await cleared(x);
      ensure(same(who,await identity()));
      return x.input;
    });
  };
}
