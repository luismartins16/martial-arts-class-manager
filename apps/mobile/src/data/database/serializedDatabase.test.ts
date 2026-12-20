import { connection } from './testConnection';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { describe, expect, it } from 'vitest';
import { INITIAL_SCHEMA_SQL, migrateDatabase } from './migrations';
import { serializeDatabase } from './serializedDatabase';
import { StudentRepository } from '../repositories/studentRepository';
import { SessionRepository } from '../repositories/sessionRepository';

describe('SQLite coordenado entre chamada, relógio e sincronização', () => {
  it('reproduz o bloqueio e permite iniciar uma aula durante a sincronização', async () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(INITIAL_SCHEMA_SQL);
    const raw = connection(sqlite);
    let release!: () => void;
    const syncing = raw.withExclusiveTransactionAsync(async () => new Promise<void>((resolve) => { release = resolve; }));
    await expect(raw.runAsync("UPDATE students SET sync_pending = 0")).rejects.toThrow('database is locked');
    release(); await syncing;

    const db = serializeDatabase(raw);
    expect(serializeDatabase(raw)).toBe(db);
    expect(serializeDatabase(db)).toBe(db);
    const students = new StudentRepository(db, () => 'student');
    await students.create({ name: 'Demo 01', group: 'ADULTS', hasTeamKimono: true,
      birthYear: null, startedAt: null, lastGraduatedAt: null, beltColor: null, beltDegrees: 0, notes: null });
    const sessions = new SessionRepository(db, () => 'session');
    await Promise.all([
      db.withExclusiveTransactionAsync(async (tx) => {
        await tx.runAsync('UPDATE students SET sync_pending = 0');
        await tx.getFirstAsync('SELECT COUNT(*) FROM students');
      }),
      sessions.create({ group: 'ADULTS', title: 'Aula teste', startsAt: '2026-12-01T20:00:00Z' }),
      db.runAsync("INSERT INTO app_metadata VALUES ('timer-test', '1', 'now')"),
    ]);
    expect((await sessions.getRoster('session'))[0].student.hasTeamKimono).toBe(true);
    expect(sqlite.prepare('select count(*) as n from attendance').get()).toMatchObject({ n: 1 });
    // A rolled-back operation cannot poison the queue or leave partial writes.
    await expect(db.withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync("UPDATE students SET has_team_kimono = 0");
      throw new Error('rollback-test');
    })).rejects.toThrow('rollback-test');
    expect((await students.getById('student'))?.hasTeamKimono).toBe(true);
    await students.update('student', { name: 'Demo 01', group: 'ADULTS', hasTeamKimono: false,
      birthYear: null, startedAt: null, lastGraduatedAt: null, beltColor: null, beltDegrees: 0, notes: null });
    expect((await students.getById('student'))?.hasTeamKimono).toBe(false);
    sqlite.close();
  });

  it('migra a versão instalada sem alterar perfis nem repetir a migração', async () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(INITIAL_SCHEMA_SQL);
    sqlite.exec(`ALTER TABLE students DROP COLUMN has_team_kimono;
      PRAGMA user_version=10;
      INSERT INTO students (id,name,student_group,created_at,updated_at) VALUES ('old','Demo 01','ADULTS','before','before');`);
    const db = serializeDatabase(connection(sqlite));
    await migrateDatabase(db);
    await migrateDatabase(db);
    expect(sqlite.prepare('select name,has_team_kimono,updated_at from students').get())
      .toMatchObject({ name: 'Demo 01', has_team_kimono: 0, updated_at: 'before' });
    expect(() => sqlite.exec('UPDATE students SET has_team_kimono=2')).toThrow();
    sqlite.close();
  });
});
