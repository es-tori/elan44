import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ts from 'typescript';
import * as jsxRuntime from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {load} from './backendLoader.mjs';

const SECRET='CONFIDENTIEL-CANARY-NE-PAS-DIVULGUER';
const levels=['super_administrateur','administrateur_membre','administrateur_bureau'];
const user=level=>({id:'actor',role:level==='technical_admin'?'admin':'user',...(levels.includes(level)?{access_role:level}:{}),business_role:level==='directeur'?'directeur':level==='permanent'?'permanent':'formateur'});
const clone=v=>JSON.parse(JSON.stringify(v));
function fixture(level='formateur',status='active'){
 const actor=user(level),calls=[];
 const p={id:'p',owner_user_id:'actor',status};
 const notes=[{id:'n',profile_id:'p',note:SECRET,author_id:'original-author',created_date:'2026-01-01T10:00:00Z',updated_date:'2026-01-01T10:00:00Z'}];
 const parts=[{id:'f',profile_id:'p',f2f_id:'s',attended:true,note:SECRET,note_history:[{previous_note:SECRET}],added_date:'2026-01-01',updated_date:'2026-01-01T10:00:00Z',private_future_field:SECRET}];
 const events=[],db={notes,parts};
 const matches=(row,q)=>Object.entries(q).every(([k,v])=>k==='$or'?v.some(x=>matches(row,x)):v&&typeof v==='object'&&'$exists'in v?(row[k]!==undefined)===v.$exists:row[k]===v);
 const table=rows=>({
  filter:async(q,sort,limit=200,skip=0)=>clone(rows.filter(r=>matches(r,q)).slice(skip,skip+limit)),
  get:async id=>{const row=rows.find(r=>r.id===id);if(!row)throw {status:404};return clone(row);},
  create:async data=>{calls.push(['create',clone(data)]);const r={id:'new',created_date:'2026-11-29T00:00:00Z',...clone(data)};rows.push(r);return clone(r);},
  updateMany:async(q,op)=>{calls.push(['updateMany',clone(q),clone(op)]);const rowsToUpdate=rows.filter(r=>matches(r,q));for(const r of rowsToUpdate){Object.assign(r,clone(op.$set));if(op.$push)for(const[k,v]of Object.entries(op.$push))(r[k]||=[]).push(clone(v));}return {success:true,updated:rowsToUpdate.length};}
 });
 const entities={
  Profile:{filter:async()=>[p],get:async()=>({id:'p',business_role:'formateur'})},
  ProfileInternalNote:table(notes),F2fParticipant:table(parts),
  F2fSession:{filter:async()=>[{id:'s',type:'initiale',level:1,session_date:'2026-01-01',program:'Programme public',status:'active',private_note:SECRET}]},
 };
 const client={auth:{me:async()=>actor},entities,asServiceRole:{entities,integrations:new Proxy({}, {get:()=>{events.push('integration');throw Error('Unexpected notification/email');}})}};
 return {actor,p,calls,db,events,client,fetch:async()=>{throw Error('Unexpected network');}};
}
async function invoke(f,name,body={}){
 const {default:handler}=await load('base44/functions/'+name+'/entry.ts',f);
 const response=await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(body)}));
 return {status:response.status,data:await response.json()};
}
for(const level of ['formateur','directeur','permanent','technical_admin','unknown'])test(level+': personal F2F response omits note/history and unknown private fields',async()=>{
 const f=fixture(level),r=await invoke(f,'getMyF2fHistory');
 assert.equal(r.status,200);assert.equal(r.data.items[0].attended,true);assert.equal(r.data.items[0].session.program,'Programme public');
 assert.equal('note'in r.data.items[0],false);assert.equal('note_history'in r.data.items[0],false);assert.equal(JSON.stringify(r.data).includes(SECRET),false);
});
for(const body of [{profile_id:'p'},{profile_id:'other'},{profile_id:{$ne:null},fields:['note','note_history']},{search:SECRET,include_notes:true},{export:true,format:'csv',fields:['*']},{download:'notes.json'}])test('member cannot obtain comments with forged query/export '+JSON.stringify(body),async()=>{
 const r=await invoke(fixture('formateur'),'getMyF2fHistory',body);assert.ok([200,403].includes(r.status));assert.equal(JSON.stringify(r.data).includes(SECRET),false);
});
for(const level of ['formateur','directeur','permanent','technical_admin','unknown'])for(const action of ['list','create','update','f2f_update','search','export','download'])test(level+': direct confidential API '+action+' denied',async()=>{
 const f=fixture(level),r=await invoke(f,'confidentialNotes',{action,profile_id:'p',id:'n',note:'Replacement',expected_note:SECRET,search:SECRET});
 assert.equal(r.status,403);assert.equal(JSON.stringify(r.data).includes(SECRET),false);assert.equal(f.calls.length,0);assert.equal(f.db.notes[0].note,SECRET);
});
for(const level of levels)test(level+': bureau reads and edits both kinds of confidential comments with history',async()=>{
 const f=fixture(level);
 const response=await invoke(f,'getMyF2fHistory',{profile_id:'p'});assert.equal(response.status,200);assert.equal(response.data.items[0].note,SECRET);
 const found=await invoke(f,'confidentialNotes',{action:'list',profile_id:'p'});assert.equal(found.status,200);assert.equal(found.data.items[0].note,SECRET);
 const edited=await invoke(f,'confidentialNotes',{action:'update',id:'n',expected_note:SECRET,note:'Note corrigée',author_id:'forged'});
 assert.equal(edited.status,200);const n=f.db.notes[0];assert.equal(n.author_id,'original-author');assert.equal(n.created_date,'2026-01-01T10:00:00Z');assert.equal(n.history[0].previous_note,SECRET);assert.equal(n.updated_by,'actor');assert.ok(Date.parse(n.edited_at));assert.equal(n.history[0].actor_id,'actor');
 const f2f=await invoke(f,'confidentialNotes',{action:'f2f_update',id:'f',expected_note:SECRET,note:'Commentaire corrigé'});
 assert.equal(f2f.status,200);assert.equal(f.db.parts[0].note_history[1].previous_note,SECRET);assert.equal(f.db.parts[0].note_updated_by,'actor');assert.deepEqual(f.events,[]);
});
for(const level of levels)test(level+': confidential note creation records actual author without mail/notification',async()=>{
 const f=fixture(level);const r=await invoke(f,'confidentialNotes',{action:'create',profile_id:'p',note:'Nouvelle note',author_id:'forged',created_date:'2000-01-01'});
 assert.equal(r.status,200);assert.equal(f.db.notes[1].author_id,'actor');assert.notEqual(f.db.notes[1].created_date,'2000-01-01');assert.equal(JSON.stringify(r.data).includes('Nouvelle note'),false);assert.deepEqual(f.events,[]);
});
test('suspended administrators and anonymous callers cannot access confidential endpoints',async()=>{
 const f=fixture('administrateur_bureau','suspended');assert.equal((await invoke(f,'confidentialNotes',{action:'list',profile_id:'p'})).status,403);
 f.client.auth.me=async()=>null;assert.equal((await invoke(f,'confidentialNotes',{action:'list',profile_id:'p'})).status,401);assert.equal(f.calls.length,0);
});
test('stale and concurrent edits cannot erase previous notes or history',async()=>{
 const f=fixture('administrateur_bureau');
 const a=await invoke(f,'confidentialNotes',{action:'update',id:'n',note:'First correction',expected_note:SECRET});assert.equal(a.status,200);
 const b=await invoke(f,'confidentialNotes',{action:'update',id:'n',note:'Stale correction',expected_note:SECRET});assert.equal(b.status,409);assert.equal(f.db.notes[0].note,'First correction');assert.equal(f.db.notes[0].history.length,1);
});
test('SDK errors never echo confidential payloads to API clients',async()=>{
 const f=fixture('administrateur_bureau');f.client.asServiceRole.entities.ProfileInternalNote.create=async()=>{throw Error(SECRET);};
 const r=await invoke(f,'confidentialNotes',{action:'create',profile_id:'p',note:SECRET});assert.equal(r.status,500);assert.equal(JSON.stringify(r.data).includes(SECRET),false);
});
function permits(rule,actor){
 if(rule.$or)return rule.$or.some(r=>permits(r,actor));
 if(rule.user_condition)return Object.entries(rule.user_condition).every(([k,v])=>actor[k.replace(/^data\./,'')]===v);
 return false;
}
for(const name of ['ProfileInternalNote','F2fParticipant'])test(name+': direct reads, ID lookup, list, search, aggregate and platform export require explicit bureau role',async()=>{
 const schema=JSON.parse(await readFile(new URL('../base44/entities/'+name+'.jsonc',import.meta.url),'utf8'));
 for(const level of ['formateur','directeur','permanent','technical_admin','unknown'])for(const operation of ['get','list','search','aggregate','export','download']){
  assert.equal(permits(schema.rls.read,user(level)),false,level+' '+operation);
  assert.equal(permits(schema.properties.note.rls.read,user(level)),false);
 }
 for(const level of levels){assert.equal(permits(schema.rls.read,user(level)),true);assert.equal(permits(schema.properties.note.rls.read,user(level)),true);}
 for(const op of ['create','update','delete'])for(const level of ['formateur','directeur','permanent','technical_admin','unknown'])assert.equal(permits(schema.rls[op],user(level)),false);
});
for(const level of ['formateur','directeur',...levels])test(level+': actual shared history component prevents note display to members, including mobile',async()=>{
 const source=await readFile(new URL('../src/components/MemberF2fHistory.jsx',import.meta.url),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const dir=await mkdtemp(join(tmpdir(),'confidential-ui-')),file=join(dir,'history.mjs');
 await writeFile(file,compiled);
 try{
  let state=0;
  const items=[{participation_id:'f',attended:true,note:SECRET,session:{type:'initiale',level:1,session_date:'2026-01-01'}}];
  const modules={
   'react/jsx-runtime':jsxRuntime,
   react:{useEffect:()=>{},useState:()=>[state++===0?items:null,()=>{}]},
   '@/lib/AuthContext':{useAuth:()=>({user:user(level)})},
   '@/lib/roles':{isAdmin:u=>levels.includes(u.access_role)},
   '@/api/base44Client':{base44:{}},
   '@/lib/format':{formatDateShort:v=>v},
   'lucide-react':{GraduationCap:()=>null,Check:()=>null},
   '@/components/PrivateFileLink':{default:()=>null},
  };
  const {default:Component}=await load(file,{modules});const html=renderToStaticMarkup(jsxRuntime.jsx(Component,{}));
  assert.equal(html.includes(SECRET),levels.includes(level));assert.ok(html.includes('Présent'));
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('confidential sources have no notification, mail, export or audit content propagation',async()=>{
 const handler=await readFile(new URL('../base44/functions/confidentialNotes/entry.ts',import.meta.url),'utf8');
 assert.equal(/\.SendEmail\(|sendGmail\(|Notification\.create\(|AuditLog\.create\(/.test(handler),false);
 const layout=await readFile(new URL('../src/components/AppLayout.jsx',import.meta.url),'utf8');assert.ok(layout.includes("'/formateurs'"));assert.ok(layout.includes('if (adminOnly)'));
 const page=await readFile(new URL('../src/pages/Formateurs.jsx',import.meta.url),'utf8');assert.ok(page.includes('Notes confidentielles'));assert.ok(!page.includes('Notes internes'));assert.ok(page.includes('if(!isAdmin(user))return'));
});

for(const role of ['formateur','directeur'])for(const status of ['pending','rejected'])test(role+' '+status+': own F2F history accessible during onboarding without confidential comments',async()=>{
 const f=fixture(role,status);const r=await invoke(f,'getMyF2fHistory');assert.equal(r.status,200);assert.equal(r.data.items.length,1);assert.equal(JSON.stringify(r.data).includes(SECRET),false);assert.equal((await invoke(f,'getMyF2fHistory',{profile_id:'other'})).status,403);assert.equal((await invoke(f,'confidentialNotes',{action:'list',profile_id:'p'})).status,403);
});
