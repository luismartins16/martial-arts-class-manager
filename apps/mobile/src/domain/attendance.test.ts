import { describe, expect, it } from 'vitest';

import {
  assertCanAssess,
  assertCanCompleteSession,
  getIncompleteAssessmentCount,
  summarizeAttendance,
} from './attendance';
import type { SessionRosterEntry, Student } from './types';

const student: Student = {
  id: 'student-1',
  name: 'Aluno Teste',
  group: 'KIDS',
  birthYear: null,
  birthYearReviewRequired: true,
  hasTeamKimono: false,
  startedAt: null,
  lastGraduatedAt: null,
  beltColor: null,
  beltDegrees: 0,
  status: 'ACTIVE',
  archivedAt: null,
  archiveReason: null,
  notes: null,
  createdAt: '2026-08-23T20:00:00.000Z',
  updatedAt: '2026-08-23T20:00:00.000Z',
};

describe('summarizeAttendance', () => {
  it('conta todos os estados sem assumir faltas', () => {
    expect(
      summarizeAttendance(['UNMARKED', 'PRESENT', 'ABSENT', 'EXCUSED']),
    ).toEqual({ total: 4, unmarked: 1, present: 1, absent: 1, excused: 1 });
  });
});

describe('regras da aula', () => {
  it('impede concluir uma aula sem alunos', () => {
    expect(() => assertCanCompleteSession([])).toThrow(
      'A aula ainda não tem alunos.',
    );
  });

  it('impede concluir uma aula com presenças por indicar', () => {
    expect(() => assertCanCompleteSession(['PRESENT', 'UNMARKED'])).toThrow(
      'Ainda existem 1 presenças por indicar.',
    );
  });

  it('permite concluir quando todos foram marcados', () => {
    expect(() =>
      assertCanCompleteSession(['PRESENT', 'ABSENT', 'EXCUSED']),
    ).not.toThrow();
  });

  it('impede avaliar um aluno ausente', () => {
    expect(() =>
      assertCanAssess('ABSENT', {
        behaviourScore: 4,
        technicalScore: 3,
        notes: null,
      }),
    ).toThrow('Só é possível avaliar um aluno marcado como presente.');
  });

  it('conta kids presentes que ainda não foram avaliados', () => {
    const roster: SessionRosterEntry[] = [
      {
        student,
        attendance: 'PRESENT',
        behaviourScore: null,
        technicalScore: null,
        assessmentNotes: null,
      },
      {
        student: { ...student, id: 'student-2', group: 'ADULTS' },
        attendance: 'PRESENT',
        behaviourScore: null,
        technicalScore: null,
        assessmentNotes: null,
      },
    ];

    expect(getIncompleteAssessmentCount(roster)).toBe(1);
  });
});
