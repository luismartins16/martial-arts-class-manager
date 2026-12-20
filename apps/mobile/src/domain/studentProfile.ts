import type { BeltColor } from './types';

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

export function calculateApproximateAge(
  birthYear: number | null,
  referenceDate = new Date(),
): number | null {
  if (birthYear === null) return null;
  return Math.max(0, referenceDate.getFullYear() - birthYear);
}

export function getTrainingDuration(
  startedAt: string | null,
  referenceDate = new Date(),
): { years: number; months: number } | null {
  if (!startedAt) return null;
  const [year, month, day] = startedAt.split('-').map(Number);
  let totalMonths =
    (referenceDate.getFullYear() - year) * 12 +
    (referenceDate.getMonth() + 1 - month);
  if (referenceDate.getDate() < day) totalMonths -= 1;
  totalMonths = Math.max(0, totalMonths);
  return {
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
  };
}

export function formatTrainingDuration(
  startedAt: string | null,
  referenceDate = new Date(),
): string {
  const duration = getTrainingDuration(startedAt, referenceDate);
  if (!duration) return 'Por indicar';
  const parts: string[] = [];
  if (duration.years > 0) {
    parts.push(`${duration.years} ${duration.years === 1 ? 'ano' : 'anos'}`);
  }
  if (duration.months > 0 || duration.years === 0) {
    parts.push(`${duration.months} ${duration.months === 1 ? 'mês' : 'meses'}`);
  }
  return parts.join(' e ');
}
