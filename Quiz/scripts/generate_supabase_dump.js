import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, '..', 'data', 'database.json');
const outputPath = path.join(__dirname, '..', 'supabase', 'master_schema_and_seed.sql');

if (!fs.existsSync(dbPath)) {
  console.error('database.json not found at:', dbPath);
  process.exit(1);
}

const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

function escapeSql(str) {
  if (str === null || str === undefined) return 'NULL';
  return "'" + String(str).replace(/'/g, "''") + "'";
}

function escapeJson(obj) {
  if (obj === null || obj === undefined) return 'NULL';
  return escapeSql(JSON.stringify(obj)) + '::jsonb';
}

let sql = `-- ====================================================================
-- Battle of Brains 2026 — Master PostgreSQL / Supabase Schema & Data Seed
-- Host Project: https://dsxsezwvbzroemcbwbek.supabase.co
-- Generated automatically for Full Real-Time Sync & Persistence
-- ====================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. TABLES DEFINITIONS
CREATE TABLE IF NOT EXISTS subjects (
    id VARCHAR(64) PRIMARY KEY,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(256) NOT NULL,
    difficulty VARCHAR(64) NOT NULL DEFAULT 'Moderate',
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rounds (
    round_number INT PRIMARY KEY,
    title VARCHAR(256) NOT NULL,
    stage_badge VARCHAR(256),
    time_limit_seconds INT NOT NULL,
    questions_count INT NOT NULL DEFAULT 5,
    marking_correct NUMERIC(4,2) NOT NULL DEFAULT 1.00,
    marking_negative NUMERIC(4,2) NOT NULL DEFAULT 0.00,
    qualification_rule TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS participants (
    id VARCHAR(64) PRIMARY KEY,
    student_id VARCHAR(64) UNIQUE,
    full_name VARCHAR(256) NOT NULL,
    email VARCHAR(256),
    phone VARCHAR(64),
    department VARCHAR(128) DEFAULT 'Computer Science',
    degree_program VARCHAR(128) DEFAULT 'BS Computer Science',
    semester VARCHAR(64) DEFAULT '4th Semester',
    university_name VARCHAR(256) DEFAULT 'COMSATS University Islamabad',
    campus VARCHAR(128) DEFAULT 'Islamabad Campus',
    region VARCHAR(128) DEFAULT 'Federal Capital',
    password_hash VARCHAR(256),
    registration_status VARCHAR(64) DEFAULT 'Pending',
    status VARCHAR(64) DEFAULT 'Pending',
    role VARCHAR(64) DEFAULT 'Participant',
    rules_accepted BOOLEAN NOT NULL DEFAULT TRUE,
    is_online BOOLEAN NOT NULL DEFAULT FALSE,
    last_login_at TIMESTAMPTZ,
    last_active_at TIMESTAMPTZ,
    registered_at TIMESTAMPTZ DEFAULT NOW(),
    admin_notes TEXT,
    raw_data JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS questions (
    id VARCHAR(64) PRIMARY KEY,
    subject_id VARCHAR(64),
    subject_name VARCHAR(256),
    round_number INT NOT NULL DEFAULT 1,
    difficulty VARCHAR(64) NOT NULL DEFAULT 'Moderate',
    question_text TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    correct_option INT NOT NULL DEFAULT 0,
    explanation TEXT,
    is_tie_breaker BOOLEAN NOT NULL DEFAULT FALSE,
    version INT NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    raw_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id VARCHAR(64) PRIMARY KEY,
    student_id VARCHAR(64),
    round_number INT NOT NULL DEFAULT 1,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    status VARCHAR(64) NOT NULL DEFAULT 'in_progress',
    total_score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    answers JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_disqualified BOOLEAN NOT NULL DEFAULT FALSE,
    raw_data JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buzzer_events (
    id VARCHAR(64) PRIMARY KEY,
    question_id VARCHAR(64),
    student_id VARCHAR(64),
    student_name VARCHAR(256),
    buzzed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    response_deadline TIMESTAMPTZ,
    outcome VARCHAR(64),
    score_delta NUMERIC(4,2) DEFAULT 0.00,
    adjudicated_by VARCHAR(128) DEFAULT 'Admin',
    raw_data JSONB
);

CREATE TABLE IF NOT EXISTS scoring_events (
    id VARCHAR(64) PRIMARY KEY,
    attempt_id VARCHAR(64),
    student_id VARCHAR(64),
    round_number INT NOT NULL,
    points NUMERIC(6,2) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    raw_data JSONB
);

CREATE TABLE IF NOT EXISTS announcements (
    id VARCHAR(64) PRIMARY KEY,
    title VARCHAR(256) NOT NULL,
    content TEXT NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'General',
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    raw_data JSONB
);

CREATE TABLE IF NOT EXISTS results (
    id VARCHAR(64) PRIMARY KEY,
    student_id VARCHAR(64),
    student_name VARCHAR(256),
    round_number INT NOT NULL,
    score NUMERIC(6,2) NOT NULL DEFAULT 0.00,
    rank INT,
    is_qualified BOOLEAN NOT NULL DEFAULT FALSE,
    raw_data JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition_settings (
    key VARCHAR(64) PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_state_backup (
    key VARCHAR(64) PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ====================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ====================================================================
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE buzzer_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE scoring_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE results ENABLE ROW LEVEL SECURITY;
ALTER TABLE competition_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_state_backup ENABLE ROW LEVEL SECURITY;

-- Allow full read/write for frontend & server using the publishable/anon key
DROP POLICY IF EXISTS "Allow anon all on subjects" ON subjects;
CREATE POLICY "Allow anon all on subjects" ON subjects FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on rounds" ON rounds;
CREATE POLICY "Allow anon all on rounds" ON rounds FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on participants" ON participants;
CREATE POLICY "Allow anon all on participants" ON participants FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on questions" ON questions;
CREATE POLICY "Allow anon all on questions" ON questions FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on quiz_attempts" ON quiz_attempts;
CREATE POLICY "Allow anon all on quiz_attempts" ON quiz_attempts FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on buzzer_events" ON buzzer_events;
CREATE POLICY "Allow anon all on buzzer_events" ON buzzer_events FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on scoring_events" ON scoring_events;
CREATE POLICY "Allow anon all on scoring_events" ON scoring_events FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on announcements" ON announcements;
CREATE POLICY "Allow anon all on announcements" ON announcements FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on results" ON results;
CREATE POLICY "Allow anon all on results" ON results FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on competition_settings" ON competition_settings;
CREATE POLICY "Allow anon all on competition_settings" ON competition_settings FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon all on app_state_backup" ON app_state_backup;
CREATE POLICY "Allow anon all on app_state_backup" ON app_state_backup FOR ALL USING (true) WITH CHECK (true);

-- ====================================================================
-- REALTIME REPLICATION (CRITICAL FOR LIVE SYNCING)
-- ====================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'announcements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE announcements;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'buzzer_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE buzzer_events;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'competition_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE competition_settings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'quiz_attempts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE quiz_attempts;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE participants;
  END IF;
END $$;

-- ====================================================================
-- DATA SEED (SUBJECTS, ROUNDS, PARTICIPANTS, QUESTIONS, SETTINGS)
-- ====================================================================
`;

// Seed subjects
if (Array.isArray(db.subjects)) {
  sql += `\n-- Seed Subjects\nINSERT INTO subjects (id, code, name, difficulty, description) VALUES\n`;
  const subjectRows = db.subjects.map(s => {
    return `(${escapeSql(s.id)}, ${escapeSql(s.code || s.id.toUpperCase())}, ${escapeSql(s.name)}, ${escapeSql(s.difficulty || 'Moderate')}, ${escapeSql(s.description || '')})`;
  });
  sql += subjectRows.join(',\n') + `\nON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description;\n`;
}

// Seed rounds
if (Array.isArray(db.rounds)) {
  sql += `\n-- Seed Rounds\nINSERT INTO rounds (round_number, title, stage_badge, time_limit_seconds, questions_count, marking_correct, marking_negative, qualification_rule, is_active) VALUES\n`;
  const roundRows = db.rounds.map(r => {
    return `(${r.roundNumber || r.round_number || 1}, ${escapeSql(r.title || 'Round')}, ${escapeSql(r.stageBadge || r.stage_badge || '')}, ${r.timeLimitSeconds || r.time_limit_seconds || 30}, ${r.questionsCount || r.questions_count || 5}, ${r.markingCorrect || 1.0}, ${r.markingNegative || 0.0}, ${escapeSql(r.qualificationRule || 'Top qualify')}, ${r.isActive ? 'TRUE' : 'FALSE'})`;
  });
  sql += roundRows.join(',\n') + `\nON CONFLICT (round_number) DO UPDATE SET title = EXCLUDED.title, is_active = EXCLUDED.is_active;\n`;
}

// Seed participants
if (Array.isArray(db.participants) && db.participants.length > 0) {
  sql += `\n-- Seed Participants (${db.participants.length} registered students)\nINSERT INTO participants (id, student_id, full_name, email, phone, department, degree_program, semester, university_name, campus, region, password_hash, registration_status, status, role, rules_accepted, registered_at, raw_data) VALUES\n`;
  const pRows = db.participants.map(p => {
    return `(${escapeSql(p.id)}, ${escapeSql(p.studentId || p.student_id)}, ${escapeSql(p.fullName || p.full_name || 'Participant')}, ${escapeSql(p.email)}, ${escapeSql(p.phone || p.mobile)}, ${escapeSql(p.department || 'Computer Science')}, ${escapeSql(p.degreeProgram || 'BS Computer Science')}, ${escapeSql(p.semester || '4th Semester')}, ${escapeSql(p.universityName || 'COMSATS University Islamabad')}, ${escapeSql(p.campus || 'Islamabad Campus')}, ${escapeSql(p.region || 'Federal Capital')}, ${escapeSql(p.passwordHash)}, ${escapeSql(p.registrationStatus || 'Approved')}, ${escapeSql(p.status || 'Approved')}, ${escapeSql(p.role || 'Participant')}, ${p.rulesAccepted !== false ? 'TRUE' : 'FALSE'}, ${escapeSql(p.registeredAt || new Date().toISOString())}, ${escapeJson(p)})`;
  });
  sql += pRows.join(',\n') + `\nON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, registration_status = EXCLUDED.registration_status, password_hash = EXCLUDED.password_hash;\n`;
}

// Seed questions
if (Array.isArray(db.questions) && db.questions.length > 0) {
  sql += `\n-- Seed Questions (${db.questions.length} questions)\nINSERT INTO questions (id, subject_id, subject_name, round_number, difficulty, question_text, options, correct_option, explanation, is_tie_breaker, version, is_active, raw_data) VALUES\n`;
  const qRows = db.questions.map(q => {
    const opts = Array.isArray(q.options) ? q.options : [];
    const correct = typeof q.correct === 'number' ? q.correct : 0;
    return `(${escapeSql(q.id)}, ${escapeSql(q.subjectId || q.subject || 'pf')}, ${escapeSql(q.subjectName || '')}, ${q.roundNumber || 1}, ${escapeSql(q.difficulty || 'Moderate')}, ${escapeSql(q.question || q.questionText || '')}, ${escapeJson(opts)}, ${correct}, ${escapeSql(q.explanation || '')}, ${q.isTieBreaker ? 'TRUE' : 'FALSE'}, ${q.version || 1}, ${q.isActive !== false ? 'TRUE' : 'FALSE'}, ${escapeJson(q)})`;
  });
  sql += qRows.join(',\n') + `\nON CONFLICT (id) DO UPDATE SET question_text = EXCLUDED.question_text, options = EXCLUDED.options, correct_option = EXCLUDED.correct_option;\n`;
}

// Seed announcements
if (Array.isArray(db.announcements) && db.announcements.length > 0) {
  sql += `\n-- Seed Announcements\nINSERT INTO announcements (id, title, content, category, is_published, raw_data) VALUES\n`;
  const aRows = db.announcements.map((a, idx) => {
    const aId = a.id || `ANN-${idx + 1}`;
    return `(${escapeSql(aId)}, ${escapeSql(a.title || 'Announcement')}, ${escapeSql(a.content || a.message || '')}, ${escapeSql(a.category || 'General')}, ${a.isPublished !== false ? 'TRUE' : 'FALSE'}, ${escapeJson(a)})`;
  });
  sql += aRows.join(',\n') + `\nON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content;\n`;
}

// Seed buzzer events
if (Array.isArray(db.buzzerEvents) && db.buzzerEvents.length > 0) {
  sql += `\n-- Seed Buzzer Events\nINSERT INTO buzzer_events (id, question_id, student_id, student_name, outcome, score_delta, raw_data) VALUES\n`;
  const bRows = db.buzzerEvents.map((b, idx) => {
    const bId = b.id || `BUZZ-${idx + 1}`;
    return `(${escapeSql(bId)}, ${escapeSql(b.questionId || null)}, ${escapeSql(b.studentId || b.participantId || null)}, ${escapeSql(b.studentName || 'Contestant')}, ${escapeSql(b.outcome || 'adjudicated')}, ${b.scoreDelta || 0.0}, ${escapeJson(b)})`;
  });
  sql += bRows.join(',\n') + `\nON CONFLICT (id) DO NOTHING;\n`;
}

// Seed competition settings
sql += `\n-- Seed Competition Settings & App State Snapshot\n`;
if (db.details) {
  sql += `INSERT INTO competition_settings (key, value) VALUES ('details', ${escapeJson(db.details)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;\n`;
}
if (db.rules) {
  sql += `INSERT INTO competition_settings (key, value) VALUES ('rules', ${escapeJson(db.rules)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;\n`;
}
if (db.schedule) {
  sql += `INSERT INTO competition_settings (key, value) VALUES ('schedule', ${escapeJson(db.schedule)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;\n`;
}
if (db.buzzerState) {
  sql += `INSERT INTO competition_settings (key, value) VALUES ('buzzer_state', ${escapeJson(db.buzzerState)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;\n`;
}
if (db.rapidFireState) {
  sql += `INSERT INTO competition_settings (key, value) VALUES ('rapid_fire_state', ${escapeJson(db.rapidFireState)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;\n`;
}
if (db.adminPasswordHash) {
  sql += `INSERT INTO competition_settings (key, value) VALUES ('admin_password_hash', ${escapeJson({ hash: db.adminPasswordHash })}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;\n`;
}

// Seed entire DB snapshot into app_state_backup for fast recovery
sql += `INSERT INTO app_state_backup (key, data) VALUES ('latest_full_snapshot', ${escapeJson(db)}) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW();\n`;

fs.writeFileSync(outputPath, sql, 'utf8');
console.log('✅ Generated master Supabase migration & seed file successfully!');
console.log('Output file:', outputPath);
console.log('File size:', (fs.statSync(outputPath).size / 1024).toFixed(2), 'KB');
