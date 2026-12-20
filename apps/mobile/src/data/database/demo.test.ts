import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { connection } from './testConnection';
import { initializeDatabase, resetDemo } from './initializeDatabase';
import { reconcileProfiles, type ProfileReplica } from '../../services/supabase/reconcileProfiles';
import { StudentRepository } from '../repositories/studentRepository';
import { migrateDatabase } from './migrations';

describe('isolated demo database', () => {
  it('seeds only once and resets dependent rows atomically', async () => {
    const sqlite = new DatabaseSync(':memory:');
    const db = connection(sqlite);
    await initializeDatabase(db);
    sqlite.exec("UPDATE students SET name='Edited'");
    await initializeDatabase(db);
    expect(sqlite.prepare("SELECT count(*) n FROM students WHERE name='Edited'").get()?.n).toBe(18);
    await resetDemo(db);
    expect(sqlite.prepare("SELECT count(*) n FROM students WHERE name='Edited'").get()?.n).toBe(0);
    expect(sqlite.prepare('SELECT count(*) n FROM attendance').get()?.n).toBe(72);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    sqlite.close();
  });
  it('keeps unsent edits after rejection and holds a stale profile without overwriting the replica', async () => {
    const sqlite = new DatabaseSync(':memory:');
    const db = connection(sqlite);
    await migrateDatabase(db);
    const students = new StudentRepository(db, () => 'demo-id');
    await students.create({
      name: 'Demo 01',
      group: 'ADULTS',
      birthYear: null,
      startedAt: null,
      lastGraduatedAt: null,
      beltColor: null,
      beltDegrees: 0,
      notes: null,
    });
    const save = vi.fn().mockResolvedValue(null);
    const replica: ProfileReplica = {
      activeTeacher: async () => false,
      list: async () => [],
      save,
    };
    const run = () => reconcileProfiles(db, replica, () => 'remote-demo');
    await expect(run()).rejects.toThrow('Acesso recusado');
    expect(save).not.toHaveBeenCalled();
    replica.activeTeacher = async () => true;
    expect(await run()).toMatchObject({ failedUploads: 1, pending: 1 });
    const patch = save.mock.calls[0][2];
    expect(patch).not.toHaveProperty('birth_date');
    const row = {
      ...patch,
      id: 'remote-demo',
      birth_year_review_required: true,
      created_at: '2025-01-01',
      updated_at: '2025-01-02',
    };
    save.mockResolvedValue(row);
    expect(await run()).toMatchObject({ uploaded: 1, pending: 0 });
    await students.update('demo-id', { ...(await students.getById('demo-id'))!, beltDegrees: 2 });
    replica.list = async () => [{ ...row, name: 'Demo 02', updated_at: '2025-01-03' }];
    expect(await run()).toMatchObject({ reviewRequired: 1, uploaded: 0, pending: 1 });
    expect(save).toHaveBeenCalledTimes(2);
    expect((await students.getById('demo-id'))?.beltDegrees).toBe(2);
    sqlite.close();
  });
});
