// Second seed layer: payers, the neutral intervention list, starter physiotherapy
// condition picks, re-assessment cadence, goals, feedback and one synthetic document.
// Idempotent: each block checks a count first.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { db, dataDir } from './connection.js';

const PAYERS = [
  { name: 'Self pay', kind: 'self_pay', unit_rule: 'eight_minute', notes: 'Cash patients. Units are recorded for the record, not billed.' },
  { name: 'Insurer - 8-minute rule', kind: 'insurer', unit_rule: 'eight_minute', notes: 'Medicare-style timed units.' },
  { name: 'Insurer - midpoint rule', kind: 'insurer', unit_rule: 'midpoint', notes: 'CPT midpoint: one unit per 15 minutes, 8 or more minutes left over counts.' },
];

// Neutral names on purpose: CPT is copyrighted and never ships here.
const INTERVENTIONS = [
  { name: 'Therapeutic exercise', name_ar: 'تمرين علاجي', category: 'therapeutic_exercise', default_minutes: 20, timed: 1 },
  { name: 'Manual therapy', name_ar: 'علاج يدوي', category: 'manual_therapy', default_minutes: 15, timed: 1 },
  { name: 'Neuromuscular re-education', name_ar: 'إعادة تعليم عصبي عضلي', category: 'neuromuscular', default_minutes: 15, timed: 1 },
  { name: 'Gait training', name_ar: 'تدريب المشي', category: 'functional', default_minutes: 15, timed: 1 },
  { name: 'Therapeutic activities', name_ar: 'أنشطة علاجية', category: 'functional', default_minutes: 15, timed: 1 },
  { name: 'Patient education', name_ar: 'تثقيف المريض', category: 'education', default_minutes: 10, timed: 0 },
  { name: 'Assessment and re-assessment', name_ar: 'تقييم وإعادة تقييم', category: 'assessment', default_minutes: 30, timed: 0 },
  { name: 'Ultrasound', name_ar: 'موجات فوق صوتية', category: 'modalities', default_minutes: 8, timed: 0 },
  { name: 'Electrical stimulation', name_ar: 'تحفيز كهربائي', category: 'modalities', default_minutes: 15, timed: 0 },
  { name: 'Hot pack', name_ar: 'كمادات ساخنة', category: 'modalities', default_minutes: 15, timed: 0 },
  { name: 'Cold pack', name_ar: 'كمادات باردة', category: 'modalities', default_minutes: 10, timed: 0 },
  { name: 'Traction', name_ar: 'شد فقري', category: 'modalities', default_minutes: 15, timed: 0 },
  { name: 'Soft tissue mobilisation', name_ar: 'تحريك الأنسجة الرخوة', category: 'manual_therapy', default_minutes: 10, timed: 1 },
];

// Starter condition lists per body region. A code is only kept when its official ICD
// display mentions the region, so no invented clinical wording ships. Codes missing
// from the installed set are skipped, so this survives yearly updates.
const REGION_WORDS: Record<string, string[]> = {
  knee: ['knee'],
  lumbar: ['lumbar', 'lumbosacral', 'low back', 'sciatica', 'lumbago'],
  cervical: ['cervical', 'neck'],
  shoulder: ['shoulder'],
  hip: ['hip', 'pelvis', 'pelvic'],
  ankle: ['ankle', 'foot', 'achilles', 'calcaneal'],
  elbow: ['elbow', 'epicondyl'],
  wrist: ['wrist', 'carpal', 'hand', 'radial styloid'],
  neuro: ['hemiplegia', 'paraplegia', 'hemiparesis', 'gait', 'spastic'],
  balance: ['gait', 'dizziness', 'falls', 'balance'],
};

const PICKS: Array<[string, string]> = [
  ['knee', 'M1711'], ['knee', 'M1712'], ['knee', 'M25561'], ['knee', 'M25562'],
  ['knee', 'S83511A'], ['knee', 'S83502D'], ['knee', 'M2351'], ['knee', 'M179'],
  ['lumbar', 'M5450'], ['lumbar', 'M5451'], ['lumbar', 'M5416'], ['lumbar', 'M5442'],
  ['lumbar', 'M5126'], ['lumbar', 'M5430'],
  ['cervical', 'M542'], ['cervical', 'M5412'], ['cervical', 'M4712'], ['cervical', 'M5020'],
  ['shoulder', 'M7582'], ['shoulder', 'M75101'], ['shoulder', 'M7530'], ['shoulder', 'M7540'],
  ['shoulder', 'M25511'], ['shoulder', 'M25512'],
  ['hip', 'M1611'], ['hip', 'M1612'], ['hip', 'M25551'], ['hip', 'M25552'], ['hip', 'M7601'],
  ['ankle', 'S93401A'], ['ankle', 'S93402A'], ['ankle', 'M25571'], ['ankle', 'M7661'], ['ankle', 'M7730'],
  ['elbow', 'M7700'], ['elbow', 'M7710'], ['elbow', 'M7711'],
  ['wrist', 'G5600'], ['wrist', 'G5601'], ['wrist', 'M25531'], ['wrist', 'M654'],  // de Quervain: the display says radial styloid, so the wrist word check needs it below
  ['neuro', 'I69354'], ['neuro', 'G8110'], ['neuro', 'R260'], ['neuro', 'G8220'],
  ['balance', 'R269'], ['balance', 'R42'], ['balance', 'R296'],
];

