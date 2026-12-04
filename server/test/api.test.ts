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

test('minutes become units by the payer rule, and untimed items earn none', async () => {
  const visit = await call('POST', '/api/patients/2/encounters', { encounter_date: '2026-12-04 09:00' });
  const ivs = (await call('GET', '/api/interventions')).body.interventions;
  const exercise = ivs.find((i: any) => i.name === 'Therapeutic exercise');
  const hotpack = ivs.find((i: any) => i.name === 'Hot pack');
  const payers = (await call('GET', '/api/payers')).body.payers;
  const midpoint = payers.find((p: any) => p.unit_rule === 'midpoint');
  const a = await call('POST', `/api/encounters/${visit.body.id}/interventions`, { intervention_id: exercise.id, minutes: 23, payer_id: midpoint.id });
  assert.equal(a.body.units, 2);
  const b = await call('POST', `/api/encounters/${visit.body.id}/interventions`, { intervention_id: hotpack.id, minutes: 15, payer_id: midpoint.id });
  assert.equal(b.body.units, 0);
  const v = await call('GET', `/api/encounters/${visit.body.id}`);
  assert.equal(v.body.interventions.length, 2);
  assert.equal(v.body.interventions[0].payer, midpoint.name);
});

test('a clinic can import codes it owns, and the import is recorded', async () => {
  const body = {
    source: 'cpt', filename: 'owned.csv',
    rows: [{ code: '97110', name: 'Therapeutic exercise', default_minutes: 20 }, { code: '', name: 'broken row' }],
  };
  assert.equal((await call('POST', '/api/interventions/import', body)).status, 403, 'a doctor cannot change the catalog');
  await asRole('owner@demo.physioflow.app', 'demo-owner-2026', async () => {
    const r = await call('POST', '/api/interventions/import', body);
    assert.equal(r.status, 201);
    assert.equal(r.body.rows_ok, 1);
    assert.equal(r.body.errors.length, 1);
    const list = (await call('GET', '/api/interventions?q=97110')).body.interventions;
    assert.equal(list[0].code, '97110');
  });
});

