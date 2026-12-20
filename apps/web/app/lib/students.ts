export type StudentGroup = 'KIDS' | 'KIDS_1' | 'KIDS_2' | 'ADULTS';
export const CURRENT_STUDENT_GROUPS = [
  'KIDS_1',
  'KIDS_2',
  'ADULTS',
] as const satisfies readonly StudentGroup[];
export const STUDENT_GROUP_LABELS: Record<StudentGroup, string> = {
  KIDS: 'Kids',
  KIDS_1: 'Kids 1',
  KIDS_2: 'Kids 2',
  ADULTS: 'Adultos',
};

export function isKidsGroup(group: StudentGroup): boolean {
  return group === 'KIDS' || group === 'KIDS_1' || group === 'KIDS_2';
}

export function studentGroupLabel(group: StudentGroup): string {
  return STUDENT_GROUP_LABELS[group];
}
export type StudentStatus = 'ACTIVE' | 'ARCHIVED';
export type BeltColor =
  'WHITE' | 'GREY' | 'YELLOW' | 'ORANGE' | 'GREEN' | 'BLUE' | 'PURPLE' | 'BROWN' | 'BLACK';

export const BELT_LABELS: Record<BeltColor, string> = {
  WHITE: 'Branca',
  GREY: 'Cinzenta',
  YELLOW: 'Amarela',
  ORANGE: 'Laranja',
  GREEN: 'Verde',
  BLUE: 'Azul',
  PURPLE: 'Roxa',
  BROWN: 'Castanha',
  BLACK: 'Preta',
};

export interface WebStudent {
  id: string;
  name: string;
  group: StudentGroup;
  birthYear: number | null;
  birthYearReviewRequired: boolean;
  hasTeamKimono: boolean;
  start: string | null;
  lastGraduation: string | null;
  beltColor: BeltColor | null;
  degrees: number;
  status: StudentStatus;
  archivedAt: string | null;
  notes: string | null;
  updatedAt: string;
}

export interface WebStudentInput {
  hasTeamKimono?: boolean;
  name: string;
  group: StudentGroup;
  birthYear: number | null;
  start: string | null;
  lastGraduation: string | null;
  beltColor: BeltColor | null;
  degrees: number;
}

export function calculateApproximateAge(birthYear: number | null, now = new Date()): number | null {
  if (birthYear === null) return null;
  return Math.max(0, now.getFullYear() - birthYear);
}

export function beltLabel(color: BeltColor | null): string {
  return color ? BELT_LABELS[color] : 'Por indicar';
}

export { createStudent, updateStudent, listStudents, setStudentArchived } from './store';
