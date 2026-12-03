import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {load} from './backendLoader.mjs';
import {requiredDiplomas,hasApprovedMemberAccess,parisToday,currentDiplomas,cleanJourney,elanJourney} from '../base44/shared/memberApplicationPolicy.js';

const copy=v=>v==null?v:JSON.parse(JSON.stringify(v));
const pdf=Buffer.from('%PDF-1.7\nDiplome test\n%%EOF');
function match(row,q){
 return Object.entries(q).every(([k,v])=>{
  if(k==='$or')return v.some(x=>match(row,x));
  const actual=row[k];
  if(v&&typeof v==='object'){
   if('$exists' in v)return (actual!==undefined)===v.$exists;
   if('$lt' in v)return actual!=null&&actual<v.$lt;
   if('$gt' in v)return actual!=null&&actual>v.$gt;
   if('$in' in v)return v.$in.includes(actual);
   throw Error('Unsupported filter '+JSON.stringify(v));
  }
  return actual===v;
 });
}
function fixture({role='formateur',status='pending',admin=null}={}){
 const member={id:'member',email:'member@example.test',role:'user',member_access_approved:status==='active'};
 const reviewer={id:'reviewer',email:'bureau@example.test',role:admin==='super_administrateur'?'admin':'user',access_role:admin||'administrateur_bureau'};
 let actor=admin?reviewer:member,seq=0;
 const db={
  User:[member,reviewer],
  Profile:[{id:'p',owner_user_id:member.id,email:member.email,business_role:role,status,parcours:'Texte historique inchangé'}, {id:'a',owner_user_id:reviewer.id,business_role:'permanent',status:'active'}],
  ProfileDiplome:[],DiplomaDocument:[],MemberJourneyEntry:[],Stage:[],StageTeam:[],
  DiplomeCategory:[{id:'cat-bafa',name:'BAFA',requires_rae:false},{id:'cat-bafd',name:'BAFD',requires_rae:true},{id:'psc',name:'PSC'}],
  Notification:[],
 };
 const writes=[],signed=[],files=new Map([['private:proof',pdf]]),failures={};
 const entities=new Proxy({}, {get:(_,name)=>({
  get:async id=>{const row=db[name]?.find(r=>r.id===id);if(!row)throw Object.assign(Error('not found'),{status:404});return copy(row);},
  filter:async(q={},sort,limit=200,skip=0)=>copy((db[name]||[]).filter(r=>match(r,q)).slice(skip,skip+limit)),
  create:async data=>{if(failures[name])throw Error('write failure');const row={id:'new-'+(++seq),...copy(data)};(db[name]||=[]).push(row);writes.push([name,'create',copy(row)]);return copy(row);},
  update:async(id,data)=>{if(failures[name])throw Error('write failure');const row=db[name]?.find(r=>r.id===id);if(!row)throw Error('missing row');Object.assign(row,copy(data));writes.push([name,'update',id,copy(data)]);return copy(row);},
  updateMany:async(q,op)=>{if(failures[name])throw Error('write failure');const found=(db[name]||[]).filter(r=>match(r,q));for(const row of found){Object.assign(row,copy(op.$set||{}));if(op.$push)for(const[k,v]of Object.entries(op.$push))(row[k]||=[]).push(copy(v));}writes.push([name,'updateMany',copy(q),copy(op)]);return {success:true,updated:found.length};},
  delete:async()=>{throw Error('Physical deletion forbidden');},
 })});
 const svc={entities,integrations:{Core:{
  CreateFileSignedUrl:async({file_uri})=>{signed.push(file_uri);return {signed_url:'https://files.example.test/'+encodeURIComponent(file_uri)};},
  UploadPrivateFile:async({file})=>{const uri='private:upload-'+(++seq);files.set(uri,Buffer.from(await file.arrayBuffer()));return {file_uri:uri};},
 }}};
 const f={db,member,reviewer,writes,signed,files,failures,client:{auth:{me:async()=>actor},entities,asServiceRole:svc},fetch:async url=>{
  const bytes=files.get(decodeURIComponent(new URL(url).pathname.slice(1)));return bytes?new Response(bytes):new Response('',{status:404});
 },actAs:a=>{actor=a;},p:()=>db.Profile[0]};
 f.proof=(kind='BAFA',extra={})=>{
  const doc={id:'doc-'+(++seq),profile_id:'p',owner_user_id:'member',file_uri:'private:proof',name:'diplome.pdf',mime:'application/pdf',size:pdf.length,sha256:createHash('sha256').update(pdf).digest('hex')};
  db.DiplomaDocument.push(doc);
  const d={id:'dip-'+(++seq),profile_id:'p',owner_user_id:'member',category_id:kind==='BAFA'?'cat-bafa':'cat-bafd',document_id:doc.id,...(kind==='BAFD'?{rae_date:'2099-12-31'}:{}),...extra};
  db.ProfileDiplome.push(d);return {d,doc};
 };
 f.invoke=async(body,name='memberDossier')=>{
  const {default:handler}=await load('base44/functions/'+name+'/entry.ts',f);
  const response=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(body)}));
  return {status:response.status,data:await response.json()};
 };
 return f;
}
const get=f=>f.invoke({action:'get',...(f.isReviewer?{profile_id:'p'}:{})});
const decision=(f,action,extra={})=>{f.actAs(f.reviewer);return f.invoke({action,profile_id:'p',expected_revision:f.p().application_revision||0,...extra});};