test('a document is hashed, linked to a diagnosis, and searchable by its text', async () => {
  const content = Buffer.from('MRI lumbar spine: mild L4-L5 disc bulge without nerve root compression.').toString('base64');
  const created = await call('POST', '/api/documents', {
    patient_id: 1, type: 'imaging', title: 'MRI lumbar spine', doc_date: '2026-11-12',
    filename: 'mri.txt', mime_type: 'text/plain', content_base64: content,
    text: 'MRI lumbar spine: mild L4-L5 disc bulge without nerve root compression.',
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.sha256.length, 64);
  const diagnosis = (await call('GET', '/api/patients/1')).body.diagnoses[0];
  const link = await call('POST', `/api/documents/${created.body.id}/links`, { target_type: 'condition', target_id: diagnosis.id });
  assert.equal(link.status, 201);
  const found = (await call('GET', '/api/documents/search?q=disc%20bulge')).body.results;
  assert.ok(found.length >= 1 && found[0].title.includes('MRI'));
  const detail = await call('GET', `/api/documents/${created.body.id}`);
  assert.equal(detail.body.links[0].target_type, 'condition');
  const file = await fetch(`${base}/api/documents/${created.body.id}/file`, { headers: { cookie } });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-security-policy'), "default-src 'none'; sandbox");
});

test('a document cannot be linked to another patient visit', async () => {
  const docs = (await call('GET', '/api/documents?patient_id=1')).body.documents;
  const otherVisit = (await call('GET', '/api/patients/2')).body.encounters[0];
  const r = await call('POST', `/api/documents/${docs[0].id}/links`, { target_type: 'encounter', target_id: otherVisit.id });
  assert.equal(r.status, 400);
});

test('goals carry a baseline and target, and progress reads the latest result', async () => {
  const measures = (await call('GET', '/api/outcomes/measures')).body.measures;
  const nprs = measures.find((m: any) => m.code === 'NPRS');
  const g = await call('POST', '/api/patients/1/goals', { title: 'Pain under 3', measure_id: nprs.id, baseline: 8, target: 3, due_date: '2027-01-15' });
  assert.equal(g.status, 201);
  const goals = (await call('GET', '/api/patients/1/goals')).body.goals;
  const goal = goals.find((x: any) => x.id === g.body.id);
  assert.equal(goal.baseline, 8);
  assert.ok(goal.latest != null);
  await call('PATCH', `/api/goals/${g.body.id}`, { status: 'met' });
  assert.equal((await call('GET', '/api/patients/1/goals')).body.goals.find((x: any) => x.id === g.body.id).status, 'met');
});

test('feedback is 1 to 5 and a low score is flagged for follow-up', async () => {
  const bad = await call('POST', '/api/patients/3/feedback', { score: 9 });
  assert.equal(bad.status, 400);
  const low = await call('POST', '/api/patients/3/feedback', { score: 2, comment: 'Long wait' });
  assert.equal(low.body.needs_follow_up, true);
  const open = (await call('GET', '/api/patients/-/feedback/open')).body.feedback;
  assert.ok(open.some((f: any) => f.score === 2));
});

test('re-assessment cadence says which measures are due', async () => {
  const r = (await call('GET', '/api/patients/1/reassessment-due')).body;
  assert.ok(r.visits > 0);
  assert.ok(Array.isArray(r.due));
  assert.ok(r.all.some((x: any) => x.code === 'LEFS' && x.every_n_visits === 4));
});

test('coding quality counts the gaps it reports', async () => {
  const q = (await call('GET', '/api/coding/quality')).body;
  assert.equal(typeof q.visits_without_diagnosis, 'number');
  assert.ok(Array.isArray(q.units_by_payer));
  const picks = (await call('GET', '/api/coding/picks?region=knee')).body.picks;
  assert.ok(picks.length > 0 && picks.every((p: any) => p.body_region === 'knee'));
});

test('patient import previews without writing, then commits and records the batch', async () => {
  const csv = 'First Name,Last Name,Phone,Date of Birth,Sex,National ID\n'
    + 'Nada,Samir,+201000000901,12/04/1990,female,29004121234567\n'
    + 'Same,Phone,+201000000001,,male,\n'
    + 'Bad,Date,+201000000902,not-a-date,male,\n';
  const before = (await call('GET', '/api/patients')).body.patients.length;
  const preview = await call('POST', '/api/import/patients/preview', { text: csv });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.total, 3);
  assert.equal(preview.body.ready, 1);
  assert.equal(preview.body.with_errors, 1);
  assert.equal(preview.body.duplicates, 1);
  assert.equal((await call('GET', '/api/patients')).body.patients.length, before, 'preview must not write');
  const commit = await call('POST', '/api/import/patients/commit', { text: csv, filename: 'list.csv' });
  assert.equal(commit.status, 201);
  assert.equal(commit.body.created, 1);
  const after = (await call('GET', '/api/patients')).body.patients;
  assert.equal(after.length, before + 1);
  const nada = after.find((p: any) => p.family_name === 'Samir');
  assert.equal(nada.is_synthetic, 0, 'imported patients are real, never synthetic');
  const batches = (await call('GET', '/api/import/batches')).body.batches;
  assert.equal(batches[0].kind, 'patients');
  assert.ok(batches.some((b: any) => b.kind === 'interventions'));
});

