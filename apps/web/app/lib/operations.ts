import type { StudentGroup } from './students';

export type SessionStatus = 'OPEN' | 'COMPLETED' | 'CANCELLED';
export type AttendanceStatus = 'UNMARKED' | 'PRESENT' | 'ABSENT' | 'EXCUSED';

export interface WebClassSession {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
  status: SessionStatus;
  completedAt: string | null;
  totalStudents: number;
  unmarked: number;
  present: number;
  absent: number;
  excused: number;
  behaviourAverage: number | null;
  technicalAverage: number | null;
}

export interface WebExtraClass {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
}

export interface WebSessionInput {
  id?: string | null;
  group: StudentGroup;
  startsAt: string;
  title: string;
  status: SessionStatus;
}

export interface WebStudentMetric {
  studentId: string;
  recordedClasses: number;
  presentClasses: number;
  attendanceRate: number | null;
  behaviourAverage: number | null;
  technicalAverage: number | null;
}

export interface WebRosterEntry {
  studentId: string;
  name: string;
  status: AttendanceStatus;
  markedAt: string | null;
  behaviourScore: number | null;
  technicalScore: number | null;
  notes: string | null;
}

export {
  listCalendarSessions,
  listExtraClasses,
  createExtraClass,
  manageClassSession,
  saveSessionRoster,
  listSessionRoster,
  listStudentMetrics,
} from './store';
