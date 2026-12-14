import { Business, Round, RoundId, RoundEntry, Visit } from '../types';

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

export const ROUND_SHORT_LABELS: Record<RoundId, string> = {
  MON1: 'Monday WK 1',
  MON2: 'Monday WK 2',
  MON3: 'Monday WK 3',
  MON4: 'Monday WK 4',
  MON5: 'Monday WK 5',
  FRI1: 'Friday WK 1',
  FRI2: 'Friday WK 2',
  FRI3: 'Friday WK 3',
  FRI4: 'Friday WK 4',
  FRI5: 'Friday WK 5',
  MONTHLY1: 'Week 1 Monthly',
};

export interface RoundOption {
  id: RoundId;
  label: string;
  category: 'friday' | 'monday' | 'monthly';
}

export const ROUND_OPTIONS: RoundOption[] = [
  { id: 'FRI1', label: 'Friday WK 1', category: 'friday' },
  { id: 'FRI2', label: 'Friday WK 2', category: 'friday' },
  { id: 'FRI3', label: 'Friday WK 3', category: 'friday' },
  { id: 'FRI4', label: 'Friday WK 4', category: 'friday' },
  { id: 'FRI5', label: 'Friday WK 5', category: 'friday' },
  { id: 'MON1', label: 'Monday WK 1', category: 'monday' },
  { id: 'MON2', label: 'Monday WK 2', category: 'monday' },
  { id: 'MON3', label: 'Monday WK 3', category: 'monday' },
  { id: 'MON4', label: 'Monday WK 4', category: 'monday' },
  { id: 'MON5', label: 'Monday WK 5', category: 'monday' },
  { id: 'MONTHLY1', label: 'Week 1 Monthly', category: 'monthly' },
];

export function formatFrequencyFromRounds(rounds: RoundId[]): string {
  if (!rounds || rounds.length === 0) return '';
  const sorted = [...rounds].sort((a, b) => ALL_ROUND_IDS.indexOf(a) - ALL_ROUND_IDS.indexOf(b));

  const friRounds = sorted.filter((r) => r.startsWith('FRI'));
  const monRounds = sorted.filter((r) => r.startsWith('MON'));

  if (friRounds.length >= 4 && sorted.length === friRounds.length) {
    return 'Weekly (Friday)';
  }
  if (monRounds.length >= 4 && sorted.length === monRounds.length) {
    return 'Weekly (Monday)';
  }

  return sorted.map((r) => ROUND_SHORT_LABELS[r] || r).join(', ');
}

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

/**
 * Converts a raw round frequency string (e.g. 'W', 'F/N WK2&4', 'M - W1')
 * into a clean, human-readable description for contractors.
 */
export function describeFrequency(freq?: string | null): string {
  if (!freq) return '';
  const trimmed = freq.trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();

  // Weekly variants
  if (upper === 'W' || upper === 'WEEKLY') {
    return 'Weekly';
  }

  // Fortnightly variants
  if (upper.includes('F/N') || upper.includes('FN') || upper.includes('FORTNIGHT')) {
    const has1 = upper.includes('1');
    const has2 = upper.includes('2');
    const has3 = upper.includes('3');
    const has4 = upper.includes('4');

    if (has2 && has4) {
      return 'Fortnightly (Wk 2 & 4)';
    }
    if (has1 && has3) {
      return 'Fortnightly (Wk 1 & 3)';
    }
    return 'Fortnightly';
  }

  // Monthly Week N: e.g. M - W1, M-WK 1, M-WK4, M - W4- ask first
  const matchMW = trimmed.match(/^M\s*-\s*W(?:K)?\s*(\d)(.*)$/i);
  if (matchMW) {
    const weekNum = matchMW[1];
    const extra = matchMW[2].replace(/^[\s-]+/, '').trim();
    return `Monthly (Wk ${weekNum}${extra ? ` - ${extra}` : ''})`;
  }

  // Multi-month variants: e.g. M2 - W3, M2-WK 1, M3 - W1
  const matchMultiM = trimmed.match(/^M(\d+)\s*-\s*W(?:K)?\s*(\d)(.*)$/i);
  if (matchMultiM) {
    const months = matchMultiM[1];
    const weekNum = matchMultiM[2];
    return `Every ${months} Months (Wk ${weekNum})`;
  }

  // Every X Days / Weeks / Months (with optional "on <Weekday>")
  const matchEvery = trimmed.match(/^EVERY\s+(\d+)\s*(DAYS?|WEEKS?|WKS?|MONTHS?)(?:\s+ON\s+([A-Za-z]+)(?:\s+(?:WK|WEEK|W)\s*([1-5]))?)?$/i);
  if (matchEvery) {
    const count = matchEvery[1];
    const rawUnit = matchEvery[2].toUpperCase();
    const rawDay = matchEvery[3];
    const rawWeek = matchEvery[4];

    let unit = 'Weeks';
    if (rawUnit.startsWith('DAY')) unit = count === '1' ? 'Day' : 'Days';
    else if (rawUnit.startsWith('M')) unit = count === '1' ? 'Month' : 'Months';
    else unit = count === '1' ? 'Week' : 'Weeks';

    let dayStr = '';
    if (rawDay) {
      const dUpper = rawDay.toUpperCase();
      if (dUpper.startsWith('MON')) dayStr = ' on Monday';
      else if (dUpper.startsWith('FRI')) dayStr = ' on Friday';
      else if (dUpper.startsWith('TUE')) dayStr = ' on Tuesday';
      else if (dUpper.startsWith('WED')) dayStr = ' on Wednesday';
      else if (dUpper.startsWith('THU')) dayStr = ' on Thursday';
      else if (dUpper.startsWith('SAT')) dayStr = ' on Saturday';
      else if (dUpper.startsWith('SUN')) dayStr = ' on Sunday';
      else dayStr = ` on ${rawDay.charAt(0).toUpperCase() + rawDay.slice(1).toLowerCase()}`;
    }

    const weekStr = rawWeek && rawUnit.startsWith('M') && dayStr ? ` (Wk ${rawWeek})` : '';
    return `Every ${count} ${unit}${dayStr}${weekStr}`;
  }

  if (upper === 'MONTHLY') {
    return 'Monthly';
  }

  return trimmed;
}

