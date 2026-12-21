// Generate an inert test-only binding for one approved, original signed event.
// No password, login activation, web privilege or designation is included.
import assert from 'node:assert/strict';
export function evidenceScope(key,until){
 const end=Date.parse(until);
 assert.ok(end>Date.now()&&end<=Date.now()+86400000&&new Date(end).toISOString()===until);
 assert.equal(key.orderVersion,1);
 const {root,eventId,sourceId,sourceVersion}=key;
 const q=v=>{assert.match(v,/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);return "'"+v+"'::uuid"};
 const R=q(root),E=q(eventId),S=q(sourceId);
 assert.ok(Number.isInteger(sourceVersion)&&sourceVersion>0);
 const access="session_user='wm_evidence_runner' and clock_timestamp()<'"+until+"'::timestamptz";
 let sql=`set local search_path=pg_catalog,pg_temp;
 set local lock_timeout='2s';
 do $pin$begin
 if current_user<>'postgres' or (select system_identifier::text from pg_control_system()) is distinct from '7707768362984748398'
  or clock_timestamp()>='${until}'::timestamptz or '${until}'::timestamptz>clock_timestamp()+interval '24 hours'
  or not exists(select from wm_endpoint.first_direct_intake i join wm_endpoint.root r on r.id=i.root_id
    where i.root_id=${R} and i.event_id=${E} and i.source_id=${S} and i.source_version=${sourceVersion}
      and i.order_version=1 and i.approval_path='direct' and not exists(
       select from unnest(array[r.sale_id::text,r.client_id::text]) as ids(ident)
       where btrim(ident) ~* '^(QA-|HIST-TEST-|(YEG-|CID-)?0*900(0[0-9]{3}|100[0-9])$)'))
 then raise exception 'Review test job binding';end if;
 perform wm_endpoint.require_non_qa_order(${R});
 end$pin$;
 create role wm_evidence_runner nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls connection limit 1 valid until '${until}';
 create schema wm_evidence;
 revoke all on schema wm_evidence from public;
 grant usage on schema wm_evidence to wm_evidence_runner;

 `;
 function view(name,filter,cols='t.*',schema='wm_endpoint',lock=false,insert=false){
   sql+=`create view wm_evidence.${name} with(security_barrier=true) as
    select ${cols}${lock?',null::int as lock_only':''} from ${schema}.${name} t
    where ${access} and (${filter}) ${insert?'with local check option':''};
    grant select${lock?',update(lock_only)':''}${insert?',insert':''} on wm_evidence.${name} to wm_evidence_runner;\n`;
 }
 function helper(name,params,returns,select){
  sql+=`create function wm_evidence.${name}(${params}) returns ${returns} language sql security definer set search_path=pg_catalog,pg_temp as $body$${select}$body$;
   revoke all on function wm_evidence.${name} from public;
   grant execute on function wm_evidence.${name} to wm_evidence_runner;\n`;
 }
 for(const n of ['first_direct_intake','approved_intake','bridge_sales_documents']){
  helper('read_'+n,'','setof wm_endpoint.'+n,`select * from wm_endpoint.${n} where event_id=${E} and ${access}`);
  sql+=`create view wm_evidence.${n} with(security_barrier=true) as select * from wm_evidence.read_${n}();
    grant select on wm_evidence.${n} to wm_evidence_runner;\n`;
 }
 helper('require_non_qa_order','uuid','void',`select wm_endpoint.require_non_qa_order($1) where $1=${R} and ${access}`);
 helper('evidence_task','uuid,uuid','text',`select wm_endpoint.evidence_task($1,$2) where $1=${R} and $2=${E} and ${access}`);
 helper('systems_guard','uuid','text',`select wm_endpoint.systems_guard($1) where $1=${E} and ${access}`);
 helper('locked_instruction','uuid,uuid','jsonb',`select wm_endpoint.locked_instruction($1,$2) where $1=${E} and ${access}`);
 helper('amendment_blocked','uuid,uuid','boolean',`select wm_endpoint.amendment_blocked($1,null) where $1=${R} and $2 is null and ${access}`);
 view('root','t.id='+R,'id,sale_id,client_id','wm_endpoint',true);
 view('readiness','t.root_id='+R,'root_id,ready');
 view('job_fact','t.root_id='+R,'root_id,kind,verified');
 view('signed_order','t.root_id='+R);
 for(const n of ['accounts_event','admin_correction_event','admin_correction_origin','admin_order_event','admin_final_scope','staff_grid_event','staff_stc_event','staff_systems_event','sales_exception_event'])view(n,'t.event_id='+E);
 for(const n of ['admin_order','staff_stc','staff_grid','staff_final','staff_accounts']){
  const id=n==='staff_final'?'scope_id':'id';
  view(n+'_scope','t.event_id='+E,'t.*','wm_endpoint',['staff_stc','staff_final','staff_accounts'].includes(n));
  view(n+'_revocation',`t.scope_id in (select ${id} from wm_endpoint.${n}_scope where event_id=${E})`);
 }
 view('staff_grid_file','t.event_id='+E,'event_id,kind,request_id,filename,digest');
 view('staff_stc_file','t.event_id='+E,"event_id,id,filename,digest,encode(sha256(body),'hex') as calculated_digest");
 view('rep_verification','t.submission='+S,'t.*','sales_intake');
 view('rep_contract','t.id='+S,'id,actor,session_id','sales_intake');
 view('support_review','t.submission='+S,'submission,label,filename,digest','sales_intake');
 const holds='select id from wm_endpoint.stock_reservation where event_id='+E;
 const products='select product_id from wm_endpoint.stock_line where hold_id in ('+holds+')';
 view('stock_reservation','t.event_id='+E,'t.*','wm_endpoint',true);
 view('stock_product','t.id in ('+products+')','t.*','wm_endpoint',true);
 view('stock_result','t.hold_id in ('+holds+')');
 // Other jobs affect the balance but their IDs and lines must stay private.
 sql+=`create view wm_evidence.stock_line with(security_barrier=true) as
   select id,hold_id,position,product_id,units from wm_endpoint.stock_line
    where ${access} and hold_id in (${holds})
   union all select null::uuid,null::uuid,null::integer,l.product_id,sum(l.units)::integer
    from wm_endpoint.stock_line l where ${access} and l.product_id in (${products})
      and l.hold_id not in (${holds}) and not exists(select from wm_endpoint.stock_result z
        where z.hold_id=l.hold_id and z.operation='withdraw') group by l.product_id;
   grant select on wm_evidence.stock_line to wm_evidence_runner;\n`;
 view('stock_action','t.id in ('+holds+') or t.id in ('+products+')');
 for(const n of ['systems_packet','staff_bridge_input','bridge_revision','bridge_source'])view(n,'t.event_id='+E,'t.*','wm_endpoint',false,true);
 view('bridge_evidence','t.root_id='+R+' and t.order_version=1 and t.source_version='+sourceVersion,'t.*','wm_endpoint',true);
 sql+=`create function wm_evidence.save_stamp() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $b$
 begin
 if not (${access}) or new.root_id is distinct from ${R} or new.source_version is distinct from ${sourceVersion} or new.order_version is distinct from 1 then raise insufficient_privilege;end if;
 if tg_op='UPDATE' then
   update wm_endpoint.bridge_evidence set withdrawn_at=clock_timestamp() where stamp=old.stamp and root_id=${R} and withdrawn_at is null;
 else
   if wm_endpoint.evidence_task(${R},${E}) is distinct from 'sync' then raise insufficient_privilege;end if;
   insert into wm_endpoint.bridge_evidence(root_id,source_version,order_version,admin_approval,stc_lock,accounts_confirmation,verification_ids,open_findings,final_call,call_outcome)
   values(new.root_id,new.source_version,1,new.admin_approval,new.stc_lock,new.accounts_confirmation,new.verification_ids,0,new.final_call,new.call_outcome)
   returning stamp into new.stamp;
 end if;
 return new;
 end$b$;
 revoke all on function wm_evidence.save_stamp() from public;
 create trigger save_stamp instead of insert or update on wm_evidence.bridge_evidence for each row execute function wm_evidence.save_stamp();
 grant insert,update(withdrawn_at) on wm_evidence.bridge_evidence to wm_evidence_runner;
 do $check$begin
 if exists(select from pg_roles a where a.rolname in ('anon','authenticated','wm_preview_app','wm_preview_worker','service_role')
   and has_schema_privilege(a.oid,'wm_evidence','usage'))
 or exists(select from pg_namespace n where n.nspname in ('wm_endpoint','sales_intake','wm_access')
   and has_schema_privilege('wm_evidence_runner',n.oid,'usage'))
 then raise exception 'Unexpected evidence role access';end if;
 end$check$;`;
 return sql;
}
