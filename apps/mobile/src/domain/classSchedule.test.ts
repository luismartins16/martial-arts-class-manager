import { describe, expect, it } from 'vitest';

import {
  getMonthGridDays,
  getSessionStart,
  getScheduledClassesBetween,
  getWeekDays,
  mergeScheduledAndRecordedClasses,
  parseDateKey,
  toDateKey,
} from './classSchedule';
import type { ClassSession } from './types';

describe('horário recorrente das aulas', () => {
  it('mantém uma turma Kids antes de 7 de outubro', () => {
    const classes = getScheduledClassesBetween(
      new Date(2026, 7, 3),
      new Date(2026, 7, 9),
    );

    expect(classes.map((item) => [toDateKey(new Date(item.startsAt)), item.group])).toEqual([
      ['2026-08-03', 'KIDS'],
      ['2026-08-03', 'ADULTS'],
      ['2026-08-05', 'KIDS'],
      ['2026-08-05', 'ADULTS'],
      ['2026-08-08', 'ADULTS'],
    ]);
    expect(new Date(classes[0].startsAt).getHours()).toBe(18);
    expect(new Date(classes[1].startsAt).getHours()).toBe(19);
    expect(new Date(classes[4].startsAt).getMinutes()).toBe(30);
  });

  it('divide Kids 1 e Kids 2 a partir de 7 de outubro, inclusive', () => {
    const classes = getScheduledClassesBetween(
      new Date(2026, 9, 5),
      new Date(2026, 9, 7),
    );

    expect(classes.map((item) => [toDateKey(new Date(item.startsAt)), item.group])).toEqual([
      ['2026-10-05', 'KIDS'],
      ['2026-10-05', 'ADULTS'],
      ['2026-10-07', 'KIDS_1'],
      ['2026-10-07', 'KIDS_2'],
      ['2026-10-07', 'ADULTS'],
    ]);
    expect(new Date(classes[1].startsAt).getHours()).toBe(19);
    expect(new Date(classes[2].startsAt).getHours()).toBe(18);
    expect(new Date(classes[3].startsAt).getHours()).toBe(19);
    expect(new Date(classes[4].startsAt).getHours()).toBe(20);
  });

  it('produz uma grelha mensal de 6 semanas iniciada à segunda', () => {
    const days = getMonthGridDays(new Date(2026, 7, 15));
    expect(days).toHaveLength(42);
    expect(days[0].getDay()).toBe(1);
    expect(toDateKey(days[0])).toBe('2026-07-27');
  });

  it('produz uma semana completa de segunda a domingo', () => {
    const days = getWeekDays(new Date(2026, 7, 8));
    expect(days.map(toDateKey)).toEqual([
      '2026-08-03', '2026-08-04', '2026-08-05', '2026-08-06',
      '2026-08-07', '2026-08-08', '2026-08-09',
    ]);
  });

  it('liga uma aula gravada à ocorrência prevista sem duplicar', () => {
    const scheduled = getScheduledClassesBetween(
      new Date(2026, 7, 3),
      new Date(2026, 7, 3),
    );
    const session: ClassSession = {
      id: 'session-1',
      group: 'KIDS',
      startsAt: '2026-08-03T18:08:00.000Z',
      title: 'Aula Kids',
      status: 'COMPLETED',
      completedAt: '2026-08-03T19:00:00.000Z',
      createdAt: 'now',
      updatedAt: 'now',
    };

    const merged = mergeScheduledAndRecordedClasses(scheduled, [session]);
    expect(merged).toHaveLength(2);
    expect(merged.find((item) => item.group === 'KIDS')?.session?.id).toBe('session-1');
  });

  it('valida datas introduzidas manualmente', () => {
    expect(parseDateKey('2026-02-29')).toBeNull();
    expect(toDateKey(parseDateKey('2026-08-24')!)).toBe('2026-08-24');
  });

  it('mantém a hora da aula prevista ao iniciar a chamada', () => {
    const planned = '2026-08-29T09:30:00.000Z';
    expect(getSessionStart(planned, new Date('2026-08-29T10:47:00.000Z'))).toBe(planned);
    expect(getSessionStart(null, new Date('2026-08-29T10:47:00.000Z'))).toBe('2026-08-29T10:47:00.000Z');
  });
});