test('required diplomas are profile-specific and never grant approval',()=>{
 assert.deepEqual(requiredDiplomas({business_role:'formateur'}),['BAFA']);
 assert.deepEqual(requiredDiplomas({business_role:'directeur'}),['BAFA','BAFD']);
 for(const p of [null,{status:'pending'},{status:'active',validation_status:'invalidated'},{status:'suspended',validation_status:'validated'}])assert.equal(hasApprovedMemberAccess(p),false);
 assert.equal(hasApprovedMemberAccess({status:'active'}),true,'legacy approved account preserved');
 assert.equal(hasApprovedMemberAccess({status:'active',validation_status:'validated'}),true);
});
test('RAE calendar uses Paris even across midnight and DST',()=>{
 assert.equal(parisToday(new Date('2026-03-28T23:30:00Z')),'2026-03-29');
 assert.equal(parisToday(new Date('2026-07-01T22:30:00Z')),'2026-07-02');
});
for(const role of ['formateur','directeur'])test(role+': missing diplomas cannot submit or be approved',async()=>{
 const f=fixture({role});assert.equal((await f.invoke({action:'submit'})).status,400);
 assert.equal((await decision(f,'approve')).status,400);assert.equal(f.p().status,'pending');assert.equal(f.member.member_access_approved,false);
});
test('formateur submits BAFA alone, without BAFD or RAE',async()=>{
 const f=fixture();f.proof();assert.equal((await f.invoke({action:'submit'})).status,200);
 assert.equal(f.p().application_state,'submitted');assert.equal(f.p().status,'pending');assert.equal(f.member.member_access_approved,false);
});
for(const missing of ['BAFA','BAFD'])test('directeur missing '+missing+' denied',async()=>{
 const f=fixture({role:'directeur'});f.proof(missing==='BAFA'?'BAFD':'BAFA');
 assert.equal((await f.invoke({action:'submit'})).status,400);
});
for(const rae of [undefined,'2000-01-01','2026-02-30','bad'])test('directeur invalid RAE '+rae+' denied',async()=>{
 const f=fixture({role:'directeur'});f.proof();f.proof('BAFD',{rae_date:rae});assert.equal((await f.invoke({action:'submit'})).status,400);
});
test('directeur RAE valid through today in Paris is accepted',async()=>{
 const f=fixture({role:'directeur'});f.proof();f.proof('BAFD',{rae_date:parisToday()});assert.equal((await f.invoke({action:'submit'})).status,200);
});
for(const admin of ['super_administrateur','administrateur_membre','administrateur_bureau'])for(const role of ['formateur','directeur'])test(admin+' approves complete '+role+' dossier after explicit review',async()=>{
 const f=fixture({role});const ids=[f.proof().d.id];if(role==='directeur')ids.push(f.proof('BAFD').d.id);
 assert.equal((await f.invoke({action:'submit'})).status,200);f.reviewer.access_role=admin;
 assert.equal((await decision(f,'approve',{reviewed_diploma_ids:ids})).status,200);
 assert.equal(f.p().status,'active');assert.equal(f.p().validation_status,'validated');assert.equal(f.member.member_access_approved,true);
 assert.equal(f.p().application_history.at(-1).actor_id,'reviewer');
 assert.equal(f.p().application_history.at(-1).diploma_ids.length,ids.length);
});
test('human verification acknowledgement is mandatory',async()=>{
 const f=fixture();f.proof();await f.invoke({action:'submit'});assert.equal((await decision(f,'approve')).status,400);assert.equal(f.p().status,'pending');
});
test('requester and unrelated director cannot decide or read another dossier',async()=>{
 const f=fixture();f.proof();await f.invoke({action:'submit'});
 assert.equal((await f.invoke({action:'approve',expected_revision:1})).status,403);
 f.actAs({id:'outsider',role:'user'});assert.equal((await f.invoke({action:'get',profile_id:'p'})).status,403);
 assert.equal((await f.invoke({action:'refuse',profile_id:'p',expected_revision:1,comment:'No'})).status,403);
});
test('anonymous callers are rejected',async()=>{
 const f=fixture();f.actAs(null);assert.equal((await f.invoke({action:'get'})).status,401);
});
test('blank refusal rejected, refusal comment author date retained on resubmission',async()=>{
 const f=fixture();const {d}=f.proof();await f.invoke({action:'submit'});
 assert.equal((await decision(f,'refuse',{comment:'  '})).status,400);
 assert.equal((await decision(f,'refuse',{comment:'Pièce illisible : merci de la remplacer.'})).status,200);
 const refusal=copy(f.p().application_history.at(-1));
 assert.equal(f.p().status,'pending');assert.equal(f.p().application_state,'refused');assert.equal(refusal.actor_id,'reviewer');assert.ok(Date.parse(refusal.at));assert.match(refusal.comment,/illisible/);
 f.actAs(f.member);assert.equal((await get(f)).status,200);
 assert.equal((await f.invoke({action:'submit'})).status,200);
 assert.deepEqual(f.p().application_history.find(e=>e.action==='refuse'),refusal);
 assert.ok(f.db.ProfileDiplome.some(x=>x.id===d.id));assert.equal(f.p().application_revision,2);
});
test('invalidation of active account never suspends it and removes mission access',async()=>{
 const f=fixture({status:'active'});assert.equal((await decision(f,'refuse',{comment:'Réexamen demandé'})).status,200);
 assert.equal(f.p().status,'active');assert.equal(f.p().validation_status,'invalidated');assert.equal(f.member.member_access_approved,false);
 f.actAs(f.member);assert.equal((await f.invoke({stage_id:'s'},'getStageTeam')).status,403);
});
test('legacy rejected account can correct and resubmit; suspended account cannot',async()=>{
 const f=fixture({status:'rejected'});f.proof();assert.equal((await f.invoke({action:'submit'})).status,200);
 f.p().status='suspended';assert.equal((await get(f)).status,403);assert.equal((await decision(f,'approve')).status,403);
});
test('legacy active accounts are preserved without diploma migration or invented history',async()=>{
 const f=fixture({status:'active'});const before=copy(f.p());
 assert.equal((await get(f)).status,200);assert.deepEqual(f.p(),before);
 assert.equal((await decision(f,'approve')).status,200);assert.equal(f.p().status,'active');assert.equal(f.p().application_history,undefined);
});
for(const status of ['pending','rejected'])for(const fn of ['getStageTeam','signDocument','stageFrais','stageFraisJustificatif'])test(status+' has no direct mission access via '+fn,async()=>{
 const f=fixture({status});assert.equal((await f.invoke({},fn)).status,403);
});
test('pending member can update profile and choose directeur, without approving own account',async()=>{
 const f=fixture();const r=await f.invoke({fields:{first_name:'Prénom',business_role:'directeur',status:'active',validation_status:'validated',application_history:[]}},'updateMyProfile');
 assert.equal(r.status,200);assert.equal(f.p().business_role,'directeur');assert.equal(f.p().status,'pending');assert.equal(f.p().validation_status,undefined);assert.equal(f.member.member_access_approved,false);
 assert.equal((await f.invoke({fields:{business_role:'permanent'}},'updateMyProfile')).status,400);
});
test('approved profile role remains unchanged if requester tries to promote it',async()=>{
 const f=fixture({status:'active'});assert.equal((await f.invoke({fields:{business_role:'directeur'}},'updateMyProfile')).status,400);assert.equal(f.p().business_role,'formateur');
});
test('changes during review require resubmission and invalidate stale review revision',async()=>{
 const f=fixture();const {d}=f.proof();await f.invoke({action:'submit'});const revision=f.p().application_revision;
 assert.equal((await f.invoke({fields:{phone:'123'}},'updateMyProfile')).status,200);
 assert.equal(f.p().application_state,'draft');
 f.actAs(f.reviewer);assert.equal((await f.invoke({action:'approve',profile_id:'p',expected_revision:revision,reviewed_diploma_ids:[d.id]})).status,409);
 assert.equal(f.p().status,'pending');
});
test('generic admin endpoint cannot activate an unapproved request or reject without comment',async()=>{
 const f=fixture({admin:'administrateur_membre'});
 for(const status of ['active','rejected'])assert.equal((await f.invoke({profile_id:'p',fields:{status}},'updateMemberProfile')).status,400);
 assert.equal(f.p().status,'pending');
});
test('bureau cannot suspend through generic edit or review payload',async()=>{
 const f=fixture({admin:'administrateur_bureau'});
 assert.equal((await f.invoke({profile_id:'p',fields:{status:'suspended'}},'updateMemberProfile')).status,403);
 assert.equal((await f.invoke({profile_id:'p',action:'invalidate',fields:{status:'suspended'},comment:'x'},'updateMemberProfile')).status,403);
});
for(const issue of ['legacy-url','arbitrary-uri','wrong-owner','corrupt-bytes','fake-category'])test('diploma '+issue+' cannot satisfy requirement',async()=>{
 const f=fixture();const {d,doc}=f.proof();
 if(issue==='legacy-url'){delete d.document_id;d.justificatif_url='https://example.test/BAFA.pdf';}
 if(issue==='arbitrary-uri'){doc.file_uri='https://example.test/private.pdf';}
 if(issue==='wrong-owner')doc.profile_id='another';
 if(issue==='corrupt-bytes')f.files.set('private:proof',Buffer.from('not a diploma'));
 if(issue==='fake-category'){d.category_id=null;d.other_name='BAFA';}
 assert.equal((await f.invoke({action:'submit'})).status,400);assert.equal(f.p().status,'pending');
});
test('private upload sniffs actual bytes and binds document to signed-in profile',async()=>{
 const f=fixture();
 const upload=await f.invoke({action:'upload',file:{name:'diplome.pdf',mime:'application/pdf',size:pdf.length,base64:pdf.toString('base64')}});
 assert.equal(upload.status,200);const doc=f.db.DiplomaDocument[0];assert.equal(doc.profile_id,'p');assert.equal(doc.sha256,createHash('sha256').update(pdf).digest('hex'));
 for(const file of [
  {name:'BAFA.pdf',mime:'application/pdf',size:5,base64:Buffer.from('false').toString('base64')},
  {name:'BAFA.exe',mime:'application/pdf',size:pdf.length,base64:pdf.toString('base64')},
  {name:'BAFA.png',mime:'image/png',size:pdf.length,base64:pdf.toString('base64')},
  {name:'BAFA.pdf',mime:'application/pdf',size:6*1024*1024,base64:''},
 ])assert.equal((await f.invoke({action:'upload',file})).status,400);
});
test('download is restricted to owner and authorized reviewer, never arbitrary URI',async()=>{
 const f=fixture();const {d}=f.proof();
 assert.equal((await f.invoke({action:'download',id:d.id})).status,200);
 f.actAs({id:'outsider',role:'user'});assert.equal((await f.invoke({action:'download',profile_id:'p',id:d.id})).status,403);
 f.actAs(f.reviewer);assert.equal((await f.invoke({action:'download',profile_id:'p',id:d.id})).status,200);
 f.actAs(f.member);assert.equal((await f.invoke({action:'download',id:'not-registered',file_uri:'private:other'})).status,404);
 assert.equal(f.signed.includes('private:other'),false);
});
test('diploma replacement keeps previous proof and decision snapshot',async()=>{
 const f=fixture();const {d}=f.proof();await f.invoke({action:'submit'});await decision(f,'refuse',{comment:'Version plus lisible demandée'});
 f.actAs(f.member);
 const result=await f.invoke({action:'diplome_save',id:d.id,data:{category_id:d.category_id,document_id:d.document_id}});
 assert.equal(result.status,200);assert.equal(f.db.ProfileDiplome.length,2);assert.equal(currentDiplomas(f.db.ProfileDiplome).length,1);
 assert.equal(f.p().application_history.find(e=>e.action==='refuse').diploma_ids[0],d.id);
 assert.equal((await f.invoke({action:'download',id:d.id})).status,200);
 const latest=currentDiplomas(f.db.ProfileDiplome)[0];
 await f.invoke({action:'diplome_archive',id:latest.id});assert.equal(f.db.ProfileDiplome.length,2);assert.equal(f.db.DiplomaDocument.length,1);
});
test('legacy memberRecords cannot bypass verified diploma path',async()=>{
 const f=fixture();assert.equal((await f.invoke({action:'diplome_create',data:{category_id:'cat-bafa',justificatif_url:'private:arbitrary'}},'memberRecords')).status,400);
});
test('lease prevents concurrent submission; replayed submission is idempotent',async()=>{
 const f=fixture();f.proof();const results=await Promise.all([f.invoke({action:'submit'}),f.invoke({action:'submit'})]);
 assert.ok(results.some(r=>r.status===200));assert.ok(results.every(r=>[200,409].includes(r.status)));
 await f.invoke({action:'submit'});assert.equal(f.p().application_history.filter(e=>e.action==='submit').length,1);
});
test('automatic stage journey deduplicates assignments, keeps manual entries and historical text',async()=>{
 const f=fixture();f.db.Stage.push({id:'s',code:'ELAN',type:'BAFA',start_date:'2025-01-01',end_date:'2025-01-10'});
 f.db.StageTeam.push({id:'t1',stage_id:'s',profile_id:'p'},{id:'t2',stage_id:'s',profile_id:'p'});
 const manual={kind:'stage',stage_type:'BAFA',start_date:'2025-01-01',end_date:'2025-01-10',organisation:'Manuel',notes:'Ne pas écraser',source:'elan'};
 assert.equal((await f.invoke({action:'journey_save',data:manual})).status,200);
 for(let i=0;i<2;i++){
  const r=await get(f);assert.equal(r.status,200);assert.equal(r.data.journeys.length,2);
  assert.equal(r.data.journeys.filter(j=>j.source==='elan').length,1);assert.equal(r.data.journeys.find(j=>j.source==='manual').notes,manual.notes);assert.equal(r.data.profile.parcours,'Texte historique inchangé');
 }
 assert.equal(f.db.MemberJourneyEntry.length,1);
});
for(const kind of ['animation','direction'])test(kind+' stay stores dates organisation children ACM and preserves edited versions',async()=>{
 const f=fixture();const data={kind,start_date:'2025-07-01',end_date:'2025-07-15',organisation:'Organisme',children_count:48,acm_type:'Séjour de vacances'};
 assert.equal((await f.invoke({action:'journey_save',data})).status,200);
 const entry=f.db.MemberJourneyEntry[0];assert.equal(entry.source,'manual');assert.equal(entry.children_count,48);
 assert.equal((await f.invoke({action:'journey_save',id:entry.id,data:{...data,children_count:52}})).status,200);
 assert.equal(entry.history.at(-1).previous.children_count,48);
 await f.invoke({action:'journey_archive',id:entry.id});assert.ok(entry.archived_at);assert.equal(f.db.MemberJourneyEntry.length,1);
});
test('journey validation rejects impossible dates/types, negative children and tampered ownership',async()=>{
 for(const data of [
 {kind:'stage',start_date:'2026-02-30',end_date:'2026-03-05',organisation:'X',stage_type:'BAFA'},
 {kind:'stage',start_date:'2026-02-01',end_date:'2026-02-05',organisation:'X',stage_type:'OTHER'},
 {kind:'animation',start_date:'2026-02-01',end_date:'2026-02-05',organisation:'X',children_count:-1,acm_type:'ACM'},
 ])assert.throws(()=>cleanJourney(data));
 const f=fixture();f.db.MemberJourneyEntry.push({id:'other-entry',profile_id:'other',source:'manual'});assert.equal((await f.invoke({action:'journey_archive',id:'other-entry'})).status,403);
});
test('cancelled stages are excluded and upcoming stages do not claim attendance',()=>{
 const stages=[{id:'s',type:'BAFD',start_date:'2099-01-01',end_date:'2099-01-15'},{id:'c',is_cancelled:true}];
 const out=elanJourney([{stage_id:'s'},{stage_id:'s'},{stage_id:'c'}],stages);
 assert.equal(out.length,1);assert.equal(out[0].source,'elan');assert.equal(out[0].period,'upcoming');assert.equal(out[0].attended,undefined);
});
test('diploma and journey direct writes never bypass checked backend for subordinate roles',async()=>{
 for(const name of ['ProfileDiplome','DiplomaDocument','MemberJourneyEntry']){
  const schema=JSON.parse(await readFile(new URL('../base44/entities/'+name+'.jsonc',import.meta.url),'utf8'));
  for(const op of ['create','update','delete'])assert.deepEqual(schema.rls[op],{user_condition:{'data.access_role':'super_administrateur'}});
  const read=JSON.stringify(schema.rls.read);assert.ok(read.includes('data.owner_user_id'));assert.ok(!read.includes('administrateur_bureau'));assert.ok(!read.includes('administrateur_membre'));
 }
 const user=JSON.parse(await readFile(new URL('../base44/entities/User.jsonc',import.meta.url),'utf8'));
 assert.deepEqual(user.properties.member_access_approved.rls.update,{user_condition:{'data.access_role':'super_administrateur'}});
});

