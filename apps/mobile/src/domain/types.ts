export const STUDENT_GROUPS = ['KIDS', 'KIDS_1', 'KIDS_2', 'ADULTS'] as const;
export type StudentGroup = (typeof STUDENT_GROUPS)[number];

export const CURRENT_STUDENT_GROUPS = ['KIDS_1', 'KIDS_2', 'ADULTS'] as const satisfies readonly StudentGroup[];

export const STUDENT_GROUP_LABELS: Record<StudentGroup, string> = {
  KIDS: 'Kids',
  KIDS_1: 'Kids 1',
  KIDS_2: 'Kids 2',
  ADULTS: 'Adultos',
};

export function isKidsGroup(group: StudentGroup): boolean {
  return group === 'KIDS' || group === 'KIDS_1' || group === 'KIDS_2';
}

export function toLegacyStorageGroup(group: StudentGroup): 'KIDS' | 'ADULTS' {
  return isKidsGroup(group) ? 'KIDS' : 'ADULTS';
}

export const STUDENT_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const BELT_COLORS = [
  'WHITE',
  'GREY',
  'YELLOW',
  'ORANGE',
  'GREEN',
  'BLUE',
  'PURPLE',
  'BROWN',
  'BLACK',
] as const;
export type BeltColor = (typeof BELT_COLORS)[number];
export type BeltDegree = 0 | 1 | 2 | 3 | 4;

export const ATTENDANCE_STATUSES = [
  'UNMARKED',
  'PRESENT',
  'ABSENT',
  'EXCUSED',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const SESSION_STATUSES = ['OPEN', 'COMPLETED', 'CANCELLED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export type AssessmentScore = 1 | 2 | 3 | 4 | 5;

export interface Student {
  id: string;
  name: string;
  group: StudentGroup;
  birthYear: number | null;
  birthYearReviewRequired: boolean;
  hasTeamKimono: boolean;
  profileSyncReviewRequired?: boolean;
  startedAt: string | null;
  lastGraduatedAt: string | null;
  beltColor: BeltColor | null;
  beltDegrees: BeltDegree;
  status: StudentStatus;
  archivedAt: string | null;
  archiveReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClassSession {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
  status: SessionStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExtraClass {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  sessionId: string;
  studentId: string;
  status: AttendanceStatus;
  markedAt: string | null;
  updatedAt: string;
}

export interface Assessment {
  sessionId: string;
  studentId: string;
  behaviourScore: AssessmentScore | null;
  technicalScore: AssessmentScore | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRosterEntry {
  student: Student;
  attendance: AttendanceStatus;
  behaviourScore: AssessmentScore | null;
  technicalScore: AssessmentScore | null;
  assessmentNotes: string | null;
}

export interface AttendanceSummary {
  total: number;
  unmarked: number;
  present: number;
  absent: number;
  excused: number;
}

export interface StudentMetrics {
  periodStart: string;
  periodEnd: string;
  recordedClasses: number;
  presentClasses: number;
  attendanceRate: number | null;
  behaviourAverage: number | null;
  technicalAverage: number | null;
}

export interface StudentRetentionCandidate {
  student: Student;
  lastPresentAt: string | null;
  absenceSince: string;
  consecutiveAbsenceDays: number;
  absenceCount: number;
  recommendedAction: 'ARCHIVE' | 'DELETE';
}

export type IdFactory = () => string;
