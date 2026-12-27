-- The student's study plan settings: exam date, study days and subjects
-- (lib/study-plan.ts). Additive and nullable; the app works without it, keeping
-- the plan in the browser until this has been run.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS study_plan JSONB;

-- The days a student reviewed Recall cards, for the streak. A card keeps only
-- its latest review, so an earlier day would vanish once its cards came round.
CREATE TABLE IF NOT EXISTS recall_days (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  cards INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, day)
);

COMMENT ON COLUMN users.study_plan IS 'Study plan settings: {v, examDate, days, subjects, startedOn}. NULL until the student makes one.';
