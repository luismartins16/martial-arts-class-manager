import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';

import {
  DATABASE_VERSION,
  INITIAL_SCHEMA_SQL,
  MIGRATION_2_SQL,
  MIGRATION_3_SQL,
  MIGRATION_4_SQL,
  MIGRATION_5_SQL,
  MIGRATION_6_SQL,
  MIGRATION_7_SQL,
  MIGRATION_8_SQL,
  MIGRATION_9_SQL,
} from './migrations';

describe('schema SQLite', () => {
  it('ativa integridade e journal WAL', () => {
    expect(INITIAL_SCHEMA_SQL).toContain('PRAGMA journal_mode = WAL');
    expect(INITIAL_SCHEMA_SQL).toContain('PRAGMA foreign_keys = ON');
  });

  it('impede apagar alunos referenciados por presenças', () => {
    expect(INITIAL_SCHEMA_SQL).toContain(
      'REFERENCES students(id) ON DELETE RESTRICT',
    );
  });

  it('mantém uma versão de migração positiva', () => {
    expect(DATABASE_VERSION).toBeGreaterThan(0);
  });

  it('migra uma tabela de alunos da versão 1 sem perder registos', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        student_group TEXT NOT NULL,
        birth_date TEXT,
        started_at TEXT,
        status TEXT NOT NULL,
        archived_at TEXT,
        archive_reason TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO students (
        id, name, student_group, status, created_at, updated_at
      ) VALUES ('existing', 'Aluno Existente', 'KIDS', 'ACTIVE', 'now', 'now');
    `);

    database.exec(MIGRATION_2_SQL);

    const existing = database
      .prepare('SELECT id, source_key FROM students WHERE id = ?')
      .get('existing');
    const metadataTable = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_metadata'")
      .get();

    expect(existing).toEqual({ id: 'existing', source_key: null });
    expect(metadataTable).toEqual({ name: 'app_metadata' });
    database.close();
  });

  it('adiciona faixa e graus sem perder alunos existentes', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (
        id TEXT PRIMARY KEY NOT NULL,
        source_key TEXT,
        name TEXT NOT NULL,
        student_group TEXT NOT NULL,
        birth_date TEXT,
        started_at TEXT,
        status TEXT NOT NULL,
        archived_at TEXT,
        archive_reason TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO students (
        id, name, student_group, status, created_at, updated_at
      ) VALUES ('existing', 'Aluno Existente', 'ADULTS', 'ACTIVE', 'now', 'now');
    `);

    database.exec(MIGRATION_3_SQL);
    const existing = database
      .prepare('SELECT id, belt_color, belt_degrees FROM students WHERE id = ?')
      .get('existing');

    expect(existing).toEqual({
      id: 'existing',
      belt_color: null,
      belt_degrees: 0,
    });
    database.close();
  });

  it('adiciona a última graduação e aulas extra sem perder alunos', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        student_group TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO students (id, name, student_group, created_at, updated_at)
      VALUES ('existing', 'Aluno Existente', 'KIDS', 'now', 'now');
    `);

    database.exec(MIGRATION_4_SQL);
    const existing = database
      .prepare('SELECT id, last_graduated_at FROM students WHERE id = ?')
      .get('existing');
    const extraTable = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'extra_classes'")
      .get();

    expect(existing).toEqual({ id: 'existing', last_graduated_at: null });
    expect(extraTable).toEqual({ name: 'extra_classes' });
    database.close();
  });

  it('prepara alunos existentes para sincronização sem os remover', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        student_group TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO students (id, name, student_group, created_at, updated_at)
      VALUES ('excel:1', 'Aluno Existente', 'KIDS', 'now', 'now');
    `);

    database.exec(MIGRATION_5_SQL);
    const existing = database
      .prepare('SELECT id, remote_id, sync_pending, synced_at FROM students WHERE id = ?')
      .get('excel:1');

    expect(existing).toEqual({
      id: 'excel:1',
      remote_id: null,
      sync_pending: 1,
      synced_at: null,
    });
    database.close();
  });

  it('prepara as tabelas operacionais para sincronização sem apagar histórico', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (id TEXT PRIMARY KEY, name TEXT, student_group TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE class_sessions (id TEXT PRIMARY KEY, student_group TEXT, starts_at TEXT, title TEXT, status TEXT, completed_at TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE extra_classes (id TEXT PRIMARY KEY, student_group TEXT, starts_at TEXT, title TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE attendance (session_id TEXT, student_id TEXT, status TEXT, marked_at TEXT, updated_at TEXT, PRIMARY KEY (session_id, student_id));
      CREATE TABLE assessments (session_id TEXT, student_id TEXT, behaviour_score INTEGER, technical_score INTEGER, notes TEXT, created_at TEXT, updated_at TEXT, PRIMARY KEY (session_id, student_id));
      INSERT INTO class_sessions VALUES ('session-1', 'KIDS', '2026-08-24T18:00:00Z', 'Kids', 'COMPLETED', '2026-08-24T19:00:00Z', 'now', 'now');
      INSERT INTO attendance VALUES ('session-1', 'student-1', 'PRESENT', 'now', 'now');
    `);

    database.exec(MIGRATION_6_SQL);
    const session = database
      .prepare('SELECT id, remote_id, sync_pending, synced_at FROM class_sessions')
      .get();
    const attendance = database
      .prepare('SELECT session_id, student_id, sync_pending FROM attendance')
      .get();

    expect(session).toEqual({
      id: 'session-1',
      remote_id: null,
      sync_pending: 1,
      synced_at: null,
    });
    expect(attendance).toEqual({
      session_id: 'session-1',
      student_id: 'student-1',
      sync_pending: 1,
    });
    database.close();
  });

  it('adiciona cronómetros por aula sem perder as aulas existentes', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE class_sessions (
        id TEXT PRIMARY KEY, student_group TEXT, starts_at TEXT, title TEXT,
        status TEXT, completed_at TEXT, created_at TEXT, updated_at TEXT
      );
      INSERT INTO class_sessions VALUES (
        'session-1', 'ADULTS', '2026-09-08T19:00:00Z', 'Adultos',
        'OPEN', NULL, 'now', 'now'
      );
    `);

    database.exec(MIGRATION_7_SQL);
    const session = database.prepare('SELECT id FROM class_sessions').get();
    const timerTable = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'session_timers'")
      .get();

    expect(session).toEqual({ id: 'session-1' });
    expect(timerTable).toEqual({ name: 'session_timers' });
    database.close();
  });

  it('divide alunos kids por idade e mantém as aulas antigas como histórico', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (
        id TEXT PRIMARY KEY, name TEXT, student_group TEXT, birth_date TEXT,
        status TEXT, sync_pending INTEGER, created_at TEXT, updated_at TEXT
      );
      CREATE INDEX idx_students_group_status_name ON students(student_group, status, name);
      CREATE TABLE class_sessions (
        id TEXT PRIMARY KEY, student_group TEXT, starts_at TEXT, title TEXT,
        status TEXT, created_at TEXT, updated_at TEXT
      );
      CREATE TABLE extra_classes (
        id TEXT PRIMARY KEY, student_group TEXT, starts_at TEXT, title TEXT,
        created_at TEXT, updated_at TEXT
      );
      INSERT INTO students VALUES
        ('young', 'Aluno Novo', 'KIDS', date('now', '-7 years'), 'ACTIVE', 0, 'now', 'now'),
        ('older', 'Aluno Mais Velho', 'KIDS', date('now', '-8 years'), 'ACTIVE', 0, 'now', 'now'),
        ('unknown', 'Sem Data', 'KIDS', NULL, 'ACTIVE', 0, 'now', 'now'),
        ('adult', 'Adulto', 'ADULTS', date('now', '-30 years'), 'ACTIVE', 0, 'now', 'now');
      INSERT INTO class_sessions VALUES ('old-class', 'KIDS', '2026-01-01', 'Kids', 'COMPLETED', 'now', 'now');
      INSERT INTO extra_classes VALUES ('old-extra', 'KIDS', '2026-01-02', 'Kids extra', 'now', 'now');
    `);

    database.exec(MIGRATION_8_SQL);
    const students = database.prepare('SELECT id, class_group FROM students ORDER BY id').all();
    const oldClass = database.prepare('SELECT class_group FROM class_sessions').get();

    expect(students).toEqual([
      { id: 'adult', class_group: 'ADULTS' },
      { id: 'older', class_group: 'KIDS_2' },
      { id: 'unknown', class_group: 'KIDS_2' },
      { id: 'young', class_group: 'KIDS_1' },
    ]);
    expect(oldClass).toEqual({ class_group: 'KIDS' });
    database.close();
  });

  it('deriva apenas o ano e assinala datas ausentes para revisão', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(`
      CREATE TABLE students (
        id TEXT PRIMARY KEY, birth_date TEXT
      );
      INSERT INTO students VALUES
        ('known', '2018-04-12'),
        ('unknown', NULL);
    `);

    database.exec(MIGRATION_9_SQL);
    const students = database.prepare(`
      SELECT id, birth_year, birth_year_review_required
      FROM students ORDER BY id
    `).all();

    expect(students).toEqual([
      { id: 'known', birth_year: 2018, birth_year_review_required: 0 },
      { id: 'unknown', birth_year: null, birth_year_review_required: 1 },
    ]);
    database.close();
  });

  it('executa o schema completo e cria as tabelas de negócio e metadados', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(INITIAL_SCHEMA_SQL);

    const tables = database
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all()
      .map((row) => row.name);

    expect(tables).toEqual([
      'app_metadata',
      'assessments',
      'attendance',
      'class_sessions',
      'extra_classes',
      'session_timers',
      'students',
    ]);
    database.close();
  });

  it('impede repetir a mesma origem de importação num aluno', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(INITIAL_SCHEMA_SQL);
    database.exec(`
      INSERT INTO students (
        id, source_key, name, student_group, status, created_at, updated_at
      ) VALUES ('student-1', 'excel:1', 'Aluno Um', 'KIDS', 'ACTIVE', 'now', 'now');
    `);

    expect(() =>
      database.exec(`
        INSERT INTO students (
          id, source_key, name, student_group, status, created_at, updated_at
        ) VALUES ('student-2', 'excel:1', 'Aluno Dois', 'KIDS', 'ACTIVE', 'now', 'now');
      `),
    ).toThrow();
    database.close();
  });

  it('protege um aluno com histórico contra eliminação', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(INITIAL_SCHEMA_SQL);
    database.exec(`
      INSERT INTO students (
        id, name, student_group, status, created_at, updated_at
      ) VALUES ('student-1', 'Aluno Teste', 'KIDS', 'ACTIVE', 'now', 'now');
      INSERT INTO class_sessions (
        id, student_group, starts_at, title, status, created_at, updated_at
      ) VALUES ('session-1', 'KIDS', '2026-08-23T18:00:00Z', 'Kids', 'OPEN', 'now', 'now');
      INSERT INTO attendance (
        session_id, student_id, status, updated_at
      ) VALUES ('session-1', 'student-1', 'PRESENT', 'now');
    `);

    expect(() => database.exec("DELETE FROM students WHERE id = 'student-1'"))
      .toThrow();
    database.close();
  });
});
