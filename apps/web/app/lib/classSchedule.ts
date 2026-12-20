import type { WebClassSession } from './operations';
import type { StudentGroup } from './students';

const LISBON_TIME_ZONE = 'Europe/Lisbon';
const DEFAULT_MATCH_WINDOW_MINUTES = 120;
export const KIDS_SPLIT_START_DATE_KEY = '2026-10-07';

export interface RegularClassSlot {
  group: StudentGroup;
  time: string;
}

export function isKidsSplitActiveDateKey(dayKey: string): boolean {
  return dayKey >= KIDS_SPLIT_START_DATE_KEY;
}

export function regularClassSlotsForDateKey(dayKey: string): RegularClassSlot[] {
  const weekday = new Date(`${dayKey}T12:00:00`).getDay();
  if (weekday === 1 || weekday === 3) {
    return isKidsSplitActiveDateKey(dayKey)
      ? [
          { group: 'KIDS_1', time: '18:00' },
          { group: 'KIDS_2', time: '19:00' },
          { group: 'ADULTS', time: '20:00' },
        ]
      : [
          { group: 'KIDS', time: '18:00' },
          { group: 'ADULTS', time: '19:00' },
        ];
  }
  if (weekday === 6) return [{ group: 'ADULTS', time: '10:30' }];
  return [];
}

function lisbonParts(value: Date | string): Record<string, string> {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: LISBON_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
}

export function lisbonDateKey(value: Date | string): string {
  const parts = lisbonParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function lisbonMinuteOfDay(value: Date | string): number {
  const parts = lisbonParts(value);
  return Number(parts.hour) * 60 + Number(parts.minute);
}

function scheduledMinuteOfDay(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function findSessionForScheduledSlot(
  sessions: readonly WebClassSession[],
  dayKey: string,
  group: StudentGroup,
  time: string,
  excludedIds: ReadonlySet<string> = new Set(),
  matchWindowMinutes = DEFAULT_MATCH_WINDOW_MINUTES,
): WebClassSession | null {
  const scheduledMinute = scheduledMinuteOfDay(time);
  const candidates = sessions
    .filter(
      (session) =>
        !excludedIds.has(session.id) &&
        session.group === group &&
        lisbonDateKey(session.startsAt) === dayKey,
    )
    .map((session) => ({
      session,
      difference: Math.abs(lisbonMinuteOfDay(session.startsAt) - scheduledMinute),
    }))
    .filter((candidate) => candidate.difference <= matchWindowMinutes)
    .sort((left, right) => left.difference - right.difference);

  return candidates[0]?.session ?? null;
}
