-- E-signed consent. A request carries an unguessable token; the patient opens it from a QR code
-- on their own phone, reads the exact text, and signs. The text is copied into the request so a
-- later edit of the template never changes what a patient agreed to.
CREATE TABLE IF NOT EXISTS consent_template (
  id        INTEGER PRIMARY KEY,
  clinic_id INTEGER NOT NULL REFERENCES clinic(id),
  code      TEXT NOT NULL,
  title_en  TEXT NOT NULL,
  title_ar  TEXT NOT NULL,
  body_en   TEXT NOT NULL,
  body_ar   TEXT NOT NULL,
  version   INTEGER NOT NULL DEFAULT 1,
  active    INTEGER NOT NULL DEFAULT 1,
  UNIQUE (clinic_id, code, version)
);

CREATE TABLE IF NOT EXISTS consent_request (
  id            INTEGER PRIMARY KEY,
  clinic_id     INTEGER NOT NULL REFERENCES clinic(id),
  patient_id    INTEGER NOT NULL REFERENCES patient(id),
  template_id   INTEGER NOT NULL REFERENCES consent_template(id),
  token_hash    TEXT NOT NULL UNIQUE,          -- SHA-256 of the token; the token itself is never stored
  language      TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','ar')),
  title         TEXT NOT NULL,                 -- snapshot
  body          TEXT NOT NULL,                 -- snapshot
  body_sha256   TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','signed','revoked','expired')),
  expires_at    TEXT NOT NULL,
  signed_at     TEXT,
  signer_name   TEXT,
  signer_relation TEXT,                        -- self, parent, guardian
  signature_png TEXT,                          -- optional drawn signature, data URL
  user_agent    TEXT,
  created_by    INTEGER REFERENCES user_account(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consent_patient ON consent_request (patient_id);
