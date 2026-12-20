import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as demo from '../../../web/app/lib/store';
import { snapshotToCsv } from '../../../web/app/lib/backup';

beforeEach(() => {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('creates and edits profiles, rejects stale versions and resets only demo data', async () => {
  const input = {
    name: 'Demo 20',
    group: 'ADULTS' as const,
    birthYear: null,
    start: null,
    lastGraduation: null,
    beltColor: null,
    degrees: 0,
  };
  await expect(demo.createStudent({ ...input, name: ' ' })).rejects.toThrow();
  const original = await demo.createStudent(input);
  const updated = await demo.updateStudent(original, {
    ...input,
    hasTeamKimono: true,
    name: '=formula',
  });
  await expect(demo.updateStudent(original, input)).rejects.toThrow();
  expect((await demo.listStudents()).find((s) => s.id === updated.id)?.hasTeamKimono).toBe(true);
  expect(snapshotToCsv(demo.snapshot())).toContain("'=formula");
  demo.resetDemo();
  expect(await demo.listStudents()).toHaveLength(18);
});

it('prevents duplicate slots and attendance, keeps assessments for present students only', async () => {
  const input = {
    group: 'KIDS_1' as const,
    title: 'Demo',
    startsAt: '2030-01-01T10:00:00Z',
    status: 'OPEN' as const,
  };
  const id = await demo.manageClassSession(input);
  expect(await demo.manageClassSession(input)).toBe(id);
  const rows = await demo.listSessionRoster(id);
  expect(rows.every((r) => r.status === 'UNMARKED')).toBe(true);
  const entries = rows.map((r, i) => ({
    ...r,
    status: i ? ('ABSENT' as const) : ('PRESENT' as const),
    technicalScore: 4,
  }));
  await expect(demo.saveSessionRoster(id, [entries[0], entries[0]])).rejects.toThrow();
  await demo.saveSessionRoster(id, entries);
  await demo.manageClassSession({ ...input, id, status: 'COMPLETED' });
  const metrics = await demo.listStudentMetrics('2030-01-01', '2030-01-02');
  expect(metrics[0]).toMatchObject({ technicalAverage: 4, attendanceRate: 100 });
  expect(metrics[1]).toMatchObject({ technicalAverage: null, attendanceRate: 0 });
  expect(demo.snapshot().tables.attendance.filter((r) => r.session_id === id)).toHaveLength(6);
});