export interface IntervalFrequency {
  value: number;
  unit: 'days' | 'weeks' | 'months';
  day?: string;
  /** Week of the month (1-5) the job falls on; only meaningful for month intervals. */
  week?: number;
}

const INTERVAL_FREQUENCY_REGEX =
  /^EVERY\s+(\d+)\s*(DAYS?|WEEKS?|WKS?|MONTHS?)(?:\s+ON\s+([A-Za-z]+)(?:\s+\(?(?:WK|WEEK|W)\s*([1-5])\)?)?)?/i;

export function parseIntervalFrequency(freq?: string | null): IntervalFrequency | null {
  if (!freq) return null;
  const match = freq.trim().match(INTERVAL_FREQUENCY_REGEX);
  if (match) {
    const val = parseInt(match[1], 10);
    if (isNaN(val) || val <= 0) return null;
    const u = match[2].toUpperCase();
    let unit: 'days' | 'weeks' | 'months' = 'weeks';
    if (u.startsWith('DAY')) unit = 'days';
    else if (u.startsWith('M')) unit = 'months';

    let day: string | undefined = undefined;
    if (match[3]) {
      const dUpper = match[3].toUpperCase();
      if (dUpper.startsWith('MON')) day = 'Monday';
      else if (dUpper.startsWith('FRI')) day = 'Friday';
      else if (dUpper.startsWith('TUE')) day = 'Tuesday';
      else if (dUpper.startsWith('WED')) day = 'Wednesday';
      else if (dUpper.startsWith('THU')) day = 'Thursday';
      else if (dUpper.startsWith('SAT')) day = 'Saturday';
      else if (dUpper.startsWith('SUN')) day = 'Sunday';
      else day = match[3].charAt(0).toUpperCase() + match[3].slice(1).toLowerCase();
    }

    const week = match[4] && unit === 'months' ? parseInt(match[4], 10) : undefined;
    return { value: val, unit, day, ...(week ? { week } : {}) };
  }
  return null;
}

export function generateJobId(): string {
  return 'job_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

export function stripIntervalFromExtraInfo(extraInfo?: string | null): string {
  if (!extraInfo) return '';
  const trimmed = extraInfo.trim();
  if (!trimmed) return '';
  const match = trimmed.match(INTERVAL_FREQUENCY_REGEX);
  if (!match) return trimmed;
  return trimmed.slice(match[0].length).replace(/^[\s\-,|:]+/, '').trim();
}

export function assignJobKeys(entries: RoundEntry[]): Map<string, string> {
  const result = new Map<string, string>();
  const legacyGroups = new Map<string, RoundEntry[]>();

  for (const entry of entries) {
    const explicitJobId = entry.jobId?.trim();
    if (explicitJobId) {
      result.set(entry.id, `${entry.businessId}::id::${explicitJobId}`);
    } else {
      const desc = (entry.jobDescription || '').trim().toLowerCase();
      const baseKey = `${entry.businessId}::desc::${desc}`;
      const list = legacyGroups.get(baseKey) || [];
      list.push(entry);
      legacyGroups.set(baseKey, list);
    }
  }

  for (const [baseKey, group] of legacyGroups.entries()) {
    const sorted = [...group].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id)
    );
    const usedRoundsBySlot: Set<RoundId>[] = [];
    for (const entry of sorted) {
      let assignedSlot = -1;
      for (let i = 0; i < usedRoundsBySlot.length; i++) {
        if (!usedRoundsBySlot[i].has(entry.roundId)) {
          assignedSlot = i;
          break;
        }
      }
      if (assignedSlot === -1) {
        assignedSlot = usedRoundsBySlot.length;
        usedRoundsBySlot.push(new Set<RoundId>());
      }
      usedRoundsBySlot[assignedSlot].add(entry.roundId);
      result.set(entry.id, assignedSlot === 0 ? baseKey : `${baseKey}::${assignedSlot}`);
    }
  }

  return result;
}

