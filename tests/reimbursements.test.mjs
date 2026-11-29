import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {load} from './backendLoader.mjs';
import {paidExpense} from '../base44/shared/reimbursements.js';
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
const providerModule=fileURLToPath(new URL('../base44/shared/gmailSend.js',import.meta.url));
const roles=['super_administrateur','administrateur_membre','administrateur_bureau'];
function match(row,q){return Object.entries(q).every(([k,v])=>{
 if(k==='$or')return v.some(x=>match(row,x));
 if(v&&typeof v==='object'){if('$exists'in v)return(row[k]!==undefined)===v.$exists;if('$lt'in v)return row[k]!=null&&row[k]<v.$lt;if('$in'in v)return v.$in.includes(row[k]);throw Error('Uncovered '+JSON.stringify(v));}
 return row[k]===v;
});}
function fixture({role='administrateur_bureau',paid=true}={}){
 const actor={id:'admin',role:role==='super_administrateur'?'admin':'user',...(roles.includes(role)?{access_role:role}:{})};
 const frais={id:'frais-test',stage_id:'stage',profile_id:'owner',owner_user_id:'owner-user',status:'valide',reviewed_at:'2026-01-01T00:00:00Z',amount:234.56,designation:'PRIVATE-BANK-SECRET',review_comment:'PRIVATE-COMMENT'};
 if(paid)Object.assign(frais,{reimbursement_status:'effectue',reimbursed_amount:123.45,reimbursement_paid_on:'2026-01-01',reimbursed_at:'2026-01-02T00:00:00Z',reimbursement_confirmed_by:'admin',reimbursement_version:'v1'});
 const db={StageFrais:[frais],Profile:[
  {id:'admin-profile',owner_user_id:'admin',business_role:'permanent',status:'active'},
  {id:'owner',owner_user_id:'owner-user',first_name:'Alice',last_name:'F',business_role:'formateur',status:'active',email:'alice@example.test'},
  {id:'other',first_name:'Bob',last_name:'D',business_role:'directeur',status:'active',email:'bob@example.test'},
  {id:'third',business_role:'formateur',status:'active',email:'third@example.test'},
 ],Stage:[{id:'stage',code:'BAFA-TEST'}],StageTeam:[
  {id:'t1',stage_id:'stage',profile_id:'owner',role:'formateur'},
  {id:'t2',stage_id:'stage',profile_id:'other',role:'directeur'},
  {id:'t3',stage_id:'stage',profile_id:'third',role:'formateur'},
 ],ReimbursementDispatch:[]};
 let serial=0;const writes=[],sends=[],reject=new Map(),failDb={},readCalls=[];
 const table=name=>({
  get:async id=>{readCalls.push([name,'get']);const row=(db[name]||[]).find(r=>r.id===id);if(!row)throw {status:404};return clone(row);},
  filter:async(q={},sort,limit=200,skip=0)=>{readCalls.push([name,'filter']);return clone((db[name]||[]).filter(r=>match(r,q)).slice(skip,skip+limit));},
  create:async data=>{if(failDb[name])throw Error('DB write failure');const row={id:'dispatch-'+(++serial),...clone(data)};(db[name]||=[]).push(row);writes.push([name,'create',clone(row)]);return clone(row);},
  update:async(id,data)=>{if(failDb[name])throw Error('DB write failure');const row=db[name].find(r=>r.id===id);Object.assign(row,clone(data));writes.push([name,'update',id,clone(data)]);return clone(row);},
  updateMany:async(q,op)=>{if(failDb[name])throw Error('DB write failure');const found=(db[name]||[]).filter(r=>match(r,q));for(const row of found)Object.assign(row,clone(op.$set));writes.push([name,'updateMany',clone(q),clone(op)]);return {success:true,updated:found.length};},
 });
 const entities=new Proxy({}, {get:(_,n)=>table(n)});
 const f={db,frais,actor,writes,sends,reject,failDb,readCalls,client:{auth:{me:async()=>actor},asServiceRole:{entities},entities},fetch:async()=>{throw Error('No actual network allowed');}};
 f.modules={[providerModule]:{sendGmail:async(_,message)=>{
  sends.push(clone(message));
  if(f.block)await f.block;
  const error=reject.get(message.to);if(error)throw error;
  if(f.providerMissingId)return {};
  if(f.failAfterAcceptance)failDb.ReimbursementDispatch=true;
  return {id:'gmail-'+sends.length};
 }}};
 f.invoke=async body=>{const {default:handler}=await load('base44/functions/reimbursementEmails/entry.ts',f);const r=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify({frais_id:frais.id,...body})}));return {status:r.status,data:await r.json()};};
 return f;
}
async function preview(f,scope='owner',operation='send'){const r=await f.invoke({action:'preview',scope,operation});assert.equal(r.status,200);return r.data;}
async function send(f,p,extra={}){return f.invoke({action:'send',scope:p.scope,operation:p.operation,version:p.version,approval_token:p.approval_token,confirmed:true,...extra});}
test('individual message uses canonical beneficiary address, own amount and provider confirmation',async()=>{
 const f=fixture(),p=await preview(f);assert.equal(p.recipients.length,1);assert.equal(p.recipients[0].recipient,'alice@example.test');
 const r=await send(f,p,{to:'attacker@example.test',recipients:['attacker@example.test']});assert.equal(r.status,200);assert.equal(r.data.ok,true);assert.equal(f.sends.length,1);assert.equal(f.sends[0].to,'alice@example.test');assert.ok(f.sends[0].html.includes('123,45 €'));assert.ok(!f.sends[0].html.includes('PRIVATE-'));
 const row=f.db.ReimbursementDispatch[0];assert.equal(row.status,'sent');assert.equal(row.provider_id,'gmail-1');assert.equal(row.requested_by,'admin');assert.ok(Date.parse(row.sent_at));assert.equal(row.history.at(-1).status,'sent');
});
test('stage sends individual messages without revealing other addresses or finances',async()=>{
 const f=fixture(),p=await preview(f,'stage');assert.equal(p.recipients.length,3);assert.equal(f.sends.length,0);
 const r=await send(f,p);assert.equal(r.status,200);assert.equal(f.sends.length,3);
 for(const m of f.sends){assert.equal(m.cc,undefined);assert.equal(m.bcc,undefined);assert.equal(m.to.includes(','),false);assert.equal(m.html.includes('PRIVATE-'),false);assert.ok(m.html.includes('FRAIS-frais-test'));assert.ok(m.html.includes('effectué'));
  for(const address of ['alice@example.test','bob@example.test','third@example.test'])if(address!==m.to)assert.equal(m.html.includes(address),false);
  if(m.to!=='alice@example.test')assert.equal(m.html.includes('123,45'),false);
 }
});
test('stage audience contains only active approved trainers/directors, not trainees or bureau',async()=>{
 const f=fixture();
 for(const [id,role,status,email] of [['bureau','permanent','active','bureau@example.test'],['student','stagiaire','active','student@example.test'],['suspended','formateur','suspended','suspended@example.test'],['bad','directeur','active','not-email']]){
  f.db.Profile.push({id,business_role:role,status,email});f.db.StageTeam.push({id:'t-'+id,stage_id:'stage',profile_id:id,role});
 }
 f.db.Profile.push({id:'invalidated',business_role:'formateur',status:'active',validation_status:'invalidated',email:'invalidated@example.test'});f.db.StageTeam.push({stage_id:'stage',profile_id:'invalidated',role:'formateur'});
 const p=await preview(f,'stage');assert.deepEqual(p.recipients.map(r=>r.recipient),['alice@example.test','bob@example.test','third@example.test']);assert.equal(p.warnings.length,1);
});
test('duplicate stage assignments and case variants of email never duplicate recipients',async()=>{
 const f=fixture();f.db.StageTeam.push({...f.db.StageTeam[0],id:'duplicate'});f.db.Profile[3].email='BOB@example.test';
 const p=await preview(f,'stage');assert.equal(p.recipients.length,2);await send(f,p);assert.equal(f.sends.length,2);
});
for(const role of roles)test(role+': authorized administrative action retained',async()=>{
 const f=fixture({role});assert.equal((await send(f,await preview(f))).status,200);
});
for(const role of ['formateur','directeur','permanent','unknown','technical_admin'])for(const action of ['preview','mark_paid','send'])test(role+': direct '+action+' forbidden',async()=>{
 const f=fixture({role});if(role==='technical_admin')f.actor.role='admin';
 const r=await f.invoke({action,confirmed:true,amount:123,payment_date:'2026-01-01'});assert.equal(r.status,403);assert.equal(f.sends.length,0);assert.equal(f.readCalls.length,0);
});
test('anonymous and suspended administrators cannot send',async()=>{
 const f=fixture();f.client.auth.me=async()=>null;assert.equal((await f.invoke({action:'preview'})).status,401);
 f.client.auth.me=async()=>f.actor;f.db.Profile[0].status='suspended';assert.equal((await f.invoke({action:'send'})).status,403);
});
for(const state of ['a_verifier','refuse','valide'])test('expense status '+state+' never implies reimbursement completed',async()=>{
 const f=fixture({paid:false});f.frais.status=state;const p=await preview(f);assert.equal(p.eligible,false);assert.match(p.reason,/remboursement/);
 assert.equal((await f.invoke({action:'send',confirmed:true})).status,409);assert.equal(f.sends.length,0);
});
test('incomplete or forged paid marker is not enough',async()=>{
 const f=fixture({paid:false});f.frais.reimbursement_status='effectue';assert.equal(paidExpense(f.frais),false);assert.equal((await preview(f)).eligible,false);
});
test('explicit completed payment confirmation is separate, precise and idempotent',async()=>{
 const f=fixture({paid:false});const before=clone(f.frais);
 const body={action:'mark_paid',confirmed:true,amount:78.9,payment_date:'2026-01-01'};
 assert.equal((await f.invoke({...body,confirmed:false})).status,400);assert.equal((await f.invoke(body)).status,200);
 assert.equal(f.frais.status,before.status);assert.equal(f.frais.reimbursed_amount,78.9);assert.equal(f.frais.reimbursement_paid_on,'2026-01-01');assert.equal(f.frais.reimbursement_confirmed_by,'admin');assert.ok(Date.parse(f.frais.reimbursed_at));assert.equal(f.sends.length,0);
 const version=f.frais.reimbursement_version;await f.invoke({...body,amount:999});assert.equal(f.frais.reimbursement_version,version);assert.equal(f.frais.reimbursed_amount,78.9);
});
for(const fields of [{amount:-1},{amount:1.234},{payment_date:'2099-01-01'},{payment_date:'2026-02-30'}])test('invalid payment confirmation '+JSON.stringify(fields)+' refused',async()=>{
 const f=fixture({paid:false});assert.equal((await f.invoke({action:'mark_paid',confirmed:true,amount:10,payment_date:'2026-01-01',...fields})).status,400);assert.equal(f.frais.reimbursement_status,undefined);
});
test('unreviewed expense cannot be marked paid',async()=>{
 const f=fixture({paid:false});delete f.frais.reviewed_at;assert.equal((await f.invoke({action:'mark_paid',confirmed:true,amount:10,payment_date:'2026-01-01'})).status,409);
});
test('confirmation, unchanged preview and canonical target selection are required',async()=>{
 const f=fixture(),p=await preview(f,'stage');
 assert.equal((await send(f,p,{confirmed:false})).status,400);
 assert.equal((await send(f,p,{approval_token:'forged'})).status,409);
 assert.equal((await send(f,p,{target_ids:['not-stage-member']})).status,400);
 f.db.Profile[1].email='changed@example.test';assert.equal((await send(f,p)).status,409);assert.equal(f.sends.length,0);
});
test('completed recipient is skipped across owner and stage sends, replay cannot resend',async()=>{
 const f=fixture(),first=await preview(f);await send(f,first);
 assert.equal((await send(f,first)).status,409);assert.equal(f.sends.length,1);
 const stage=await preview(f,'stage');assert.equal(stage.recipients.filter(r=>r.selected).length,2);await send(f,stage);assert.equal(f.sends.length,3);
 const owner=await preview(f);assert.equal(owner.recipients[0].selected,false);await send(f,owner);assert.equal(f.sends.length,3);
});
test('partial failures retry only confirmed failed recipients, without resending successes',async()=>{
 const f=fixture();f.reject.set('bob@example.test',Object.assign(Error('Gmail rejected'),{safeToRetry:true}));
 const r=await send(f,await preview(f,'stage'));assert.equal(r.data.ok,false);assert.equal(r.data.results.filter(r=>r.status==='failed').length,1);assert.equal(f.sends.length,3);
 f.reject.clear();const retry=await preview(f,'stage','retry_failed');assert.deepEqual(retry.recipients.filter(r=>r.selected).map(r=>r.recipient),['bob@example.test']);
 await send(f,retry);assert.equal(f.sends.length,4);assert.equal(f.sends[3].to,'bob@example.test');assert.equal(f.db.ReimbursementDispatch.find(r=>r.recipient==='bob@example.test').attempts,2);
});
test('uncertain provider response and missing provider ID never claim success or auto-retry',async()=>{
 for(const missing of [false,true]){
  const f=fixture();if(missing)f.providerMissingId=true;else f.reject.set('alice@example.test',Object.assign(Error('timeout'),{safeToRetry:false}));
  const r=await send(f,await preview(f));assert.equal(r.data.ok,false);assert.equal(r.data.results[0].status,'uncertain');assert.equal(f.db.ReimbursementDispatch[0].sent_at,null);
  const p=await preview(f,'owner','retry_failed');assert.equal(p.recipients[0].selected,false);await send(f,p);assert.equal(f.sends.length,1);
 }
});
test('intentional resend requires separate confirmation and reason, and preserves previous sends',async()=>{
 const f=fixture();await send(f,await preview(f));const p=await preview(f,'owner','resend');
 assert.equal((await send(f,p)).status,400);assert.equal((await send(f,p,{confirm_resend:true,resend_reason:'x'})).status,400);
 assert.equal((await send(f,p,{confirm_resend:true,resend_reason:'Nouvelle copie demandée'})).status,200);
 assert.equal(f.sends.length,2);assert.equal(f.db.ReimbursementDispatch.length,2);const row=f.db.ReimbursementDispatch[1];assert.equal(row.resend_of,f.db.ReimbursementDispatch[0].id);assert.equal(row.resend_reason,'Nouvelle copie demandée');assert.equal(row.generation,2);assert.notEqual(f.sends[0].messageId,f.sends[1].messageId);
});
test('a new stage member is included on next send without resending previous recipients',async()=>{
 const f=fixture();await send(f,await preview(f,'stage'));f.db.Profile.push({id:'new',business_role:'formateur',status:'active',email:'new@example.test'});f.db.StageTeam.push({stage_id:'stage',profile_id:'new',role:'formateur'});
 const p=await preview(f,'stage');assert.deepEqual(p.recipients.filter(r=>r.selected).map(r=>r.recipient),['new@example.test']);await send(f,p);assert.equal(f.sends.length,4);
});
test('large stage audience progresses in bounded batches without duplicate sends',async()=>{
 const f=fixture();for(let i=0;i<15;i++){f.db.Profile.push({id:'extra'+i,business_role:'formateur',status:'active',email:'extra'+i+'@example.test'});f.db.StageTeam.push({stage_id:'stage',profile_id:'extra'+i,role:'formateur'});}
 for(let i=0;i<3;i++){const p=await preview(f,'stage');await send(f,p);}
 assert.equal(f.sends.length,18);assert.equal(new Set(f.sends.map(m=>m.to)).size,18);assert.equal((await preview(f,'stage')).summary.pending,0);
});
test('concurrent click is locked before provider request, then stale token prevents replay',async()=>{
 const f=fixture(),p=await preview(f);let unblock;f.block=new Promise(r=>{unblock=r;});
 const first=send(f,p);for(let n=0;n<100&&f.sends.length===0;n++)await new Promise(r=>setTimeout(r,2));
 assert.equal(f.sends.length,1);assert.equal((await send(f,p)).status,409);unblock();assert.equal((await first).status,200);assert.equal(f.sends.length,1);assert.equal((await send(f,p)).status,409);
});
test('unknown database result after provider acceptance cannot cause automatic duplicate',async()=>{
 const f=fixture();f.failAfterAcceptance=true;assert.equal((await send(f,await preview(f))).status,500);assert.equal(f.sends.length,1);assert.equal(f.db.ReimbursementDispatch[0].status,'sending');
 f.failDb.ReimbursementDispatch=false;f.frais.reimbursement_lock_until='2000-01-01T00:00:00Z';f.failAfterAcceptance=false;
 const p=await preview(f);assert.equal(p.recipients[0].status,'uncertain');assert.equal(p.recipients[0].selected,false);await send(f,p);assert.equal(f.sends.length,1);
});
test('failed recipient reaches retry limit; no technical infinite resend',async()=>{
 const f=fixture();f.reject.set('alice@example.test',Object.assign(Error('reject'),{safeToRetry:true}));
 await send(f,await preview(f));await send(f,await preview(f,'owner','retry_failed'));await send(f,await preview(f,'owner','retry_failed'));
 const p=await preview(f,'owner','retry_failed');assert.equal(p.recipients[0].attempts,3);assert.equal(p.recipients[0].selected,false);await send(f,p);assert.equal(f.sends.length,3);
});
test('message escapes stage text and excludes review notes/bank/designation',async()=>{
 const f=fixture();f.db.Stage[0].code='<script>SECRET</script>';const p=await preview(f,'stage');for(const r of p.recipients){assert.ok(!r.message.html.includes('<script>'));assert.ok(!r.message.html.includes('PRIVATE-'));}
});
test('dispatch journal and reimbursement markers cannot be forged by members or bureau direct data writes',async()=>{
 const d=JSON.parse(await readFile(new URL('../base44/entities/ReimbursementDispatch.jsonc',import.meta.url),'utf8'));assert.equal(JSON.stringify(d.rls.read).includes('owner_user_id'),false);
 for(const op of ['create','update','delete'])assert.deepEqual(d.rls[op],{user_condition:{'data.access_role':'super_administrateur'}});
 const e=JSON.parse(await readFile(new URL('../base44/entities/StageFrais.jsonc',import.meta.url),'utf8'));for(const name of ['reimbursement_status','reimbursed_amount','reimbursed_at','reimbursement_paid_on','reimbursement_confirmed_by','reimbursement_version'])assert.deepEqual(e.properties[name].rls.update,{user_condition:{'data.access_role':'super_administrateur'}});
});
