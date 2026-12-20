import type { SQLiteDatabase } from 'expo-sqlite';

import {
  assertCanAssess,
  assertCanCompleteSession,
} from '../../domain/attendance';
import type {
  AssessmentScore,
  AttendanceStatus,
  ClassSession,
  ExtraClass,
  IdFactory,
  SessionRosterEntry,
  Student,
  StudentGroup,
} from '../../domain/types';
import { toLegacyStorageGroup } from '../../domain/types';
import {
  assessmentInputSchema,
  attendanceStatusSchema,
  sessionInputSchema,
  type AssessmentInput,
  type SessionInput,
} from '../../domain/validation';

interface SessionRow {
  id: string;
  student_group: 'KIDS' | 'ADULTS';
  class_group: StudentGroup | null;
  starts_at: string;
  title: string;
  status: ClassSession['status'];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RosterRow {
  id: string;
  name: string;
  student_group: 'KIDS' | 'ADULTS';
  class_group: StudentGroup | null;
  birth_year: number | null;
  birth_year_review_required: number;
  has_team_kimono: number;
  started_at: string | null;
  last_graduated_at: string | null;
  belt_color: Student['beltColor'];
  belt_degrees: Student['beltDegrees'];
  student_status: Student['status'];
  archived_at: string | null;
  archive_reason: string | null;
  student_notes: string | null;
  student_created_at: string;
  student_updated_at: string;
  attendance_status: AttendanceStatus;
  behaviour_score: AssessmentScore | null;
  technical_score: AssessmentScore | null;
  assessment_notes: string | null;
}

interface ExtraClassRow {
  id: string;
  student_group: 'KIDS' | 'ADULTS';
  class_group: StudentGroup | null;
  starts_at: string;
  title: string;
  created_at: string;
  updated_at: string;
}

function mapSession(row: SessionRow): ClassSession {
  return {
    id: row.id,
    group: row.class_group ?? row.student_group,
    startsAt: row.starts_at,
    title: row.title,
    status: row.status,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapExtraClass(row: ExtraClassRow): ExtraClass {
  return {
    id: row.id,
    group: row.class_group ?? row.student_group,
    startsAt: row.starts_at,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRosterEntry(row: RosterRow): SessionRosterEntry {
  return {
    student: {
      id: row.id,
      name: row.name,
      group: row.class_group ?? row.student_group,
      birthYear: row.birth_year,
      birthYearReviewRequired: row.birth_year_review_required === 1,
      hasTeamKimono: row.has_team_kimono === 1,
      startedAt: row.started_at,
      lastGraduatedAt: row.last_graduated_at,
      beltColor: row.belt_color,
      beltDegrees: row.belt_degrees,
      status: row.student_status,
      archivedAt: row.archived_at,
      archiveReason: row.archive_reason,
      notes: row.student_notes,
      createdAt: row.student_created_at,
      updatedAt: row.student_updated_at,
    },
    attendance: row.attendance_status,
    behaviourScore: row.behaviour_score,
    technicalScore: row.technical_score,
    assessmentNotes: row.assessment_notes,
  };
}

export class SessionRepository {
  constructor(
    private readonly db: SQLiteDatabase,
    private readonly createId: IdFactory,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async create(input: SessionInput): Promise<ClassSession> {
    const parsed = sessionInputSchema.parse(input);
    const id = this.createId();
    const timestamp = this.now();

    await this.db.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.runAsync(
        `INSERT INTO class_sessions (
          id, student_group, class_group, starts_at, title, status,
          completed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'OPEN', NULL, ?, ?)`,
        id,
        toLegacyStorageGroup(parsed.group),
        parsed.group,
        parsed.startsAt,
        parsed.title,
        timestamp,
        timestamp,
      );

      await transaction.runAsync(
        `INSERT INTO attendance (session_id, student_id, status, marked_at, updated_at)
         SELECT ?, id, 'UNMARKED', NULL, ?
         FROM students
         WHERE (
           COALESCE(class_group, student_group) = ?
           OR (? = 'KIDS' AND COALESCE(class_group, student_group) IN ('KIDS_1', 'KIDS_2'))
         ) AND status = 'ACTIVE'`,
        id,
        timestamp,
        parsed.group,
        parsed.group,
      );
    });

    const created = await this.getById(id);
    if (!created) throw new Error('Não foi possível criar a aula.');
    return created;
  }

  async getById(id: string): Promise<ClassSession | null> {
    const row = await this.db.getFirstAsync<SessionRow>(
      'SELECT * FROM class_sessions WHERE id = ?',
      id,
    );
    return row ? mapSession(row) : null;
  }

  async listRecent(limit = 30): Promise<ClassSession[]> {
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM class_sessions
       ORDER BY starts_at DESC
       LIMIT ?`,
      limit,
    );
    return rows.map(mapSession);
  }

  async listBetween(rangeStart: string, rangeEnd: string): Promise<ClassSession[]> {
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM class_sessions
       WHERE starts_at >= ? AND starts_at <= ?
       ORDER BY starts_at ASC`,
      rangeStart,
      rangeEnd,
    );
    return rows.map(mapSession);
  }

  async listExtraBetween(rangeStart: string, rangeEnd: string): Promise<ExtraClass[]> {
    const rows = await this.db.getAllAsync<ExtraClassRow>(
      `SELECT * FROM extra_classes
       WHERE starts_at >= ? AND starts_at <= ?
       ORDER BY starts_at ASC`,
      rangeStart,
      rangeEnd,
    );
    return rows.map(mapExtraClass);
  }

  async createExtra(input: SessionInput): Promise<ExtraClass> {
    const parsed = sessionInputSchema.parse(input);
    const id = this.createId();
    const timestamp = this.now();
    await this.db.runAsync(
      `INSERT INTO extra_classes (
         id, student_group, class_group, starts_at, title, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      toLegacyStorageGroup(parsed.group),
      parsed.group,
      parsed.startsAt,
      parsed.title,
      timestamp,
      timestamp,
    );
    const row = await this.db.getFirstAsync<ExtraClassRow>(
      'SELECT * FROM extra_classes WHERE id = ?',
      id,
    );
    if (!row) throw new Error('Não foi possível adicionar a aula extra.');
    return mapExtraClass(row);
  }

  async createCancelled(input: SessionInput): Promise<ClassSession> {
    const parsed = sessionInputSchema.parse(input);
    const id = this.createId();
    const timestamp = this.now();
    await this.db.runAsync(
      `INSERT INTO class_sessions (
         id, student_group, class_group, starts_at, title, status,
         completed_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'CANCELLED', NULL, ?, ?)`,
      id,
      toLegacyStorageGroup(parsed.group),
      parsed.group,
      parsed.startsAt,
      parsed.title,
      timestamp,
      timestamp,
    );
    const created = await this.getById(id);
    if (!created) throw new Error('Não foi possível cancelar a aula.');
    return created;
  }

  async getOpenForGroup(
    group: ClassSession['group'],
  ): Promise<ClassSession | null> {
    const row = await this.db.getFirstAsync<SessionRow>(
      `SELECT * FROM class_sessions
       WHERE COALESCE(class_group, student_group) = ? AND status = 'OPEN'
       ORDER BY starts_at DESC
       LIMIT 1`,
      group,
    );
    return row ? mapSession(row) : null;
  }

  async syncActiveStudents(sessionId: string): Promise<void> {
    const timestamp = this.now();
    await this.db.runAsync(
      `INSERT OR IGNORE INTO attendance (
         session_id, student_id, status, marked_at, updated_at
       )
       SELECT cs.id, s.id, 'UNMARKED', NULL, ?
       FROM class_sessions cs
       JOIN students s
         ON (
           COALESCE(s.class_group, s.student_group) = COALESCE(cs.class_group, cs.student_group)
           OR (
             COALESCE(cs.class_group, cs.student_group) = 'KIDS'
             AND COALESCE(s.class_group, s.student_group) IN ('KIDS_1', 'KIDS_2')
           )
         )
        AND s.status = 'ACTIVE'
       WHERE cs.id = ? AND cs.status = 'OPEN'`,
      timestamp,
      sessionId,
    );
  }

  async getRoster(sessionId: string): Promise<SessionRosterEntry[]> {
    const rows = await this.db.getAllAsync<RosterRow>(
      `SELECT
         s.id, s.name, s.student_group, s.class_group, s.birth_year,
         s.birth_year_review_required, s.has_team_kimono, s.started_at,
         s.last_graduated_at,
         s.belt_color, s.belt_degrees,
         s.status AS student_status, s.archived_at, s.archive_reason,
         s.notes AS student_notes, s.created_at AS student_created_at,
         s.updated_at AS student_updated_at,
         a.status AS attendance_status,
         e.behaviour_score, e.technical_score,
         e.notes AS assessment_notes
       FROM attendance a
       JOIN students s ON s.id = a.student_id
       LEFT JOIN assessments e
         ON e.session_id = a.session_id AND e.student_id = a.student_id
       WHERE a.session_id = ?
       ORDER BY s.name COLLATE NOCASE`,
      sessionId,
    );
    return rows.map(mapRosterEntry);
  }

  async setAttendance(
    sessionId: string,
    studentId: string,
    status: AttendanceStatus,
  ): Promise<void> {
    const parsedStatus = attendanceStatusSchema.parse(status);
    const timestamp = this.now();

    await this.db.withExclusiveTransactionAsync(async (transaction) => {
      const result = await transaction.runAsync(
        `UPDATE attendance
         SET status = ?, marked_at = ?, sync_pending = 1, updated_at = ?
         WHERE session_id = ? AND student_id = ?`,
        parsedStatus,
        parsedStatus === 'UNMARKED' ? null : timestamp,
        timestamp,
        sessionId,
        studentId,
      );
      if (result.changes !== 1) throw new Error('Registo de presença não encontrado.');

      if (parsedStatus !== 'PRESENT') {
        await transaction.runAsync(
          'DELETE FROM assessments WHERE session_id = ? AND student_id = ?',
          sessionId,
          studentId,
        );
      }
    });
  }

  async markRemainingAbsent(sessionId: string): Promise<number> {
    const timestamp = this.now();
    const result = await this.db.runAsync(
      `UPDATE attendance
       SET status = 'ABSENT', marked_at = ?, sync_pending = 1, updated_at = ?
       WHERE session_id = ? AND status = 'UNMARKED'`,
      timestamp,
      timestamp,
      sessionId,
    );
    return result.changes;
  }

  async saveAssessment(
    sessionId: string,
    studentId: string,
    input: AssessmentInput,
  ): Promise<void> {
    const parsed = assessmentInputSchema.parse(input);
    const timestamp = this.now();

    await this.db.withExclusiveTransactionAsync(async (transaction) => {
      const attendance = await transaction.getFirstAsync<{ status: AttendanceStatus }>(
        `SELECT status FROM attendance
         WHERE session_id = ? AND student_id = ?`,
        sessionId,
        studentId,
      );
      if (!attendance) throw new Error('Registo de presença não encontrado.');
      assertCanAssess(attendance.status, parsed);

      await transaction.runAsync(
        `INSERT INTO assessments (
           session_id, student_id, behaviour_score, technical_score,
           notes, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id, student_id) DO UPDATE SET
           behaviour_score = excluded.behaviour_score,
           technical_score = excluded.technical_score,
           notes = excluded.notes,
           sync_pending = 1,
           updated_at = excluded.updated_at`,
        sessionId,
        studentId,
        parsed.behaviourScore,
        parsed.technicalScore,
        parsed.notes,
        timestamp,
        timestamp,
      );
    });
  }

  async complete(sessionId: string): Promise<void> {
    const rows = await this.db.getAllAsync<{ status: AttendanceStatus }>(
      'SELECT status FROM attendance WHERE session_id = ?',
      sessionId,
    );
    assertCanCompleteSession(rows.map((row) => row.status));

    const timestamp = this.now();
    const result = await this.db.runAsync(
      `UPDATE class_sessions
       SET status = 'COMPLETED', completed_at = ?, sync_pending = 1, updated_at = ?
       WHERE id = ? AND status = 'OPEN'`,
      timestamp,
      timestamp,
      sessionId,
    );
    if (result.changes !== 1) throw new Error('A aula não está aberta.');
  }

  async cancel(sessionId: string): Promise<void> {
    const present = await this.db.getFirstAsync<{ total: number }>(
      `SELECT COUNT(*) AS total FROM attendance
       WHERE session_id = ? AND status = 'PRESENT'`,
      sessionId,
    );
    if ((present?.total ?? 0) > 0) {
      throw new Error('Não é possível cancelar uma aula com alunos presentes.');
    }

    const timestamp = this.now();
    const result = await this.db.runAsync(
      `UPDATE class_sessions
       SET status = 'CANCELLED', completed_at = NULL, sync_pending = 1,
           updated_at = ?
       WHERE id = ? AND status IN ('OPEN', 'COMPLETED')`,
      timestamp,
      sessionId,
    );
    if (result.changes !== 1) throw new Error('Esta aula não pode ser cancelada.');
  }
}
