import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {JSDOM} from 'jsdom';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';
import * as conditions from '../src/lib/formConditions.js';
const config=JSON.parse(await readFile(new URL('./fixtures/manualRegistrationForm.json',import.meta.url),'utf8'));
const dom=new JSDOM('<div></div>',{url:'https://example.test/inscriptions'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');const {Simulate}=await import('react-dom/test-utils');const {act}=React;
const jsx=jsxRuntime.jsx,copy=v=>JSON.parse(JSON.stringify(v));
async function fixture(){
 const calls=[],toasts=[];let serial=0;
 const stage={id:'s',price:459,code:'TEST',type:'BAFA',subtype:'BAFA Formation Générale',start_date:'2027-01-01',is_open:true};
 const api={functions:{invoke:async(name,body)=>{
  calls.push(copy({name,...body}));if(body.action==='upload_session')return {data:{session_id:'12345678-1234-4234-8234-123456789abc'}};
  if(name==='adminInscription')return {data:{inscription:{id:'new',reference:'INS-TEST'}}};
  return {data:{ok:true}};
 }}};
 const MockFile=props=>jsx('button',{type:'button','data-file-field':props.field.id,disabled:props.disabled,onClick:async()=>{props.onBusyChange?.(true);await props.ensureSession();props.onChange([{id:'upload-'+props.field.id,name:'piece.pdf',size:10}]);props.onBusyChange?.(false);},children:props.value.length?'Pièce ajoutée':'Ajouter la pièce'});
 const wrap=({children})=>jsx('div',{children});
 const overrides={
  react:React,'react/jsx-runtime':jsxRuntime,'@/api/base44Client':{base44:api},
  '@/lib/useCollection':{useCollection:name=>({items:name==='InscriptionForm'?[config]:['card','card3x','cash','structure','aid'].map(key=>({id:key,key,label:key,is_active:true})),loading:false,error:null})},
  '@/components/ui/dialog':Object.fromEntries(['Dialog','DialogContent','DialogHeader','DialogTitle','DialogFooter'].map(k=>[k,wrap])),
  '@/components/ui/button':{Button:({variant,size,...props})=>jsx('button',props)},
  '@/components/ui/input':{Input:'input'},'@/components/ui/label':{Label:'label'},'@/components/ui/textarea':{Textarea:'textarea'},
  '@/components/ui/use-toast':{useToast:()=>({toast:message=>toasts.push(message)})},
  '@/lib/format':{formatDateShort:v=>v,formatEUR:n=>n+' €'},
  '@/lib/formConditions':conditions,
  '@/components/inscriptions/FormFileField':{default:MockFile},
  '@/components/inscriptions/SignaturePad':{default:()=>jsx('div',{'data-signature':true})},
 };
 const source=await readFile(new URL('../src/components/inscriptions/NewInscriptionDialog.jsx',import.meta.url),'utf8'),code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const context=vm.createContext({crypto:webcrypto,window:dom.window,Intl,Date,console,File:dom.window.File,fetch:()=>{throw Error('No external payments');}});
 const module=new vm.SourceTextModule(code,{context});await module.link(name=>{const exp=overrides[name];if(!exp)throw Error('Unexpected import '+name);return new vm.SyntheticModule(Object.keys(exp),function(){for(const[k,v]of Object.entries(exp))this.setExport(k,v);},{context});});await module.evaluate();
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 await act(async()=>root.render(jsx(module.namespace.default,{open:true,onClose:()=>{},stages:[stage],onCreated:()=>{}})));
 const change=async(selector,value)=>{const el=host.querySelector(selector);assert.ok(el,selector);await act(async()=>Simulate.change(el,{target:{value}}));};
 const choose=async(method,birth='2000-01-01')=>{await change('#stage','s');await change('#birth_date',birth);await change('#payment_method',method);};
 const ids=()=>[...host.querySelectorAll('[data-field-id]')].map(e=>e.getAttribute('data-field-id'));
 const fill=async()=>{
  for(const [key,value]of Object.entries({first_name:'Test',last_name:'Stagiaire',email:'test@example.test',phone:'0100000000'}))await change('#'+key,value);
  for(const field of config.fields){
   const container=host.querySelector('[data-field-id="'+field.id+'"]');if(!container)continue;
   if(['file','signature'].includes(field.type))continue;
   if(field.type==='radio'){
    const option=field.options.includes('Non')?'Non':field.options[0],input=[...container.querySelectorAll('input')].find(i=>i.value===option);await act(async()=>Simulate.change(input));
   }else if(field.type==='agreement'){await act(async()=>Simulate.change(container.querySelector('input'),{target:{checked:true}}));}
   else{const input=container.querySelector('input,textarea,select');if(input)await act(async()=>Simulate.change(input,{target:{value:field.type==='email'?'contact@example.test':field.type==='tel'?'0100000000':'Information test'}}));}
  }
  for(const button of host.querySelectorAll('[data-file-field]'))await act(async()=>{button.click();await new Promise(r=>setTimeout(r,0));});
 };
 const submit=async()=>{await act(async()=>{host.querySelector('button[type="submit"]').click();await new Promise(r=>setTimeout(r,0));});};
 const close=async()=>{await act(async()=>root.unmount());host.remove();};
 return {stage,host,calls,toasts,choose,change,ids,fill,submit,close};
}
for(const method of ['card','card3x','cash'])test(method+': actual manual form displays same public questions, amount entry and no automatic checkout',async()=>{
 const f=await fixture();try{
  await f.choose(method);const expected=conditions.resolveForm(config,{values:{},payment_method:method,stage:f.stage,birth_date:'2000-01-01'});
  assert.deepEqual(f.ids().sort(),config.fields.filter(field=>!conditions.STATIC_FIELD_IDS.includes(field.id)&&expected.visible[field.id]!==false).map(field=>field.id).sort());
  assert.equal(f.host.querySelector('#manual-f1795262118672'),null);assert.equal(f.host.querySelector('#manual-f1795262152478'),null);
  await f.change('#amount_paid','100');assert.match(f.host.textContent,/100 € \/ 459 €/);await f.fill();await f.submit();
  const saved=f.calls.find(c=>c.name==='adminInscription');assert.ok(saved,JSON.stringify(f.toasts));assert.equal(saved.amount_paid,100);assert.equal(saved.contract_amount,undefined);assert.equal(saved.payment_method,method);assert.ok(saved.answers.f1795261979643);assert.ok(saved.files.jf119);
  assert.equal(f.calls.some(c=>/stripe|payment/i.test(c.name)),false);
 }finally{await f.close();}
});
test('association and aid conditional questions switch without retaining hidden answers',async()=>{
 const f=await fixture();try{
  await f.choose('structure');assert.ok(f.host.querySelector('#manual-f1795262118672'));assert.equal(f.host.querySelector('#manual-f1795262152478'),null);
  await f.change('#manual-f1795262118672','Ancienne structure');
  await f.change('#payment_method','aid');assert.equal(f.host.querySelector('#manual-f1795262118672'),null);assert.ok(f.host.querySelector('[data-field-id="f1795262152478"]'));assert.ok(f.host.querySelector('[data-file-field="jf140"]'));
  await f.change('#payment_method','cash');assert.equal(f.host.querySelector('[data-file-field="jf140"]'),null);await f.fill();await f.submit();
  const saved=f.calls.find(c=>c.name==='adminInscription');assert.ok(saved,JSON.stringify(f.toasts));assert.equal(saved.answers.f1795262118672,undefined);assert.equal(saved.answers.f1795262152478,undefined);assert.equal(saved.files.jf140,undefined);
 }finally{await f.close();}
});
test('minor parental authorization appears and adult hides it in actual manual form',async()=>{
 const f=await fixture();try{
  await f.choose('card','2010-01-02');assert.ok(f.host.querySelector('[data-file-field="jf90"]'));assert.ok(f.host.querySelector('[data-field-id="jf90"]').textContent.includes('*'));
  await f.change('#birth_date','2000-01-01');assert.equal(f.host.querySelector('[data-file-field="jf90"]'),null);
 }finally{await f.close();}
});
