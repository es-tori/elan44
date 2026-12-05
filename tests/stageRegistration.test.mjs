import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { resolveForm } from '../base44/shared/formConditions.js';

const helperSource = await readFile(new URL('../base44/shared/stageRegistration.js', import.meta.url), 'utf8');
const importHelper = () => import('data:text/javascript;base64,' + Buffer.from(helperSource + '\n// ' + crypto.randomUUID()).toString('base64'));
const { createStageInscription } = await importHelper();
const tick = () => new Promise(resolve => setImmediate(resolve));
const occupied = status => status === 'pending' || status === 'validated';

function database({ capacity = 1, rows = [], stageFields = {}, failCreate = false, failRelease = false } = {}) {
  const stages = new Map([['s1', { id: 's1', capacity, price: 100, is_open: true, ...stageFields }]]);
  const records = rows.map(row => ({ stage_id: 's1', ...row }));
  const reads = [];
  let failure = null;
  function client() {
    return { entities: {
      Stage: {
        get: async id => { await tick(); return stages.has(id) ? { ...stages.get(id) } : null; },
        updateMany: async (query, data) => {
          await tick();
          if (failure) throw failure;
          const stage = stages.get(query.id);
          const matches = stage && (query.$or ? !stage.registration_lock : stage.registration_lock === query.registration_lock);
          if (!matches) return { success: true, updated: 0 };
          if (failRelease && data.$set.registration_lock === '') throw new Error('release failed');
          Object.assign(stage, data.$set);
          return { success: true, updated: 1 };
        },
      },
      Inscription: {
        filter: async (query, sort, limit, skip = 0) => {
          await tick();
          reads.push({ query, limit, skip });
          return records.filter(row => (!query.stage_id || row.stage_id === query.stage_id)
            && (!query.email || row.email === query.email)
            && (!query.status || query.status.$in.includes(row.status))).slice(skip, skip + limit);
        },
        create: async data => {
          await tick();
          const row = { id: 'i' + records.length, ...data };
          records.push(row);
          if (failCreate) throw new Error('response lost after database commit');
          return row;
        },
      },
      ConsentEvent: { create: async () => ({}) },
    } };
  }
  return { client, stages, records, reads, fail: error => { failure = error; } };
}
const create = (svc, id = 's1') => createStageInscription(svc, id, stage =>
  svc.entities.Inscription.create({ stage_id: stage.id, status: 'pending', contract_amount: stage.price }));
const quietErrors = async operation => {
  const original = console.error;
  console.error = () => {};
  try { return await operation(); } finally { console.error = original; }
};

