import { Round, RoundId } from '../types';

export const ALL_ROUND_IDS: RoundId[] = [
  'MON1',
  'MON2',
  'MON3',
  'MON4',
  'MON5',
  'FRI1',
  'FRI2',
  'FRI3',
  'FRI4',
  'FRI5',
  'MONTHLY1',
];

export const ROUND_NAMES: Record<RoundId, string> = {
  MON1: 'Monday Week 1',
  MON2: 'Monday Week 2',
  MON3: 'Monday Week 3',
  MON4: 'Monday Week 4',
  MON5: 'Monday Week 5',
  FRI1: 'Friday Week 1',
  FRI2: 'Friday Week 2',
  FRI3: 'Friday Week 3',
  FRI4: 'Friday Week 4',
  FRI5: 'Friday Week 5',
  MONTHLY1: 'Week 1 Monthly Round',
};

export const DEFAULT_ROUNDS: Round[] = [
  { id: 'MON1', name: 'Monday Week 1', weekday: 'mon', week: 1 },
  { id: 'MON2', name: 'Monday Week 2', weekday: 'mon', week: 2 },
  { id: 'MON3', name: 'Monday Week 3', weekday: 'mon', week: 3 },
  { id: 'MON4', name: 'Monday Week 4', weekday: 'mon', week: 4 },
  { id: 'MON5', name: 'Monday Week 5', weekday: 'mon', week: 5 },
  { id: 'FRI1', name: 'Friday Week 1', weekday: 'fri', week: 1 },
  { id: 'FRI2', name: 'Friday Week 2', weekday: 'fri', week: 2 },
  { id: 'FRI3', name: 'Friday Week 3', weekday: 'fri', week: 3 },
  { id: 'FRI4', name: 'Friday Week 4', weekday: 'fri', week: 4 },
  { id: 'FRI5', name: 'Friday Week 5', weekday: 'fri', week: 5 },
  { id: 'MONTHLY1', name: 'Week 1 Monthly Round', weekday: 'monthly', week: 1 },
];

/**
 * Normalizes Date or YYYY-MM-DD string to a local Date object.
 */
function parseDate(d: Date | string): Date {
  if (d instanceof Date) return d;
  if (typeof d === 'string') {
    const parts = d.split('-').map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    return new Date(d);
  }
  return new Date(d);
}

/**
 * Calculates which occurrence (1-indexed, 1 to 5) this weekday is within the month.
 * e.g., 1st Friday of month = 1, 4th Monday = 4.
 */
export function getNthWeekdayOfMonth(d: Date | string): number {
  const dateObj = parseDate(d);
  return Math.floor((dateObj.getDate() - 1) / 7) + 1;
}

/**
 * Suggests matching RoundId(s) for a given date.
 * - Nth weekday of the month (e.g. 1st Friday = FRI1, 2nd Monday = MON2).
 * - If Monday, suggests MON${n}.
 * - If Friday, suggests FRI${n}.
 * - If week 1 and weekday is Mon, Tue, or Wed, also includes 'MONTHLY1'.
 */
export function suggestRounds(d: Date | string): RoundId[] {
  const dateObj = parseDate(d);
  const dayOfWeek = dateObj.getDay(); // 0 = Sun, 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri, 6 = Sat
  const n = getNthWeekdayOfMonth(dateObj);
  const result: RoundId[] = [];

  if (dayOfWeek === 1 && n >= 1 && n <= 5) {
    result.push(`MON${n}` as RoundId);
  } else if (dayOfWeek === 5 && n >= 1 && n <= 5) {
    result.push(`FRI${n}` as RoundId);
  }

  // If week 1 and weekday is Mon, Tue, or Wed, also include 'MONTHLY1'
  if (n === 1 && (dayOfWeek === 1 || dayOfWeek === 2 || dayOfWeek === 3)) {
    result.push('MONTHLY1');
  }

  return result;
}
