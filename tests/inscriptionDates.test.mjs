import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { load } from './backendLoader.mjs';
import { firstRegistrationPatch, inscriptionDateLabels, formatRegistrationDate } from '../base44/shared/inscriptionDates.js';
import { updatePaymentWithRegistration } from '../base44/shared/inscriptionPaymentDates.js';

const created = '2026-11-01T10:00:00.000Z', confirmed = '2026-11-29T12:00:00.000Z';
const record = extra => ({ id:'d1',reference:'INS-TEST',stage_id:'s1',first_name:'Test',last_name:'Person',email:'test@example.test',status:'pending',contract_amount:100,amount_paid:0,created_date:created,...extra });
function fixture(extra = {}) {
  const row=record(extra), writes=[], attempts=[];
  const matches = (item,query) => Object.entries(query).every(([k,v])=>item[k]===v);
  const ins = {
    get:async()=>({...row}),
    filter:async()=>[],
    create:async data=>{ Object.assign(row,data,{id:'d1',created_date:created});writes.push({method:'create',data});return {...row}; },
    update:async(id,data)=>{writes.push({method:'update',data});Object.assign(row,data);return {...row};},
    updateMany:async(query,data)=>{
      writes.push({method:'updateMany',query,data:data.$set});
      if(row.registered_at)return {success:true,updated:0};
      Object.assign(row,data.$set);return {success:true,updated:1};
    },
  };
  const entities=new Proxy({Inscription:ins,PaymentAttempt:{
    filter:async q=>attempts.filter(a=>matches(a,q)),
    update:async(id,data)=>Object.assign(attempts.find(a=>a.id===id),data),
  },Stage:{get:async()=>({id:'s1',price:100,capacity:0,is_open:true}),updateMany:async()=>({success:true,updated:1})},
  Profile:{filter:async()=>[{id:'p',owner_user_id:'admin',status:'active'}]}},{
    get:(obj,key)=>obj[key]||{filter:async()=>[],list:async()=>[],get:async()=>null,create:async()=>({}),count:async()=>0}
  });
  const actor={id:'admin',role:'admin',access_role:'super_administrateur',email:'admin@example.test'};
  const svc={entities};
  const client={auth:{me:async()=>actor},entities,asServiceRole:svc};
  const modules={};
  const modulePath=p=>resolve(import.meta.dirname,'../base44/shared/'+p);
  modules[modulePath('invoice.js')]={sendPaidInvoice:async()=>({sent:false,reason:'test'})};
  modules[modulePath('gmailSend.js')]={sendGmail:async()=>({})};
  modules[modulePath('emailAttachments.js')]={templateAttachments:async()=>[]};
  modules[modulePath('fichePdf.js')]={buildFichePdfBase64:async()=>'',loadFicheContext:async()=>({}),buildFichesPdf:async()=>new Uint8Array(),bytesToBase64:()=>''};
  modules[modulePath('rateLimit.js')]={checkRateLimit:async()=>({allowed:true}),getClientIp:()=> 'test'};
  return {row,writes,attempts,svc,client,modules,fetch:async()=>{throw Error('Unexpected network');}};
}
async function invoke(f,name,body){
  const mod=await load('base44/functions/'+name+'/entry.ts',f);
  const r=await mod.default(new Request('https://example.test',{method:'POST',body:JSON.stringify(body)}));
  return {status:r.status,data:await r.json()};
}
test('pre-registration uses the existing creation timestamp and no fictitious confirmation',()=>{
  const row=record();
  assert.deepEqual(inscriptionDateLabels(row),{preregistered:'01/11/2026',registered:'Inscription non confirmée'});
  assert.equal(row.created_date,created);
});
test('only the first full-payment transition receives a registration timestamp',()=>{
  assert.deepEqual(firstRegistrationPatch(record(),{amount_paid:40},confirmed),{});
  assert.deepEqual(firstRegistrationPatch(record({amount_paid:40}),{amount_paid:100},confirmed),{registered_at:confirmed});
});
for(const status of ['pending','validated'])test('full payment confirms a '+status+' dossier',()=>{
  assert.deepEqual(firstRegistrationPatch(record({status}),{amount_paid:100},confirmed),{registered_at:confirmed});
});
for(const status of ['cancelled','rejected'])test(status+' does not become registered through payment',()=>{
  assert.deepEqual(firstRegistrationPatch(record({status}),{amount_paid:100},confirmed),{});
});
test('zero-price dossiers retain existing confirmation rules',()=>{
  assert.deepEqual(firstRegistrationPatch(record({contract_amount:0}),{amount_paid:1},confirmed),{});
});
for(const patch of [{first_name:'Edited'},{status:'validated'},{status:'cancelled'},{status:'pending'},{contract_amount:40},{amount_paid:40,contract_amount:40}])test('ordinary edits/status/price changes do not invent dates: '+JSON.stringify(patch),()=>{
  assert.deepEqual(firstRegistrationPatch(record({amount_paid:40}),patch,confirmed),{});
});
test('historical imported fully-paid dossiers stay undated',()=>{
  const imported=record({amount_paid:100,status:'validated'});
  assert.deepEqual(firstRegistrationPatch(imported,{amount_paid:100},confirmed),{});
  assert.equal(inscriptionDateLabels(imported).registered,"Date d'inscription non renseignée");
});
test('existing historical dates are preserved verbatim',()=>{
  assert.deepEqual(firstRegistrationPatch(record({registered_at:'2020-05-01T18:45:00Z'}),{amount_paid:100},confirmed),{});
  assert.deepEqual(firstRegistrationPatch(record({registered_at:'legacy-unknown-value'}),{amount_paid:100},confirmed),{});
});
test('payment and first confirmation are written atomically; retries preserve both dates',async()=>{
  const f=fixture();
  await updatePaymentWithRegistration(f.svc,{...f.row},{amount_paid:100},confirmed);
  assert.equal(f.writes[0].method,'updateMany');
  assert.equal(f.writes[0].data.registered_at,confirmed);
  assert.equal(f.writes[0].data.amount_paid,100);
  await updatePaymentWithRegistration(f.svc,{...f.row},{amount_paid:100},'2030-01-01T00:00:00Z');
  assert.equal(f.row.registered_at,confirmed);assert.equal(f.row.created_date,created);
});
test('two concurrent confirmations never replace the first writer date',async()=>{
  const f=fixture(), before={...f.row};
  await Promise.all([
    updatePaymentWithRegistration(f.svc,before,{amount_paid:100},confirmed),
    updatePaymentWithRegistration(f.svc,before,{amount_paid:100},'2030-01-01T00:00:00Z'),
  ]);
  assert.equal(f.row.registered_at,confirmed);assert.equal(f.row.created_date,created);
});
test('a failed atomic write leaves the payment transition retryable',async()=>{
  const f=fixture(), original=f.svc.entities.Inscription.updateMany;
  f.svc.entities.Inscription.updateMany=async()=>{throw Error('store unavailable');};
  await assert.rejects(updatePaymentWithRegistration(f.svc,{...f.row},{amount_paid:100},confirmed),/store unavailable/);
  assert.equal(f.row.amount_paid,0);assert.equal(f.row.registered_at,undefined);
  f.svc.entities.Inscription.updateMany=original;
  await updatePaymentWithRegistration(f.svc,{...f.row},{amount_paid:100},confirmed);
  assert.equal(f.row.registered_at,confirmed);
});
for(const field of ['registered_at','created_date'])test('payment caller cannot forge '+field,async()=>{
  const f=fixture();
  await assert.rejects(updatePaymentWithRegistration(f.svc,{...f.row},{amount_paid:100,[field]:'2000-01-01T00:00:00Z'},confirmed),/dates du dossier/);
  assert.equal(f.writes.length,0);
});
test('manual payment handler timestamps settlement exactly once',async()=>{
  const f=fixture();
  let r=await invoke(f,'inscriptionActions',{action:'encaisser',inscription_id:'d1',amount:40});
  assert.equal(r.status,200);assert.equal(f.row.registered_at,undefined);
  r=await invoke(f,'inscriptionActions',{action:'encaisser',inscription_id:'d1',amount:100});
  assert.equal(r.status,200);assert.ok(f.row.registered_at);const date=f.row.registered_at;
  await invoke(f,'inscriptionActions',{action:'encaisser',inscription_id:'d1',amount:100});
  assert.equal(f.row.registered_at,date);assert.equal(f.row.created_date,created);
});
test('bureau validation is not registration; invoice resends do not backfill a legacy date',async()=>{
  const f=fixture({amount_paid:100});
  let r=await invoke(f,'inscriptionActions',{action:'validate',inscription_id:'d1'});
  assert.equal(r.status,200);assert.equal(f.row.status,'validated');assert.equal(f.row.registered_at,undefined);
  r=await invoke(f,'inscriptionActions',{action:'facture',inscription_id:'d1'});
  assert.equal(r.status,200);assert.equal(f.row.registered_at,undefined);assert.equal(f.row.created_date,created);
});
test('administrative creation/import ignores submitted creation and confirmation dates',async()=>{
  const f=fixture();
  const r=await invoke(f,'adminInscription',{action:'create',stage_id:'s1',first_name:'Test',last_name:'Person',email:'test@example.test',amount_paid:100,contract_amount:100,status:'validated',created_date:'2000-01-01T00:00:00Z',registered_at:'2000-01-01T00:00:00Z'});
  assert.equal(r.status,200);assert.equal(f.row.registered_at,undefined);assert.equal(f.row.created_date,created);
  assert.equal(inscriptionDateLabels(f.row).registered,"Date d'inscription non renseignée");
});
test('public pre-registration ignores submitted payment and confirmation timestamps',async()=>{
  const f=fixture();
  const r=await invoke(f,'publicInscription',{action:'create',stage_id:'s1',first_name:'Test',last_name:'Person',email:'test@example.test',started_at:Date.now()-10000,amount_paid:100,registered_at:confirmed,created_date:confirmed});
  assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(f.row.amount_paid,0);assert.equal(f.row.registered_at,undefined);assert.equal(f.row.created_date,created);
});
test('Stripe single payment and repeated notification preserve the first timestamp',async()=>{
  const f=fixture();
  f.attempts.push({id:'a1',inscription_id:'d1',stripe_session_id:'cs1',amount:100,status:'created'});
  const {handleStripeEvent}=await load('base44/shared/stripeHandlers.js',f);
  const event={id:'evt1',type:'checkout.session.completed',data:{object:{id:'cs1',client_reference_id:'d1',payment_status:'paid',amount_total:10000}}};
  const deps={svc:f.svc,onPaid:async()=>{},fetchFn:f.fetch,key:'test'};
  assert.equal((await handleStripeEvent(deps,event)).ok,true);assert.equal(f.row.amount_paid,100);assert.ok(f.row.registered_at);
  const date=f.row.registered_at;
  await handleStripeEvent(deps,event);assert.equal(f.row.registered_at,date);assert.equal(f.row.created_date,created);
});
test('Stripe installments date registration only on the last payment',async()=>{
  const f=fixture();
  const {handleStripeEvent}=await load('base44/shared/stripeHandlers.js',f);
  const deps={svc:f.svc,onPaid:async()=>{},fetchFn:f.fetch,key:'test'};
  for(const [index,amount] of [40,30,30].entries()){
    const id='cs'+index;
    f.attempts.push({id:'a'+index,inscription_id:'d1',stripe_session_id:id,amount,status:'created'});
    const r=await handleStripeEvent(deps,{id:'evt'+index,type:'checkout.session.completed',data:{object:{id,client_reference_id:'d1',payment_status:'paid',amount_total:amount*100}}});
    assert.equal(r.ok,true);
    if(index<2)assert.equal(f.row.registered_at,undefined);else assert.ok(f.row.registered_at);
  }
});
test('Paris date formatting handles UTC midnight and daylight saving',()=>{
  assert.equal(formatRegistrationDate('2026-11-29T23:30:00Z'),'30/11/2026');
  assert.equal(formatRegistrationDate('2026-07-01T22:30:00Z'),'02/07/2026');
  assert.equal(formatRegistrationDate('2026-11-29T23:30:00.000000'),'30/11/2026');
  assert.equal(formatRegistrationDate('2026-07-01T00:30:00+03:00'),'30/06/2026');
  assert.equal(formatRegistrationDate('bad date'),null);
});
test('cancellation or reopening preserves a historical confirmation',()=>{
  const row=record({registered_at:confirmed,status:'cancelled'});
  assert.equal(inscriptionDateLabels(row).registered,'29/11/2026');
  assert.deepEqual(firstRegistrationPatch(row,{status:'validated'},'2030-01-01T00:00:00Z'),{});
});
test('stage list can express unknown history without exposing payment amounts',()=>{
  assert.equal(inscriptionDateLabels({created_date:created,registration_history_unknown:true}).registered,"Date d'inscription non renseignée");
});
test('UI and PDF share exactly the same timestamp formatting',async()=>{
  assert.equal(await readFile(new URL('../src/lib/inscriptionDates.js',import.meta.url),'utf8'),await readFile(new URL('../base44/shared/inscriptionDates.js',import.meta.url),'utf8'));
});

