import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { load } from './backendLoader.mjs';
import { daysUntilStage, eligibleInscription, convocationVersion, validRecipient } from '../base44/shared/convocationPolicy.js';
import { notificationQuery, notificationIsRead } from '../src/lib/notificationAccess.js';

const root=resolve(import.meta.dirname,'..');
const clone=x=>JSON.parse(JSON.stringify(x));
function matchValue(actual,expected) {
  if(expected&&typeof expected==='object'&&!Array.isArray(expected)){
    return Object.entries(expected).every(([op,v])=>{
      if(op==='$exists')return (actual!==undefined)===v;
      if(op==='$lt')return actual!=null&&actual<v;
      if(op==='$in')return Array.isArray(actual)?actual.some(x=>v.includes(x)):v.includes(actual);
      if(op==='$nin')return Array.isArray(actual)?actual.every(x=>!v.includes(x)):!v.includes(actual);
      if(op==='$ne')return actual!==v;
      throw Error('Unhandled query '+op);
    });
  }
  if(expected===null)return actual==null;
  return Array.isArray(actual)?actual.includes(expected):actual===expected;
}
function matches(row,q) {
  return Object.entries(q).every(([k,v])=>{
    if(k==='$or')return v.some(x=>matches(row,x));
    if(k==='$and')return v.every(x=>matches(row,x));
    return matchValue(row[k],v);
  });
}
function fixture({count=2,status='pending',paid=100,stageExtra={},role='super_administrateur'}={}) {
  const stage={id:'s1',code:'BAFA-TEST',start_date:'2026-12-09',end_date:'2026-12-19',subtype:'BAFA Formation Générale',...stageExtra};
  const levels=['super_administrateur','administrateur_membre','administrateur_bureau'];
  const users=levels.map((r,n)=>({id:'u'+n,email:'admin'+n+'@example.test',role:n===0?'admin':'user',access_role:r}));
  const actor=users.find(u=>u.access_role===role)||{id:'member',email:'member@example.test',role:'user'};
  const tables={Stage:[stage],User:users,Profile:users.map(u=>({id:'p'+u.id,owner_user_id:u.id,status:'active'})),
    Inscription:Array.from({length:count},(_,n)=>({id:'i'+n,stage_id:'s1',first_name:'Person'+n,last_name:'Test',email:'person'+n+'@example.test',status,contract_amount:100,amount_paid:paid})),
    ConvocationDispatch:[],Notification:[],Relance:[],EmailTemplate:[]};
  const db={tables,providerCalls:[],writes:[],failures:new Map(),next:1,gate:null,afterProvider:null,failSentBefore:false,failSentAfter:false,createUnknown:null};
  const entities=new Proxy({}, {get:(_,entity)=>({
    get:async id=>{const found=(tables[entity]||[]).find(r=>r.id===id);if(!found)throw {status:404};return clone(found);},
    filter:async(q={},sort,limit=200,skip=0)=>clone((tables[entity]||[]).filter(r=>matches(r,q)).slice(skip,skip+limit)),
    list:async(sort,limit=200)=>clone((tables[entity]||[]).slice(0,limit)),
    create:async data=>{
      const row={id:'new'+db.next++,...clone(data)};(tables[entity]||= []).push(row);db.writes.push({entity,method:'create',data:clone(data)});
      if(db.createUnknown===entity){db.createUnknown=null;throw Error('response lost after commit');}
      return clone(row);
    },
    update:async(id,data)=>{
      const row=tables[entity].find(r=>r.id===id);if(!row)throw {status:404};
      if(entity==='ConvocationDispatch'&&data.status==='sent'&&db.failSentBefore){db.failSentBefore=false;throw Error('lost before commit');}
      Object.assign(row,clone(data));db.writes.push({entity,method:'update',data:clone(data)});
      if(entity==='ConvocationDispatch'&&data.status==='sent'&&db.failSentAfter){db.failSentAfter=false;throw Error('lost after commit');}
      return clone(row);
    },
    updateMany:async(q,change)=>{
      const rows=(tables[entity]||[]).filter(r=>matches(r,q));
      for(const row of rows){if(change.$set)Object.assign(row,clone(change.$set));for(const [k,v]of Object.entries(change.$addToSet||{})){row[k]||=[];if(!row[k].includes(v))row[k].push(v);}}
      db.writes.push({entity,method:'updateMany',query:clone(q),change:clone(change),count:rows.length});
      return {success:true,updated:rows.length};
    },
  })});
  const svc={entities,connectors:{getConnection:async()=>({accessToken:'fake-test-token'})}};
  const client={entities,asServiceRole:svc,auth:{me:async()=>actor}};
  const modules={};
  modules[resolve(root,'base44/shared/gmailSend.js')]={sendGmail:async(b,payload)=>{
    db.providerCalls.push(clone(payload));
    if(db.gate)await db.gate;
    const failure=db.failures.get(payload.to);
    if(failure){const e=new Error(failure.message||'provider error');e.safeToRetry=failure.safe;throw e;}
    if(db.afterProvider)db.afterProvider();
    return {id:'gmail-'+db.providerCalls.length};
  }};
  modules[resolve(root,'base44/shared/emailAttachments.js')]={templateAttachments:async()=>[]};
  const fetch=async()=>Response.json({messages:[]});
  return {db,client,modules,fetch,actor,stage,svc,expire:()=>{stage.convocation_lock_until='2000-01-01T00:00:00Z';}};
}
const api=async f=>load('base44/shared/convocations.js',f);
async function invoke(f,name,body={},method='POST'){
  const {default:handler}=await load('base44/functions/'+name+'/entry.ts',f);
  const r=await handler(new Request('https://example.test',{method,...(method==='POST'?{body:JSON.stringify(body)}:{})}));
  return {status:r.status,data:await r.json()};
}
const sendArgs=(v,items=v.items)=>({stageId:'s1',version:v.version,inscriptionIds:items.filter(i=>i.eligible).map(i=>i.inscription_id)});

