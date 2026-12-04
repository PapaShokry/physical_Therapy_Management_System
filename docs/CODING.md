# Coding: ICD-10-CM now, CPT and ICF next

The plan's rule: **code systems are data, not hard-coded.** One `code_system` row per
set and version, `code` rows beneath it, and every clinical row points at a `code` id.
That way a yearly update is an import, not a release.

## What ships

| System | Status | Licence |
| --- | --- | --- |
| ICD-10-CM 2026 | Bundled, 74,719 codes | Public domain (US CMS) |
| CPT | Not bundled; import path | Copyright AMA |
| ICF | Not bundled | WHO, free to use with attribution |
| Clinic price list / internal interventions | `CLINIC` system, neutral names | Yours |

`server/data/icd10cm_2026.tsv` is generated from the CMS 2026 code descriptions file
(`icd10cm_codes_2026.txt`) as `code<TAB>display<TAB>chapter<TAB>pt_common`.

`pt_common` is a ranking hint, not a clinical statement: codes in musculoskeletal,
injury, neurological, rehabilitation and aftercare categories are ranked above the rest
when a search is ambiguous. Hand-picked "common in physiotherapy" lists can raise a code
to 2, which is what the empty-query quick list shows.

## Search behaviour

`GET /api/codes/search?q=` handles both kinds of query:

- **Code-like** (`M54.5`, `m545`): dots and spaces stripped, exact match first, then
  prefix match, then full-text. So `M54.5` returns `M5450` before `M5451`.
- **Term** (`rotator cuff`): full-text over code, display and chapter, with
  physiotherapy-common codes ranked above rare ones, and 7th-character encounter
  variants (`...A` initial, `...D` subsequent, `...S` sequela) pushed down so the
  generic form surfaces first.

Adding a code system is a data operation: insert the `code_system` row, bulk insert
`code` rows, then rebuild `code_fts`. There is an `import_batch` table for recording
each import with its row counts and errors.

## What never happens

- No CPT code is committed to this repository.
- No licensed questionnaire item text is stored; only scores, with the licence note on
  the measure definition.