export interface BusinessJobGroup {
  jobKey: string;
  jobId?: string;
  businessId: string;
  entries: RoundEntry[];
  roundIds: RoundId[];
  jobDescription: string;
  price: number;
  group: string;
  extraInfo: string;
  frequency: string;
  customInterval: string;
  lastDoneDate: string;
  active: boolean;
  irregular: boolean;
}

export function groupEntriesByJob(entries: RoundEntry[]): BusinessJobGroup[] {
  if (!entries || entries.length === 0) return [];
  const jobKeyById = assignJobKeys(entries);
  const grouped = new Map<string, RoundEntry[]>();

  for (const entry of entries) {
    const jk = jobKeyById.get(entry.id)!;
    const list = grouped.get(jk) || [];
    list.push(entry);
    grouped.set(jk, list);
  }

  const jobs: BusinessJobGroup[] = [];
  for (const [jobKey, groupEntries] of grouped.entries()) {
    const roundIds = Array.from(new Set(groupEntries.map((e) => e.roundId))).sort(
      (a, b) => ALL_ROUND_IDS.indexOf(a) - ALL_ROUND_IDS.indexOf(b)
    );

    let customInterval = '';
    for (const e of groupEntries) {
      const parsed = parseIntervalFrequency(e.frequency) ?? parseIntervalFrequency(e.extraInfo);
      if (parsed) {
        customInterval = formatIntervalFrequency(parsed.value, parsed.unit, parsed.day, parsed.week);
        break;
      }
    }
    if (!customInterval) {
      const fallbackEvery = groupEntries.find(
        (e) => e.frequency && /^every\s+\d+/i.test(e.frequency.trim())
      );
      if (fallbackEvery) {
        customInterval = fallbackEvery.frequency.trim();
      }
    }

    let lastDoneDate = '';
    for (const e of groupEntries) {
      const d = e.lastDoneDate?.trim();
      if (d && (!lastDoneDate || d > lastDoneDate)) {
        lastDoneDate = d;
      }
    }

    const frequency =
      customInterval ||
      formatFrequencyFromRounds(roundIds) ||
      groupEntries.find((e) => e.frequency?.trim())?.frequency?.trim() ||
      '';

    const activeEntry = groupEntries.find((e) => e.active !== false);
    const price = activeEntry ? (activeEntry.price ?? 0) : (groupEntries[0].price ?? 0);
    const jobDescription =
      groupEntries.find((e) => e.jobDescription && e.jobDescription.trim())?.jobDescription.trim() || '';
    const group = groupEntries.find((e) => e.group && e.group.trim())?.group.trim() || '';

    let extraInfo = '';
    for (const e of groupEntries) {
      const cleaned = stripIntervalFromExtraInfo(e.extraInfo);
      if (cleaned) {
        extraInfo = cleaned;
        break;
      }
    }

    const active = groupEntries.some((e) => e.active !== false);
    const irregular = groupEntries.some((e) => Boolean(e.irregular));
    const jobId = groupEntries.find((e) => e.jobId?.trim())?.jobId?.trim();

    jobs.push({
      jobKey,
      ...(jobId ? { jobId } : {}),
      businessId: groupEntries[0].businessId,
      entries: groupEntries,
      roundIds,
      jobDescription,
      price,
      group,
      extraInfo,
      frequency,
      customInterval,
      lastDoneDate,
      active,
      irregular,
    });
  }

  return jobs;
}

export function formatIntervalFrequency(
  value: number,
  unit: 'days' | 'weeks' | 'months',
  day?: string,
  week?: number
): string {
  if (!value || value <= 0) return '';
  const u = unit === 'days' ? (value === 1 ? 'Day' : 'Days')
    : unit === 'months' ? (value === 1 ? 'Month' : 'Months')
    : (value === 1 ? 'Week' : 'Weeks');
  const dayStr = day && day.trim() && day.toLowerCase() !== 'any' ? ` on ${day.trim()}` : '';
  const weekStr = unit === 'months' && dayStr && week && week >= 1 && week <= 5 ? ` Wk ${week}` : '';
  return `Every ${value} ${u}${dayStr}${weekStr}`;
}

