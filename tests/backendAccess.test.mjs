import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
import { webcrypto, createHmac } from 'node:crypto';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const admins = ['adminInscription','githubSyncPrs','inscriptionActions','paymentAttemptReview','relanceInscriptions','stripeStatus','updateMemberProfile','writeAuditLog'];
const members = ['deleteMyAccount','ensureMyProfile','getMyF2fHistory','getStageTeam','memberRecords','signDocument','stageFrais','stageFraisJustificatif','updateMyProfile'];
const entries = [...admins, ...members, 'publicInscription','stripePayment','inscriptionFiles','invoiceDownload'];
const token = 'b61bf77c-1eee-4e23-b999-4a8c55db0280';
const dossier = { id:'d1', reference:'INS-TEST', email:'owner@example.test', access_token:token, stage_id:'s1', contract_amount:100, amount_paid:20, answers:{} };

function fixture({ user = null, authThrows = false, record = dossier, rateFails = false, profileStatus = 'active' } = {}) {
  const calls = [];
  const sessions = [];
  const profile = { id:'p1', owner_user_id:user?.id, first_name:'Test', last_name:'Member', status:profileStatus };
  const entities = new Proxy({}, { get: (_, entity) => new Proxy({}, { get: (_, method) => async (...args) => {
    calls.push({ entity, method, args });
    if (entity === 'RateLimit') {
      if (rateFails) throw new Error('counter store down');
      return method === 'filter' ? [{ id:'rl',count:1 }] : method === 'updateMany' ? { success:true,updated:1 } : { id:'rl' };
    }
    if (entity === 'InscriptionUploadSession') {
      if (method === 'create') { const row = { id:'us1', ...args[0] }; sessions.push(row); return row; }
      if (method === 'filter') return sessions.filter(s => s.session_id === args[0].session_id);
    }
    if (entity === 'Profile' && method === 'filter') return user ? [profile] : [];
    if (entity === 'Inscription' && method === 'filter') return record && Object.entries(args[0]).every(([k,v]) => record[k] === v) ? [{...record}] : [];
    if (entity === 'Inscription' && method === 'get') return record ? {...record} : null;
    if (entity === 'Inscription' && method === 'create') return { id:'created', ...args[0] };
    if (entity === 'Stage' && method === 'get') return { id:'s1',is_open:true,price:100,capacity:10 };
    if (entity === 'Stage' && method === 'updateMany') return {success:true,updated:1};
    if (method === 'filter' || method === 'list') return [];
    if (method === 'count') return 0;
    if (method === 'updateMany') return { success:true,updated:1 };
    return { id:'mock',...args[0] };
  } }) });
  const client = { auth:{ me:async () => { if(authThrows) throw {status:401}; return user; } }, entities,
    asServiceRole:{entities,connectors:{ getConnection:async () => ({accessToken:'fake'}) }} };
  const fetch = async (url, options) => {
    calls.push({entity:'fetch',method:'fetch',args:[String(url),options]});
    if(String(url) === 'https://api.stripe.com/v1/checkout/sessions') return Response.json({ id:'cs_test_newsession', url:'https://checkout.stripe.com/test-session' });
    if(String(url).startsWith('https://api.stripe.com/v1/checkout/sessions/')) {
      return Response.json({ id:'cs_test_12345678',client_reference_id:'d1' });
    }
    if(String(url).startsWith('https://gmail.googleapis.com/')) return Response.json({id:'mail'});
    throw new Error('Unexpected outgoing request');
  };
  return { calls,client,fetch,sessions };
}

