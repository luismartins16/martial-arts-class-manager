import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  IdFactory,
  Student,
  StudentMetrics,
  StudentRetentionCandidate,
} from '../../domain/types';
import { toLegacyStorageGroup, type StudentGroup } from '../../domain/types';
import {
  studentInputSchema,
  type StudentInput,
} from '../../domain/validation';

interface StudentRow {
  id: string;
  name: string;
  student_group: 'KIDS' | 'ADULTS';
  class_group: StudentGroup | null;
  birth_year: number | null;
  birth_year_review_required: number;
  has_team_kimono: number;
  profile_sync_review: number;
  started_at: string | null;
  last_graduated_at: string | null;
  belt_color: Student['beltColor'];
  belt_degrees: Student['beltDegrees'];
  status: Student['status'];
  archived_at: string | null;
  archive_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapStudent(row: StudentRow): Student {
  return {
    id: row.id,
    name: row.name,
    group: row.class_group ?? row.student_group,
    birthYear: row.birth_year,
    birthYearReviewRequired: row.birth_year_review_required === 1,
    hasTeamKimono: row.has_team_kimono === 1,
    profileSyncReviewRequired: row.profile_sync_review === 1,
    startedAt: row.started_at,
    lastGraduatedAt: row.last_graduated_at,
    beltColor: row.belt_color,
    beltDegrees: row.belt_degrees,
    status: row.status,
    archivedAt: row.archived_at,
    archiveReason: row.archive_reason,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface StudentMetricsRow {
  recorded_classes: number;
  present_classes: number;
  behaviour_average: number | null;
  technical_average: number | null;
}

export const STUDENT_METRICS_SQL = `
SELECT
  COUNT(*) AS recorded_classes,
  COALESCE(SUM(CASE WHEN a.status = 'PRESENT' THEN 1 ELSE 0 END), 0) AS present_classes,
  AVG(CASE WHEN a.status = 'PRESENT' THEN e.behaviour_score END) AS behaviour_average,
  AVG(CASE WHEN a.status = 'PRESENT' THEN e.technical_score END) AS technical_average
FROM attendance a
JOIN class_sessions cs ON cs.id = a.session_id
LEFT JOIN assessments e
  ON e.session_id = a.session_id AND e.student_id = a.student_id
WHERE a.student_id = ?
  AND cs.status = 'COMPLETED'
  AND a.status IN ('PRESENT', 'ABSENT', 'EXCUSED')
  AND cs.starts_at >= ?
  AND cs.starts_at <= ?
`;

interface StudentRetentionRow extends StudentRow {
  last_present_at: string | null;
  absence_since: string;
  absence_count: number;
}

export const STUDENT_RETENTION_SQL = `
WITH completed_attendance AS (
  SELECT a.student_id, a.status, cs.starts_at
  FROM attendance a
  JOIN class_sessions cs ON cs.id = a.session_id
  WHERE cs.status = 'COMPLETED'
    AND a.status IN ('PRESENT', 'ABSENT', 'EXCUSED')
),
last_presence AS (
  SELECT student_id, MAX(starts_at) AS last_present_at
  FROM completed_attendance
  WHERE status = 'PRESENT'
  GROUP BY student_id
),
trailing_absences AS (
  SELECT
    ca.student_id,
    MIN(ca.starts_at) AS absence_since,
    COUNT(*) AS absence_count
  FROM completed_attendance ca
  LEFT JOIN last_presence lp ON lp.student_id = ca.student_id
  WHERE ca.status IN ('ABSENT', 'EXCUSED')
    AND (lp.last_present_at IS NULL OR ca.starts_at > lp.last_present_at)
  GROUP BY ca.student_id
)
SELECT
  s.*,
  lp.last_present_at,
  ta.absence_since,
  ta.absence_count
FROM students s
JOIN trailing_absences ta ON ta.student_id = s.id
LEFT JOIN last_presence lp ON lp.student_id = s.id
WHERE ta.absence_since <= ? AND s.deleted_at IS NULL
ORDER BY ta.absence_since, s.name COLLATE NOCASE
`;

export class StudentRepository {
  constructor(
    private readonly db: SQLiteDatabase,
    private readonly createId: IdFactory,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async list(includeArchived = false): Promise<Student[]> {
    const rows = await this.db.getAllAsync<StudentRow>(
      `SELECT * FROM students
       WHERE deleted_at IS NULL AND (status = 'ACTIVE' OR ? = 1)
       ORDER BY class_group, name COLLATE NOCASE`,
      includeArchived ? 1 : 0,
    );
    return rows.map(mapStudent);
  }

  async getById(id: string): Promise<Student | null> {
    const row = await this.db.getFirstAsync<StudentRow>(
      'SELECT * FROM students WHERE id = ? AND deleted_at IS NULL',
      id,
    );
    return row ? mapStudent(row) : null;
  }

  async getMetrics(
    studentId: string,
    referenceDate = new Date(),
  ): Promise<StudentMetrics> {
    const periodEnd = new Date(referenceDate);
    const periodStart = new Date(referenceDate);
    periodStart.setMonth(periodStart.getMonth() - 6);

    const row = await this.db.getFirstAsync<StudentMetricsRow>(
      STUDENT_METRICS_SQL,
      studentId,
      periodStart.toISOString(),
      periodEnd.toISOString(),
    );
    const recordedClasses = row?.recorded_classes ?? 0;
    const presentClasses = row?.present_classes ?? 0;

    return {
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      recordedClasses,
      presentClasses,
      attendanceRate:
        recordedClasses > 0 ? presentClasses / recordedClasses : null,
      behaviourAverage: row?.behaviour_average ?? null,
      technicalAverage: row?.technical_average ?? null,
    };
  }

  async listRetentionCandidates(
    referenceDate = new Date(),
  ): Promise<StudentRetentionCandidate[]> {
    const archiveCutoff = new Date(referenceDate);
    archiveCutoff.setMonth(archiveCutoff.getMonth() - 2);

    const rows = await this.db.getAllAsync<StudentRetentionRow>(
      STUDENT_RETENTION_SQL,
      archiveCutoff.toISOString(),
    );

    return rows
      .map((row) => {
        const recommendedAction = getRetentionRecommendation(
          row.absence_since,
          referenceDate,
        );
        return {
          student: mapStudent(row),
          lastPresentAt: row.last_present_at,
          absenceSince: row.absence_since,
          consecutiveAbsenceDays: Math.max(
            0,
            Math.floor(
              (referenceDate.getTime() - new Date(row.absence_since).getTime()) /
                86_400_000,
            ),
          ),
          absenceCount: row.absence_count,
          recommendedAction,
        };
      })
      .filter(
        (candidate) =>
          candidate.recommendedAction === 'DELETE' ||
          candidate.student.status === 'ACTIVE',
      );
  }

  async create(input: StudentInput): Promise<Student> {
    const parsed = studentInputSchema.parse(input);
    const id = this.createId();
    const timestamp = this.now();

    await this.db.runAsync(
      `INSERT INTO students (
        id, name, student_group, class_group, birth_year, birth_year_review_required,
        started_at, last_graduated_at,
        belt_color, belt_degrees, has_team_kimono, status,
        archived_at, archive_reason, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NULL, NULL, ?, ?, ?)`,
      id,
      parsed.name,
      toLegacyStorageGroup(parsed.group),
      parsed.group,
      parsed.birthYear,
      parsed.birthYear === null ? 1 : 0,
      parsed.startedAt,
      parsed.lastGraduatedAt,
      parsed.beltColor,
      parsed.beltDegrees,
      Number(parsed.hasTeamKimono ?? false),
      parsed.notes,
      timestamp,
      timestamp,
    );

    const created = await this.getById(id);
    if (!created) throw new Error('Não foi possível criar o aluno.');
    return created;
  }

  async update(id: string, input: StudentInput): Promise<Student> {
    const parsed = studentInputSchema.parse(input);
    const result = await this.db.runAsync(
      `UPDATE students
       SET name = ?, student_group = ?, class_group = ?, birth_year = ?,
           birth_year_review_required = ?, started_at = ?,
           last_graduated_at = ?,
           belt_color = ?, belt_degrees = ?, has_team_kimono = COALESCE(?, has_team_kimono), notes = ?, sync_pending = 1,
           profile_sync_review = CASE WHEN profile_sync_review = 1 THEN 0 ELSE profile_sync_review END,
           updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      parsed.name,
      toLegacyStorageGroup(parsed.group),
      parsed.group,
      parsed.birthYear,
      parsed.birthYear === null ? 1 : 0,
      parsed.startedAt,
      parsed.lastGraduatedAt,
      parsed.beltColor,
      parsed.beltDegrees,
      parsed.hasTeamKimono === undefined ? null : Number(parsed.hasTeamKimono),
      parsed.notes,
      this.now(),
      id,
    );
    if (result.changes !== 1) throw new Error('Aluno não encontrado.');

    const updated = await this.getById(id);
    if (!updated) throw new Error('Não foi possível atualizar o aluno.');
    return updated;
  }

  async archive(id: string, reason: string | null): Promise<void> {
    const timestamp = this.now();
    const result = await this.db.runAsync(
      `UPDATE students
       SET status = 'ARCHIVED', archived_at = ?, archive_reason = ?,
           sync_pending = 1, updated_at = ?
       WHERE id = ? AND status = 'ACTIVE' AND deleted_at IS NULL`,
      timestamp,
      reason?.trim() || null,
      timestamp,
      id,
    );
    if (result.changes !== 1) throw new Error('Aluno ativo não encontrado.');
  }

  async reactivate(id: string): Promise<void> {
    const result = await this.db.runAsync(
      `UPDATE students
       SET status = 'ACTIVE', archived_at = NULL, archive_reason = NULL,
           sync_pending = 1, updated_at = ?
       WHERE id = ? AND status = 'ARCHIVED' AND deleted_at IS NULL`,
      this.now(),
      id,
    );
    if (result.changes !== 1) throw new Error('Aluno arquivado não encontrado.');
  }


  async deleteAfterOneYearAbsence(
    id: string,
    referenceDate = new Date(),
  ): Promise<void> {
    const candidates = await this.listRetentionCandidates(referenceDate);
    const eligible = candidates.find(
      (candidate) =>
        candidate.student.id === id && candidate.recommendedAction === 'DELETE',
    );
    if (!eligible) {
      throw new Error('O aluno ainda não completou um ano seguido de faltas.');
    }

    const timestamp = this.now();
    const result = await this.db.runAsync(
      `UPDATE students
       SET status = 'ARCHIVED', archived_at = COALESCE(archived_at, ?),
           archive_reason = 'Ocultado após um ano completo de faltas',
           deleted_at = ?, sync_pending = 1, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      timestamp,
      timestamp,
      timestamp,
      id,
    );
    if (result.changes !== 1) throw new Error('Aluno não encontrado.');
  }
}

export function getRetentionRecommendation(
  absenceSince: string,
  referenceDate: Date,
): StudentRetentionCandidate['recommendedAction'] {
  const deleteCutoff = new Date(referenceDate);
  deleteCutoff.setFullYear(deleteCutoff.getFullYear() - 1);
  return new Date(absenceSince) <= deleteCutoff ? 'DELETE' : 'ARCHIVE';
}
