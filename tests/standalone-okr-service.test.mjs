import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as inputs from '../lib/validations/okr.ts';

const base = { title: '写一本书', startMonth: '2027-12', endMonth: '2028-02' };
const first = { title: '初稿字数', metricType: 'number', baselineValue: 100, targetValue: 500, unit: '字', dueDate: '' };
const second = { title: '提交初稿', metricType: 'boolean', baselineValue: 0, targetValue: 1, dueDate: '2028-01-30' };
const form = (...results) => ({ ...base, keyResults: JSON.stringify(results) });

test('standalone creation validates all KRs and fills complete calendar months before writing', () => {
  assert.ok(inputs.createOkrInput, 'standalone creation schema is available');
  const data = inputs.createOkrInput.parse(form(first, second));
  assert.equal(data.startDate, '2027-12-01');
  assert.equal(data.endDate, '2028-02-29');
  assert.equal(data.category, '未分类');
  assert.deepEqual(data.keyResults.map(row => row.dueDate), ['2028-02-29', '2028-01-30']);
  for (const invalid of [
    { ...base, keyResults: '{' }, { ...base, keyResults: '{}' }, { ...form(), startMonth: '' },
    form(first, { ...second, title: '' }), form({ ...first, dueDate: '2028-03-01' }),
    form({ ...first, targetValue: first.baselineValue }),
  ]) assert.equal(inputs.createOkrInput.safeParse(invalid).success, false);
});

// Exercise the service SQL, transactions and ownership predicates on embedded PostgreSQL.
async function fixture(t) {
  const client = new PGlite();
  t.after(() => client.close());
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: './drizzle' });
  await client.exec(`INSERT INTO "user" (id,name,email) VALUES ('owner','Owner','a@example.invalid'),('other','Other','b@example.invalid')`);
  const filename = resolve('lib/services/okr.ts');
  const requireLocal = createRequire(filename);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const service = {};
  compileFunction(compiled, ['require','exports'])(name => {
    if (name === 'server-only') return {};
    if (name === '../db') return { getDb: () => db };
    return requireLocal(name.startsWith('.') && !name.endsWith('.mjs') ? name + '.ts' : name);
  }, service);
  return { client, service };
}

test('independent OKRs share ordinary KR operations, stay private and export with check-ins', async t => {
  const { service } = await fixture(t);
  assert.equal(typeof service.createStandalone, 'function');
  const { objectiveId } = await service.createStandalone('owner', inputs.createOkrInput.parse(form(first, second)));
  const empty = await service.createStandalone('owner', inputs.createOkrInput.parse(form()));
  assert.deepEqual((await service.objectiveDetail('owner', empty.objectiveId)).keyResults, []);
  const initial = await service.objectiveDetail('owner', objectiveId);
  assert.equal(initial.cycle, null);
  assert.deepEqual(initial.keyResults.map(kr => kr.title), [first.title, second.title]);
  assert.deepEqual(initial.keyResults.map(x => x.currentValue), [100, 0]);
  assert.equal(await service.objectiveDetail('other', objectiveId), null);
  const krId = initial.keyResults.find(kr => kr.metricType === 'number').id;
  const checkIn = inputs.checkInInput.parse({ keyResultId: krId, value: 250, note: 'progress' });
  await assert.rejects(service.recordCheckIn('other', checkIn));
  const addition = inputs.keyResultInput.parse({ objectiveId, ...second });
  await assert.rejects(service.addKeyResult('other', addition));
  await service.addKeyResult('owner', addition);
  const edits = { title: '字数', unit: '字', dueDate: '2028-02-01' };
  await assert.rejects(service.editKeyResult('other', krId, edits, false));
  await service.editKeyResult('owner', krId, edits, false);
  await service.recordCheckIn('owner', checkIn);
  const archived = inputs.editStandaloneInput.parse({ ...base, status: 'archived' });
  await assert.rejects(service.editStandalone('other', objectiveId, archived));
  await service.editStandalone('owner', objectiveId, archived);
  await assert.rejects(service.recordCheckIn('owner', checkIn));
  const [exported] = (await service.listStandaloneObjectiveDetails('owner')).filter(item => item.objective.id === objectiveId);
  assert.equal(exported.keyResults.length, 3);
  assert.equal(exported.checkIns[0].value, 250);
  assert.equal(exported.objective.status, 'archived');
  assert.deepEqual(await service.listObjectiveSummaries('other'), []);
  assert.deepEqual(await service.listStandaloneObjectiveDetails('other'), []);
  assert.equal((await service.listObjectiveSummaries('owner')).length, 2);
});

