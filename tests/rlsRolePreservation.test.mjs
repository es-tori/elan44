import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const before = JSON.parse(await readFile(new URL('./fixtures/rlsBeforeRoles.json',import.meta.url),'utf8'));
const at = (obj,path) => path.replace(/^data\./,'').split('.').reduce((v,k)=>v?.[k],obj);
function match(rule,user,record) {
  if(rule===false)return false;
  if(!rule||rule===true)return true;
  if(rule.$or)return rule.$or.some(r=>match(r,user,record));
  if(rule.$and)return rule.$and.every(r=>match(r,user,record));
  if(rule.$nor)return !rule.$nor.some(r=>match(r,user,record));
  if(rule.user_condition)return Object.entries(rule.user_condition).every(([k,v])=>at(user,k)===v);
  const value=v=>typeof v==='string'&&v.startsWith('{{user.')?at(user,v.slice(7,-2)):v;
  return Object.entries(rule).every(([k,v])=>{
    const actual=at(record,k);
    if(v&&typeof v==='object') {
      if(v.$in)return v.$in.map(value).includes(actual);
      if(v.$ne!==undefined)return actual!==value(v.$ne);
      if(v.$exists!==undefined)return (actual!==undefined)===v.$exists;
      if(v.$nin)return !v.$nin.map(value).includes(actual);
      throw Error('Uncovered RLS operator '+JSON.stringify(v));
    }
    return actual===value(v);
  });
}
for(const [path,old] of Object.entries(before)) {
  if(path.endsWith('/User.jsonc'))continue;
  const current=JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8')).rls;
  test(path+': preserves all non-administrator and public grants',()=>{
    for(const user of [{},{id:'owner',email:'owner@example.test',role:'user',member_access_approved:true},{id:'other',email:'other@example.test',role:'user',member_access_approved:true}])
    for(const record of [{},{id:'r',created_by_id:'owner',owner_user_id:'owner',recipient_id:'owner',status:'active',is_open:true},{id:'r2',created_by_id:'other',owner_user_id:'other',status:'pending',is_open:false}])
    for(const op of ['read','create','update','delete']) {
      if(path.endsWith('/Profile.jsonc')&&op!=='read') {assert.equal(match(current[op],user,record),false);continue;}
      assert.equal(match(current[op],user,record),match(old[op],user,record),op+' '+JSON.stringify(user));
    }
  });
  if(!path.endsWith('/Profile.jsonc')&&!path.endsWith('/ProfileDiplome.jsonc'))test(path+': member and bureau retain existing administrative grants only',()=>{
    for(const role of ['super_administrateur','administrateur_membre','administrateur_bureau'])
    for(const record of [{},{created_by_id:'different',owner_user_id:'different',status:'active',is_open:false}])
    for(const op of ['read','create','update','delete']){
      if(path.endsWith('/ProfileInternalNote.jsonc')&&['create','update'].includes(op)){assert.equal(match(current[op],{id:'actor',role:'user',access_role:role},record),role==='super_administrateur','confidential writes use checked backend');continue;}
      assert.equal(match(current[op],{id:'actor',role:'user',member_access_approved:true,access_role:role},record),match(old[op],{id:'actor',role:'admin'},record),role+' '+op);
    }
  });
}