function weekdayNameToIndex(day?: string): number | undefined {
  if (!day) return undefined;
  const dUpper = day.trim().toUpperCase();
  if (dUpper.startsWith('SUN')) return 0;
  if (dUpper.startsWith('MON')) return 1;
  if (dUpper.startsWith('TUE')) return 2;
  if (dUpper.startsWith('WED')) return 3;
  if (dUpper.startsWith('THU')) return 4;
  if (dUpper.startsWith('FRI')) return 5;
  if (dUpper.startsWith('SAT')) return 6;
  return undefined;
}

function getNthWeekdayDate(
  year: number,
  monthIndex: number,
  weekday: number,
  week: number
): Date {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const targetMonth = firstOfMonth.getMonth();
  const firstOffset = (weekday - firstOfMonth.getDay() + 7) % 7;
  const dayOfMonth = 1 + firstOffset + (week - 1) * 7;
  let result = new Date(firstOfMonth.getFullYear(), targetMonth, dayOfMonth);
  if (result.getMonth() !== targetMonth) {
    result = new Date(firstOfMonth.getFullYear(), targetMonth, dayOfMonth - 7);
  }
  return result;
}

function snapToNearestWeekday(d: Date, targetDay: number): Date {
  let delta = (targetDay - d.getDay() + 7) % 7;
  if (delta > 3) delta -= 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
}

export function isJobDueOnDate(params: {
  frequency?: string | null;
  extraInfo?: string | null;
  lastDoneDate?: string | null;
  targetDate: string;
  referenceDate?: string;
}): boolean {
  const { frequency, extraInfo, lastDoneDate, targetDate, referenceDate } = params;

  // Interval may live in the frequency field, or (e.g. frequency "Weekly" with
  // extraInfo "EVERY 3 WKS") in the extra info field.
  const interval = parseIntervalFrequency(frequency) ?? parseIntervalFrequency(extraInfo);
  if (!interval) return true;

  const target = parseDate(targetDate);
  const targetDayOfWeek = target.getDay();
  const pinnedDay = weekdayNameToIndex(interval.day);

  // 1. Weekday match check
  if (pinnedDay !== undefined && targetDayOfWeek !== pinnedDay) {
    return false;
  }

  // 1b. Month interval pinned to a week of the month (e.g. "Every 3 Months on Monday Wk 4")
  if (interval.unit === 'months' && interval.week) {
    if (getNthWeekdayOfMonth(target) !== interval.week) return false;
    if (!lastDoneDate || !lastDoneDate.trim()) return true;
    const last = parseDate(lastDoneDate);
    const monthsDiff =
      (target.getFullYear() - last.getFullYear()) * 12 + (target.getMonth() - last.getMonth());
    if (monthsDiff < interval.value) return false;
    if (monthsDiff % interval.value === 0) return true;
    const firstDue = getNthWeekdayDate(
      last.getFullYear(),
      last.getMonth() + interval.value,
      targetDayOfWeek,
      interval.week
    );
    const ref = referenceDate ? parseDate(referenceDate) : target;
    return firstDue.getTime() < ref.getTime();
  }

  // 2. If no lastDoneDate recorded yet, it's due
  if (!lastDoneDate || !lastDoneDate.trim()) {
    // No history: for week-based cycles, use a stable phase (weeks since epoch)
    // so the job appears only once per cycle instead of on every matching round.
    if (interval.unit === 'weeks' && interval.value > 1) {
      const days = Math.floor(Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) / 86400000);
      const epochWeek = Math.floor((days + 3) / 7); // Monday-aligned weeks
      return epochWeek % interval.value === 0;
    }
    return true;
  }

  const lastDone = parseDate(lastDoneDate);
  const diffTime = target.getTime() - lastDone.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return false;

  // 3. Cycle check
  if (interval.unit === 'weeks') {
    const weeksDiff = Math.round(diffDays / 7);
    if (weeksDiff < interval.value) return false;
    if (weeksDiff % interval.value === 0) return true;

    const anchorBase = pinnedDay !== undefined ? snapToNearestWeekday(lastDone, pinnedDay) : lastDone;
    const firstDue = new Date(
      anchorBase.getFullYear(),
      anchorBase.getMonth(),
      anchorBase.getDate() + interval.value * 7
    );
    const ref = referenceDate ? parseDate(referenceDate) : target;
    if (firstDue.getTime() >= ref.getTime()) return false;
    if (referenceDate && target.getTime() > ref.getTime()) {
      const daysAhead = Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
      return daysAhead >= 0 && daysAhead < 7;
    }
    return true;
  } else if (interval.unit === 'days') {
    return diffDays >= interval.value;
  } else if (interval.unit === 'months') {
    const cycleDays = interval.value * 28;
    return diffDays >= cycleDays - 2;
  }

  return true;
}

/**
 * Returns the next upcoming calendar date (YYYY-MM-DD) matching a given RoundId
 * starting from `fromDate` (defaults to today).
 * For example, if today is 2026-10-30, the next MON3 is 2026-11-16 and the next MON4 is 2026-11-23.
 */
