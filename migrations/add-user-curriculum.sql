-- Owner-approved 2026-12-08; apply by hand only after the owner says yes.
ALTER TABLE users ADD COLUMN IF NOT EXISTS curriculum SMALLINT NULL;
COMMENT ON COLUMN users.curriculum IS 'Saved class curriculum: 0 REB, 1 Cambridge, 2 NERDC (lib/curriculum-registry.ts)';