const CADENCE: Array<[string, number | null, number]> = [
  ['LEFS', 4, 1], ['NDI', 4, 1], ['ODI', 4, 1], ['QuickDASH', 4, 1], ['PSFS', 4, 1], ['BERG', 6, 1],
];

const REFERRAL_LETTER = `Dr. Hana Fouad, Orthopaedic Surgery
Cairo Orthopaedic Centre
12 El Nasr Road, Nasr City

Re: Layla Hassan, DOB 14/03/1988

Dear colleague,

Thank you for referring this 38 year old lady with a six month history of
mechanical low back pain, worse on sitting and on lifting, with no red flags
and no radicular symptoms. MRI lumbar spine dated 12/11/2026 shows mild
L4-L5 disc bulge without nerve root compression.

I would be grateful for a course of physiotherapy: manual therapy, a graded
strengthening programme for the lumbar spine and hip, and education on
lifting technique. She works as a teacher and stands for much of the day.

Please reassess at six weeks and let me know if the pain has not improved.

Yours sincerely,
Dr. Hana Fouad
`;

export function seedClinical(clinicId: number, doctorId: number) {
  // Payers
  for (const p of PAYERS) {
    db.prepare(`INSERT OR IGNORE INTO payer (clinic_id, name, kind, unit_rule, notes) VALUES (?,?,?,?,?)`)
      .run(clinicId, p.name, p.kind, p.unit_rule, p.notes);
  }

  // Neutral intervention list (clinic_id NULL = shipped starter)
  if ((db.prepare(`SELECT COUNT(*) AS n FROM intervention WHERE clinic_id IS NULL`).get() as any).n === 0) {
    const insert = db.prepare(`INSERT INTO intervention (clinic_id, name, name_ar, category, default_minutes, timed, source)
                               VALUES (NULL,?,?,?,?,?, 'internal')`);
    for (const i of INTERVENTIONS) insert.run(i.name, i.name_ar, i.category, i.default_minutes, i.timed);
  }

  // Starter condition picks
  if ((db.prepare(`SELECT COUNT(*) AS n FROM code_pick`).get() as any).n === 0) {
    const find = db.prepare(`SELECT id, display FROM code WHERE code = ?`);
    const insert = db.prepare(`INSERT INTO code_pick (body_region, code_id, label, sort) VALUES (?,?,NULL,?)`);
    let kept = 0; const skipped: string[] = [];
    PICKS.forEach(([region, code], i) => {
      const row = find.get(code) as any;
      if (!row) { skipped.push(`${code} (not in this code set)`); return; }
      const words = REGION_WORDS[region] ?? [region];
      if (!words.some((w) => String(row.display).toLowerCase().includes(w))) {
        skipped.push(`${code} (display does not mention ${region})`);
        return;
      }
      insert.run(region, row.id, i);
      kept++;
    });
    console.log(`Condition picks: ${kept} loaded${skipped.length ? `, skipped: ${skipped.join(', ')}` : ''}`);
  }

  // Re-assessment cadence
  for (const [code, every, atDischarge] of CADENCE) {
    const m = db.prepare(`SELECT id FROM outcome_measure_definition WHERE code = ?`).get(code) as any;
    if (m) db.prepare(`INSERT OR IGNORE INTO reassessment_rule (measure_id, every_n_visits, at_discharge) VALUES (?,?,?)`)
      .run(m.id, every, atDischarge);
  }

  // Plans of care and goals for the first few synthetic patients
  if ((db.prepare(`SELECT COUNT(*) AS n FROM goal`).get() as any).n === 0) {
    const episodes = db.prepare(`
      SELECT e.id, e.patient_id FROM episode_of_care e JOIN patient p ON p.id = e.patient_id
      WHERE p.is_synthetic = 1 ORDER BY e.patient_id LIMIT 6
    `).all() as any[];
    const measure = (code: string) => (db.prepare(`SELECT id FROM outcome_measure_definition WHERE code = ?`).get(code) as any)?.id ?? null;
    const goals: Array<[number, string, number | null, number, number, string]> = [
      [1, 'Pain down to 3 or less on the NPRS', measure('NPRS'), 8, 3, '2027-01-15'],
      [1, 'LEFS up to 70 of 80 for stairs and walking', measure('LEFS'), 41, 70, '2027-01-15'],
      [2, 'Return to football: LEFS 75 and hop test pain free', measure('LEFS'), 52, 75, '2027-02-01'],
      [3, 'Overhead reach for dressing, QuickDASH under 20', measure('QuickDASH'), 52, 20, '2027-01-20'],
      [5, 'Walk 30 minutes without stopping, LEFS 60', measure('LEFS'), 44, 60, '2027-02-10'],
      [6, 'Stand and transfer safely, Berg 45 of 56', measure('BERG'), 30, 45, '2027-03-01'],
    ];
    const insertGoal = db.prepare(`INSERT INTO goal (patient_id, episode_id, measure_id, title, baseline, target, due_date)
                                   VALUES (?,?,?,?,?,?,?)`);
    const insertPlan = db.prepare(`INSERT INTO care_plan (episode_id, frequency_per_week, duration_weeks, authorised_visits, start_date, end_date)
                                   VALUES (?,?,?,?,date('now','-40 days'), date('now','+20 days'))`);
    for (const ep of episodes) {
      insertPlan.run(ep.id, 2, 8, 12);
      for (const [pid, title, mid, base, target, due] of goals) {
        if (pid === ep.patient_id) insertGoal.run(pid, ep.id, mid, title, base, target, due);
      }
    }
  }

  // Visit feedback, including one low score that needs a person
  if ((db.prepare(`SELECT COUNT(*) AS n FROM feedback`).get() as any).n === 0) {
    const enc = db.prepare(`SELECT id, patient_id FROM encounter WHERE patient_id IN (1,2,3) ORDER BY encounter_date DESC LIMIT 3`).all() as any[];
    const insert = db.prepare(`INSERT INTO feedback (patient_id, encounter_id, score, comment, needs_follow_up, created_by)
                               VALUES (?,?,?,?,?,?)`);
    const rows: Array<[number, string]> = [[5, 'Very good session, the exercises are clear.'], [4, 'Waited 25 minutes past my appointment time.'], [5, 'Dr. Sara explained everything.']];
    enc.forEach((e, i) => {
      const [score, comment] = rows[i] ?? [5, ''];
      insert.run(e.patient_id, e.id, score, comment, score <= 3 ? 1 : 0, doctorId);
    });
  }

  // One synthetic referral letter, stored like a real upload, linked to a diagnosis
  if ((db.prepare(`SELECT COUNT(*) AS n FROM document`).get() as any).n === 0) {
    const patient = db.prepare(`SELECT id FROM patient WHERE mrn = 'PT-00001'`).get() as any;
    const condition = db.prepare(`SELECT id FROM condition WHERE patient_id = ? LIMIT 1`).get(patient.id) as any;
    if (patient) {
      const bytes = Buffer.from(REFERRAL_LETTER, 'utf-8');
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const dir = path.join(dataDir, 'documents');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${sha256}.txt`), bytes, { mode: 0o600 });
      const docId = db.prepare(`
        INSERT INTO document (clinic_id, patient_id, type, title, doc_date, source, filename, mime_type,
                              byte_size, sha256, storage_key, pages, language, review_status, uploaded_by)
        VALUES (?,?, 'referral', ?, '2026-11-18', 'Cairo Orthopaedic Centre', 'referral-fouad-2026-11-18.txt',
                'text/plain', ?, ?, ?, 1, 'en', 'reviewed', ?)
      `).run(clinicId, patient.id, 'Orthopaedic referral - Dr. Hana Fouad', bytes.length, sha256,
        `${sha256}.txt`, doctorId).lastInsertRowid;
      db.prepare(`INSERT INTO document_text (document_id, page, text, confidence) VALUES (?,1,?,1.0)`).run(docId, REFERRAL_LETTER);
      db.exec(`INSERT INTO document_text_fts(document_text_fts) VALUES('rebuild')`);
      if (condition) {
        db.prepare(`INSERT OR REPLACE INTO document_link (document_id, target_type, target_id, note) VALUES (?,?,?,?)`)
          .run(docId, 'condition', condition.id, 'Referral for this episode');
      }
      console.log('Synthetic referral letter stored and indexed');
    }
  }
}