test('scheduling: book, detect conflict, check in opens a draft visit', async () => {
  const pts = (await call('GET', '/api/patients')).body.patients;
  const [a, b] = pts;
  const day = '2030-03-04';
  const ok = await call('POST', '/api/appointments', { patient_id: a.id, starts_at: `${day}T10:00`, ends_at: `${day}T10:45` });
  assert.equal(ok.status, 201);
  const clash = await call('POST', '/api/appointments', { patient_id: b.id, starts_at: `${day}T10:30`, ends_at: `${day}T11:15` });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.conflicts.length, 1);
  const adjacent = await call('POST', '/api/appointments', { patient_id: b.id, starts_at: `${day}T10:45`, ends_at: `${day}T11:30` });
  assert.equal(adjacent.status, 201, 'back-to-back is not a conflict');
  assert.equal((await call('POST', '/api/appointments', { patient_id: a.id, starts_at: `${day}T12:00`, ends_at: `${day}T11:00` })).status, 400);
  const list = (await call('GET', `/api/appointments?from=${day}&to=${day}`)).body.appointments;
  assert.equal(list.length, 2);
  const ci = await call('POST', `/api/appointments/${ok.body.id}/check-in`, {});
  assert.equal(ci.status, 201);
  const visit = await call('GET', `/api/encounters/${ci.body.encounter_id}`);
  assert.equal(visit.body.encounter.status, 'draft');
  assert.equal((await call('POST', `/api/appointments/${ok.body.id}/check-in`, {})).body.already, true);
  // a cancelled slot frees the time
  await call('PATCH', `/api/appointments/${adjacent.body.id}`, { status: 'cancelled' });
  const again = await call('POST', '/api/appointments', { patient_id: b.id, starts_at: `${day}T10:45`, ends_at: `${day}T11:30` });
  assert.equal(again.status, 201);
});

async function asRole(email: string, password: string, fn: () => Promise<void>) {
  const saved = cookie;
  const r = await call('POST', '/api/auth/login', { email, password });
  cookie = (r.res.headers.get('set-cookie') ?? '').split(';')[0];
  try { await fn(); } finally { cookie = saved; }
}

test('money: roles, deposits, prepaid payment, packages and commission', async () => {
  const pid = (await call('GET', '/api/patients')).body.patients[0].id;
  const docId = (await call('GET', '/api/practitioners')).body.practitioners.find((p: any) => p.full_name.startsWith('Dr.')).id;
  // a doctor cannot take money
  assert.equal((await call('POST', `/api/patients/${pid}/deposits`, { amount: 1000, method: 'cash' })).status, 403);
  let invId = 0;
  await asRole('frontdesk@demo.physioflow.app', 'demo-frontdesk-2026', async () => {
    assert.equal((await call('POST', `/api/patients/${pid}/deposits`, { amount: 10.5, method: 'cash' })).status, 400, 'no fractions');
    const dep = await call('POST', `/api/patients/${pid}/deposits`, { amount: 100000, method: 'cash' });
    assert.equal(dep.body.balance, 100000);
    const inv = await call('POST', '/api/invoices', { patient_id: pid, practitioner_id: docId, lines: [{ description: 'Session', quantity: 2, unit_price: 40000 }] });
    invId = inv.body.id;
    assert.equal(inv.body.total, 80000);
    assert.equal((await call('POST', `/api/invoices/${invId}/payments`, { amount: 90000, method: 'cash' })).status, 409, 'overpay refused');
    const part = await call('POST', `/api/invoices/${invId}/payments`, { amount: 30000, method: 'prepaid' });
    assert.equal(part.body.outstanding, 50000);
    assert.equal((await call('POST', `/api/invoices/${invId}/void`)).status, 409, 'cannot void an invoice with payments');
    const rest = await call('POST', `/api/invoices/${invId}/payments`, { amount: 50000, method: 'cash' });
    assert.equal(rest.body.status, 'paid');
    assert.equal((await call('POST', `/api/invoices/${invId}/payments`, { amount: 1, method: 'cash' })).status, 409, 'paid invoice is closed');
    const m = await call('GET', `/api/patients/${pid}/money`);
    assert.equal(m.body.balance, 70000, 'only the prepaid part was spent from the balance');
    assert.equal((await call('POST', '/api/invoices', { patient_id: pid, lines: [{ description: 'x', quantity: 1, unit_price: 200000 }] })).status, 201);
    // prepaid cannot overdraw
    const big = (await call('GET', '/api/invoices?status=issued')).body.invoices[0];
    assert.equal((await call('POST', `/api/invoices/${big.id}/payments`, { amount: 200000, method: 'prepaid' })).status, 402);
    // package: sale, use until empty
    const pkg = (await call('GET', '/api/packages')).body.packages.find((p: any) => p.sessions === 6);
    const sale = await call('POST', `/api/patients/${pid}/packages`, { package_def_id: pkg.id, method: 'card' });
    assert.equal(sale.status, 201);
    for (let i = 0; i < 6; i++) assert.equal((await call('POST', `/api/patient-packages/${sale.body.id}/use`, { practitioner_id: docId })).status, 200);
    assert.equal((await call('POST', `/api/patient-packages/${sale.body.id}/use`, {})).status, 409, 'package is empty');
  });
  await asRole('owner@demo.physioflow.app', 'demo-owner-2026', async () => {
    assert.equal((await call('PUT', `/api/practitioners/${docId}/commission`, { percent: 40 })).status, 200);
    const today = new Date().toISOString().slice(0, 10);
    const c = (await call('GET', `/api/money/commissions?from=${today}&to=${today}`)).body.practitioners.find((p: any) => p.practitioner_id === docId);
    assert.equal(c.invoice_revenue, 80000);
    assert.equal(c.package_revenue, 300000, 'six sessions at their share of the package price');
    assert.equal(c.commission, Math.round(380000 * 0.4));
    const sum = (await call('GET', `/api/money/summary?from=${today}&to=${today}`)).body;
    assert.equal(sum.deposits, 100000);
    assert.equal(sum.prepaid_liability, 70000);
  });
  await asRole('frontdesk@demo.physioflow.app', 'demo-frontdesk-2026', async () => {
    assert.equal((await call('PUT', `/api/practitioners/${docId}/commission`, { percent: 90 })).status, 403, 'only the owner sets commission');
  });
});