for(const name of ['Questionnaire','SignatureDocument','SignatureDocumentVersion','ClasseurFile','StageTeam','Classeur','InscriptionTableConfig'])test(name+': direct mission reads require protected approval flag',async()=>{
 const schema=JSON.parse(await readFile(new URL('../base44/entities/'+name+'.jsonc',import.meta.url),'utf8'));
 const branches=schema.rls.read.$or;
 const member=branches.find(r=>r.user_condition?.role==='user');
 assert.equal(member.user_condition['data.member_access_approved'],true);
 assert.ok(branches.filter(r=>r!==member).every(r=>r.user_condition?.role==='admin'||['super_administrateur','administrateur_membre','administrateur_bureau'].includes(r.user_condition?.['data.access_role'])));
});
test('explicit access revocation blocks backend even if profile update has not completed',async()=>{
 const f=fixture({status:'active'});f.member.member_access_approved=false;
 assert.equal((await f.invoke({stage_id:'s'},'getStageTeam')).status,403);
});
test('already approved diploma correction preserves approval and prior versions',async()=>{
 const f=fixture({status:'active'});const {d}=f.proof();
 assert.equal((await f.invoke({action:'diplome_save',id:d.id,data:{category_id:d.category_id,document_id:d.document_id}})).status,200);
 assert.equal(f.p().status,'active');assert.equal(f.p().validation_status,undefined);assert.equal(f.member.member_access_approved,true);assert.equal(f.db.ProfileDiplome.length,2);
});
test('old diploma versions cannot create duplicate current records',async()=>{
 const f=fixture();const {d}=f.proof();const body={action:'diplome_save',id:d.id,data:{category_id:d.category_id,document_id:d.document_id}};
 assert.equal((await f.invoke(body)).status,200);assert.equal((await f.invoke(body)).status,409);assert.equal(currentDiplomas(f.db.ProfileDiplome).length,1);
});
test('old external proof remains viewable without being accepted for new validation',async()=>{
 const f=fixture({status:'active'});f.db.ProfileDiplome.push({id:'old-proof',profile_id:'p',category_id:'cat-bafa',justificatif_url:'https://example.test/old-proof.pdf'});
 const r=await f.invoke({action:'download',id:'old-proof'});assert.equal(r.status,200);assert.equal(r.data.unverified,true);assert.equal(r.data.legacy_url,'https://example.test/old-proof.pdf');
 f.p().status='pending';assert.equal((await f.invoke({action:'submit'})).status,400);
});
test('pending profile switch recomputes diplomas and requires fresh submission',async()=>{
 const f=fixture();f.proof();await f.invoke({action:'submit'});f.actAs(f.reviewer);
 assert.equal((await f.invoke({profile_id:'p',fields:{business_role:'directeur'}},'updateMemberProfile')).status,200);assert.equal(f.p().application_state,'draft');
 f.actAs(f.member);assert.equal((await f.invoke({action:'submit'})).status,400);assert.equal(f.p().status,'pending');
});
test('approval interrupted while synchronizing access is safely resumable',async()=>{
 const f=fixture();const {d}=f.proof();await f.invoke({action:'submit'});f.failures.User=true;
 assert.equal((await decision(f,'approve',{reviewed_diploma_ids:[d.id]})).status,500);assert.equal(f.member.member_access_approved,false);
 f.actAs(f.member);assert.equal((await f.invoke({stage_id:'s'},'getStageTeam')).status,403);
 f.failures.User=false;assert.equal((await decision(f,'approve',{reviewed_diploma_ids:[d.id]})).status,200);assert.equal(f.member.member_access_approved,true);assert.equal(f.p().application_history.filter(e=>e.action==='approve').length,1);
});
test('ordinary administrative deletion cannot erase review history',async()=>{
 const f=fixture({status:'rejected'});f.reviewer.access_role='administrateur_membre';f.p().application_history=[{id:'refusal',action:'refuse',comment:'Conserver'}];f.actAs(f.reviewer);
 assert.equal((await f.invoke({action:'delete_profile',profile_id:'p'},'manageAccounts')).status,409);assert.equal(f.p().application_history[0].comment,'Conserver');
});

for(const order of [['BAFD','BAFA'],['BAFA','BAFD']])test('pending directeur saves both diplomas in order '+order.join(' then ')+' and can submit',async()=>{
 const f=fixture({role:'directeur'});
 for(const name of order){const {d}=f.proof(name);f.db.ProfileDiplome=f.db.ProfileDiplome.filter(row=>row.id!==d.id);const r=await f.invoke({action:'diplome_save',data:{category_id:d.category_id,document_id:d.document_id,rae_date:d.rae_date||null}});assert.equal(r.status,200);}
 assert.equal(currentDiplomas(f.db.ProfileDiplome).length,2);assert.equal(f.db.ProfileDiplome.some(d=>d.supersedes_id),false);assert.equal((await f.invoke({action:'submit'})).status,200);assert.equal(f.p().status,'pending');
});
test('profile edit without obsolete free-text field retains existing parcours verbatim',async()=>{
 const f=fixture();const text=f.p().parcours;assert.equal((await f.invoke({fields:{first_name:'Nouveau prénom'}},'updateMyProfile')).status,200);assert.equal(f.p().parcours,text);
});