export function getNextDateForRound(
  roundId: RoundId,
  fromDate: Date | string = new Date()
): string {
  const start = parseDate(fromDate);
  const curr = new Date(start.getFullYear(), start.getMonth(), start.getDate());

  const isMon = roundId.startsWith('MON') && roundId !== 'MONTHLY1';
  const isFri = roundId.startsWith('FRI');
  const weekNum = parseInt(roundId.replace(/\D/g, ''), 10) || 1;

  for (let i = 0; i < 65; i++) {
    const dayOfWeek = curr.getDay();
    const nth = getNthWeekdayOfMonth(curr);

    let matches = false;
    if (isMon && dayOfWeek === 1 && nth === weekNum) matches = true;
    else if (isFri && dayOfWeek === 5 && nth === weekNum) matches = true;
    else if (roundId === 'MONTHLY1' && nth === 1 && (dayOfWeek >= 1 && dayOfWeek <= 3)) matches = true;

    if (matches) {
      const yyyy = curr.getFullYear();
      const mm = String(curr.getMonth() + 1).padStart(2, '0');
      const dd = String(curr.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    curr.setDate(curr.getDate() + 1);
  }

  const yyyy = start.getFullYear();
  const mm = String(start.getMonth() + 1).padStart(2, '0');
  const dd = String(start.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Picks the round entries that should appear on a given round/date.
 * Rebounding (every X weeks) jobs are tied to the weekday, not the week of the month,
 * so an interval job registered in only some rounds of that weekday (e.g. MON1/MON2/MON4)
 * still appears on the other rounds (e.g. MON3) when its cycle is due.
 */
export function selectDueEntries(
  allEntries: RoundEntry[],
  roundId: RoundId,
  targetDate: string,
  includeInactive: boolean = false,
  referenceDate?: string
): RoundEntry[] {
  const prefix = roundId.replace(/\d+$/, '');
  const isWeekdayRound = prefix === 'MON' || prefix === 'FRI';
  const jobKeyById = assignJobKeys(allEntries);
  const active = includeInactive ? allEntries : allEntries.filter((e) => e.active !== false);
  const own = active.filter((e) => e.roundId === roundId);
  const ownJobKeys = new Set(own.map((e) => jobKeyById.get(e.id)!));

  // Resolve interval and lastDoneDate per logical job across all entries of that job,
  // since legacy data may have 'EVERY 3 WKS' or lastDoneDate on only some rounds of the job.
  const jobIntervalMap = new Map<string, { frequency?: string; extraInfo?: string; lastDoneDate?: string }>();
  for (const e of allEntries) {
    const jk = jobKeyById.get(e.id)!;
    const existing = jobIntervalMap.get(jk) || {};
    const parsedFreq = parseIntervalFrequency(e.frequency);
    const parsedExtra = parseIntervalFrequency(e.extraInfo);
    if (parsedFreq && !parseIntervalFrequency(existing.frequency)) {
      existing.frequency = e.frequency;
    }
    if (parsedExtra && !parseIntervalFrequency(existing.extraInfo)) {
      existing.extraInfo = e.extraInfo;
    }
    if (e.lastDoneDate && (!existing.lastDoneDate || e.lastDoneDate > existing.lastDoneDate)) {
      existing.lastDoneDate = e.lastDoneDate;
    }
    jobIntervalMap.set(jk, existing);
  }

  const siblings: RoundEntry[] = [];
  if (isWeekdayRound) {
    const seenJobKeys = new Set<string>();
    for (const e of active) {
      if (e.roundId === roundId || !e.roundId.startsWith(prefix)) continue;
      const jk = jobKeyById.get(e.id)!;
      if (ownJobKeys.has(jk) || seenJobKeys.has(jk)) continue;
      const resolved = jobIntervalMap.get(jk);
      const interval =
        parseIntervalFrequency(e.frequency) ??
        parseIntervalFrequency(e.extraInfo) ??
        parseIntervalFrequency(resolved?.frequency) ??
        parseIntervalFrequency(resolved?.extraInfo);
      if (!interval || interval.unit !== 'weeks') continue;
      seenJobKeys.add(jk);
      siblings.push({
        ...e,
        frequency: resolved?.frequency || e.frequency,
        extraInfo: resolved?.extraInfo || e.extraInfo,
        lastDoneDate: resolved?.lastDoneDate || e.lastDoneDate,
      });
    }
  }

  const candidates = own.map((e) => {
    const jk = jobKeyById.get(e.id)!;
    const resolved = jobIntervalMap.get(jk);
    return {
      ...e,
      frequency: parseIntervalFrequency(e.frequency) ? e.frequency : (resolved?.frequency || e.frequency),
      extraInfo: parseIntervalFrequency(e.extraInfo) ? e.extraInfo : (resolved?.extraInfo || e.extraInfo),
      lastDoneDate: e.lastDoneDate || resolved?.lastDoneDate,
    };
  });

  return [...candidates, ...siblings].filter((e) =>
    isJobDueOnDate({
      frequency: e.frequency,
      extraInfo: e.extraInfo,
      lastDoneDate: e.lastDoneDate,
      targetDate,
      referenceDate,
    })
  );
}

/**
 * Sorts a day's visits according to the live order of round entries configured on the Rounds tab.
 * Extra/on-request jobs (isExtra === true) stay after scheduled round stops in their own order.
 */
export function sortVisitsByRoundOrder(
  visits: Visit[],
  roundEntriesForRound: RoundEntry[],
  allRoundEntries: RoundEntry[] = []
): Visit[] {
  const sortedRoundEntries = [...roundEntriesForRound].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );

  const uniqueAllMap = new Map<string, RoundEntry>();
  for (const e of sortedRoundEntries) uniqueAllMap.set(e.id, e);
  for (const e of allRoundEntries) {
    if (!uniqueAllMap.has(e.id)) uniqueAllMap.set(e.id, e);
  }
  const jobKeyById = assignJobKeys(Array.from(uniqueAllMap.values()));

  const roundById = new Map<string, { entry: RoundEntry; rank: number; order: number }>();
  const roundByJobId = new Map<string, { entry: RoundEntry; rank: number; order: number }>();
  const roundByBizId = new Map<string, { entry: RoundEntry; rank: number; order: number }>();
  const roundJobKeysByBiz = new Map<string, Set<string>>();

  sortedRoundEntries.forEach((entry, index) => {
    const item = { entry, rank: index, order: entry.order ?? index };
    roundById.set(entry.id, item);
    if (entry.businessId) {
      if (entry.jobId?.trim()) {
        const jk = `${entry.businessId}::id::${entry.jobId.trim()}`;
        if (!roundByJobId.has(jk)) roundByJobId.set(jk, item);
      }
      if (!roundByBizId.has(entry.businessId)) {
        roundByBizId.set(entry.businessId, item);
      }
      const set = roundJobKeysByBiz.get(entry.businessId) || new Set<string>();
      set.add(jobKeyById.get(entry.id) || entry.id);
      roundJobKeysByBiz.set(entry.businessId, set);
    }
  });

  const roundPrefix = sortedRoundEntries[0]?.roundId?.replace(/\d+$/, '');
  const sortedFallback = [...allRoundEntries].sort((a, b) => {
    if (roundPrefix) {
      const aMatch = a.roundId?.replace(/\d+$/, '') === roundPrefix ? 0 : 1;
      const bMatch = b.roundId?.replace(/\d+$/, '') === roundPrefix ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    return (a.order ?? 0) - (b.order ?? 0);
  });

  const fallbackById = new Map<string, RoundEntry>();
  const fallbackByJobId = new Map<string, RoundEntry>();
  const fallbackByBizId = new Map<string, RoundEntry>();
  const fallbackJobKeysByBiz = new Map<string, Set<string>>();
  for (const entry of sortedFallback) {
    fallbackById.set(entry.id, entry);
    if (entry.businessId) {
      if (entry.jobId?.trim()) {
        const jk = `${entry.businessId}::id::${entry.jobId.trim()}`;
        if (!fallbackByJobId.has(jk)) fallbackByJobId.set(jk, entry);
      }
      if (!fallbackByBizId.has(entry.businessId)) {
        fallbackByBizId.set(entry.businessId, entry);
      }
      const set = fallbackJobKeysByBiz.get(entry.businessId) || new Set<string>();
      set.add(jobKeyById.get(entry.id) || entry.id);
      fallbackJobKeysByBiz.set(entry.businessId, set);
    }
  }

  const annotated = visits.map((v) => {
    const originalOrder = v.order ?? 0;
    if (v.isExtra) {
      return {
        visit: { ...v },
        isExtra: true,
        sortOrder: originalOrder,
        sortRank: Number.MAX_SAFE_INTEGER,
        originalOrder,
      };
    }

    const visitJobId = v.jobId?.trim();
    const roundMatch =
      (v.roundEntryId ? roundById.get(v.roundEntryId) : undefined) ??
      (v.businessId && visitJobId
        ? roundByJobId.get(`${v.businessId}::id::${visitJobId}`)
        : undefined) ??
      (v.businessId &&
      !visitJobId &&
      (roundJobKeysByBiz.get(v.businessId)?.size ?? 0) === 1
        ? roundByBizId.get(v.businessId)
        : undefined);

    const fallbackEntry = roundMatch
      ? undefined
      : (v.roundEntryId ? fallbackById.get(v.roundEntryId) : undefined) ??
        (v.businessId && visitJobId
          ? fallbackByJobId.get(`${v.businessId}::id::${visitJobId}`)
          : undefined) ??
        (v.businessId &&
        !visitJobId &&
        (fallbackJobKeysByBiz.get(v.businessId)?.size ?? 0) === 1
          ? fallbackByBizId.get(v.businessId)
          : undefined);

    const matchedEntry = roundMatch?.entry ?? fallbackEntry;
    const nextVisit: Visit = matchedEntry?.group?.trim()
      ? { ...v, group: matchedEntry.group.trim() }
      : { ...v };

    return {
      visit: nextVisit,
      isExtra: false,
      sortOrder: roundMatch ? roundMatch.order : originalOrder,
      sortRank: roundMatch ? roundMatch.rank : Number.MAX_SAFE_INTEGER,
      originalOrder,
    };
  });

  annotated.sort((a, b) => {
    if (a.isExtra !== b.isExtra) return a.isExtra ? 1 : -1;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
    return a.originalOrder - b.originalOrder;
  });

  return annotated.map((item) => item.visit);
}

export function getUpcomingDueDates(params: {
  frequency?: string | null;
  extraInfo?: string | null;
  lastDoneDate?: string | null;
  count?: number;
}): { date: string; label: string }[] {
  const { frequency, extraInfo, lastDoneDate, count = 4 } = params;
  const interval = parseIntervalFrequency(frequency) ?? parseIntervalFrequency(extraInfo);
  if (!interval) return [];

  const rawAnchor = lastDoneDate && lastDoneDate.trim() ? parseDate(lastDoneDate) : new Date();
  const pinnedDay = weekdayNameToIndex(interval.day);
  const results: { date: string; label: string }[] = [];

  const pushDate = (d: Date) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const nth = getNthWeekdayOfMonth(d);
    const dayName = d.toLocaleDateString('en-AU', { weekday: 'short', month: 'short', day: 'numeric' });
    results.push({
      date: dateStr,
      label: `${dayName} (Wk ${nth})`,
    });
  };

  if (interval.unit === 'months' && interval.week) {
    const targetDay = pinnedDay ?? rawAnchor.getDay();
    for (let i = 0; i < count; i++) {
      const next = getNthWeekdayDate(
        rawAnchor.getFullYear(),
        rawAnchor.getMonth() + (i + 1) * interval.value,
        targetDay,
        interval.week
      );
      pushDate(next);
    }
    return results;
  }

  if (interval.unit === 'months') {
    for (let i = 0; i < count; i++) {
      const monthStart = new Date(
        rawAnchor.getFullYear(),
        rawAnchor.getMonth() + (i + 1) * interval.value,
        1
      );
      const maxDay = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
      let next = new Date(
        monthStart.getFullYear(),
        monthStart.getMonth(),
        Math.min(rawAnchor.getDate(), maxDay)
      );
      if (pinnedDay !== undefined) {
        next = snapToNearestWeekday(next, pinnedDay);
      }
      pushDate(next);
    }
    return results;
  }

  if (interval.unit === 'weeks') {
    let curr =
      pinnedDay !== undefined
        ? snapToNearestWeekday(rawAnchor, pinnedDay)
        : new Date(rawAnchor.getFullYear(), rawAnchor.getMonth(), rawAnchor.getDate());
    for (let i = 0; i < count; i++) {
      curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + interval.value * 7);
      pushDate(curr);
    }
    return results;
  }

  // days
  let curr = new Date(rawAnchor.getFullYear(), rawAnchor.getMonth(), rawAnchor.getDate());
  if (pinnedDay !== undefined) {
    while (curr.getDay() !== pinnedDay) {
      curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + 1);
    }
  }
  for (let i = 0; i < count; i++) {
    curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + interval.value);
    if (pinnedDay !== undefined) {
      while (curr.getDay() !== pinnedDay) {
        curr = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + 1);
      }
    }
    pushDate(curr);
  }
  return results;
}

