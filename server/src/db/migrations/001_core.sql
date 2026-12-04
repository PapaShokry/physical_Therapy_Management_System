-- PhysioFlow core schema (foundation slice).
-- Tables and names follow FHIR R4 resources where practical (patient, episode_of_care,
-- encounter, condition, code_system/code, document*). Written in portable SQL so a
-- move to PostgreSQL is a dialect pass, not a redesign (see docs/ARCHITECTURE.md).

CREATE TABLE IF NOT EXISTS clinic (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_account (
  id            INTEGER PRIMARY KEY,
  clinic_id     INTEGER NOT NULL REFERENCES clinic(id),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner','doctor','frontdesk','readonly')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS session (
  token         TEXT PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
  expires_at    TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS patient (
  id            INTEGER PRIMARY KEY,
  clinic_id     INTEGER NOT NULL REFERENCES clinic(id),
  mrn           TEXT NOT NULL UNIQUE,          -- medical record number
  given_name    TEXT NOT NULL,
  family_name   TEXT NOT NULL,
  arabic_name   TEXT,
  dob           TEXT,                          -- ISO date
  sex           TEXT CHECK (sex IN ('male','female') OR sex IS NULL),
  phone         TEXT,
  email         TEXT,
  national_id   TEXT,
  address       TEXT,
  emergency_contact TEXT,
  alerts        TEXT,                          -- allergies / contraindications, free text for now
  preferred_language TEXT NOT NULL DEFAULT 'en',
  is_synthetic  INTEGER NOT NULL DEFAULT 0,    -- seed/demo rows; real patients are never synthetic
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','merged')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_patient_name ON patient (family_name, given_name);

CREATE TABLE IF NOT EXISTS episode_of_care (
  id            INTEGER PRIMARY KEY,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  title         TEXT NOT NULL,
  referring_doctor TEXT,
  start_date    TEXT NOT NULL,
  discharge_date TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','discharged','on_hold')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_episode_patient ON episode_of_care (patient_id);

CREATE TABLE IF NOT EXISTS encounter (
  id            INTEGER PRIMARY KEY,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  episode_id    INTEGER REFERENCES episode_of_care(id),
  practitioner_id INTEGER REFERENCES user_account(id),
  encounter_date TEXT NOT NULL,                -- ISO datetime
  type          TEXT NOT NULL DEFAULT 'followup'
                CHECK (type IN ('evaluation','followup','reassessment','discharge')),
  status        TEXT NOT NULL DEFAULT 'signed' CHECK (status IN ('draft','signed','cancelled')),
  note_subjective TEXT,
  note_objective  TEXT,
  note_assessment TEXT,
  note_plan       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_encounter_patient ON encounter (patient_id, encounter_date);

-- Code systems are data, not hard-coded: ICD-10-CM ships with the app (public domain),
-- CPT and clinic price lists are imported by the owner (CPT is AMA-copyrighted).
CREATE TABLE IF NOT EXISTS code_system (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,                 -- 'ICD-10-CM', 'CPT', 'ICF', 'CLINIC'
  version       TEXT NOT NULL,                 -- '2026'
  effective_from TEXT,
  effective_to  TEXT,
  UNIQUE (name, version)
);

CREATE TABLE IF NOT EXISTS code (
  id            INTEGER PRIMARY KEY,
  system_id     INTEGER NOT NULL REFERENCES code_system(id),
  code          TEXT NOT NULL,
  display       TEXT NOT NULL,
  chapter       TEXT,
  pt_common     INTEGER NOT NULL DEFAULT 0,    -- ranking boost for codes common in physiotherapy
  status        TEXT NOT NULL DEFAULT 'active',
  UNIQUE (system_id, code)
);

CREATE VIRTUAL TABLE IF NOT EXISTS code_fts USING fts5(
  code, display, chapter,
  content='code', content_rowid='id',
  tokenize='unicode61'
);

-- condition: the patient problem list (a coded diagnosis on a patient).
CREATE TABLE IF NOT EXISTS condition (
  id            INTEGER PRIMARY KEY,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  episode_id    INTEGER REFERENCES episode_of_care(id),
  code_id       INTEGER NOT NULL REFERENCES code(id),
  laterality    TEXT CHECK (laterality IN ('left','right','bilateral') OR laterality IS NULL),
  onset_date    TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved','ruled_out')),
  is_primary    INTEGER NOT NULL DEFAULT 0,
  recorded_by   INTEGER REFERENCES user_account(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_condition_patient ON condition (patient_id);
CREATE INDEX IF NOT EXISTS idx_condition_code ON condition (code_id);

-- Which diagnoses a visit addressed (one marked primary).
CREATE TABLE IF NOT EXISTS encounter_diagnosis (
  encounter_id  INTEGER NOT NULL REFERENCES encounter(id) ON DELETE CASCADE,
  condition_id  INTEGER NOT NULL REFERENCES condition(id) ON DELETE CASCADE,
  is_primary    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (encounter_id, condition_id)
);

CREATE TABLE IF NOT EXISTS exercise (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  category      TEXT NOT NULL,                 -- strengthening | mobility | stretching | balance | neuro
  body_region   TEXT NOT NULL,                 -- lumbar | knee | shoulder | ...
  difficulty    TEXT NOT NULL DEFAULT 'beginner' CHECK (difficulty IN ('beginner','intermediate','advanced')),
  equipment     TEXT,
  description   TEXT NOT NULL,                 -- short patient-education summary
  instructions  TEXT NOT NULL,                 -- numbered steps, patient education voice
  precautions   TEXT,
  default_dose  TEXT,                          -- '3 sets of 10, daily'
  svg           TEXT NOT NULL                  -- generated illustration (license-clean, drawn by us)
);

CREATE TABLE IF NOT EXISTS outcome_measure_definition (
  id            INTEGER PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,          -- NPRS, LEFS, NDI ...
  name          TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('patient_reported','clinician_measured')),
  min_value     REAL,
  max_value     REAL,
  unit          TEXT,
  direction     TEXT NOT NULL CHECK (direction IN ('higher_better','higher_worse')),
  body_region   TEXT,
  mcid          REAL,                          -- minimal clinically important difference
  mdc           REAL,
  mcid_source   TEXT,
  license_note  TEXT                           -- e.g. copyrighted forms: store scores only
);

CREATE TABLE IF NOT EXISTS outcome_result (
  id            INTEGER PRIMARY KEY,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  episode_id    INTEGER REFERENCES episode_of_care(id),
  encounter_id  INTEGER REFERENCES encounter(id),
  measure_id    INTEGER NOT NULL REFERENCES outcome_measure_definition(id),
  value         REAL NOT NULL,
  side          TEXT,
  joint         TEXT,
  notes         TEXT,
  recorded_by   INTEGER REFERENCES user_account(id),
  recorded_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_outcome_patient ON outcome_result (patient_id, measure_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_outcome_measure ON outcome_result (measure_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER REFERENCES user_account(id),
  action        TEXT NOT NULL,                 -- read | create | update | delete | login
  entity        TEXT NOT NULL,
  entity_id     TEXT,
  detail        TEXT,
  at            TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Spreadsheet/import path: every bulk import (including HIS patient lists) is a batch
-- with row counts and errors. Real patient data arrives here, never by seed.
CREATE TABLE IF NOT EXISTS import_batch (
  id            INTEGER PRIMARY KEY,
  kind          TEXT NOT NULL,                 -- patients | codes | exercises
  filename      TEXT,
  rows_total    INTEGER NOT NULL DEFAULT 0,
  rows_ok       INTEGER NOT NULL DEFAULT 0,
  rows_error    INTEGER NOT NULL DEFAULT 0,
  errors        TEXT,
  created_by    INTEGER REFERENCES user_account(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
