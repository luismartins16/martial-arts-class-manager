import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { INITIAL_SCHEMA_SQL } from '../database/migrations';
import {
  getRetentionRecommendation,
  STUDENT_METRICS_SQL,
  STUDENT_RETENTION_SQL,
} from './studentRepository';

describe('métricas do aluno nos últimos seis meses', () => {
  it('calcula presenças e médias apenas em aulas concluídas no período', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(INITIAL_SCHEMA_SQL);
    database.exec(`
      INSERT INTO students (id, name, student_group, status, created_at, updated_at)
      VALUES ('student', 'Aluno Teste', 'KIDS', 'ACTIVE', 'now', 'now');

      INSERT INTO class_sessions
        (id, student_group, starts_at, title, status, completed_at, created_at, updated_at)
      VALUES
        ('present', 'KIDS', '2026-08-03T18:00:00.000Z', 'Kids', 'COMPLETED', 'now', 'now', 'now'),
        ('absent', 'KIDS', '2026-08-05T18:00:00.000Z', 'Kids', 'COMPLETED', 'now', 'now', 'now'),
        ('old', 'KIDS', '2025-12-01T18:00:00.000Z', 'Kids', 'COMPLETED', 'now', 'now', 'now'),
        ('open', 'KIDS', '2026-08-10T18:00:00.000Z', 'Kids', 'OPEN', NULL, 'now', 'now');

      INSERT INTO attendance (session_id, student_id, status, marked_at, updated_at)
      VALUES
        ('present', 'student', 'PRESENT', 'now', 'now'),
        ('absent', 'student', 'ABSENT', 'now', 'now'),
        ('old', 'student', 'PRESENT', 'now', 'now'),
        ('open', 'student', 'PRESENT', 'now', 'now');

      INSERT INTO assessments
        (session_id, student_id, behaviour_score, technical_score, created_at, updated_at)
      VALUES
        ('present', 'student', 4, 3, 'now', 'now'),
        ('old', 'student', 1, 1, 'now', 'now'),
        ('open', 'student', 5, 5, 'now', 'now');
    `);

    const row = database
      .prepare(STUDENT_METRICS_SQL)
      .get('student', '2026-02-24T00:00:00.000Z', '2026-08-24T23:59:59.999Z');

    expect(row).toEqual({
      recorded_classes: 2,
      present_classes: 1,
      behaviour_average: 4,
      technical_average: 3,
    });
    database.close();
  });
});

describe('retenção de alunos por faltas consecutivas', () => {
  it('reinicia a sequência depois da última presença', () => {
    const database = new DatabaseSync(':memory:');
    database.exec(INITIAL_SCHEMA_SQL);
    database.exec(`
      INSERT INTO students (id, name, student_group, status, created_at, updated_at)
      VALUES ('student', 'Aluno Teste', 'ADULTS', 'ACTIVE', 'now', 'now');

      INSERT INTO class_sessions
        (id, student_group, starts_at, title, status, completed_at, created_at, updated_at)
      VALUES
        ('old-absence', 'ADULTS', '2025-01-01T19:00:00.000Z', 'Adultos', 'COMPLETED', 'now', 'now', 'now'),
        ('present', 'ADULTS', '2026-05-01T19:00:00.000Z', 'Adultos', 'COMPLETED', 'now', 'now', 'now'),
        ('absence-1', 'ADULTS', '2026-05-04T19:00:00.000Z', 'Adultos', 'COMPLETED', 'now', 'now', 'now'),
        ('absence-2', 'ADULTS', '2026-05-06T19:00:00.000Z', 'Adultos', 'COMPLETED', 'now', 'now', 'now');

      INSERT INTO attendance (session_id, student_id, status, marked_at, updated_at)
      VALUES
        ('old-absence', 'student', 'ABSENT', 'now', 'now'),
        ('present', 'student', 'PRESENT', 'now', 'now'),
        ('absence-1', 'student', 'ABSENT', 'now', 'now'),
        ('absence-2', 'student', 'EXCUSED', 'now', 'now');
    `);

    const row = database
      .prepare(STUDENT_RETENTION_SQL)
      .get('2026-06-24T23:59:59.999Z');

    expect(row).toMatchObject({
      id: 'student',
      last_present_at: '2026-05-01T19:00:00.000Z',
      absence_since: '2026-05-04T19:00:00.000Z',
      absence_count: 2,
    });
    database.close();
  });

  it('só recomenda eliminação após um ano completo', () => {
    const reference = new Date('2026-08-24T12:00:00.000Z');
    expect(getRetentionRecommendation('2025-08-25T10:00:00.000Z', reference))
      .toBe('ARCHIVE');
    expect(getRetentionRecommendation('2025-08-24T10:00:00.000Z', reference))
      .toBe('DELETE');
  });
});
