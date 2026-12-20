import { describe, expect, it } from 'vitest';
import { snapshotToCsv, type BackupSnapshot } from '../../../web/app/lib/backup';
import { calculateApproximateAge as webAge } from '../../../web/app/lib/students';
import { calculateApproximateAge as mobileAge } from './studentProfile';

describe('regressões de privacidade com dados sintéticos', () => {
  it('web e mobile usam a mesma estimativa e aceitam ano desconhecido', () => {
    for (const date of [new Date(2026, 11, 31, 12), new Date(2027, 0, 1, 12)]) {
      expect(webAge(2018, date)).toBe(mobileAge(2018, date));
      expect(webAge(null, date)).toBeNull();
    }
  });

  it('o CSV preserva o ID e o nome abreviado e omite a data legada', () => {
    const snapshot: BackupSnapshot = {
      schemaVersion: 2,
      exportedAt: '2026-11-02T12:00:00Z',
      tables: {
        students: [{ id: 'synthetic-stable-id', name: 'Demo 01', birth_year: 2018, birth_date: '2018-04-12' }],
        classSessions: [], extraClasses: [], attendance: [], assessments: [],
      },
    };
    const csv = snapshotToCsv(snapshot);
    expect(csv).toContain('synthetic-stable-id');
    expect(csv).toContain('Demo 01');
    expect(csv).toContain('2018');
    expect(csv).not.toContain('2018-04-12');
  });
});
