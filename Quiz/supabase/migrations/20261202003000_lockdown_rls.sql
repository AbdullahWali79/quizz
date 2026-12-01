-- ====================================================================
-- Lock down Row Level Security (RLS) across all tables
-- Run manually in the Supabase SQL Editor.
-- The Express backend uses SUPABASE_SERVICE_ROLE_KEY (bypasses RLS).
-- Anon/authenticated browser keys MUST NOT access sensitive tables.
-- ====================================================================

-- 1. Ensure RLS is enabled on all core tables
ALTER TABLE IF EXISTS subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS buzzer_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS scoring_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS results ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS competition_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS app_state_backup ENABLE ROW LEVEL SECURITY;

-- Optional tables from initial schema migration (drop permissive policies if they exist)
ALTER TABLE IF EXISTS topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS answers ENABLE ROW LEVEL SECURITY;

-- 2. Drop all overly-permissive "Allow anon all" policies
DROP POLICY IF EXISTS "Allow anon all on subjects" ON subjects;
DROP POLICY IF EXISTS "Allow anon all on rounds" ON rounds;
DROP POLICY IF EXISTS "Allow anon all on participants" ON participants;
DROP POLICY IF EXISTS "Allow anon all on questions" ON questions;
DROP POLICY IF EXISTS "Allow anon all on quiz_attempts" ON quiz_attempts;
DROP POLICY IF EXISTS "Allow anon all on buzzer_events" ON buzzer_events;
DROP POLICY IF EXISTS "Allow anon all on scoring_events" ON scoring_events;
DROP POLICY IF EXISTS "Allow anon all on announcements" ON announcements;
DROP POLICY IF EXISTS "Allow anon all on results" ON results;
DROP POLICY IF EXISTS "Allow anon all on competition_settings" ON competition_settings;
DROP POLICY IF EXISTS "Allow anon all on app_state_backup" ON app_state_backup;

-- Drop any other legacy anon read policies on sensitive tables
DROP POLICY IF EXISTS "Public can view published results" ON results;
DROP POLICY IF EXISTS "Public can view active subjects" ON subjects;
DROP POLICY IF EXISTS "Public can view rounds" ON rounds;
DROP POLICY IF EXISTS "Public can view published announcements" ON announcements;
DROP POLICY IF EXISTS "Public can view announcements" ON announcements;

-- 3. Sensitive tables intentionally have ZERO anon/authenticated policies:
--    - app_state_backup (full DB snapshot + admin password hash)
--    - competition_settings (quizzes + correct answers, sub-admins, AI keys)
--    - participants (student password hashes, emails, phone numbers)
--    - questions (correct answers + explanations)
--    - quiz_attempts
--    - scoring_events
--    - results
--    - buzzer_events

-- 4. Public read-only policies ONLY on genuinely public catalog/announcement data
CREATE POLICY "Public can view active subjects"
  ON subjects FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

CREATE POLICY "Public can view rounds"
  ON rounds FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public can view published announcements"
  ON announcements FOR SELECT
  TO anon, authenticated
  USING (is_published = true);
