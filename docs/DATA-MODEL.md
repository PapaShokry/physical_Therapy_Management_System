# Data model

Every table carries an integer primary key and TEXT ISO timestamps, so the schema moves
to PostgreSQL with a dialect pass. Rows are scoped to a clinic, directly (`clinic_id`) or
through their parent. Nothing is hard-deleted except link rows; patients and documents
are marked inactive or soft-deleted.

## People and access

**`clinic`** — id, name. One install can serve several clinics later.

**`user_account`** — id, clinic_id, email (unique), password_hash (scrypt), full_name,
role (`owner`/`doctor`/`frontdesk`/`readonly`), active.

**`session`** — token (PK), user_id, expires_at. The cookie holds the token; the server
holds the session, so signing out really ends it.

**`audit_log`** — user_id, action (`read`/`create`/`update`/`delete`/`login`), entity,
entity_id, detail, at. Append-only. Reads of a patient chart, a visit and a document are
logged, not just writes.

## Clinical core

**`patient`** — clinic_id, mrn (unique), given_name, family_name, arabic_name, dob, sex,
phone, email, national_id, address, emergency_contact, alerts (allergies and
contraindications as free text for now), preferred_language, `is_synthetic`, status
(`active`/`inactive`/`merged`). Never deleted.

**`episode_of_care`** — patient_id, title, referring_doctor, start_date, discharge_date,
status (`active`/`discharged`/`on_hold`). One treatment case.

**`care_plan`** — episode_id, frequency_per_week, duration_weeks, authorised_visits,
start_date, end_date, status. The plan the schedule counts visits against.

**`encounter`** — patient_id, episode_id, practitioner_id, encounter_date, type
(`evaluation`/`followup`/`reassessment`/`discharge`), status
(`draft`/`signed`/`cancelled`), note_subjective, note_objective, note_assessment,
note_plan. A signed note is locked: corrections become addenda, not edits.

**`condition`** — patient_id, episode_id, code_id, laterality, onset_date, status
(`active`/`resolved`/`ruled_out`), is_primary, recorded_by. The problem list.

**`encounter_diagnosis`** — encounter_id, condition_id, is_primary. Which diagnoses a
visit addressed.

## Coding

**`code_system`** — name, version, effective_from, effective_to. One row per set and
version: ICD-10-CM 2026 ships; CPT and ICF are imported by the clinic.

**`code`** — system_id, code, display, chapter, pt_common (ranking hint), status. Unique
on (system_id, code).

**`code_fts`** — FTS5 index over code, display and chapter. Rebuilt after an import.

**`code_pick`** — body_region, code_id, sort. The starter physiotherapy condition list.
Only codes whose official display mentions the region are kept.

**`payer`** — clinic_id, name, kind (`self_pay`/`insurer`/`corporate`), unit_rule
(`eight_minute`/`midpoint`/`flat`).

**`intervention`** — clinic_id (null for the shipped starter list), code, name, name_ar,
category, default_minutes, timed, source (`internal`/`cpt`/`clinic`). Neutral names, no
CPT text.

**`intervention_performed`** — encounter_id, patient_id, intervention_id, minutes, units,
payer_id, note, created_by. `units` is computed at write time from the payer's rule.

## Outcomes

**`outcome_measure_definition`** — code, name, type (`patient_reported` /
`clinician_measured`), min_value, max_value, unit, direction (`higher_better` /
`higher_worse`), body_region, mcid, mdc, mcid_source, license_note.

**`outcome_result`** — patient_id, episode_id, encounter_id, measure_id, value, side,
joint, notes, recorded_by, recorded_at. One row per measure per visit.

**`goal`** — patient_id, episode_id, measure_id, title, baseline, target, due_date,
status (`open`/`met`/`not_met`/`cancelled`), note.

**`reassessment_rule`** — measure_id, every_n_visits, at_discharge. Drives the
"re-assessment due" prompt.

**`feedback`** — patient_id, encounter_id, score 1-5, comment, needs_follow_up.

## Documents

**`document`** — clinic_id, patient_id, type, title, doc_date, source, filename,
mime_type, byte_size, sha256, storage_key, pages, language, review_status, uploaded_by,
deleted_at. The original bytes are stored untouched under their hash.

**`document_link`** — document_id, target_type (`episode`/`encounter`/`condition`/`goal`),
target_id, note. Many-to-many: one report explains several things.

**`document_text`** — document_id, page, text, confidence. OCR or PDF text layer, kept
apart from the original.

**`document_text_fts`** — FTS5 index over `document_text`, for clinic-wide search.

## System

**`import_batch`** — kind, filename, rows_total, rows_ok, rows_error, errors, created_by.
Every bulk import is recorded, including the code import above.

## Relationships at a glance

```
patient 1─n episode_of_care 1─n care_plan
patient 1─n condition n─1 code
patient 1─n encounter 1─n encounter_diagnosis n─1 condition
encounter 1─n intervention_performed n─1 intervention n─1 payer (unit rule)
patient 1─n outcome_result n─1 outcome_measure_definition 1─1 reassessment_rule
patient 1─n goal n─1 outcome_measure_definition
patient 1─n document 1─n document_link (episode | encounter | condition | goal)
document 1─n document_text (indexed)
```

## appointment (migration 005)

One row per booked slot: clinic, patient, practitioner, `starts_at`, `ends_at`, `visit_type`, `status`, optional room and notes, and `encounter_id` once the patient checks in. Back-to-back appointments are not conflicts; only `scheduled` and `arrived` rows block time.

## Money (migration 006)

package_def, patient_package, package_use, ledger_entry, invoice, invoice_line, payment, commission_rule. The prepaid balance is the sum of ledger_entry. A package's revenue is recognized per session in package_use, so a refund or an unused package does not inflate commission.