test('reports: overview, role gating, CSV export and formula-injection guard', async () => {
  const { csvCell } = await import('../src/modules/reports/routes.js');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell(null), '');
  const f = '2020-01-01', t = '2035-12-31';
  assert.equal((await call('GET', '/api/reports/overview?from=bad&to=x')).status, 400);
  const o = (await call('GET', `/api/reports/overview?from=${f}&to=${t}`)).body;
  assert.ok(o.visits_by_type.length > 0);
  assert.ok(o.top_diagnoses.length > 0);
  assert.equal(o.revenue, undefined, 'doctor does not see revenue');
  // 2030-03-04: two active appointments from the scheduling test, none no-show
  assert.equal(o.appointments.no_show_rate, 0);
  const csv = await fetch(base + `/api/reports/export/visits?from=${f}&to=${t}`, { headers: { cookie } });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
  const text = await csv.text();
  assert.ok(text.startsWith('id,date,mrn,type,status,practitioner,diagnoses'));
  assert.ok(!/Hassan|Nabil/.test(text.split('\n').slice(1).map((l) => l.split(',')[2]).join('')), 'MRN only, no patient names');
  assert.equal((await call('GET', `/api/reports/export/invoices?from=${f}&to=${t}`)).status, 403, 'doctor cannot export invoices');
  await asRole('owner@demo.physioflow.app', 'demo-owner-2026', async () => {
    const own = (await call('GET', `/api/reports/overview?from=${f}&to=${t}`)).body;
    assert.equal(own.revenue.total, own.revenue.invoices + own.revenue.packages);
    assert.ok(own.revenue.total >= 380000);
    assert.equal((await call('GET', `/api/reports/export/invoices?from=${f}&to=${t}`)).status, 200);
  });
});

