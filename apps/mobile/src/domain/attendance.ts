import type {
  AssessmentInput,
} from './validation';
import type {
  AttendanceStatus,
  AttendanceSummary,
  SessionRosterEntry,
} from './types';
import { isKidsGroup } from './types';

export function summarizeAttendance(
  statuses: readonly AttendanceStatus[],
): AttendanceSummary {
  return statuses.reduce<AttendanceSummary>(
    (summary, status) => {
      if (status === 'UNMARKED') summary.unmarked += 1;
      if (status === 'PRESENT') summary.present += 1;
      if (status === 'ABSENT') summary.absent += 1;
      if (status === 'EXCUSED') summary.excused += 1;
      summary.total += 1;
      return summary;
    },
    { total: 0, unmarked: 0, present: 0, absent: 0, excused: 0 },
  );
}

export function getIncompleteAssessmentCount(
  roster: readonly SessionRosterEntry[],
): number {
  return roster.filter(
    (entry) =>
      isKidsGroup(entry.student.group) &&
      entry.attendance === 'PRESENT' &&
      entry.behaviourScore === null &&
      entry.technicalScore === null,
  ).length;
}

export function assertCanAssess(
  attendance: AttendanceStatus,
  input: AssessmentInput,
): void {
  if (attendance !== 'PRESENT') {
    throw new Error('Só é possível avaliar um aluno marcado como presente.');
  }

  if (
    input.behaviourScore === null &&
    input.technicalScore === null &&
    input.notes === null
  ) {
    throw new Error('A avaliação não pode ficar totalmente vazia.');
  }
}

export function assertCanCompleteSession(
  statuses: readonly AttendanceStatus[],
): void {
  const summary = summarizeAttendance(statuses);
  if (summary.total === 0) {
    throw new Error('A aula ainda não tem alunos.');
  }
  if (summary.unmarked > 0) {
    throw new Error(
      `Ainda existem ${summary.unmarked} presenças por indicar.`,
    );
  }
}
