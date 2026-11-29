import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { load } from './backendLoader.mjs';
import { canAccountAction, adminRole } from '../base44/shared/accessRoles.js';

const levels = ['super_administrateur','administrateur_membre','administrateur_bureau','formateur','directeur'];
const account = (level, id = 'actor') => ({ id, email: id + '@example.test', role: level === 'super_administrateur' ? 'admin' : 'user', ...(level.startsWith('administrateur_') || level === 'super_administrateur' ? { access_role: level } : {}) });
function fixture(level, targetLevel = 'formateur', status = 'active', unowned = false) {
  const actor = account(level), target = account(targetLevel, 'target');
  const profile = { id:'targetProfile', owner_user_id:unowned ? null : target.id, email:target.email, business_role:['formateur','directeur'].includes(targetLevel) ? targetLevel : 'permanent', status, validation_status:status==='active'?'validated':'pending' };
  const own = { id:'ownProfile',owner_user_id:actor.id,status:'active' };
  const calls = [];
  const entities = {
    User: { get:async id => id === actor.id ? actor : id === target.id ? target : null,
      filter:async q => q.email ? [actor,target].filter(u=>u.email===q.email) : [actor,target],
      update:async (id,data) => { calls.push(['User.update',id,data]);Object.assign(id===target.id ? target : actor,data);return id===target.id ? target : actor; } },
    Profile: { get:async id => id===profile.id ? profile : null,
      filter:async q => [own,profile].filter(p=>p.owner_user_id===q.owner_user_id || q.email && p.email===q.email),
      update:async (id,data) => {calls.push(['Profile.update',id,data]);Object.assign(profile,data);return profile;},
      updateMany:async(q,op)=>{if(op.$set)Object.assign(profile,op.$set);if(op.$push){profile.application_history=[...(profile.application_history||[]),op.$push.application_history];calls.push(['Profile.update',profile.id,op.$set]);}return {success:true,updated:1};},
      delete:async id => calls.push(['Profile.delete',id]) },
    ProfileDiplome:{filter:async()=>[]},
    Notification: { create:async data=>calls.push(['Notification.create',data]) },
  };
  const svc = { entities, users:{inviteUser:async (...args)=>calls.push(['invite',...args])} };
  return { client:{ auth:{me:async()=>actor},entities,asServiceRole:svc },calls,actor,target,profile,fetch:async()=>{throw Error('unexpected network');} };
}
async function invoke(f, name, body) {
  const {default:handler} = await load('base44/functions/'+name+'/entry.ts',f);
  const r = await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(body)}));
  return {status:r.status,data:await r.json()};
}
for (const level of levels) {
  test(level+': unknown actions are denied',()=>assert.equal(canAccountAction(account(level),'bulk_override'),false));
  for(const action of ['set_admin_role','invite_admin','delete_profile','suspend','disable','bulk_suspend']) {
    if(level==='super_administrateur' && ['set_admin_role','invite_admin'].includes(action)) continue;
    test(level+': direct '+action+' cannot bypass policy',async()=>{
      const f=fixture(level,'administrateur_membre');
      const r=await invoke(f,'manageAccounts',{action,user_id:'target',profile_id:'targetProfile',access_role:'administrateur_bureau',email:'new@example.test'});
      assert.equal(r.status,403);assert.equal(f.calls.length,0);
    });
  }
  for(const targetLevel of levels) {
    test(level+' -> '+targetLevel+': direct suspension',async()=>{
      const f=fixture(level,targetLevel);
      const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',fields:{status:'suspended'}});
      const allowed=['super_administrateur','administrateur_membre'].includes(level);
      assert.equal(r.status,allowed?200:403);
      assert.equal(f.calls.some(c=>c[0]==='Profile.update'),allowed);
    });
    for(const action of ['validate','invalidate']) test(level+' -> '+targetLevel+': '+action,async()=>{
      const f=fixture(level,targetLevel);
      const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',action,fields:{},comment:'Pièces à corriger',expected_revision:0});
      const allowed=level!=='formateur'&&level!=='directeur'&&['formateur','directeur'].includes(targetLevel);
      assert.equal(r.status,allowed?200:403);
      assert.equal(f.profile.status,'active','validation must not suspend an active account');
      if(allowed)assert.equal(f.profile.validation_status,action==='validate'?'validated':'invalidated');
      else assert.equal(f.calls.length,0);
    });
    test(level+' -> '+targetLevel+': admin role assignment',async()=>{
      const f=fixture(level,targetLevel);
      const r=await invoke(f,'manageAccounts',{action:'set_admin_role',user_id:'target',access_role:'administrateur_bureau'});
      const allowed=level==='super_administrateur'&&targetLevel!=='super_administrateur';
      assert.equal(r.status,allowed?200:403);
      assert.equal(f.calls.some(c=>c[0]==='User.update'),allowed);
      if(allowed){assert.equal(f.target.role,'user');assert.equal(f.target.access_role,'administrateur_bureau');}
    });
  }
}
for(const level of ['super_administrateur','administrateur_membre','administrateur_bureau']){
  for(const fields of [{access_role:'super_administrateur'},{role:'admin'},{owner_user_id:'actor'},{deleted_at:'2026-01-01'},{status:'suspended',role:'admin'},{business_role:'permanent'}])test(level+': forged profile fields rejected '+JSON.stringify(fields),async()=>{
    const f=fixture(level);const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',fields});assert.equal(r.status,403);assert.equal(f.calls.length,0);
  });
}
test('bureau cannot suspend an administrator through an unowned profile/email',async()=>{
  const f=fixture('administrateur_bureau','administrateur_membre','active',true);f.profile.business_role='formateur';
  const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',fields:{status:'suspended'}});assert.equal(r.status,403);assert.equal(f.calls.length,0);
});
test('bureau cannot reactivate a suspended member through validation',async()=>{
  const f=fixture('administrateur_bureau','directeur','suspended');const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',action:'validate',fields:{}});assert.equal(r.status,403);assert.equal(f.profile.status,'suspended');
});
test('bureau invalidates a pending request without rejecting the account',async()=>{
  const f=fixture('administrateur_bureau','formateur','pending');const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',action:'invalidate',fields:{},comment:'Pièces à corriger',expected_revision:0});assert.equal(r.status,200);assert.equal(f.profile.status,'pending');assert.equal(f.profile.validation_status,'invalidated');
});
test('bureau cannot validate a pending request without submitted diplomas',async()=>{
  const f=fixture('administrateur_bureau','directeur','pending');const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',action:'validate',fields:{},expected_revision:0});assert.equal(r.status,400);assert.equal(f.profile.status,'pending');
});
test('bureau cannot modify an administrator even through ordinary fields',async()=>{
  const f=fixture('administrateur_bureau','administrateur_membre');const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',fields:{email:'changed@example.test'}});assert.equal(r.status,403);assert.equal(f.calls.length,0);
});
test('member retains ordinary member-profile editing',async()=>{
  const f=fixture('administrateur_membre','directeur');const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',fields:{phone:'123'}});assert.equal(r.status,200);
});
test('no access from business role alone or unknown administrative role',()=>{
  assert.equal(adminRole({id:'x',role:'user',business_role:'permanent'}),null);assert.equal(adminRole({id:'x',role:'user',access_role:'typo'}),null);
});

