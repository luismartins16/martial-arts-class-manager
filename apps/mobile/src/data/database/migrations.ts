import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'mat-demo.db';
export const DATABASE_VERSION = 11;

export const INITIAL_SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY NOT NULL,
  source_key TEXT,
  name TEXT NOT NULL CHECK (length(trim(name)) >= 2),
  student_group TEXT NOT NULL CHECK (student_group IN ('KIDS', 'ADULTS')),
  class_group TEXT CHECK (class_group IS NULL OR class_group IN ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS')),
  birth_year INTEGER CHECK (birth_year IS NULL OR birth_year BETWEEN 1901 AND 2100),
  birth_year_review_required INTEGER NOT NULL DEFAULT 0
    CHECK (birth_year_review_required IN (0, 1)),
  started_at TEXT,
  has_team_kimono INTEGER NOT NULL DEFAULT 0 CHECK (has_team_kimono IN (0, 1)),
  last_graduated_at TEXT,
  belt_color TEXT CHECK (belt_color IS NULL OR belt_color IN ('WHITE', 'GREY', 'YELLOW', 'ORANGE', 'GREEN', 'BLUE', 'PURPLE', 'BROWN', 'BLACK')),
  belt_degrees INTEGER NOT NULL DEFAULT 0 CHECK (belt_degrees BETWEEN 0 AND 4),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  archived_at TEXT,
  archive_reason TEXT,
  notes TEXT,
  deleted_at TEXT,
  remote_id TEXT,
  sync_pending INTEGER NOT NULL DEFAULT 1 CHECK (sync_pending IN (0, 1)),
  profile_sync_review INTEGER NOT NULL DEFAULT 0 CHECK (profile_sync_review IN (0, 1, 2)),
  synced_at TEXT,
  remote_updated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_students_group_status_name
  ON students(class_group, status, name COLLATE NOCASE);

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_source_key
  ON students(source_key) WHERE source_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_remote_id
  ON students(remote_id) WHERE remote_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS class_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  student_group TEXT NOT NULL CHECK (student_group IN ('KIDS', 'ADULTS')),
  class_group TEXT CHECK (class_group IS NULL OR class_group IN ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS')),
  starts_at TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'COMPLETED', 'CANCELLED')),
  completed_at TEXT,
  remote_id TEXT,
  sync_pending INTEGER NOT NULL DEFAULT 1 CHECK (sync_pending IN (0, 1)),
  synced_at TEXT,
  remote_updated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_class_sessions_starts_at
  ON class_sessions(starts_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_class_sessions_remote_id
  ON class_sessions(remote_id) WHERE remote_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS extra_classes (
  id TEXT PRIMARY KEY NOT NULL,
  student_group TEXT NOT NULL CHECK (student_group IN ('KIDS', 'ADULTS')),
  class_group TEXT CHECK (class_group IS NULL OR class_group IN ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS')),
  starts_at TEXT NOT NULL,
  title TEXT NOT NULL,
  remote_id TEXT,
  sync_pending INTEGER NOT NULL DEFAULT 1 CHECK (sync_pending IN (0, 1)),
  synced_at TEXT,
  remote_updated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_extra_classes_starts_at
  ON extra_classes(starts_at ASC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_extra_classes_remote_id
  ON extra_classes(remote_id) WHERE remote_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS attendance (
  session_id TEXT NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'UNMARKED' CHECK (status IN ('UNMARKED', 'PRESENT', 'ABSENT', 'EXCUSED')),
  marked_at TEXT,
  sync_pending INTEGER NOT NULL DEFAULT 1 CHECK (sync_pending IN (0, 1)),
  synced_at TEXT,
  remote_updated_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_attendance_student
  ON attendance(student_id, session_id);

CREATE TABLE IF NOT EXISTS assessments (
  session_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  behaviour_score INTEGER CHECK (behaviour_score BETWEEN 1 AND 5),
  technical_score INTEGER CHECK (technical_score BETWEEN 1 AND 5),
  notes TEXT,
  sync_pending INTEGER NOT NULL DEFAULT 1 CHECK (sync_pending IN (0, 1)),
  synced_at TEXT,
  remote_updated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (session_id, student_id),
  FOREIGN KEY (session_id, student_id)
    REFERENCES attendance(session_id, student_id) ON DELETE CASCADE,
  CHECK (behaviour_score IS NOT NULL OR technical_score IS NOT NULL OR notes IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS session_timers (
  session_id TEXT PRIMARY KEY NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  fight_seconds INTEGER NOT NULL DEFAULT 300 CHECK (fight_seconds BETWEEN 60 AND 600),
  rest_seconds INTEGER NOT NULL DEFAULT 60 CHECK (rest_seconds BETWEEN 60 AND 300),
  phase TEXT NOT NULL DEFAULT 'FIGHT' CHECK (phase IN ('FIGHT', 'REST')),
  period_number INTEGER NOT NULL DEFAULT 1 CHECK (period_number >= 1),
  completed_fights INTEGER NOT NULL DEFAULT 0 CHECK (completed_fights >= 0),
  remaining_seconds INTEGER NOT NULL DEFAULT 300 CHECK (remaining_seconds >= 0),
  is_running INTEGER NOT NULL DEFAULT 0 CHECK (is_running IN (0, 1)),
  phase_ends_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_metadata (
  metadata_key TEXT PRIMARY KEY NOT NULL,
  metadata_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export const MIGRATION_2_SQL = `
ALTER TABLE students ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_source_key
  ON students(source_key) WHERE source_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS app_metadata (
  metadata_key TEXT PRIMARY KEY NOT NULL,
  metadata_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export const MIGRATION_3_SQL = `
ALTER TABLE students ADD COLUMN belt_color TEXT
  CHECK (belt_color IS NULL OR belt_color IN ('WHITE', 'GREY', 'YELLOW', 'ORANGE', 'GREEN', 'BLUE', 'PURPLE', 'BROWN', 'BLACK'));
ALTER TABLE students ADD COLUMN belt_degrees INTEGER NOT NULL DEFAULT 0
  CHECK (belt_degrees BETWEEN 0 AND 4);
`;

export const MIGRATION_4_SQL = `
ALTER TABLE students ADD COLUMN last_graduated_at TEXT;
CREATE TABLE IF NOT EXISTS extra_classes (
  id TEXT PRIMARY KEY NOT NULL,
  student_group TEXT NOT NULL CHECK (student_group IN ('KIDS', 'ADULTS')),
  starts_at TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_extra_classes_starts_at
  ON extra_classes(starts_at ASC);
`;

export const MIGRATION_5_SQL = `
ALTER TABLE students ADD COLUMN remote_id TEXT;
ALTER TABLE students ADD COLUMN sync_pending INTEGER NOT NULL DEFAULT 1
  CHECK (sync_pending IN (0, 1));
ALTER TABLE students ADD COLUMN synced_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_remote_id
  ON students(remote_id) WHERE remote_id IS NOT NULL;
`;

export const MIGRATION_6_SQL = `
ALTER TABLE students ADD COLUMN deleted_at TEXT;
ALTER TABLE students ADD COLUMN remote_updated_at TEXT;

ALTER TABLE class_sessions ADD COLUMN remote_id TEXT;
ALTER TABLE class_sessions ADD COLUMN sync_pending INTEGER NOT NULL DEFAULT 1
  CHECK (sync_pending IN (0, 1));
ALTER TABLE class_sessions ADD COLUMN synced_at TEXT;
ALTER TABLE class_sessions ADD COLUMN remote_updated_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_class_sessions_remote_id
  ON class_sessions(remote_id) WHERE remote_id IS NOT NULL;

ALTER TABLE extra_classes ADD COLUMN remote_id TEXT;
ALTER TABLE extra_classes ADD COLUMN sync_pending INTEGER NOT NULL DEFAULT 1
  CHECK (sync_pending IN (0, 1));
ALTER TABLE extra_classes ADD COLUMN synced_at TEXT;
ALTER TABLE extra_classes ADD COLUMN remote_updated_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_extra_classes_remote_id
  ON extra_classes(remote_id) WHERE remote_id IS NOT NULL;

ALTER TABLE attendance ADD COLUMN sync_pending INTEGER NOT NULL DEFAULT 1
  CHECK (sync_pending IN (0, 1));
ALTER TABLE attendance ADD COLUMN synced_at TEXT;
ALTER TABLE attendance ADD COLUMN remote_updated_at TEXT;

ALTER TABLE assessments ADD COLUMN sync_pending INTEGER NOT NULL DEFAULT 1
  CHECK (sync_pending IN (0, 1));
ALTER TABLE assessments ADD COLUMN synced_at TEXT;
ALTER TABLE assessments ADD COLUMN remote_updated_at TEXT;
`;

export const MIGRATION_7_SQL = `
CREATE TABLE IF NOT EXISTS session_timers (
  session_id TEXT PRIMARY KEY NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  fight_seconds INTEGER NOT NULL DEFAULT 300 CHECK (fight_seconds BETWEEN 60 AND 600),
  rest_seconds INTEGER NOT NULL DEFAULT 60 CHECK (rest_seconds BETWEEN 60 AND 300),
  phase TEXT NOT NULL DEFAULT 'FIGHT' CHECK (phase IN ('FIGHT', 'REST')),
  period_number INTEGER NOT NULL DEFAULT 1 CHECK (period_number >= 1),
  completed_fights INTEGER NOT NULL DEFAULT 0 CHECK (completed_fights >= 0),
  remaining_seconds INTEGER NOT NULL DEFAULT 300 CHECK (remaining_seconds >= 0),
  is_running INTEGER NOT NULL DEFAULT 0 CHECK (is_running IN (0, 1)),
  phase_ends_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export const MIGRATION_8_SQL = `
ALTER TABLE students ADD COLUMN class_group TEXT
  CHECK (class_group IS NULL OR class_group IN ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS'));
UPDATE students
SET class_group = CASE
  WHEN student_group = 'ADULTS' THEN 'ADULTS'
  WHEN birth_date IS NOT NULL
    AND CAST(strftime('%Y', 'now') AS INTEGER) - CAST(substr(birth_date, 1, 4) AS INTEGER) <= 7
    THEN 'KIDS_1'
  ELSE 'KIDS_2'
END;
UPDATE students SET sync_pending = 1 WHERE student_group = 'KIDS';
DROP INDEX IF EXISTS idx_students_group_status_name;
CREATE INDEX idx_students_group_status_name
  ON students(class_group, status, name COLLATE NOCASE);

ALTER TABLE class_sessions ADD COLUMN class_group TEXT
  CHECK (class_group IS NULL OR class_group IN ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS'));
UPDATE class_sessions SET class_group = student_group;

ALTER TABLE extra_classes ADD COLUMN class_group TEXT
  CHECK (class_group IS NULL OR class_group IN ('KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS'));
UPDATE extra_classes SET class_group = student_group;
`;

export const MIGRATION_9_SQL = `
ALTER TABLE students ADD COLUMN birth_year INTEGER
  CHECK (birth_year IS NULL OR birth_year BETWEEN 1901 AND 2100);
ALTER TABLE students ADD COLUMN birth_year_review_required INTEGER NOT NULL DEFAULT 0
  CHECK (birth_year_review_required IN (0, 1));
UPDATE students
SET birth_year = CASE
      WHEN birth_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
       AND CAST(substr(birth_date, 1, 4) AS INTEGER)
           BETWEEN 1901 AND CAST(strftime('%Y', 'now') AS INTEGER)
      THEN CAST(substr(birth_date, 1, 4) AS INTEGER)
      ELSE NULL
    END,
    birth_year_review_required = CASE
      WHEN birth_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
       AND CAST(substr(birth_date, 1, 4) AS INTEGER)
           BETWEEN 1901 AND CAST(strftime('%Y', 'now') AS INTEGER)
      THEN 0
      ELSE 1
    END;
`;

// 2: aguarda a primeira leitura do servidor; 1: aguarda confirmação do professor.
export const MIGRATION_10_SQL = `
ALTER TABLE students ADD COLUMN profile_sync_review INTEGER NOT NULL DEFAULT 0
  CHECK (profile_sync_review IN (0, 1, 2));
UPDATE students SET profile_sync_review = 2;
`;

export const MIGRATION_11_SQL = `
ALTER TABLE students ADD COLUMN has_team_kimono INTEGER NOT NULL DEFAULT 0
  CHECK (has_team_kimono IN (0, 1));
`;

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  const result = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
  );
  let currentVersion = result?.user_version ?? 0;

  if (currentVersion > DATABASE_VERSION) {
    throw new Error(
      `A base de dados usa uma versão futura (${currentVersion}). Atualiza a aplicação.`,
    );
  }

  if (currentVersion === 0) {
    await db.execAsync(INITIAL_SCHEMA_SQL);
    currentVersion = DATABASE_VERSION;
  }

  if (currentVersion < 2) {
    await db.execAsync(MIGRATION_2_SQL);
    currentVersion = 2;
  }


  if (currentVersion < 3) {
    await db.execAsync(MIGRATION_3_SQL);
    currentVersion = 3;
  }

  if (currentVersion < 4) {
    await db.execAsync(MIGRATION_4_SQL);
    currentVersion = 4;
  }

  if (currentVersion < 5) {
    await db.execAsync(MIGRATION_5_SQL);
    currentVersion = 5;
  }

  if (currentVersion < 6) {
    await db.execAsync(MIGRATION_6_SQL);
    currentVersion = 6;
  }

  if (currentVersion < 7) {
    await db.execAsync(MIGRATION_7_SQL);
    currentVersion = 7;
  }

  if (currentVersion < 8) {
    await db.execAsync(MIGRATION_8_SQL);
    currentVersion = 8;
  }

  if (currentVersion < 9) {
    await db.execAsync(MIGRATION_9_SQL);
    currentVersion = 9;
  }

  if (currentVersion < 10) {
    await db.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_10_SQL);
      await transaction.execAsync('PRAGMA user_version = 10');
    });
    currentVersion = 10;
  }

  if (currentVersion < 11) {
    await db.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_11_SQL);
      await transaction.execAsync('PRAGMA user_version = 11');
    });
    currentVersion = 11;
  }

  await db.execAsync(`PRAGMA user_version = ${currentVersion}`);
}
