import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from './backendLoader.mjs';
import {resolveForm} from '../base44/shared/formConditions.js';
const definition=JSON.parse(await readFile(new URL('./fixtures/manualRegistrationForm.json',import.meta.url),'utf8'));
const clone=v=>JSON.parse(JSON.stringify(v));
const token='12345678-1234-4234-8234-123456789abc';
const methods=['card','card3x','cash','structure','aid'];
function fixture(role='administrateur_bureau'){
 const actor={id:'admin',role:role==='technical_admin'?'admin':'user',...(['super_administrateur','administrateur_membre','administrateur_bureau'].includes(role)?{access_role:role}:{})};
 const stage={id:'s',price:459,type:'BAFA',subtype:'BAFA Formation Générale',start_date:'2027-01-01',is_open:false,capacity:1};
 const db={Inscription:[],InscriptionUpload:[],InscriptionUploadSession:[{id:'session',session_id:token,status:'open',expires_at:new Date(Date.now()+3600000).toISOString()}]};
 const reads=[],writes=[];
 const match=(row,q)=>Object.entries(q).every(([k,v])=>v&&typeof v==='object'&&v.$in?v.$in.includes(row[k]):row[k]===v);
 const entities={
  Profile:{filter:async()=>[{id:'admin-profile',owner_user_id:'admin',status:'active'}]},
  Stage:{get:async()=>clone(stage)},
  InscriptionForm:{filter:async()=>[clone(definition)]},
  PaymentMethod:{filter:async()=>methods.map(key=>({key,is_active:true}))},
 };
 for(const name of Object.keys(db))entities[name]={
  filter:async(q,sort,limit=200,skip=0)=>{reads.push([name,q]);return clone(db[name].filter(r=>match(r,q)).slice(skip,skip+limit));},
  create:async data=>{const row={id:'ins-'+(db[name].length+1),created_date:new Date().toISOString(),...clone(data)};db[name].push(row);writes.push([name,'create',clone(data)]);return clone(row);},
  updateMany:async(q,op)=>{const rows=db[name].filter(r=>match(r,q));for(const row of rows)Object.assign(row,clone(op.$set));writes.push([name,'updateMany']);return {success:true,updated:rows.length};},
  update:async(id,data)=>{const row=db[name].find(r=>r.id===id);Object.assign(row,clone(data));return clone(row);},
 };
 const f={actor,stage,db,reads,writes,client:{auth:{me:async()=>actor},asServiceRole:{entities},entities},fetch:async()=>{throw Error('No external payment or email allowed');}};
 f.body=(payment='card',birth='2000-01-01')=>{
  const answers={};
  for(const field of definition.fields){
   if(['file','signature'].includes(field.type))continue;
   answers[field.id]=field.type==='agreement'?true:field.options?.length?(field.options.includes('Non')?'Non':field.options[0]):field.type==='email'?'contact@example.test':field.type==='tel'?'0100000000':'Information test';
  }
  const body={action:'create',stage_id:'s',first_name:'Test',last_name:'Stagiaire',email:'test@example.test',phone:'0100000000',birth_date:birth,payment_method:payment,amount_paid:100,status:'pending',answers,session_id:token,files:{}};
  const resolved=resolveForm(definition,{values:answers,payment_method:payment,stage,birth_date:birth});
  f.db.InscriptionUpload=[];
  for(const field of definition.fields.filter(field=>resolved.visible[field.id]!==false&&resolved.required[field.id]&&['file','signature'].includes(field.type))){
   const id='upload-'+field.id;body.files[field.id]=[id];db.InscriptionUpload.push({id,session_id:token,field_id:field.id,status:'pending',file_uri:'private:'+field.id,name:field.id+'.pdf',mime:field.file_accept?.[0]||'application/pdf',size:10});
  }
  return body;
 };
 f.invoke=async body=>{const {default:handler}=await load('base44/functions/adminInscription/entry.ts',f);const r=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};};
 return f;
}
for(const payment of methods)test(payment+': all active signup answers and pieces saved; entered payment is 100/459 without Stripe',async()=>{
 const f=fixture(),body=f.body(payment),r=await f.invoke(body);assert.equal(r.status,200,JSON.stringify(r.data));const ins=f.db.Inscription[0];
 assert.equal(ins.amount_paid,100);assert.equal(ins.contract_amount,459);assert.equal(ins.status,'pending');assert.equal(ins.source_ip,'bureau');assert.equal(ins.registered_at,undefined);
 assert.ok(ins.answers.f1795261979643);assert.ok(ins.answers.jf119[0].uri.startsWith('private:'));assert.ok(ins.answers.jf93.length);assert.equal(f.db.InscriptionUpload.every(r=>r.status==='attached'),true);assert.equal(f.db.InscriptionUploadSession[0].status,'used');
 const payer='f1795262118672',aid='f1795262152478';
 assert.equal(payer in ins.answers,payment==='structure');assert.equal(aid in ins.answers,payment==='aid');assert.equal('jf140' in ins.answers,payment==='aid');
});
test('cash/card/card3x omit hidden association and aid data even if submitted by a caller',async()=>{
 for(const method of ['cash','card','card3x']){
  const f=fixture(),body=f.body(method);body.answers.f1795262118672='Hidden payer';body.answers.f1795262152478='06 - Alpes-Maritimes';
  assert.equal((await f.invoke(body)).status,200);assert.equal(f.db.Inscription[0].answers.f1795262118672,undefined);assert.equal(f.db.Inscription[0].answers.f1795262152478,undefined);
 }
});
test('association requires its contact details and does not inherit aid questions',async()=>{
 const f=fixture(),body=f.body('structure');delete body.answers.f1795262144408;assert.equal((await f.invoke(body)).status,400);assert.equal(f.db.Inscription.length,0);
});
test('aid requires department and supporting file',async()=>{
 for(const missing of ['department','file']){
  const f=fixture(),body=f.body('aid');if(missing==='department')delete body.answers.f1795262152478;else delete body.files.jf140;
  assert.equal((await f.invoke(body)).status,400);assert.equal(f.db.Inscription.length,0);
 }
});
test('minor at stage start requires parental authorization; adult does not',async()=>{
 const minor=fixture(),body=minor.body('card','2010-01-02');assert.ok(body.files.jf90);delete body.files.jf90;assert.equal((await minor.invoke(body)).status,400);
 const adult=fixture(),adultBody=adult.body('card','2000-01-01');assert.equal(adultBody.files.jf90,undefined);assert.equal((await adult.invoke(adultBody)).status,200);
});
test('stage-specific certificates use the same public conditions',async()=>{
 const f=fixture();f.stage.subtype='BAFA Approfondissement';const body=f.body();assert.ok(body.files.jf136);delete body.files.jf136;assert.equal((await f.invoke(body)).status,400);
});
test('same server requirements for identity questions, email, birth date and agreement',async()=>{
 for(const change of [b=>delete b.answers.f1795261979643,b=>b.answers.jf94=false,b=>b.birth_date='2026-02-30',b=>b.email='invalid',b=>b.phone='']){
  const f=fixture(),body=f.body();change(body);assert.equal((await f.invoke(body)).status,400);assert.equal(f.db.Inscription.length,0);
 }
});
test('unknown or inactive payment method refused',async()=>{
 const f=fixture(),body=f.body();body.payment_method='not-configured';assert.equal((await f.invoke(body)).status,400);
});
test('answers cannot forge file links, dates or protected core fields',async()=>{
 const f=fixture(),body=f.body();body.answers.random='unconfigured';body.answers.jf119=[{uri:'private:someone-else'}];body.registered_at='2000-01-01';body.source_ip='attacker';body.reference='forged';
 assert.equal((await f.invoke(body)).status,200);const row=f.db.Inscription[0];assert.equal(row.answers.random,undefined);assert.notEqual(row.answers.jf119[0].uri,'private:someone-else');assert.equal(row.registered_at,undefined);assert.equal(row.source_ip,'bureau');assert.notEqual(row.reference,'forged');
});
test('foreign, attached and expired uploads cannot be used for manual dossier',async()=>{
 for(const issue of ['foreign','attached','expired']){
  const f=fixture(),body=f.body();if(issue==='foreign')f.db.InscriptionUpload[0].session_id='other';if(issue==='attached')f.db.InscriptionUpload[0].status='attached';if(issue==='expired')f.db.InscriptionUploadSession[0].expires_at='2000-01-01';
  assert.ok([400,403].includes((await f.invoke(body)).status));assert.equal(f.db.Inscription.length,0);
 }
});
test('mandatory pieces cannot be bypassed by omitting the upload session',async()=>{
 const f=fixture(),body=f.body();delete body.session_id;body.files={};assert.equal((await f.invoke(body)).status,400);
});
for(const role of ['super_administrateur','administrateur_membre','administrateur_bureau'])test(role+': manual creation retained on a closed or full stage',async()=>{
 const f=fixture(role);assert.equal((await f.invoke(f.body())).status,200);
});
for(const role of ['formateur','directeur','technical_admin','unknown'])test(role+': direct manual creation denied',async()=>{
 const f=fixture(role);assert.equal((await f.invoke(f.body())).status,403);assert.equal(f.db.Inscription.length,0);
});
test('deleted stages rejected and financial amounts checked',async()=>{
 const f=fixture(),body=f.body();f.stage.deleted_at='2026-01-01';assert.equal((await f.invoke(body)).status,404);
 for(const amount of [-1,'not a number']){const f=fixture(),body=f.body();body.amount_paid=amount;assert.equal((await f.invoke(body)).status,400);}
});
test('zero received stays 0/459; validated status is not a payment',async()=>{
 const f=fixture(),body=f.body();body.amount_paid=0;body.status='validated';assert.equal((await f.invoke(body)).status,200);assert.equal(f.db.Inscription[0].amount_paid,0);assert.equal(f.db.Inscription[0].contract_amount,459);assert.equal(f.db.Inscription[0].registered_at,undefined);
});
test('post-create upload cleanup failure preserves successful dossier response and verified pieces',async()=>{
 const f=fixture(),body=f.body();
 f.client.asServiceRole.entities.InscriptionUpload.updateMany=async()=>{throw Error('cleanup unavailable');};
 f.client.asServiceRole.entities.InscriptionUploadSession.update=async()=>{throw Error('cleanup unavailable');};
 const r=await f.invoke(body);
 assert.equal(r.status,200);assert.equal(f.db.Inscription.length,1);
 assert.equal(r.data.inscription.id,f.db.Inscription[0].id);
 assert.ok(r.data.inscription.answers.jf119[0].uri.startsWith('private:'));
});
