-- Money. All amounts are integers in minor units (piasters for EGP), never floats.
CREATE TABLE IF NOT EXISTS package_def (
  id          INTEGER PRIMARY KEY,
  clinic_id   INTEGER NOT NULL REFERENCES clinic(id),
  name        TEXT NOT NULL,
  sessions    INTEGER NOT NULL CHECK (sessions > 0),
  price       INTEGER NOT NULL CHECK (price >= 0),
  valid_days  INTEGER,
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS patient_package (
  id              INTEGER PRIMARY KEY,
  patient_id      INTEGER NOT NULL REFERENCES patient(id),
  package_def_id  INTEGER NOT NULL REFERENCES package_def(id),
  sessions_total  INTEGER NOT NULL,
  sessions_used   INTEGER NOT NULL DEFAULT 0 CHECK (sessions_used >= 0),
  price_paid      INTEGER NOT NULL,
  expires_on      TEXT,
  invoice_id      INTEGER,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (sessions_used <= sessions_total)
);

CREATE TABLE IF NOT EXISTS package_use (
  id                 INTEGER PRIMARY KEY,
  patient_package_id INTEGER NOT NULL REFERENCES patient_package(id),
  encounter_id       INTEGER REFERENCES encounter(id),
  practitioner_id    INTEGER REFERENCES user_account(id),
  value              INTEGER NOT NULL,      -- price_paid / sessions_total at time of use
  used_at            TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Prepaid balance is a ledger: the balance is the sum, never a stored number.
CREATE TABLE IF NOT EXISTS ledger_entry (
  id          INTEGER PRIMARY KEY,
  patient_id  INTEGER NOT NULL REFERENCES patient(id),
  amount      INTEGER NOT NULL,             -- + deposit/refund-in, - spend
  kind        TEXT NOT NULL CHECK (kind IN ('deposit','invoice_payment','refund','adjustment')),
  method      TEXT,
  invoice_id  INTEGER,
  note        TEXT,
  created_by  INTEGER REFERENCES user_account(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_patient ON ledger_entry (patient_id);

CREATE TABLE IF NOT EXISTS invoice (
  id              INTEGER PRIMARY KEY,
  clinic_id       INTEGER NOT NULL REFERENCES clinic(id),
  number          TEXT NOT NULL,
  patient_id      INTEGER NOT NULL REFERENCES patient(id),
  encounter_id    INTEGER REFERENCES encounter(id),
  practitioner_id INTEGER REFERENCES user_account(id),
  kind            TEXT NOT NULL DEFAULT 'service' CHECK (kind IN ('service','package_sale')),
  status          TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','paid','void')),
  total           INTEGER NOT NULL,
  paid_at         TEXT,
  created_by      INTEGER REFERENCES user_account(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (clinic_id, number)
);
CREATE TABLE IF NOT EXISTS invoice_line (
  id          INTEGER PRIMARY KEY,
  invoice_id  INTEGER NOT NULL REFERENCES invoice(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  unit_price  INTEGER NOT NULL CHECK (unit_price >= 0)
);
CREATE TABLE IF NOT EXISTS payment (
  id          INTEGER PRIMARY KEY,
  invoice_id  INTEGER NOT NULL REFERENCES invoice(id),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  method      TEXT NOT NULL CHECK (method IN ('cash','card','transfer','prepaid')),
  created_by  INTEGER REFERENCES user_account(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Commission: a percentage per practitioner, applied to earned revenue.
CREATE TABLE IF NOT EXISTS commission_rule (
  practitioner_id INTEGER PRIMARY KEY REFERENCES user_account(id),
  percent         REAL NOT NULL CHECK (percent >= 0 AND percent <= 100)
);