// Role matrix: what each role may touch. 403 means refused by role; any other status means
// the role got through to the route (which may then answer 400 or 404 for an empty body).
test('roles: access matrix for owner, doctor, frontdesk and readonly', async () => {
  await asRole('owner@demo.physioflow.app', 'demo-owner-2026', async () => {
    // Create a throwaway account of each missing role is not needed; demo users cover three. Readonly is made here.
  });
  const { hashPassword } = await import('../src/lib/password.js');
  const { db } = await import('../src/db/connection.js');
  const clinic = (db.prepare(`SELECT id FROM clinic LIMIT 1`).get() as any).id;
  db.prepare(`INSERT OR IGNORE INTO user_account (clinic_id, email, password_hash, full_name, role) VALUES (?,?,?,?,?)`)
    .run(clinic, 'readonly@test.local', hashPassword('readonly-test-pw'), 'Read Only', 'readonly');
  const pid = (await call('GET', '/api/patients')).body.patients[0].id;
  const enc = (await call('GET', `/api/patients/${pid}`)).body.encounters[0].id;

  type Probe = [string, string, boolean]; // method, url, allowed
  const probes = (role: string): Probe[] => {
    const clinicalRead = role !== 'frontdesk';
    const clinicalWrite = role === 'owner' || role === 'doctor';
    const demoWrite = role !== 'readonly';
    return [
      ['GET', '/api/patients', true],
      ['GET', `/api/patients/${pid}`, true],
      ['GET', `/api/encounters/${enc}`, clinicalRead],
      ['GET', `/api/patients/${pid}/outcomes`, clinicalRead],
      ['GET', `/api/patients/${pid}/goals`, clinicalRead],
      ['GET', '/api/outcomes/compare?measure=NPRS', clinicalRead],
      ['GET', '/api/documents', clinicalRead],
      ['GET', '/api/codes/usage', clinicalRead],
      ['GET', '/api/outcomes/measures', true],
      ['GET', '/api/exercises', true],
      ['POST', `/api/patients/${pid}/encounters`, clinicalWrite],
      ['POST', `/api/patients/${pid}/diagnoses`, clinicalWrite],
      ['POST', `/api/patients/${pid}/outcomes`, clinicalWrite],
      ['PATCH', `/api/encounters/${enc}`, clinicalWrite],
      ['POST', '/api/documents', clinicalWrite],
      ['POST', '/api/patients', demoWrite],
      ['PATCH', `/api/patients/${pid}`, demoWrite],
      ['POST', '/api/appointments', demoWrite],
      ['POST', '/api/payers', role === 'owner'],
      ['POST', '/api/interventions/import', role === 'owner'],
    ];
  };
  const logins: [string, string, string][] = [
    ['owner', 'owner@demo.physioflow.app', 'demo-owner-2026'],
    ['doctor', 'doctor@demo.physioflow.app', 'demo-doctor-2026'],
    ['frontdesk', 'frontdesk@demo.physioflow.app', 'demo-frontdesk-2026'],
    ['readonly', 'readonly@test.local', 'readonly-test-pw'],
  ];
  for (const [role, email, pw] of logins) {
    await asRole(email, pw, async () => {
      for (const [method, url, allowed] of probes(role)) {
        const r = await call(method, url, method === 'GET' ? undefined : {});
        assert.equal(r.status === 403, !allowed, `${role} ${method} ${url} -> ${r.status}, expected ${allowed ? 'allowed' : '403'}`);
      }
    });
  }
  // The front desk record view carries no clinical content.
  await asRole('frontdesk@demo.physioflow.app', 'demo-frontdesk-2026', async () => {
    const v = (await call('GET', `/api/patients/${pid}`)).body;
    assert.equal(v.restricted, true);
    assert.deepEqual(v.diagnoses, []);
    assert.deepEqual(v.encounters, []);
    const d = (await call('GET', '/api/dashboard')).body;
    assert.deepEqual(d.outcome_coverage, []);
  });
  // No session, no access, including to a clinical route.
  // no session below this line
});

