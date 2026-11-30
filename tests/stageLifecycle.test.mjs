import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from './backendLoader.mjs';
import {effectiveOpen} from '../src/lib/stageAccess.js';
import {createStageInscription} from '../base44/shared/stageRegistration.js';
const roles=['super_administrateur','administrateur_membre','administrateur_bureau'];
const clone=v=>JSON.parse(JSON.stringify(v));
function match(row,q){return Object.entries(q).every(([k,v])=>{
 if(k==='$and')return v.every(x=>match(row,x));if(k==='$or')return v.some(x=>match(row,x));
 if(v&&typeof v==='object'){if('$exists'in v)return(row[k]!==undefined)===v.$exists;if('$lt'in v)return row[k]!=null&&row[k]<v.$lt;}
 return row[k]===v;
});}
function fixture(role='administrateur_bureau'){
 const actor={id:'actor',role:role==='technical_admin'?'admin':'user',...(roles.includes(role)?{access_role:role}:{})};
 const stage={id:'s',code:'STAGE-TEST',is_open:true,manual_reopen:true,start_date:'2099-01-01',end_date:'2099-01-08'};
 const calls=[],linked={inscriptions:[{id:'i',stage_id:'s'}],team:[{id:'t',stage_id:'s'}],frais:[{id:'f',stage_id:'s',amount:12}]};
 const entities={Profile:{filter:async()=>[{id:'p',owner_user_id:'actor',status:'active'}]},Stage:{
  get:async()=>clone(stage),
  updateMany:async(q,op)=>{if(!match(stage,q))return {success:true,updated:0};Object.assign(stage,clone(op.$set));calls.push(['update',clone(op.$set)]);return {success:true,updated:1};},
 },AuditLog:{create:async data=>calls.push(['audit',data])}};
 const f={stage,calls,linked,client:{auth:{me:async()=>actor},asServiceRole:{entities}}};
 f.invoke=async(body={})=>{const {default:handler}=await load('base44/functions/stageLifecycle/entry.ts',f);const r=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify({action:'delete',stage_id:'s',confirmed:true,...body})}));return {status:r.status,data:await r.json()};};
 return f;
}
for(const role of roles)test(role+': delete closes stage and retains all linked data',async()=>{
 const f=fixture(role),before=clone(f.linked);assert.equal((await f.invoke()).status,200);assert.ok(Date.parse(f.stage.deleted_at));assert.equal(f.stage.is_open,false);assert.equal(f.stage.manual_reopen,false);assert.deepEqual(f.linked,before);assert.equal(f.calls[1][1].actor_id,'actor');
});
for(const role of ['formateur','directeur','permanent','technical_admin','unknown'])test(role+': direct stage deletion forbidden',async()=>{
 const f=fixture(role);assert.equal((await f.invoke()).status,403);assert.equal(f.calls.length,0);assert.equal(f.stage.deleted_at,undefined);
});
test('anonymous deletion and missing confirmation denied',async()=>{
 const f=fixture();assert.equal((await f.invoke({confirmed:false})).status,400);f.client.auth.me=async()=>null;assert.equal((await f.invoke()).status,401);assert.equal(f.calls.length,0);
});
test('duplicate delete preserves original deletion date; restore keeps stage closed',async()=>{
 const f=fixture();await f.invoke();const at=f.stage.deleted_at;assert.equal((await f.invoke()).data.unchanged,true);assert.equal(f.stage.deleted_at,at);assert.equal(f.calls.length,2);
 assert.equal((await f.invoke({action:'restore'})).status,200);assert.equal(f.stage.deleted_at,null);assert.equal(f.stage.is_open,false);assert.equal(f.stage.manual_reopen,false);
});
test('active registration and convocation locks reject deletion without partial change',async()=>{
 for(const data of [{registration_lock:'in-progress'},{convocation_lock:'running',convocation_lock_until:'2099-01-01T00:00:00Z'}]){
  const f=fixture();Object.assign(f.stage,data);assert.equal((await f.invoke()).status,409);assert.equal(f.stage.deleted_at,undefined);assert.equal(f.stage.is_open,true);assert.equal(f.calls.length,0);
 }
});
test('expired convocation lock does not prevent soft deletion',async()=>{
 const f=fixture();Object.assign(f.stage,{convocation_lock:'expired',convocation_lock_until:'2000-01-01T00:00:00Z'});assert.equal((await f.invoke()).status,200);
});
test('deleted stage cannot be reopened for signup through a stale UI flag',async()=>{
 const stage={id:'s',is_open:true,deleted_at:'2026-01-01T00:00:00Z',start_date:'2099-01-01'};
 assert.equal(effectiveOpen(stage),false);let created=false;
 const svc={entities:{Stage:{updateMany:async()=>({success:true,updated:1}),get:async()=>stage}}};
 await assert.rejects(createStageInscription(svc,'s',async()=>{created=true;}),/fermée/);assert.equal(created,false);
});