test('calendar deadlines use Paris midnight, winter and summer, not 24-hour durations',()=>{
  assert.equal(daysUntilStage('2026-12-09',new Date('2026-11-29T00:00:00Z')),10);
  assert.equal(daysUntilStage('2026-12-09',new Date('2026-12-01T23:30:00Z')),7);
  assert.equal(daysUntilStage('2026-04-05',new Date('2026-03-28T23:30:00Z')),7);
  assert.equal(daysUntilStage('2026-07-11',new Date('2026-06-30T22:30:00Z')),10);
  assert.equal(daysUntilStage('2026-02-30',new Date()),null);
});
test('eligibility follows settled registration and excludes every cancelled/deleted/refused case',()=>{
  const stage={id:'s1'}, row={stage_id:'s1',contract_amount:100,amount_paid:100,status:'pending'};
  assert.equal(eligibleInscription(stage,row),true);
  for(const patch of [{amount_paid:99},{deleted_at:'x'},{status:'rejected'},{status:'cancelled'},{stage_id:'s2'}])assert.equal(eligibleInscription(stage,{...row,...patch}),false);
  for(const patch of [{deleted_at:'x'},{is_cancelled:true},{status:'cancelled'}])assert.equal(eligibleInscription({...stage,...patch},row),false);
});
test('recipient validation rejects lists and header injection',()=>{
  assert.equal(validRecipient('one@example.test'),true);
  for(const value of ['a@example.test,b@example.test','a@example.test\nBcc:other@example.test','bad',''])assert.equal(validRecipient(value),false);
});
test('version is stable for irrelevant edits and changes with content, attachments or stage dates',async()=>{
  const s={id:'s1',start_date:'2026-12-09'},t={subject:'Convocation',html:'Bonjour',attachments:[]};
  const a=await convocationVersion(s,t);
  assert.equal(a,await convocationVersion({...s,internal_notes:'changed'},t));
  assert.notEqual(a,await convocationVersion(s,{...t,html:'new'}));
  assert.notEqual(a,await convocationVersion(s,{...t,attachments:[{file_uri:'private/a'}]}));
  assert.notEqual(a,await convocationVersion({...s,start_date:'2026-12-10'},t));
});
for(const [date,days]of [['2026-11-29T12:00:00Z',10],['2026-12-02T12:00:00Z',7]])test('J-'+days+' reminder is one shared record, even with three admins and replay',async()=>{
  const f=fixture(),m=await api(f);
  await m.runConvocationReminders(f.client,new Date(date));
  await m.runConvocationReminders(f.client,new Date(date));
  const rows=f.db.tables.Notification;assert.equal(rows.length,1);assert.equal(rows[0].due_days,days);
  assert.equal(rows[0].recipient_ids.length,3);assert.match(rows[0].body,/2 stagiaire/);
  assert.equal(f.db.providerCalls.length,0);
});
test('J-10 and J-7 create exactly two distinct reminders',async()=>{
  const f=fixture(),m=await api(f);
  for(const d of ['2026-11-29','2026-12-02','2026-12-02','2026-12-03'])await m.runConvocationReminders(f.client,new Date(d+'T12:00:00Z'));
  assert.equal(f.db.tables.Notification.length,2);
});
test('cancelled stages, no eligible students and fully served stages do not notify',async()=>{
  for(const stageExtra of [{is_cancelled:true},{deleted_at:'x'}]){
    const f=fixture({stageExtra}),m=await api(f);await m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'));assert.equal(f.db.tables.Notification.length,0);
  }
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  await m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'));
  assert.equal(f.db.tables.Notification.length,0);
  const empty=fixture({paid:0}),e=await api(empty);await e.runConvocationReminders(empty.client,new Date('2026-11-29T12:00:00Z'));assert.equal(empty.db.tables.Notification.length,0);
});
test('partially served stages remind only about remaining eligible students',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,sendArgs(v,[v.items[0]]),'https://example.test');
  await m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'));
  assert.match(f.db.tables.Notification[0].body,/1 stagiaire/);
});
test('concurrent reminder jobs and a lost create acknowledgement do not duplicate notifications',async()=>{
  const f=fixture(),m=await api(f);f.db.createUnknown='Notification';
  await Promise.all([m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z')),m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'))]);
  f.expire();await m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'));
  assert.equal(f.db.tables.Notification.length,1);
});
test('shared reminder read state is private to each administrator and preserved on replay',async()=>{
  const f=fixture(),m=await api(f);await m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'));
  const row=f.db.tables.Notification[0];
  await m.markConvocationRemindersRead(f.svc,f.db.tables.User[0],row.id);
  assert.equal(notificationIsRead(row,'u0'),true);assert.equal(notificationIsRead(row,'u1'),false);
  assert.equal(matches(row,notificationQuery('u0',true)),false);assert.equal(matches(row,notificationQuery('u1',true)),true);
  await m.runConvocationReminders(f.client,new Date('2026-11-29T13:00:00Z'));
  assert.equal(f.db.tables.Notification.length,1);assert.equal(notificationIsRead(row,'u0'),true);
});
test('suspended admins are not reminder recipients and user ids are deduplicated',async()=>{
  const f=fixture();f.db.tables.Profile[1].status='suspended';f.db.tables.User.push(clone(f.db.tables.User[0]));
  const m=await api(f);await m.runConvocationReminders(f.client,new Date('2026-11-29T12:00:00Z'));
  assert.deepEqual(f.db.tables.Notification[0].recipient_ids,['u0','u2']);
});
test('bulk sends once per eligible person, stage and content version',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  const again=await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  assert.equal(f.db.providerCalls.length,2);assert.ok(again.results.every(r=>r.status==='skipped'));
  assert.ok(f.db.tables.ConvocationDispatch.every(r=>r.status==='sent'&&r.provider_id&&r.sent_at&&r.recipient&&r.version));
  assert.ok(f.db.providerCalls.every(p=>!p.cc&&!p.bcc&&!p.to.includes(',')));
});
test('new settled registrations after an initial bulk are the only new recipients',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  f.db.tables.Inscription.push({...clone(f.db.tables.Inscription[0]),id:'new-student',email:'new@example.test'});
  const next=await m.previewConvocations(f.client,'s1');await m.sendConvocations(f.client,sendArgs(next),'https://example.test');
  assert.equal(f.db.providerCalls.length,3);assert.equal(f.db.providerCalls[2].to,'new@example.test');
});
test('repeated ids and concurrent requests cannot double-send',async()=>{
  const f=fixture({count:1}),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  let release,started;const began=new Promise(r=>started=r);f.db.gate=new Promise(r=>release=r);
  const original=f.modules[resolve(root,'base44/shared/gmailSend.js')].sendGmail;
  f.modules[resolve(root,'base44/shared/gmailSend.js')].sendGmail=async(...args)=>{started();return original(...args);};
  const concurrentModule=await api(f);
  const first=concurrentModule.sendConvocations(f.client,{...sendArgs(v),inscriptionIds:['i0','i0']},'https://example.test');
  await began;
  await assert.rejects(m.sendConvocations(f.client,sendArgs(v),'https://example.test'),e=>e.status===409);
  release();await first;assert.equal(f.db.providerCalls.length,1);
});
test('known failures can be retried selectively while successes are skipped',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  f.db.failures.set('person1@example.test',{safe:true});
  const result=await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  assert.deepEqual(Array.from(result.results,r=>r.status),['sent','failed']);
  f.db.failures.clear();const next=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,{...sendArgs(next),retryFailed:true},'https://example.test');
  assert.equal(f.db.providerCalls.length,3);assert.equal(f.db.providerCalls.filter(p=>p.to==='person0@example.test').length,1);
});
test('retry count is bounded and uncertain responses are never auto-resent',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  f.db.failures.set('person0@example.test',{safe:true});f.db.failures.set('person1@example.test',{safe:false});
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  for(let n=0;n<4;n++)await m.sendConvocations(f.client,{...sendArgs(v),retryFailed:true},'https://example.test');
  assert.equal(f.db.providerCalls.filter(p=>p.to==='person0@example.test').length,3);
  assert.equal(f.db.providerCalls.filter(p=>p.to==='person1@example.test').length,1);
  assert.equal(f.db.tables.ConvocationDispatch.find(r=>r.inscription_id==='i1').status,'uncertain');
});
test('partial send detects a cancelled stage and returns a durable recap',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  f.db.afterProvider=()=>{f.stage.is_cancelled=true;};
  const result=await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  assert.equal(result.results.length,1);assert.equal(result.results[0].status,'sent');assert.ok(result.halted);assert.equal(f.db.providerCalls.length,1);
});
test('a changed template requires a fresh preview and preserves previous-version history',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  f.db.tables.EmailTemplate.push({id:'tpl',key:'convocation',is_active:true,subject:'New version',html:'New instructions'});
  await assert.rejects(m.sendConvocations(f.client,sendArgs(v),'https://example.test'),e=>e.status===409);
  const next=await m.previewConvocations(f.client,'s1');assert.notEqual(next.version,v.version);
  await m.sendConvocations(f.client,sendArgs(next),'https://example.test');
  assert.equal(f.db.tables.ConvocationDispatch.length,4);
});
test('old unversioned sent or failed logs are protected from a blind mass resend',async()=>{
  const f=fixture(),m=await api(f);
  f.db.tables.Relance.push({id:'old',inscription_id:'i0',kind:'convocation',status:'sent'});
  const v=await m.previewConvocations(f.client,'s1');assert.equal(v.items[0].status,'legacy');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  assert.equal(f.db.providerCalls.length,1);assert.equal(f.db.providerCalls[0].to,'person1@example.test');
});
test('a lost send-state acknowledgement does not cause another provider send',async()=>{
  const f=fixture({count:1}),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  f.db.failSentBefore=true;
  await assert.rejects(m.sendConvocations(f.client,sendArgs(v),'https://example.test'));
  f.expire();const next=await m.previewConvocations(f.client,'s1');assert.equal(next.items[0].status,'uncertain');
  await m.sendConvocations(f.client,sendArgs(next),'https://example.test');assert.equal(f.db.providerCalls.length,1);
});
test('lost outbox creation acknowledgement recovers the prepared row without duplicates',async()=>{
  const f=fixture({count:1}),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  f.db.createUnknown='ConvocationDispatch';
  await assert.rejects(m.sendConvocations(f.client,sendArgs(v),'https://example.test'));
  f.expire();await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  assert.equal(f.db.tables.ConvocationDispatch.length,1);assert.equal(f.db.providerCalls.length,1);
});
test('bulk preview has no recipient addresses; individual preview exposes only the requested dossier',async()=>{
  const f=fixture(),m=await api(f),bulk=await m.previewConvocations(f.client,'s1');
  assert.ok(bulk.items.every(i=>!('recipient'in i)));
  const individual=await m.previewConvocations(f.client,'s1','i0');assert.equal(individual.items.length,1);assert.equal(individual.items[0].recipient,'person0@example.test');
});
for(const role of ['super_administrateur','administrateur_membre','administrateur_bureau'])test(role+' can send through the direct backend and the legacy individual action',async()=>{
  const f=fixture({count:1,role});
  const v=await invoke(f,'stageConvocations',{action:'preview',stage_id:'s1'});assert.equal(v.status,200);
  const r=await invoke(f,'inscriptionActions',{action:'convocation',inscription_id:'i0'});assert.equal(r.status,200);assert.equal(r.data.status,'sent');
  await invoke(f,'inscriptionActions',{action:'convocation',inscription_id:'i0'});assert.equal(f.db.providerCalls.length,1);
});
for(const role of ['formateur','directeur'])for(const name of ['stageConvocations','convocationReminders'])test(role+' cannot invoke '+name,async()=>{
  const f=fixture({role});const r=await invoke(f,name,{action:'send',stage_id:'s1',version:'fake',inscription_ids:['i0']});
  assert.equal(r.status,403);assert.equal(f.db.providerCalls.length,0);assert.equal(f.db.writes.length,0);
});
for(const name of ['stageConvocations','convocationReminders'])test(name+' rejects anonymous users and wrong methods',async()=>{
  const f=fixture();f.client.auth.me=async()=>null;
  assert.equal((await invoke(f,name,{})).status,401);
  assert.equal((await invoke(f,name,{},'GET')).status,405);assert.equal(f.db.writes.length,0);
});
test('strict Gmail path requires a provider id, sends one To and never blindly retries failures',async()=>{
  for(const [status,body,shouldRetry]of [[200,{id:'gmail-ack'},null],[200,{},false],[500,{error:'server'},false],[400,{error:'invalid'},true]]){
    const f=fixture({count:1});delete f.modules[resolve(root,'base44/shared/gmailSend.js')];
    let calls=0,raw='';
    f.fetch=async(url,options)=>{calls++;raw=Buffer.from(JSON.parse(options.body).raw.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8');return Response.json(body,{status});};
    const {sendGmail}=await load('base44/shared/gmailSend.js',f);
    const promise=sendGmail(f.client,{to:'person0@example.test',subject:'Convocation',html:'Test',layout:false,messageId:'<unique@example.test>'});
    if(shouldRetry===null)assert.equal((await promise).id,'gmail-ack');else await assert.rejects(promise,e=>e.safeToRetry===shouldRetry);
    assert.equal(calls,1);assert.match(raw,/To: person0@example.test/);assert.match(raw,/Message-ID: <unique@example.test>/);assert.doesNotMatch(raw,/(^|\r\n)(Cc|Bcc):/i);
  }
});

test('provider reconciliation confirms only a real sent Gmail message and its date',async()=>{
  const f=fixture({count:1}),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  f.db.failures.set('person0@example.test',{safe:false});
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  f.fetch=async url=>String(url).includes('messages?')?Response.json({messages:[{id:'proof1'}]}):Response.json({id:'proof1',internalDate:String(Date.parse('2026-11-29T10:00:00Z')),labelIds:['SENT']});
  const verifier=await api(f),r=await verifier.reconcileConvocations(f.client,'s1',['i0']);
  assert.equal(r.results[0].status,'sent');assert.equal(f.db.tables.ConvocationDispatch[0].sent_at,'2026-11-29T10:00:00.000Z');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');assert.equal(f.db.providerCalls.length,1);
});
test('missing Gmail read permission or no search result never permits an automatic resend',async()=>{
  for(const response of [()=>Response.json({error:'forbidden'},{status:403}),()=>Response.json({messages:[]})]){
    const f=fixture({count:1}),m=await api(f),v=await m.previewConvocations(f.client,'s1');
    f.db.failures.set('person0@example.test',{safe:false});await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
    f.fetch=response;const verifier=await api(f);await verifier.reconcileConvocations(f.client,'s1',['i0']);
    assert.equal(f.db.tables.ConvocationDispatch[0].status,'uncertain');
    await m.sendConvocations(f.client,{...sendArgs(v),retryFailed:true},'https://example.test');assert.equal(f.db.providerCalls.length,1);
  }
});
test('missing required attachment is a retryable failure with no provider attempt',async()=>{
  const f=fixture({count:1});
  f.db.tables.EmailTemplate.push({id:'tpl',key:'convocation',subject:'Test',html:'Test',is_active:true,attachments:[{file_uri:'private/document',name:'convocation.pdf'}]});
  const m=await api(f),v=await m.previewConvocations(f.client,'s1');
  const r=await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  assert.equal(r.results[0].status,'failed');assert.equal(f.db.providerCalls.length,0);
  assert.equal(f.db.tables.ConvocationDispatch[0].safe_retry,true);
});
test('explicit new version is independently tracked and history remains scoped to the requested person',async()=>{
  const f=fixture(),m=await api(f),v=await m.previewConvocations(f.client,'s1');
  await m.sendConvocations(f.client,sendArgs(v),'https://example.test');
  await m.newConvocationVersion(f.client,'s1');
  const newer=await m.previewConvocations(f.client,'s1');assert.notEqual(newer.version,v.version);
  await m.sendConvocations(f.client,sendArgs(newer),'https://example.test');
  const own=await m.previewConvocations(f.client,'s1','i0');
  assert.equal(own.history.length,2);assert.ok(own.history.every(h=>h.inscription_id==='i0'));
  const bulk=await m.previewConvocations(f.client,'s1');assert.ok(bulk.history.every(h=>!('recipient'in h)));
});
test('other stages and unpaid recipients cannot be selected by a forged backend request',async()=>{
  const f=fixture(),m=await api(f);
  f.db.tables.Inscription[0].stage_id='other';f.db.tables.Inscription[1].amount_paid=0;
  const v=await m.previewConvocations(f.client,'s1');
  const result=await m.sendConvocations(f.client,{stageId:'s1',version:v.version,inscriptionIds:['i0','i1']},'https://example.test');
  assert.ok(result.results.every(r=>r.status==='skipped'));assert.equal(f.db.providerCalls.length,0);
});

test('workflow is hourly in the same Paris timezone as the deadline calculation',async()=>{
  const path=new URL('../base44/workflows/Convocation Reminders.jsonc',import.meta.url);
  try{const d=JSON.parse(await readFile(path,'utf8'));assert.equal(d.trigger.config.timezone,'Europe/Paris');assert.equal(d.trigger.config.cron_expression,'0 * * * *');assert.equal(d.definition.do[0].rappeler.with.function_name,'convocationReminders');}
  catch(e){if(e.code!=='ENOENT')throw e;}
});