export interface ReboundingJobMatch {
  job: BusinessJobGroup;
  business: Business;
  representativeEntryId: string;
  frequency: string;
  extraInfo?: string;
  currentLastDoneDate: string;
  currentNextDue: { date: string; label: string } | null;
  updatedNextDue: { date: string; label: string } | null;
  pinnedScheduleLabel?: string;
  matchReason: 'linked' | 'business' | 'fuzzy';
}

const REBOUND_MATCH_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'out',
  'job',
  'extra',
  'clean',
  'cleaning',
  'window',
  'windows',
  'shop',
  'unit',
  'suite',
  'pty',
  'ltd',
  'nsw',
  'street',
  'road',
  'ave',
  'avenue',
  'place',
  'drive',
  'request',
  'inside',
  'outside',
  'door',
  'doors',
]);

function tokenizeReboundMatchText(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    const tok = raw.length > 3 && raw.endsWith('s') ? raw.slice(0, -1) : raw;
    if (tok.length < 3 || REBOUND_MATCH_STOPWORDS.has(tok)) continue;
    out.add(tok);
  }
  return out;
}

export function findMatchingReboundingJobs(params: {
  visit: Pick<Visit, 'businessId' | 'roundEntryId' | 'jobId' | 'name' | 'jobDescription' | 'note'>;
  visitDate: string;
  businesses: Business[];
  allEntries: RoundEntry[];
}): ReboundingJobMatch[] {
  const { visit, visitDate, businesses, allEntries } = params;

  const activeBusinesses = new Map<string, Business>();
  for (const b of businesses) {
    if (b.status !== 'removed') {
      activeBusinesses.set(b.id, b);
    }
  }

  const entriesByBiz = new Map<string, RoundEntry[]>();
  for (const e of allEntries) {
    if (!e.businessId || !activeBusinesses.has(e.businessId)) continue;
    const list = entriesByBiz.get(e.businessId) || [];
    list.push(e);
    entriesByBiz.set(e.businessId, list);
  }

  const jobGroups: { business: Business; job: BusinessJobGroup; interval: IntervalFrequency }[] = [];
  for (const [bizId, entries] of entriesByBiz.entries()) {
    const business = activeBusinesses.get(bizId)!;
    for (const job of groupEntriesByJob(entries)) {
      if (job.active === false) continue;
      const interval =
        parseIntervalFrequency(job.customInterval) ??
        parseIntervalFrequency(job.frequency) ??
        parseIntervalFrequency(job.extraInfo);
      if (!interval) continue;
      if (job.lastDoneDate && job.lastDoneDate >= visitDate) continue;
      jobGroups.push({ business, job, interval });
    }
  }

  if (jobGroups.length === 0) return [];

  const toMatch = (
    item: { business: Business; job: BusinessJobGroup; interval: IntervalFrequency },
    matchReason: ReboundingJobMatch['matchReason']
  ): ReboundingJobMatch => {
    const activeEntries = item.job.entries.filter((e) => e.active !== false);
    const exactEntry = visit.roundEntryId
      ? activeEntries.find((e) => e.id === visit.roundEntryId) ||
        item.job.entries.find((e) => e.id === visit.roundEntryId)
      : undefined;
    const rep = exactEntry ?? activeEntries[0] ?? item.job.entries[0];
    const freq = item.job.customInterval || item.job.frequency;
    const currentNextDue =
      getUpcomingDueDates({
        frequency: freq,
        extraInfo: item.job.extraInfo,
        lastDoneDate: item.job.lastDoneDate || undefined,
        count: 1,
      })[0] ?? null;
    const updatedNextDue =
      getUpcomingDueDates({
        frequency: freq,
        extraInfo: item.job.extraInfo,
        lastDoneDate: visitDate,
        count: 1,
      })[0] ?? null;
    const pinnedScheduleLabel =
      item.interval.day && item.interval.week
        ? `${item.interval.day} Wk ${item.interval.week}`
        : item.interval.day
          ? `${item.interval.day}s`
          : undefined;

    return {
      job: item.job,
      business: item.business,
      representativeEntryId: rep.id,
      frequency: freq,
      ...(item.job.extraInfo ? { extraInfo: item.job.extraInfo } : {}),
      currentLastDoneDate: item.job.lastDoneDate || '',
      currentNextDue,
      updatedNextDue,
      ...(pinnedScheduleLabel ? { pinnedScheduleLabel } : {}),
      matchReason,
    };
  };

  if (visit.roundEntryId) {
    const linked = jobGroups.find((g) => g.job.entries.some((e) => e.id === visit.roundEntryId));
    if (linked) return [toMatch(linked, 'linked')];
    const explicitlyNonRebounding = allEntries.some((e) => e.id === visit.roundEntryId);
    if (explicitlyNonRebounding) return [];
  }

  if (visit.businessId && visit.jobId) {
    const linked = jobGroups.find(
      (g) => g.business.id === visit.businessId && g.job.jobId === visit.jobId
    );
    if (linked) return [toMatch(linked, 'linked')];
  }

  if (visit.businessId) {
    return jobGroups
      .filter((g) => g.business.id === visit.businessId)
      .map((g) => toMatch(g, 'business'));
  }

  const visitTokens = tokenizeReboundMatchText(
    `${visit.name || ''} ${visit.jobDescription || ''} ${visit.note || ''}`
  );
  if (visitTokens.size < 2) return [];

  const scored: {
    item: { business: Business; job: BusinessJobGroup; interval: IntervalFrequency };
    score: number;
  }[] = [];

  for (const item of jobGroups) {
    const jobTokens = tokenizeReboundMatchText(
      `${item.business.name || ''} ${item.business.suburb || ''} ${item.job.jobDescription || ''}`
    );
    let score = 0;
    for (const tok of visitTokens) {
      if (jobTokens.has(tok)) score++;
    }
    if (score >= 2) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5).map((s) => toMatch(s.item, 'fuzzy'));
}