async function load(path, f) {
  const context = vm.createContext({
    Response,Request,Headers,URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,
    crypto:webcrypto,fetch:f.fetch,AbortSignal,Buffer,btoa,atob,
    console:{log(){},warn(){},error(){}},setTimeout,clearTimeout,
  });
  const cache = new Map();
  const get = async id => {
    if(cache.has(id)) return cache.get(id);
    let module;
    if(id.startsWith('npm:@base44/sdk')) {
      module = new vm.SyntheticModule(['createClientFromRequest'], function(){this.setExport('createClientFromRequest',()=>f.client);},{context,identifier:id});
    } else if(id === 'base44:runtime') {
      module = new vm.SyntheticModule(['secrets'],function(){this.setExport('secrets',{get:key=>key === 'STRIPE_WEBHOOK_SECRET' ? '******' : '******'});},{context,identifier:id});
    } else if(id.startsWith('npm:jspdf')) {
      module = new vm.SyntheticModule(['jsPDF'],function(){this.setExport('jsPDF',class {});},{context,identifier:id});
    } else {
      module = new vm.SourceTextModule(await readFile(id,'utf8'),{context,identifier:id});
    }
    cache.set(id,module);
    return module;
  };
  const module = await get(resolve(root,path));
  await module.link((specifier, parent) => get(specifier.startsWith('.') ? resolve(dirname(parent.identifier),specifier) : specifier));
  await module.evaluate();
  return module.namespace;
}
async function call(name, body = {}, options = {}, reqOptions = {}) {
  const f = fixture(options);
  const {default:handler} = await load('base44/functions/'+name+'/entry.ts',f);
  const req = new Request('https://example.test/functions/'+name,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),...reqOptions});
  const response = await handler(req);
  return {f,response,data:await response.json()};
}
const privateEffects = f => f.calls.filter(c => c.entity !== 'RateLimit');
for (const name of [...admins,...members]) {
  for (const authThrows of [false,true]) test(name+': anonymous/expired credentials denied before data access ('+authThrows+')',async()=>{
    const {f,response} = await call(name,{}, {authThrows});
    assert.equal(response.status,401);
    assert.equal(privateEffects(f).length,0);
  });
}
for (const name of admins) test(name+': member cannot invoke admin operations',async()=>{
  const {f,response} = await call(name,{}, {user:{id:'u1',email:'member@example.test',role:'user'}});
  assert.equal(response.status,403); assert.equal(privateEffects(f).length,0);
});
for (const name of entries) test(name+': GET rejected without executing the handler',async()=>{
  const {f,response} = await call(name,{}, {},{method:'GET',body:undefined});
  assert.equal(response.status,405); assert.equal(f.calls.length,0);
});
for(const [name,action] of [['publicInscription','lookup'],['stripePayment','public_status'],['stripePayment','public_create_session'],['inscriptionFiles','list'],['invoiceDownload',undefined]]) {
  test(name+'/'+action+': missing token rejected',async()=>{
    const {f,response} = await call(name,{action,reference:dossier.reference,email:dossier.email});
    assert.equal(response.status,403);
    assert.equal(privateEffects(f).length,0);
  });
  test(name+'/'+action+': other dossier token denied',async()=>{
    const {response} = await call(name,{action,reference:dossier.reference,email:dossier.email,access_token:'c'.repeat(36)});
    assert.equal(response.status,403);
  });
  test(name+'/'+action+': filter injection denied before query',async()=>{
    const {f,response} = await call(name,{action,reference:{$ne:null},email:{$ne:null},access_token:token});
    assert.equal(response.status,400); assert.equal(privateEffects(f).length,0);
  });
}
test('valid anonymous dossier lookup keeps personal tracking available',async()=>{
  const {response,data} = await call('publicInscription',{action:'lookup',reference:dossier.reference,email:dossier.email,access_token:token});
  assert.equal(response.status,200); assert.equal(data.dossier.reference,dossier.reference);
  assert.equal(data.dossier.access_token,undefined); assert.equal(data.dossier.email,undefined);
});
test('legacy dossier no longer issues a token from reference/email alone',async()=>{
  const {f,response} = await call('publicInscription',{action:'lookup',reference:dossier.reference,email:dossier.email},{record:{...dossier,access_token:''}});
  assert.equal(response.status,403); assert.equal(privateEffects(f).length,0);
});
test('public payment status accepts the genuine dossier token',async()=>{
  const {response,data} = await call('stripePayment',{action:'public_status',reference:dossier.reference,email:dossier.email,access_token:token});
  assert.equal(response.status,200); assert.equal(data.amount_paid,20);
});
test('file listing accepts the genuine dossier token',async()=>{
  const {response,data} = await call('inscriptionFiles',{action:'list',reference:dossier.reference,email:dossier.email,access_token:token});
  assert.equal(response.status,200); assert.deepEqual(data.pieces,[]);
});
test('invoice with valid token proceeds to invoice lookup',async()=>{
  const {f,response} = await call('invoiceDownload',{reference:dossier.reference,access_token:token});
  assert.equal(response.status,404); assert.ok(f.calls.some(c=>c.entity === 'Invoice'));
});
test('deleted dossiers cannot be accessed with old links',async()=>{
  const {response} = await call('publicInscription',{action:'lookup',reference:dossier.reference,email:dossier.email,access_token:token},{record:{...dossier,deleted_at:'2026-01-01'}});
  assert.equal(response.status,403);
});
test('public Stripe return validates checkout session without requiring login',async()=>{
  const {response,data} = await call('stripePayment',{action:'public_status_by_session',session_id:'cs_test_12345678'});
  assert.equal(response.status,200); assert.equal(data.latest,null);
});
test('Stripe return rejects path injection',async()=>{
  const {f,response} = await call('stripePayment',{action:'public_status_by_session',session_id:'../../customers'});
  assert.equal(response.status,400); assert.ok(!f.calls.some(c=>c.entity==='fetch'));
});
test('invalid Stripe webhook is rejected without writes',async()=>{
  const {f,response} = await call('stripePayment',{}, {},{headers:{'stripe-signature':'t=1,v1=bad'}});
  assert.equal(response.status,400); assert.equal(f.calls.length,0);
});
test('real signed Stripe webhook is accepted without user login',async()=>{
  const body={id:'evt_test',type:'unhandled.test',data:{object:{}}};
  const timestamp=Math.floor(Date.now()/1000),raw=JSON.stringify(body);
  const signature=createHmac('sha256','******').update(timestamp+'.'+raw).digest('hex');
  const {response,data}=await call('stripePayment',body,{}, {headers:{'stripe-signature':'t='+timestamp+',v1='+signature}});
  assert.equal(response.status,200); assert.equal(data.received,true);
});
test('replayed Stripe webhook outside the time window is rejected',async()=>{
  const body={type:'unhandled.test',data:{object:{}}},timestamp=1;
  const signature=createHmac('sha256','******').update(timestamp+'.'+JSON.stringify(body)).digest('hex');
  const {response}=await call('stripePayment',body,{}, {headers:{'stripe-signature':'t='+timestamp+',v1='+signature}});
  assert.equal(response.status,400);
});
test('recovery never returns dossier data or token and only emails stored recipient',async()=>{
  const {f,response,data}=await call('publicInscription',{action:'request_access_link',reference:dossier.reference,email:dossier.email});
  assert.equal(response.status,200); assert.deepEqual(data,{accepted:true});
  const mails=f.calls.filter(c=>c.entity==='fetch');
  assert.equal(mails.length,1); assert.ok(mails[0].args[0].startsWith('https://gmail.googleapis.com/'));
  const raw=JSON.parse(mails[0].args[1].body).raw;
  assert.match(Buffer.from(raw,'base64url').toString('utf8'),/To: owner@example.test/);
});
test('unknown dossier recovery has identical response and sends no email',async()=>{
  const {f,response,data}=await call('publicInscription',{action:'request_access_link',reference:'INS-NOPE',email:'unknown@example.test'},{record:null});
  assert.equal(response.status,200); assert.deepEqual(data,{accepted:true}); assert.ok(!f.calls.some(c=>c.entity==='fetch'));
});
test('public access stops when rate-limit storage fails',async()=>{
  const {f,response}=await call('publicInscription',{action:'lookup',reference:dossier.reference,email:dossier.email,access_token:token},{rateFails:true});
  assert.equal(response.status,429); assert.equal(privateEffects(f).length,0);
});
test('upload sessions are server-issued; self-generated UUID is not authorized',async()=>{
  const f=fixture(),helper=await load('base44/shared/uploadSession.js',f);
  await assert.rejects(helper.requireUploadSession(f.client.asServiceRole,webcrypto.randomUUID()),{status:403});
  const session=await helper.createUploadSession(f.client.asServiceRole);
  assert.ok((await helper.requireUploadSession(f.client.asServiceRole,session)).id);
  f.sessions[0].expires_at='2020-01-01';
  await assert.rejects(helper.requireUploadSession(f.client.asServiceRole,session),{status:403});
});
test('public registration still works without account or uploaded pieces',async()=>{
  const {response,data}=await call('publicInscription',{action:'create',stage_id:'s1',first_name:'Test',last_name:'Applicant',email:'test@example.test',started_at:Date.now()-10000});
  assert.equal(response.status,200); assert.ok(data.reference); assert.ok(data.access_token);
});
test('authorized administrator keeps access to admin functions',async()=>{
  const {response}=await call('githubSyncPrs',{}, {user:{id:'admin1',email:'admin@example.test',role:'admin',access_role:'super_administrateur'}});
  assert.equal(response.status,200);
});
test('suspended member rejected server-side',async()=>{
  const {response}=await call('updateMyProfile',{fields:{first_name:'Test'}},{user:{id:'u1',email:'member@example.test',role:'user'},profileStatus:'suspended'});
  assert.equal(response.status,403);
});

test('valid public checkout still creates a Stripe payment session',async()=>{
  const {response,data}=await call('stripePayment',{action:'public_create_session',reference:dossier.reference,email:dossier.email,access_token:token});
  assert.equal(response.status,200); assert.equal(data.url,'https://checkout.stripe.com/test-session');
});
