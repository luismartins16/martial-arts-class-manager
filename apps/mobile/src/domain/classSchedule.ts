import { STUDENT_GROUP_LABELS, type ClassSession, type StudentGroup } from './types';

export interface ScheduledClass {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
  isExtra?: boolean;
}

interface ScheduleRule {
  weekday: number;
  group: StudentGroup;
  hour: number;
  minute: number;
}

export interface CalendarClass {
  id: string;
  group: StudentGroup;
  startsAt: string;
  title: string;
  session: ClassSession | null;
  isScheduled: boolean;
  isExtra: boolean;
}

export const CLASS_SCHEDULE: readonly ScheduleRule[] = [
  { weekday: 1, group: 'KIDS_1', hour: 18, minute: 0 },
  { weekday: 3, group: 'KIDS_1', hour: 18, minute: 0 },
  { weekday: 1, group: 'KIDS_2', hour: 19, minute: 0 },
  { weekday: 3, group: 'KIDS_2', hour: 19, minute: 0 },
  { weekday: 1, group: 'ADULTS', hour: 20, minute: 0 },
  { weekday: 3, group: 'ADULTS', hour: 20, minute: 0 },
  { weekday: 6, group: 'ADULTS', hour: 10, minute: 30 },
] as const;

export const KIDS_SPLIT_START_DATE_KEY = '2026-10-07';

const LEGACY_CLASS_SCHEDULE: readonly ScheduleRule[] = [
  { weekday: 1, group: 'KIDS', hour: 18, minute: 0 },
  { weekday: 3, group: 'KIDS', hour: 18, minute: 0 },
  { weekday: 1, group: 'ADULTS', hour: 19, minute: 0 },
  { weekday: 3, group: 'ADULTS', hour: 19, minute: 0 },
  { weekday: 6, group: 'ADULTS', hour: 10, minute: 30 },
] as const;

export function isKidsSplitActive(value: Date): boolean {
  return toDateKey(value) >= KIDS_SPLIT_START_DATE_KEY;
}

export function getScheduledClassesBetween(
  rangeStart: Date,
  rangeEnd: Date,
): ScheduledClass[] {
  const result: ScheduledClass[] = [];
  const cursor = startOfDay(rangeStart);
  const end = endOfDay(rangeEnd);

  while (cursor <= end) {
    const schedule = isKidsSplitActive(cursor) ? CLASS_SCHEDULE : LEGACY_CLASS_SCHEDULE;
    for (const rule of schedule) {
      if (cursor.getDay() !== rule.weekday) continue;
      const startsAt = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate(),
        rule.hour,
        rule.minute,
      );
      const dateKey = toDateKey(startsAt);
      result.push({
        id: `scheduled:${dateKey}:${rule.group}`,
        group: rule.group,
        startsAt: startsAt.toISOString(),
        title: `Aula ${STUDENT_GROUP_LABELS[rule.group]}`,
        isExtra: false,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return result.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}

export function mergeScheduledAndRecordedClasses(
  scheduled: readonly ScheduledClass[],
  sessions: readonly ClassSession[],
): CalendarClass[] {
  const unusedSessions = new Map(sessions.map((session) => [session.id, session]));
  const result: CalendarClass[] = scheduled.map((planned) => {
    const matchingSession = sessions.find(
      (session) =>
        unusedSessions.has(session.id) &&
        session.group === planned.group &&
        toDateKey(new Date(session.startsAt)) === toDateKey(new Date(planned.startsAt)),
    );
    if (matchingSession) unusedSessions.delete(matchingSession.id);

    return {
      ...planned,
      session: matchingSession ?? null,
      isScheduled: true,
      isExtra: planned.isExtra ?? false,
    };
  });

  for (const session of unusedSessions.values()) {
    result.push({
      id: session.id,
      group: session.group,
      startsAt: session.startsAt,
      title: session.title,
      session,
      isScheduled: false,
      isExtra: false,
    });
  }

  return result.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}

export function getMonthGridDays(reference: Date): Date[] {
  const firstDay = new Date(reference.getFullYear(), reference.getMonth(), 1);
  const gridStart = startOfWeek(firstDay);
  return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
}

export function getWeekDays(reference: Date): Date[] {
  const firstDay = startOfWeek(reference);
  return Array.from({ length: 7 }, (_, index) => addDays(firstDay, index));
}

export function startOfWeek(value: Date): Date {
  const date = startOfDay(value);
  const mondayOffset = date.getDay() === 0 ? -6 : 1 - date.getDay();
  date.setDate(date.getDate() + mondayOffset);
  return date;
}

export function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

export function endOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 23, 59, 59, 999);
}

export function addDays(value: Date, amount: number): Date {
  const date = new Date(value);
  date.setDate(date.getDate() + amount);
  return date;
}

export function addMonths(value: Date, amount: number): Date {
  return new Date(value.getFullYear(), value.getMonth() + amount, 1);
}

export function toDateKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const result = new Date(year, month - 1, day);
  return toDateKey(result) === value ? result : null;
}

export function getSessionStart(plannedStartsAt: string | null, fallback: Date = new Date()): string {
  return plannedStartsAt ?? fallback.toISOString();
}