test('generated PDF contains distinct real dates and no creation-date registration fallback',async()=>{
  const { jsPDF: RealPdf } = await import('jspdf');
  const texts=[];
  function Pdf(options) {
    const doc=new RealPdf(options), original=doc.text;
    doc.text=function(text,...args){texts.push(Array.isArray(text)?text.join(' '):String(text));return original.call(this,text,...args);};
    return doc;
  }
  const f=fixture();
  delete f.modules[resolve(import.meta.dirname,'../base44/shared/fichePdf.js')];
  f.modules['npm:jspdf@4.0.0']={jsPDF:Pdf};
  const {buildFichesPdf}=await load('base44/shared/fichePdf.js',f);
  const bytes=await buildFichesPdf({svc:f.svc,org:{},form:{fields:[]},methodLabels:new Map()},[
    {ins:record(),stage:{code:'TEST'},lieu:null},
    {ins:record({registered_at:confirmed,amount_paid:100}),stage:{code:'TEST'},lieu:null},
  ]);
  assert.ok(bytes.length>1000);
  assert.ok(texts.includes('Pré-inscrit le : 01/11/2026'));
  assert.ok(texts.includes('Inscrit le : Inscription non confirmée'));
  assert.ok(texts.includes('Inscrit le : 29/11/2026'));
  assert.ok(!texts.includes('Inscrit le : 01/11/2026'));
});
test('stage fiche API supplies date history without new financial information',async()=>{
  const f=fixture({amount_paid:100});
  f.svc.entities.Inscription.filter=async()=>[{...f.row}];
  const r=await invoke(f,'stageFiches',{action:'list',stage_id:'s1'});
  assert.equal(r.status,200);
  const item=r.data.items[0];
  assert.equal(item.created_date,created);
  assert.equal(item.registration_history_unknown,true);
  assert.equal('amount_paid' in item,false);
  assert.equal('contract_amount' in item,false);
  assert.equal(inscriptionDateLabels(item).registered,"Date d'inscription non renseignée");
});

test('migration is optional and has no guessed timestamp defaults',async()=>{
  const schema=JSON.parse(await readFile(new URL('../base44/entities/Inscription.jsonc',import.meta.url),'utf8'));
  assert.equal(schema.properties.registered_at.default,undefined);
  assert.ok(!schema.required.includes('registered_at'));
  assert.equal(schema.properties.registered_at.rls.update.user_condition['data.access_role'],'super_administrateur');
});
