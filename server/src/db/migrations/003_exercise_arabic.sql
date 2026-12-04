-- Patient education in Arabic. The English text stays the clinical source; these
-- columns carry what the patient reads on the printed sheet.
ALTER TABLE exercise ADD COLUMN name_ar TEXT;
ALTER TABLE exercise ADD COLUMN instructions_ar TEXT;