test('separate serverless module instances cannot both take the final place', async () => {
  const db = database();
  const independent = await importHelper();
  const first = db.client(), second = db.client();
  const results = await Promise.allSettled([
    create(first),
    independent.createStageInscription(second, 's1', stage =>
      second.entities.Inscription.create({ stage_id: stage.id, status: 'pending' })),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const rejected = results.find(r => r.status === 'rejected');
  assert.equal(rejected.reason.status, 409);
  assert.equal(db.records.length, 1);
  assert.equal(db.stages.get('s1').registration_lock, '');
  await assert.rejects(create(db.client()), { status: 409, message: 'Session complète' });
});

test('a burst cannot exceed remaining capacity, even when callers retry contention', async () => {
  const db = database({ capacity: 3, rows: [{ status: 'validated' }] });
  const results = await Promise.all(Array.from({ length: 8 }, async () => {
    const svc = db.client();
    for (let i = 0; i < 20; i++) {
      try { await create(svc); return 'created'; }
      catch (error) {
        if (error.message === 'Session complète') return 'full';
        if (error.status !== 409) throw error;
        await tick();
      }
    }
    return 'busy';
  }));
  assert.equal(results.filter(x => x === 'created').length, 2);
  assert.equal(db.records.filter(r => occupied(r.status)).length, 3);
});

test('unrelated stages can accept registrations concurrently', async () => {
  const db = database();
  db.stages.set('s2', { id: 's2', capacity: 1, is_open: true });
  await Promise.all([create(db.client()), create(db.client(), 's2')]);
  assert.equal(db.records.length, 2);
});

test('missing, null and empty lock values work for existing stages', async () => {
  for (const fields of [{}, { registration_lock: null }, { registration_lock: '' }]) {
    const db = database({ stageFields: fields });
    await create(db.client());
    assert.equal(db.records.length, 1);
  }
});

test('unlimited sessions retain their existing behavior', async () => {
  for (const capacity of [0, undefined]) {
    const db = database({ stageFields: { capacity }, rows: Array.from({ length: 10 }, () => ({ status: 'pending' })) });
    await create(db.client());
    assert.equal(db.records.length, 11);
    assert.equal(db.reads.length, 0);
  }
});

test('rejected and cancelled registrations do not consume places; cancellation frees a place', async () => {
  const db = database({ rows: [{ status: 'rejected' }, { status: 'cancelled' }] });
  await create(db.client());
  db.records.at(-1).status = 'cancelled';
  await create(db.client());
  assert.equal(db.records.filter(r => occupied(r.status)).length, 1);
});

test('counts occupied places beyond the first 500 records', async () => {
  const db = database({ capacity: 501, rows: Array.from({ length: 501 }, () => ({ status: 'validated' })) });
  await assert.rejects(create(db.client()), { status: 409, message: 'Session complète' });
  assert.deepEqual(db.reads.map(r => r.skip), [0, 500]);
  assert.equal(db.records.length, 501);
});

test('rechecks current session settings while holding the lock', async () => {
  const db = database({ stageFields: { is_open: false } });
  await assert.rejects(create(db.client()), { status: 400 });
  assert.equal(db.records.length, 0);
  assert.equal(db.stages.get('s1').registration_lock, '');
});

test('a failed read before creation releases the lock', async () => {
  const db = database();
  const svc = db.client();
  svc.entities.Inscription.filter = async () => { throw new Error('read failed'); };
  await assert.rejects(create(svc), /read failed/);
  assert.equal(db.stages.get('s1').registration_lock, '');
  await create(db.client());
});

test('lock acquisition failure never permits an unprotected create', async () => {
  const db = database();
  db.fail(new Error('database unavailable'));
  await assert.rejects(create(db.client()), /database unavailable/);
  assert.equal(db.records.length, 0);
});

test('uncertain create retains the lock and blocks further reservations', async () => {
  const db = database({ failCreate: true });
  await quietErrors(async () => {
    await assert.rejects(create(db.client()), /response lost/);
    assert.ok(db.stages.get('s1').registration_lock);
    await assert.rejects(create(db.client()), { status: 409 });
    assert.equal(db.records.length, 1);
  });
});

test('release failure preserves successful response and leaves the stage locked', async () => {
  const db = database({ failRelease: true });
  await quietErrors(async () => {
    const result = await create(db.client());
    assert.ok(result.id);
    await assert.rejects(create(db.client()), { status: 409 });
    assert.equal(db.records.length, 1);
  });
});

test('public endpoint uses protected creation and returns persisted reference and amount', async () => {
  const db = database();
  const client = db.client();
  client.entities.InscriptionForm = { filter: async () => [] };
  const { errorResponse } = await import('../base44/shared/publicError.js');
  const {loadForm,collectPieces}=await import('../base44/shared/registrationPieces.js');
  const source = (await readFile(new URL('../base44/functions/publicInscription/entry.ts', import.meta.url), 'utf8'))
    .replace(/^import[\s\S]*?;\s*/gm, '').replace('export default async function', 'return async function');
  const handler = new Function('createClientFromRequest', 'createStageInscription', 'checkRateLimit', 'getClientIp', 'textField', 'errorResponse', 'resolveForm', 'loadForm', 'collectPieces', source)(
    () => ({ asServiceRole: client }), createStageInscription, async () => ({ allowed: true }), () => 'test-ip', value => value, errorResponse, resolveForm, loadForm, collectPieces
  );
  const request = () => new Request('https://example.test/api', {
    method: 'POST', body: JSON.stringify({ action: 'create', stage_id: 's1', first_name: 'Test', last_name: 'Member', email: 'test@example.test', started_at: Date.now() - 10000 }),
  });
  const response = await handler(request());
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.reference, /^INS-[0-9A-Z]+-[0-9A-Z]+$/);
  assert.equal(data.reference, db.records[0].reference);
  assert.equal(data.contract_amount, 100);
  const full = await handler(request());
  assert.equal(full.status, 409);
  assert.equal((await full.json()).error, 'Session complète');
});
