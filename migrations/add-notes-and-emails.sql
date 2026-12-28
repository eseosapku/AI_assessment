-- 1. Learning from the student's own notes (lib/studylab/documents). The words
--    of a file and its outline; never the file. Lessons point at one part of it.
CREATE TABLE IF NOT EXISTS study_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'text',       -- pdf | slides | word | text | photos
  page_word VARCHAR(10) NOT NULL DEFAULT 'page',  -- page | slide | part
  subject VARCHAR(60),
  page_count INTEGER NOT NULL DEFAULT 0,
  pages_read INTEGER NOT NULL DEFAULT 0,
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_study_documents_user ON study_documents(user_id, created_at DESC);

ALTER TABLE learnspaces
  ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES study_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS document_section VARCHAR(8);
CREATE INDEX IF NOT EXISTS idx_learnspaces_document ON learnspaces(document_id) WHERE document_id IS NOT NULL;

-- 2. Emails (lib/mailer). What each person wants, and what has been sent: the
--    log is what stops the same email going twice, so a row is written before
--    its email is handed over.
CREATE TABLE IF NOT EXISTS email_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reminders BOOLEAN NOT NULL DEFAULT TRUE,  -- today's session, homework, getting started
  weekly BOOLEAN NOT NULL DEFAULT TRUE,     -- the Sunday summary
  news BOOLEAN NOT NULL DEFAULT TRUE,       -- articles and announcements
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL,
  about VARCHAR(80) NOT NULL,               -- the day, the assignment, the post: one email for each
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, kind, about)
);
CREATE INDEX IF NOT EXISTS idx_email_log_sent ON email_log(sent_at);

CREATE TABLE IF NOT EXISTS email_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  audience VARCHAR(20) NOT NULL DEFAULT 'students', -- students | subscribed | free | teachers
  status VARCHAR(10) NOT NULL DEFAULT 'sending',    -- sending | sent | stopped
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

-- 3. Steps with no row of their own, for the new-student view in admin
--    (lib/admin/new-students.ts). One row for each person and step.
CREATE TABLE IF NOT EXISTS user_firsts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  step VARCHAR(20) NOT NULL,                -- paywall: the subscription sheet was shown
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, step)
);
