// Integration tests over the real HTTP app, against a throwaway database seeded
// with synthetic data only. Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-test-'));
process.env.PHYSIOFLOW_DATA_DIR = dir;

const { migrate } = await import('../src/db/connection.js');
const { runSeed } = await import('../src/db/seed.js');
migrate();
runSeed();
const { app } = await import('../src/app.js');

let server: Server; let base = ''; let cookie = '';

async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any, res };
}

before(async () => {
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  const r = await call('POST', '/api/auth/login', { email: 'doctor@demo.physioflow.app', password: 'demo-doctor-2026' });
  assert.equal(r.status, 200, 'login should succeed');
  cookie = (r.res.headers.get('set-cookie') ?? '').split(';')[0];
});
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('requires login', async () => {
  const res = await fetch(base + '/api/patients');
  assert.equal(res.status, 401);
});
test('wrong password is rejected', async () => {
  const r = await call('POST', '/api/auth/login', { email: 'doctor@demo.physioflow.app', password: 'nope' });
  assert.equal(r.status, 401);
});
test('ICD-10 search by code and by term', async () => {
  const a = await call('GET', '/api/codes/search?q=M54.5');
  assert.equal(a.body.codes[0].code, 'M5450');
  const b = await call('GET', '/api/codes/search?q=rotator%20cuff');
  assert.ok(b.body.codes.length > 0);
  assert.ok(b.body.codes.every((c: any) => /rotator cuff/i.test(c.display)));
});
test('add, de-duplicate and remove a diagnosis; link it to a visit', async () => {
  const code = (await call('GET', '/api/codes/search?q=M25.561')).body.codes[0];
  const add = await call('POST', '/api/patients/1/diagnoses', { code_id: code.id, laterality: 'right' });
  assert.equal(add.status, 201);
  const dup = await call('POST', '/api/patients/1/diagnoses', { code_id: code.id, laterality: 'right' });
  assert.equal(dup.status, 400);
  const visit = await call('POST', '/api/patients/1/encounters', { encounter_date: '2026-12-04 10:00' });
  const link = await call('POST', `/api/encounters/${visit.body.id}/diagnoses`, { condition_id: add.body.id });
  assert.equal(link.status, 201);
  const usage = await call('GET', `/api/codes/usage/${code.code}`);
  assert.equal(usage.body.patients[0].visits_linked, 1);
  const rm = await call('DELETE', `/api/patients/1/diagnoses/${add.body.id}`);
  assert.equal(rm.status, 200);
});
test('cannot link another patient\'s diagnosis to a visit', async () => {
  const visit = await call('POST', '/api/patients/1/encounters', { encounter_date: '2026-12-04 11:00' });
  const other = (await call('GET', '/api/patients/2')).body.diagnoses[0];
  const r = await call('POST', `/api/encounters/${visit.body.id}/diagnoses`, { condition_id: other.id });
  assert.equal(r.status, 400);
});
test('outcome values are range checked and change is sign-adjusted', async () => {
  const measures = (await call('GET', '/api/outcomes/measures')).body.measures;
  const nprs = measures.find((m: any) => m.code === 'NPRS');
  const bad = await call('POST', '/api/patients/1/outcomes', { measure_id: nprs.id, value: 11 });
  assert.equal(bad.status, 400);
  const cmp = (await call('GET', '/api/outcomes/compare?measure=NPRS')).body;
  const layla = cmp.patients.find((p: any) => p.name === 'Layla Hassan');
  assert.equal(layla.improvement, layla.first - layla.last); // pain: lower is better
  assert.ok(layla.improvement > 0);
  const lefs = (await call('GET', '/api/outcomes/compare?measure=LEFS')).body;
  const omar = lefs.patients.find((p: any) => p.name === 'Omar Farouk');
  assert.equal(omar.improvement, omar.last - omar.first); // function: higher is better
});
test('signed notes are locked', async () => {
  const visit = await call('POST', '/api/patients/1/encounters', { encounter_date: '2026-12-04 12:00' });
  await call('PATCH', `/api/encounters/${visit.body.id}`, { note_plan: 'rest' });
  await call('PATCH', `/api/encounters/${visit.body.id}`, { status: 'signed' });
  const r = await call('PATCH', `/api/encounters/${visit.body.id}`, { note_plan: 'changed' });
  assert.equal(r.status, 400);
});
test('exercise library filters and returns illustrations', async () => {
  const all = (await call('GET', '/api/exercises')).body.exercises;
  assert.ok(all.length >= 20 && all.every((e: any) => e.svg.startsWith('<svg')));
  const knee = (await call('GET', '/api/exercises?region=knee')).body.exercises;
  assert.ok(knee.length > 0 && knee.every((e: any) => e.body_region === 'knee'));
});
test('every seeded patient is flagged synthetic', async () => {
  const ps = (await call('GET', '/api/patients')).body.patients;
  assert.ok(ps.length >= 12 && ps.every((p: any) => p.is_synthetic === 1));
});
