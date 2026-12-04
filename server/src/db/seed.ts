// Seed: installs the ICD-10-CM 2026 code set (public domain, CMS), the starter
// exercise library, the outcome measure catalog, one clinic with login users, and
// SYNTHETIC patients (is_synthetic = 1, badged in the UI). Real patients are never
// seeded; they arrive through the app or an import batch.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, migrate } from './connection.js';
import { hashPassword } from '../lib/password.js';
import { EXERCISES, exerciseRow } from '../modules/exercises/data.js';
import { seedConsent } from './seed-consent.js';
import { seedClinical } from './seed-clinical.js';
import { ARABIC } from '../modules/exercises/arabic.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function runSeed() {
  const clinicId = (() => {
    const row = db.prepare(`SELECT id FROM clinic LIMIT 1`).get() as any;
    if (row) return row.id as number;
    return db.prepare(`INSERT INTO clinic (name) VALUES ('PhysioFlow Demo Clinic')`).run().lastInsertRowid as number;
  })();

  // --- Users (change these passwords on a real install) ---
  const USERS = [
    { email: 'owner@demo.physioflow.app', name: 'Clinic Owner', role: 'owner', password: 'demo-owner-2026' },
    { email: 'doctor@demo.physioflow.app', name: 'Dr. Sara Nabil', role: 'doctor', password: 'demo-doctor-2026' },
    { email: 'frontdesk@demo.physioflow.app', name: 'Front Desk', role: 'frontdesk', password: 'demo-frontdesk-2026' },
  ];
  for (const u of USERS) {
    db.prepare(`INSERT OR IGNORE INTO user_account (clinic_id, email, password_hash, full_name, role) VALUES (?,?,?,?,?)`)
      .run(clinicId, u.email, hashPassword(u.password), u.name, u.role);
  }

  // --- ICD-10-CM 2026 (CMS public domain file, parsed to TSV) ---
  const icdCount = (db.prepare(`
    SELECT COUNT(*) AS n FROM code c JOIN code_system s ON s.id = c.system_id WHERE s.name = 'ICD-10-CM'
  `).get() as any).n;
  if (icdCount === 0) {
    const tsv = path.join(here, '..', '..', 'data', 'icd10cm_2026.tsv');
    const sysId = db.prepare(`INSERT INTO code_system (name, version, effective_from) VALUES ('ICD-10-CM', '2026', '2025-10-01')`)
      .run().lastInsertRowid;
    const insert = db.prepare(`INSERT INTO code (system_id, code, display, chapter, pt_common) VALUES (?,?,?,?,?)`);
    const lines = fs.readFileSync(tsv, 'utf-8').split('\n').filter(Boolean);
    db.transaction(() => {
      for (const line of lines) {
        const [code, display, chapter, pt] = line.split('\t');
        insert.run(sysId, code, display, chapter, Number(pt));
      }
      db.exec(`INSERT INTO code_fts(code_fts) VALUES('rebuild')`);
    })();
    console.log(`ICD-10-CM 2026: ${lines.length} codes loaded`);
  }

  // --- Exercise library ---
  if ((db.prepare(`SELECT COUNT(*) AS n FROM exercise`).get() as any).n === 0) {
    const insert = db.prepare(`
      INSERT INTO exercise (name, category, body_region, difficulty, equipment, description, instructions, precautions, default_dose, svg,
                            name_ar, instructions_ar, dose_ar, precautions_ar)
      VALUES (@name, @category, @body_region, @difficulty, @equipment, @description, @instructions, @precautions, @default_dose, @svg,
              @name_ar, @instructions_ar, @dose_ar, @precautions_ar)
    `);
    db.transaction(() => {
    for (const e of EXERCISES) {
      const ar = ARABIC[e.name];
      insert.run({ ...exerciseRow(e), name_ar: ar?.name ?? null, instructions_ar: ar?.instructions ?? null,
        dose_ar: ar?.dose ?? null, precautions_ar: ar?.precautions ?? null });
    }
  })();
    console.log(`Exercises: ${EXERCISES.length} loaded`);
  }

  // --- Outcome measure catalog (scores only for licensed forms; see license_note) ---
  const MEASURES = [
    { code: 'NPRS', name: 'Numeric Pain Rating Scale', type: 'patient_reported', min: 0, max: 10, unit: '/10', dir: 'higher_worse', region: 'any', mcid: 2, mdc: null, src: 'sralab.org - Numeric Pain Rating Scale', lic: null },
    { code: 'LEFS', name: 'Lower Extremity Functional Scale', type: 'patient_reported', min: 0, max: 80, unit: '/80', dir: 'higher_better', region: 'lower limb', mcid: 9, mdc: null, src: 'sralab.org - LEFS', lic: 'Free to use.' },
    { code: 'NDI', name: 'Neck Disability Index', type: 'patient_reported', min: 0, max: 50, unit: '/50', dir: 'higher_worse', region: 'cervical', mcid: null, mdc: 10.2, src: 'sralab.org - NDI', lic: 'Copyrighted form: store total scores only, not item text.' },
    { code: 'ODI', name: 'Oswestry Disability Index', type: 'patient_reported', min: 0, max: 100, unit: '%', dir: 'higher_worse', region: 'lumbar', mcid: 10, mdc: null, src: 'pubmed 38887023', lic: 'Copyrighted form: store total scores only, not item text.' },
    { code: 'QuickDASH', name: 'QuickDASH (upper limb)', type: 'patient_reported', min: 0, max: 100, unit: '%', dir: 'higher_worse', region: 'upper limb', mcid: 8, mdc: null, src: 'dash.iwh.on.ca', lic: 'Store total scores only.' },
    { code: 'PSFS', name: 'Patient-Specific Functional Scale', type: 'patient_reported', min: 0, max: 10, unit: '/10', dir: 'higher_better', region: 'any', mcid: null, mdc: 2, src: 'sralab.org - PSFS', lic: null },
    { code: 'TUG', name: 'Timed Up and Go', type: 'clinician_measured', min: 0, max: null, unit: 's', dir: 'higher_worse', region: 'mobility', mcid: null, mdc: null, src: 'sralab.org - TUG', lic: null },
    { code: 'BERG', name: 'Berg Balance Scale', type: 'clinician_measured', min: 0, max: 56, unit: '/56', dir: 'higher_better', region: 'balance', mcid: null, mdc: null, src: 'sralab.org - Berg', lic: 'Score below 45/56 means higher fall risk.' },
    { code: 'ROM', name: 'Range of motion (active)', type: 'clinician_measured', min: 0, max: 360, unit: 'deg', dir: 'higher_better', region: 'any', mcid: null, mdc: null, src: null, lic: null },
    { code: 'MMT', name: 'Manual muscle test', type: 'clinician_measured', min: 0, max: 5, unit: '/5', dir: 'higher_better', region: 'any', mcid: null, mdc: null, src: null, lic: null },
  ];
  for (const m of MEASURES) {
    db.prepare(`INSERT OR IGNORE INTO outcome_measure_definition (code, name, type, min_value, max_value, unit, direction, body_region, mcid, mdc, mcid_source, license_note)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(m.code, m.name, m.type, m.min, m.max, m.unit, m.dir, m.region, m.mcid, m.mdc, m.src, m.lic);
  }

  // --- Synthetic demo patients ---
  if ((db.prepare(`SELECT COUNT(*) AS n FROM patient`).get() as any).n === 0) {
    const doctorId = (db.prepare(`SELECT id FROM user_account WHERE role = 'doctor' LIMIT 1`).get() as any).id;
    const codeId = (code: string) => (db.prepare(`SELECT id FROM code WHERE code = ?`).get(code) as any).id;
    const measureId = (code: string) => (db.prepare(`SELECT id FROM outcome_measure_definition WHERE code = ?`).get(code) as any).id;

    const PEOPLE = [
      { g: 'Layla', f: 'Hassan', ar: 'ليلى حسن', dob: '1988-03-14', sex: 'female', phone: '+201000000001', dx: 'M5450', ep: 'Chronic low back pain', lat: null, alerts: null, pain: [8, 7, 6, 5, 5, 4, 3, 3], func: ['LEFS', [41, 46, 52, 55, 60, 63, 66, 69]] },
      { g: 'Omar', f: 'Farouk', ar: 'عمر فاروق', dob: '1995-07-02', sex: 'male', phone: '+201000000002', dx: 'S83511A', ep: 'Right ACL sprain, week 6', lat: 'right', alerts: null, pain: [6, 5, 4, 4, 3, 2], func: ['LEFS', [52, 56, 61, 65, 70, 73]] },
      { g: 'Mona', f: 'Abdelrahman', ar: 'منى عبدالرحمن', dob: '1979-11-25', sex: 'female', phone: '+201000000003', dx: 'M7582', ep: 'Rotator cuff tendinopathy', lat: 'left', alerts: 'Penicillin allergy', pain: [7, 6, 6, 5, 4], func: ['QuickDASH', [52, 47, 43, 38, 33]] },
      { g: 'Karim', f: 'Adel', ar: 'كريم عادل', dob: '2001-01-30', sex: 'male', phone: '+201000000004', dx: 'S93401A', ep: 'Ankle sprain grade II', lat: 'right', alerts: null, pain: [5, 4, 3, 2], func: ['LEFS', [58, 63, 68, 74]] },
      { g: 'Huda', f: 'Mansour', ar: 'هدى منصور', dob: '1968-05-19', sex: 'female', phone: '+201000000005', dx: 'M179', ep: 'Knee osteoarthritis', lat: 'bilateral', alerts: null, pain: [6, 6, 5, 5, 4, 4], func: ['LEFS', [44, 46, 49, 52, 54, 57]] },
      { g: 'Ahmed', f: 'Samy', ar: 'أحمد سامي', dob: '1959-09-08', sex: 'male', phone: '+201000000006', dx: 'I69354', ep: 'Post-stroke rehab, left hemiplegia', lat: 'left', alerts: 'On anticoagulants - fall risk', pain: [2, 2, 2, 2], func: ['BERG', [30, 33, 36, 40]] },
      { g: 'Salma', f: 'Youssef', ar: 'سلمى يوسف', dob: '1992-12-11', sex: 'female', phone: '+201000000007', dx: 'M542', ep: 'Cervicalgia with desk posture', lat: null, alerts: null, pain: [5, 4, 4, 3, 2], func: ['NDI', [18, 16, 14, 11, 9]] },
      { g: 'Tarek', f: 'Nabil', ar: 'طارق نبيل', dob: '1984-04-27', sex: 'male', phone: '+201000000008', dx: 'M7730', ep: 'Calcific heel spur / plantar heel pain', lat: 'right', alerts: null, pain: [6, 5, 4], func: ['LEFS', [60, 63, 67]] },
      { g: 'Rana', f: 'Khaled', ar: 'رنا خالد', dob: '1998-08-16', sex: 'female', phone: '+201000000009', dx: 'G5600', ep: 'Carpal tunnel syndrome, conservative', lat: 'right', alerts: null, pain: [4, 3, 3], func: ['QuickDASH', [40, 36, 31]] },
      { g: 'Mostafa', f: 'Helmy', ar: 'مصطفى حلمي', dob: '1972-02-05', sex: 'male', phone: '+201000000010', dx: 'M4712', ep: 'Cervical spondylosis', lat: null, alerts: 'Pacemaker - no electrical stimulation', pain: [6, 5, 5, 4], func: ['NDI', [24, 22, 19, 17]] },
      { g: 'Nour', f: 'ElSayed', ar: 'نور السيد', dob: '2003-06-21', sex: 'female', phone: '+201000000011', dx: 'S83502D', ep: 'Post ACL reconstruction rehab', lat: 'left', alerts: null, pain: [5, 4, 3, 3, 2], func: ['LEFS', [48, 53, 59, 64, 69]] },
      { g: 'Gamal', f: 'Refaat', ar: 'جمال رأفت', dob: '1965-10-09', sex: 'male', phone: '+201000000012', dx: 'M5404', ep: 'Lumbago with sciatica', lat: 'left', alerts: null, pain: [8, 7, 6, 6, 5], func: ['ODI', [46, 42, 38, 34, 30]] },
    ];

    const addPatient = db.prepare(`
      INSERT INTO patient (clinic_id, mrn, given_name, family_name, arabic_name, dob, sex, phone, alerts, is_synthetic)
      VALUES (?,?,?,?,?,?,?,?,?,1)
    `);
    const addEpisode = db.prepare(`INSERT INTO episode_of_care (patient_id, title, start_date, status) VALUES (?,?,?,'active')`);
    const addCondition = db.prepare(`INSERT INTO condition (patient_id, episode_id, code_id, laterality, onset_date, is_primary, recorded_by) VALUES (?,?,?,?,date('now','-60 days'),1,?)`);
    const addEncounter = db.prepare(`INSERT INTO encounter (patient_id, episode_id, practitioner_id, encounter_date, type, status) VALUES (?,?,?,?,?,'signed')`);
    const linkDx = db.prepare(`INSERT INTO encounter_diagnosis (encounter_id, condition_id, is_primary) VALUES (?,?,1)`);
    const addOutcome = db.prepare(`INSERT INTO outcome_result (patient_id, episode_id, encounter_id, measure_id, value, recorded_by, recorded_at) VALUES (?,?,?,?,?,?,?)`);

    db.transaction(() => {
      PEOPLE.forEach((p, i) => {
        const pid = addPatient.run(clinicId, `PT-${String(i + 1).padStart(5, '0')}`, p.g, p.f, p.ar, p.dob, p.sex, p.phone, p.alerts).lastInsertRowid as number;
        const eid = addEpisode.run(pid, p.ep, `date placeholder`).lastInsertRowid as number;
        db.prepare(`UPDATE episode_of_care SET start_date = date('now', ?) WHERE id = ?`).run(`-${p.pain.length * 7} days`, eid);
        const cid = addCondition.run(pid, eid, codeId(p.dx), p.lat, doctorId).lastInsertRowid as number;
        p.pain.forEach((v, vi) => {
          const daysAgo = (p.pain.length - 1 - vi) * 7;
          const type = vi === 0 ? 'evaluation' : (vi === p.pain.length - 1 ? 'reassessment' : 'followup');
          const encId = addEncounter.run(pid, eid, doctorId,
            `date('now', '-${daysAgo} days')`, type).lastInsertRowid as number;
          db.prepare(`UPDATE encounter SET encounter_date = datetime('now', ?) WHERE id = ?`).run(`-${daysAgo} days`, encId);
          linkDx.run(encId, cid);
          addOutcome.run(pid, eid, encId, measureId('NPRS'), v, doctorId, '1970-01-01');
          db.prepare(`UPDATE outcome_result SET recorded_at = datetime('now', ?) WHERE encounter_id = ? AND measure_id = ?`)
            .run(`-${daysAgo} days`, encId, measureId('NPRS'));
          const [fcode, series] = p.func as [string, number[]];
          addOutcome.run(pid, eid, encId, measureId(fcode), series[vi], doctorId, '1970-01-01');
          db.prepare(`UPDATE outcome_result SET recorded_at = datetime('now', ?) WHERE encounter_id = ? AND measure_id = ?`)
            .run(`-${daysAgo} days`, encId, measureId(fcode));
        });
      });
    })();
    console.log(`Synthetic patients: ${PEOPLE.length} loaded (all flagged is_synthetic)`);
  }

  const doctorRow = db.prepare(`SELECT id FROM user_account WHERE role = 'doctor' LIMIT 1`).get() as any;
  seedClinical(clinicId, doctorRow?.id ?? 1);
  seedAppointments(clinicId, doctorRow?.id ?? 1);
  seedPackages(clinicId);
  seedConsent(clinicId);
  console.log('Seed complete.');

}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  migrate();
  runSeed();
}

// A few synthetic appointments over the next days so the calendar is not empty.
function seedAppointments(clinicId: number, doctorId: number) {
  const n = (db.prepare(`SELECT COUNT(*) AS n FROM appointment`).get() as any).n;
  if (n > 0) return;
  const pts = db.prepare(`SELECT id FROM patient WHERE clinic_id = ? AND is_synthetic = 1 ORDER BY id`).all(clinicId) as any[];
  const ins = db.prepare(`INSERT INTO appointment (clinic_id, patient_id, practitioner_id, starts_at, ends_at, visit_type, room)
    VALUES (?,?,?,strftime('%Y-%m-%dT%H:%M', 'now', 'start of day', ?), strftime('%Y-%m-%dT%H:%M', 'now', 'start of day', ?), ?, ?)`);
  pts.slice(0, 6).forEach((p, i) => {
    const day = Math.floor(i / 3);
    const startH = 9 + (i % 3) * 1.5;
    const off = (h: number) => `+${day} days`.length ? `+${Math.round(day * 24 * 60 + h * 60)} minutes` : '';
    ins.run(clinicId, p.id, doctorId, off(startH), off(startH + 0.75), i === 0 ? 'reassessment' : 'followup', `Room ${1 + (i % 2)}`);
  });
}

// Example package catalog. Prices are placeholders in piasters (EGP); the owner edits them.
function seedPackages(clinicId: number) {
  if ((db.prepare(`SELECT COUNT(*) AS n FROM package_def`).get() as any).n > 0) return;
  const ins = db.prepare(`INSERT INTO package_def (clinic_id, name, sessions, price, valid_days) VALUES (?,?,?,?,?)`);
  ins.run(clinicId, '6-session pack', 6, 300000, 90);
  ins.run(clinicId, '12-session pack', 12, 540000, 180);
}