test('bureau cannot disable an administrator through self-account deletion',async()=>{
  const f=fixture('administrateur_bureau');
  const r=await invoke(f,'deleteMyAccount',{});
  assert.equal(r.status,403);assert.equal(f.calls.length,0);
});
test('technical admin without an explicit access level gets no application role',()=>{
  assert.equal(adminRole({id:'legacy',role:'admin'}),null);
  assert.equal(canAccountAction({id:'legacy',role:'admin'},'list_admins'),false);
});
test('super administrator invitation alone never grants an administrative role',async()=>{
  const f=fixture('super_administrateur');
  const r=await invoke(f,'manageAccounts',{action:'invite_admin',email:'new@example.test',access_role:'administrateur_bureau'});
  assert.equal(r.status,200);assert.equal(r.data.role_assignment_required,true);
  assert.deepEqual(f.calls,[['invite','new@example.test','user']]);
});
test('bureau cannot smuggle a suspension through a validation payload',async()=>{
  const f=fixture('administrateur_bureau','directeur');
  const r=await invoke(f,'updateMemberProfile',{profile_id:'targetProfile',action:'validate',fields:{status:'suspended'}});
  assert.equal(r.status,403);assert.equal(f.calls.length,0);
});

test('client and server permission functions are identical',async()=>{
  assert.equal(await readFile(new URL('../base44/shared/accessRoles.js',import.meta.url),'utf8'),await readFile(new URL('../src/lib/accessRoles.js',import.meta.url),'utf8'));
});
test('User access_role is locked against direct self/bulk updates by app administrators',async()=>{
  const schema=JSON.parse(await readFile(new URL('../base44/entities/User.jsonc',import.meta.url),'utf8'));
  assert.deepEqual(schema.properties.access_role.rls.update,{user_condition:{'data.access_role':'super_administrateur'}});
});
test('Profile direct creates, updates, deletes and bulk operations are closed to subordinate app roles',async()=>{
  const schema=JSON.parse(await readFile(new URL('../base44/entities/Profile.jsonc',import.meta.url),'utf8'));
  for(const op of ['create','update','delete'])assert.deepEqual(schema.rls[op],{user_condition:{'data.access_role':'super_administrateur'}});
});
