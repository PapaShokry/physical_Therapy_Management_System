-- Scheduling: appointments for a practitioner, optionally linked to the visit note
-- that is opened when the patient checks in. Times are clinic-local ISO strings
-- (YYYY-MM-DDTHH:MM) so string comparison orders them correctly.
CREATE TABLE IF NOT EXISTS appointment (
  id              INTEGER PRIMARY KEY,
  clinic_id       INTEGER NOT NULL REFERENCES clinic(id),
  patient_id      INTEGER NOT NULL REFERENCES patient(id),
  practitioner_id INTEGER NOT NULL REFERENCES user_account(id),
  starts_at       TEXT NOT NULL,
  ends_at         TEXT NOT NULL,
  visit_type      TEXT NOT NULL DEFAULT 'followup'
                  CHECK (visit_type IN ('evaluation','followup','reassessment','discharge')),
  status          TEXT NOT NULL DEFAULT 'scheduled'
                  CHECK (status IN ('scheduled','arrived','completed','no_show','cancelled')),
  room            TEXT,
  notes           TEXT,
  encounter_id    INTEGER REFERENCES encounter(id),
  created_by      INTEGER REFERENCES user_account(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_appt_time ON appointment (clinic_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_appt_pract ON appointment (practitioner_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_appt_patient ON appointment (patient_id, starts_at);
