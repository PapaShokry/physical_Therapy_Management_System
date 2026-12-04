-- Coding depth (payers, interventions, minutes to units), plans of care and goals,
-- re-assessment cadence, visit feedback, and the document hub.
-- Portable SQL: integer keys, TEXT ISO timestamps, no SQLite-only types.

-- A payer decides how minutes become billable units. Self-pay, insurer or corporate.
CREATE TABLE IF NOT EXISTS payer (
  id            INTEGER PRIMARY KEY,
  clinic_id     INTEGER NOT NULL REFERENCES clinic(id),
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'self_pay' CHECK (kind IN ('self_pay','insurer','corporate')),
  unit_rule     TEXT NOT NULL DEFAULT 'eight_minute'
                CHECK (unit_rule IN ('eight_minute','midpoint','flat')),
  notes         TEXT,
  UNIQUE (clinic_id, name)
);

-- The clinic's own intervention list, in neutral names. CPT is never bundled: a clinic
-- imports the codes it licenses, and those rows carry cpt_imported = 1.
CREATE TABLE IF NOT EXISTS intervention (
  id            INTEGER PRIMARY KEY,
  clinic_id     INTEGER REFERENCES clinic(id),   -- NULL = shipped starter list
  code          TEXT,                           -- clinic or imported code (e.g. CPT 97110)
  name          TEXT NOT NULL,
  name_ar       TEXT,
  category      TEXT NOT NULL DEFAULT 'other'
                CHECK (category IN ('therapeutic_exercise','manual_therapy','modalities',
                                    'neuromuscular','functional','assessment','education','other')),
  default_minutes INTEGER,
  timed         INTEGER NOT NULL DEFAULT 1,     -- 0 = untimed, never converted to units
  source        TEXT NOT NULL DEFAULT 'internal' CHECK (source IN ('internal','cpt','clinic'))
);

-- What was actually done in a visit, in minutes, with the units it converts to.
CREATE TABLE IF NOT EXISTS intervention_performed (
  id            INTEGER PRIMARY KEY,
  encounter_id  INTEGER NOT NULL REFERENCES encounter(id) ON DELETE CASCADE,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  intervention_id INTEGER NOT NULL REFERENCES intervention(id),
  minutes       INTEGER,
  units         REAL,
  payer_id      INTEGER REFERENCES payer(id),
  note          TEXT,
  created_by    INTEGER REFERENCES user_account(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ip_encounter ON intervention_performed (encounter_id);

-- Starter physiotherapy condition lists, so a new clinic does not code from an empty
-- box. One row per body region and rank, pointing at a real ICD-10-CM code.
CREATE TABLE IF NOT EXISTS code_pick (
  id            INTEGER PRIMARY KEY,
  body_region   TEXT NOT NULL,
  code_id       INTEGER NOT NULL REFERENCES code(id),
  label         TEXT,
  sort          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_code_pick_region ON code_pick (body_region, sort);

-- Plan of care: how many visits are authorised and over what period.
CREATE TABLE IF NOT EXISTS care_plan (
  id            INTEGER PRIMARY KEY,
  episode_id    INTEGER NOT NULL REFERENCES episode_of_care(id),
  frequency_per_week INTEGER,
  duration_weeks INTEGER,
  authorised_visits INTEGER,
  start_date    TEXT,
  end_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- A goal names a measure, a baseline and a target, so progress can be computed.
CREATE TABLE IF NOT EXISTS goal (
  id            INTEGER PRIMARY KEY,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  episode_id    INTEGER REFERENCES episode_of_care(id),
  measure_id    INTEGER REFERENCES outcome_measure_definition(id),
  title         TEXT NOT NULL,
  baseline      REAL,
  target        REAL,
  due_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','met','not_met','cancelled')),
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_goal_patient ON goal (patient_id);

-- Re-assessment cadence per measure: the schedule prompts the questionnaire when due.
CREATE TABLE IF NOT EXISTS reassessment_rule (
  id            INTEGER PRIMARY KEY,
  measure_id    INTEGER NOT NULL REFERENCES outcome_measure_definition(id),
  every_n_visits INTEGER,
  at_discharge  INTEGER NOT NULL DEFAULT 1,
  UNIQUE (measure_id)
);

-- Per-visit patient feedback (1 to 5). A low score creates a follow-up flag.
CREATE TABLE IF NOT EXISTS feedback (
  id            INTEGER PRIMARY KEY,
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  encounter_id  INTEGER REFERENCES encounter(id),
  score         INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment       TEXT,
  needs_follow_up INTEGER NOT NULL DEFAULT 0,
  created_by    INTEGER REFERENCES user_account(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Document hub: one row per file, original bytes kept untouched beside the hash.
CREATE TABLE IF NOT EXISTS document (
  id            INTEGER PRIMARY KEY,
  clinic_id     INTEGER NOT NULL REFERENCES clinic(id),
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  type          TEXT NOT NULL DEFAULT 'other'
                CHECK (type IN ('imaging','lab','referral','letter','consent','report',
                                'photo','insurance','invoice','other')),
  title         TEXT NOT NULL,
  doc_date      TEXT,
  source        TEXT,                            -- facility or doctor named on the document
  filename      TEXT NOT NULL,
  mime_type     TEXT NOT NULL,
  byte_size     INTEGER NOT NULL,
  sha256        TEXT NOT NULL,
  storage_key   TEXT NOT NULL,
  pages         INTEGER,
  language      TEXT,
  review_status TEXT NOT NULL DEFAULT 'new' CHECK (review_status IN ('new','reviewed')),
  uploaded_by   INTEGER REFERENCES user_account(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_document_patient ON document (patient_id, created_at);

-- One document explains many things: an episode, a visit, a diagnosis, an order, a goal.
CREATE TABLE IF NOT EXISTS document_link (
  document_id   INTEGER NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  target_type   TEXT NOT NULL CHECK (target_type IN ('episode','encounter','condition','order','goal')),
  target_id     INTEGER NOT NULL,
  note          TEXT,
  PRIMARY KEY (document_id, target_type, target_id)
);

-- Extracted text (OCR for scans, text layer for digital PDFs), page by page, kept
-- apart from the untouched original and indexed for search.
CREATE TABLE IF NOT EXISTS document_text (
  id            INTEGER PRIMARY KEY,
  document_id   INTEGER NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  page          INTEGER NOT NULL DEFAULT 1,
  text          TEXT NOT NULL,
  confidence    REAL
);
CREATE VIRTUAL TABLE IF NOT EXISTS document_text_fts USING fts5(
  text, content='document_text', content_rowid='id', tokenize='unicode61'
);