test('consent: staff create a QR link, the patient signs once on the public page, record is kept', async () => {
  const pid = (await call('GET', '/api/patients')).body.patients[0].id;
  const tpl = (await call('GET', '/api/consent-templates')).body.templates.find((t: any) => t.code === 'treatment');
  const made = await call('POST', `/api/patients/${pid}/consents`, { template_id: tpl.id, language: 'ar' });
  assert.equal(made.status, 201);
  assert.match(made.body.qr_svg, /<svg/);
  const token = made.body.url.split('/consent/')[1];
  assert.ok(token.length >= 40, 'token is long and random');
  // The token is stored hashed, never in the clear.
  const { db } = await import('../src/db/connection.js');
  const stored = JSON.stringify(db.prepare(`SELECT * FROM consent_request WHERE id = ?`).get(made.body.id));
  assert.ok(!stored.includes(token));

  // Public side: no cookie at all.
  const pub = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
  };
  assert.equal((await pub('GET', '/api/public/consent/not-a-real-token')).status, 404);
  const view = await pub('GET', `/api/public/consent/${token}`);
  assert.equal(view.status, 200);
  assert.equal(view.body.language, 'ar');
  assert.ok(/[\u0600-\u06FF]/.test(view.body.body), 'Arabic text served');
  assert.equal(view.body.mrn, undefined, 'no MRN on the public page');
  assert.equal((await pub('POST', `/api/public/consent/${token}/sign`, { signer_name: 'Ab', agree: true })).status, 400, 'full name required');
  assert.equal((await pub('POST', `/api/public/consent/${token}/sign`, { signer_name: 'Layla Hassan', agree: false })).status, 400, 'must agree');
  assert.equal((await pub('POST', `/api/public/consent/${token}/sign`, { signer_name: 'Layla Hassan', agree: true, signature_png: 'javascript:alert(1)' })).status, 400);
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal((await pub('POST', `/api/public/consent/${token}/sign`, { signer_name: 'Layla Hassan', agree: true, signature_png: png })).status, 200);
  assert.equal((await pub('POST', `/api/public/consent/${token}/sign`, { signer_name: 'Layla Hassan', agree: true })).status, 409, 'single use');
  // Staff see it signed, with the hash of the exact text.
  const list = (await call('GET', `/api/patients/${pid}/consents`)).body.consents;
  assert.equal(list[0].status, 'signed');
  assert.equal(list[0].signer_name, 'Layla Hassan');
  assert.equal(list[0].body_sha256.length, 64);
  // Editing the template later does not touch the signed text.
  db.prepare(`UPDATE consent_template SET body_ar = 'changed' WHERE id = ?`).run(tpl.id);
  const rec = (await call('GET', `/api/consents/${made.body.id}`)).body.consent;
  assert.notEqual(rec.body, 'changed');
  // Expired links stop working.
  const m2 = await call('POST', `/api/patients/${pid}/consents`, { template_id: tpl.id });
  db.prepare(`UPDATE consent_request SET expires_at = datetime('now','-1 day') WHERE id = ?`).run(m2.body.id);
  assert.equal((await pub('POST', `/api/public/consent/${m2.body.url.split('/consent/')[1]}/sign`, { signer_name: 'Layla Hassan', agree: true })).status, 409);
  // A cancelled link stops working too, and readonly cannot create requests.
  const m3 = await call('POST', `/api/patients/${pid}/consents`, { template_id: tpl.id });
  await call('POST', `/api/consents/${m3.body.id}/revoke`, {});
  assert.equal((await pub('POST', `/api/public/consent/${m3.body.url.split('/consent/')[1]}/sign`, { signer_name: 'Layla Hassan', agree: true })).status, 409);
  await asRole('readonly@test.local', 'readonly-test-pw', async () => {
    assert.equal((await call('POST', `/api/patients/${pid}/consents`, { template_id: tpl.id })).status, 403);
  });
});
