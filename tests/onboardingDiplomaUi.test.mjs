import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {JSDOM} from 'jsdom';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';
import {newDiplomaDraft,nextRequiredCategory} from '../src/lib/memberDiplomaDraft.js';

const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test/profil'});
globalThis.window=dom.window;globalThis.document=dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');
const {act,Simulate}=await import('react-dom/test-utils');
const categories=[{id:'bafa',name:'BAFA'},{id:'bafd',name:'BAFD',requires_rae:true}];
const copy=v=>JSON.parse(JSON.stringify(v));
async function fixture({failSave=false}={}){
 const calls=[],rows=[];let serial=0;
 const api={
  entities:{DiplomeCategory:{list:async()=>categories}},
  functions:{invoke:async(name,body)=>{
   calls.push(copy({name,...body}));
   if(body.action==='get')return {data:{profile:{id:'p',business_role:'directeur',status:'pending'},requirements:['BAFA','BAFD'],diplomas:copy(rows),journeys:[],can_review:false}};
   if(body.action==='upload')return {data:{document_id:'document-'+(++serial)}};
   if(body.action==='diplome_save'){
    if(failSave)throw Error('Enregistrement temporairement indisponible');
    const row={...copy(body.data),id:'diploma-'+(++serial)};rows.push(row);return {data:{ok:true}};
   }
   return {data:{ok:true}};
  }}
 };
 const dir=await mkdtemp(join(tmpdir(),'diploma-ui-'));
 const source=await readFile(new URL('../src/components/MemberDossierPanel.jsx',import.meta.url),'utf8');
 const file=join(dir,'panel.mjs');await writeFile(file,ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
 class Reader{readAsDataURL(){this.result='data:application/pdf;base64,JVBERi0xLjQ=';queueMicrotask(()=>this.onload());}}
 const context=vm.createContext({crypto:webcrypto,FileReader:Reader,window:dom.window,Intl,Date,console});
 const overrides={
  react:React,'react/jsx-runtime':jsxRuntime,
  '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:async()=>{}})},
  '@/api/base44Client':{base44:api},
  '@/lib/memberDiplomaDraft':{newDiplomaDraft,nextRequiredCategory},
  '@/components/ui/button':{Button:({variant,size,...props})=>jsxRuntime.jsx('button',props)},
  '@/components/ui/input':{Input:'input'},'@/components/ui/label':{Label:'label'},'@/components/ui/textarea':{Textarea:'textarea'},
 };
 const module=new vm.SourceTextModule(await readFile(file,'utf8'),{context});
 await module.link(specifier=>{
  const values=overrides[specifier];if(!values)throw Error('Unexpected import '+specifier);
  return new vm.SyntheticModule(Object.keys(values),function(){for(const[k,v]of Object.entries(values))this.setExport(k,v);},{context});
 });
 await module.evaluate();
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 await act(async()=>{root.render(jsxRuntime.jsx(module.namespace.default,{}));await new Promise(r=>setTimeout(r,0));});
 const change=async(selector,value)=>{const input=host.querySelector(selector);assert.ok(input,selector);await act(async()=>{Simulate.change(input,{target:{value}});});};
 const upload=async()=>{
  const input=host.querySelector('input[type="file"]');assert.ok(input);
  await act(async()=>{Simulate.change(input,{target:{files:[{name:'diplomes.pdf',type:'application/pdf',size:8}]}});await new Promise(r=>setTimeout(r,0));});return input;
 };
 const submit=async()=>{await act(async()=>{host.querySelector('form button[type="submit"]').click();await new Promise(r=>setTimeout(r,0));});};
 const close=async()=>{await act(async()=>root.unmount());host.remove();await rm(dir,{recursive:true,force:true});};
 return {host,calls,rows,change,upload,submit,close};
}
test('real form adds BAFD then BAFA with same filename, independent inputs and documents',async()=>{
 const f=await fixture();try{
  await f.change('#diploma-category','bafd');await f.change('input[type="date"]','2099-12-31');
  const firstInput=await f.upload();await f.submit();
  assert.equal(f.rows.length,1);assert.equal(f.rows[0].category_id,'bafd');
  assert.equal(f.host.querySelector('#diploma-category').value,'bafa','next required diploma is suggested');
  assert.notEqual(f.host.querySelector('input[type="file"]'),firstInput,'file input remounted for second upload');
  assert.ok(!f.host.querySelector('form input[type="date"]'),'BAFD RAE does not block adding BAFA');
  assert.equal(f.host.querySelector('form button[type="submit"]').disabled,true,'fresh proof required');
  await f.upload();await f.submit();
  const saves=f.calls.filter(c=>c.action==='diplome_save');
  assert.equal(saves.length,2);assert.equal(saves[0].id,undefined);assert.equal(saves[1].id,undefined);
  assert.deepEqual(f.rows.map(d=>d.category_id),['bafd','bafa']);assert.notEqual(saves[0].data.document_id,saves[1].data.document_id);
  assert.equal(f.rows[0].rae_date,'2099-12-31');
 }finally{await f.close();}
});
test('real form adds BAFA then BAFD and enforces RAE without replacing BAFA',async()=>{
 const f=await fixture();try{
  await f.change('#diploma-category','bafa');await f.upload();await f.submit();
  assert.equal(f.host.querySelector('#diploma-category').value,'bafd');await f.upload();await f.submit();
  assert.equal(f.rows.length,1,'missing RAE blocked by native validation');
  await f.change('input[type="date"]','2099-12-31');await f.submit();assert.deepEqual(f.rows.map(d=>d.category_id),['bafa','bafd']);
 }finally{await f.close();}
});
test('editing one diploma cannot silently turn it into the other required diploma',async()=>{
 const f=await fixture();try{
  await f.change('#diploma-category','bafd');await f.change('input[type="date"]','2099-12-31');await f.upload();await f.submit();
  const edit=[...f.host.querySelectorAll('button')].find(b=>b.textContent==='Remplacer / corriger');
  await act(async()=>edit.click());assert.equal(f.host.querySelector('#diploma-category').disabled,true);
  const add=[...f.host.querySelectorAll('button')].find(b=>b.textContent==='Ajouter le BAFA');
  await act(async()=>add.click());assert.equal(f.host.querySelector('#diploma-category').disabled,false);assert.equal(f.host.querySelector('#diploma-category').value,'bafa');
  await f.upload();await f.submit();assert.equal(f.calls.filter(c=>c.action==='diplome_save').at(-1).id,undefined);assert.equal(f.rows[0].category_id,'bafd');
 }finally{await f.close();}
});
test('failed save keeps the current diploma draft and displays its error',async()=>{
 const f=await fixture({failSave:true});try{
  await f.change('#diploma-category','bafd');await f.change('input[type="date"]','2099-12-31');const input=await f.upload();await f.submit();
  assert.equal(f.rows.length,0);assert.equal(f.host.querySelector('#diploma-category').value,'bafd');assert.equal(f.host.querySelector('input[type="file"]'),input);assert.match(f.host.textContent,/temporairement indisponible/);
 }finally{await f.close();}
});
test('switching category clears the previous diploma proof and RAE',async()=>{
 const f=await fixture();try{
  await f.change('#diploma-category','bafd');await f.change('input[type="date"]','2099-12-31');const input=await f.upload();
  await f.change('#diploma-category','bafa');assert.notEqual(f.host.querySelector('input[type="file"]'),input);assert.equal(f.host.querySelector('form button[type="submit"]').disabled,true);
  await f.upload();await f.submit();assert.equal(f.rows[0].rae_date,'');assert.equal(f.rows[0].category_id,'bafa');
 }finally{await f.close();}
});