test('a failed initial KR rolls back its objective and all preceding KRs', async t => {
  const { service, client } = await fixture(t);
  await client.exec(`ALTER TABLE okr_key_results ADD CONSTRAINT fixture_reject CHECK (title <> '提交初稿')`);
  assert.equal(typeof service.createStandalone, 'function');
  await assert.rejects(service.createStandalone('owner', inputs.createOkrInput.parse(form(first, second))));
  assert.equal((await client.query('SELECT * FROM okr_objectives')).rows.length, 0);
  assert.equal((await client.query('SELECT * FROM okr_key_results')).rows.length, 0);
});


test('retrying a creation preserves its submitted KR order and never edits or adopts an existing objective', async t => {
  const { service } = await fixture(t);
  const requestId = crypto.randomUUID();
  const results = Array.from({ length: 12 }, (_, i) => ({ ...first, title: `第 ${i + 1} 章` }));
  const submission = inputs.createOkrInput.parse({ ...form(...results), requestId });
  const responses = await Promise.all([service.createStandalone('owner', submission), service.createStandalone('owner', submission)]);
  assert.deepEqual(responses.map(r => r.objectiveId), [requestId, requestId]);
  await service.createStandalone('owner', inputs.createOkrInput.parse({ ...form(second), requestId, title: '不同标题' }));
  await assert.rejects(service.createStandalone('other', submission));
  const [row] = await service.listObjectiveSummaries('owner');
  assert.equal(row.objective.title, base.title);
  assert.deepEqual(row.keyResults.map(kr => kr.title), results.map(kr => kr.title));
  assert.equal((await service.listObjectiveSummaries('owner')).length, 1);
  assert.equal((await service.listObjectiveSummaries('other')).length, 0);
  assert.deepEqual((await service.listStandaloneObjectiveDetails('owner'))[0].keyResults.map(kr => kr.title), results.map(kr => kr.title));
});

test('grouped objectives share owner-scoped summaries and keep their cycle status restrictions', async t => {
  const { service } = await fixture(t);
  const cycleId = await service.createCycle('owner', inputs.cycleInput.parse(base));
  const { objectiveId } = await service.saveObjective('owner', inputs.objectiveInput.parse({ title: '分组目标', category: '学习', cycleId }));
  const kr = inputs.keyResultInput.parse({ ...second, objectiveId });
  await service.addKeyResult('owner', kr);
  const detail = await service.objectiveDetail('owner', objectiveId);
  assert.equal(detail.cycle.id, cycleId);
  assert.equal(detail.objective.ownerId, 'owner');
  const check = inputs.checkInInput.parse({ keyResultId: detail.keyResults[0].id, value: 1 });
  await service.recordCheckIn('owner', check);
  await assert.rejects(service.editStandalone('owner', objectiveId, inputs.editStandaloneInput.parse({ ...base, status: 'normal' })));
  await service.setCycleStatus('owner', cycleId, 'closed');
  await assert.rejects(service.addKeyResult('owner', kr));
  await assert.rejects(service.editKeyResult('owner', check.keyResultId, { title: '禁止修改', unit: '', dueDate: second.dueDate }, false));
  await assert.rejects(service.recordCheckIn('owner', check));
  assert.equal((await service.objectiveDetail('owner', objectiveId)).checkIns.length, 1);
  assert.deepEqual(await service.listStandaloneObjectiveDetails('owner'), []);
  assert.equal((await service.listObjectiveSummaries('owner'))[0].cycle.status, 'closed');
  assert.equal(await service.objectiveDetail('other', objectiveId), null);
});
