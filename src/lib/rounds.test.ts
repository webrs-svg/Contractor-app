import { describe, it, expect } from 'vitest';
import {
  suggestRounds,
  getNthWeekdayOfMonth,
  describeFrequency,
  formatFrequencyFromRounds,
  parseIntervalFrequency,
  formatIntervalFrequency,
  stripIntervalFromExtraInfo,
  assignJobKeys,
  groupEntriesByJob,
  ROUND_NAMES,
  ROUND_SHORT_LABELS,
  ROUND_OPTIONS,
  ALL_ROUND_IDS,
  isJobDueOnDate,
  selectDueEntries,
  sortVisitsByRoundOrder,
  getUpcomingDueDates,
  findMatchingReboundingJobs,
} from './rounds';
import { createMonthlyWorkbook, createBusinessesWorkbook } from './export';
import { Business, Day, RoundEntry, Visit } from '../types';

describe('suggestRounds', () => {
  it('suggests FRI1 for 3 Jul 2026', () => {
    // 3 Jul 2026 is 1st Friday of July
    const date = new Date(2026, 6, 3); // month is 0-indexed: 6 = July
    expect(suggestRounds(date)).toEqual(['FRI1']);
    expect(suggestRounds('2026-07-03')).toEqual(['FRI1']);
  });

  it('suggests FRI5 for 31 Jul 2026', () => {
    // 31 Jul 2026 is 5th Friday of July
    const date = new Date(2026, 6, 31);
    expect(suggestRounds(date)).toEqual(['FRI5']);
    expect(suggestRounds('2026-07-31')).toEqual(['FRI5']);
  });

  it('suggests MON4 for 27 Jul 2026', () => {
    // 27 Jul 2026 is 4th Monday of July
    const date = new Date(2026, 6, 27);
    expect(suggestRounds(date)).toEqual(['MON4']);
    expect(suggestRounds('2026-07-27')).toEqual(['MON4']);
  });

  it('suggests MONTHLY1 for 7 Jul 2026 (1st Tuesday)', () => {
    // 7 Jul 2026 is Tuesday in week 1
    const date = new Date(2026, 6, 7);
    expect(suggestRounds(date)).toEqual(['MONTHLY1']);
    expect(suggestRounds('2026-07-07')).toEqual(['MONTHLY1']);
  });

  it('suggests MON1 and MONTHLY1 for 6 Jul 2026 (1st Monday)', () => {
    // 6 Jul 2026 is Monday in week 1
    const date = new Date(2026, 6, 6);
    expect(suggestRounds(date)).toEqual(['MON1', 'MONTHLY1']);
    expect(suggestRounds('2026-07-06')).toEqual(['MON1', 'MONTHLY1']);
  });

  it('suggests MONTHLY1 for 1 Jul 2026 (1st Wednesday)', () => {
    // 1 Jul 2026 is Wednesday in week 1
    const date = new Date(2026, 6, 1);
    expect(suggestRounds(date)).toEqual(['MONTHLY1']);
    expect(suggestRounds('2026-07-01')).toEqual(['MONTHLY1']);
  });

  it('suggests FRI2 for 10 Jul 2026', () => {
    const date = new Date(2026, 6, 10);
    expect(suggestRounds(date)).toEqual(['FRI2']);
  });

  it('suggests MON2 for 13 Jul 2026', () => {
    const date = new Date(2026, 6, 13);
    expect(suggestRounds(date)).toEqual(['MON2']);
  });

  it('suggests FRI3 for 17 Jul 2026', () => {
    const date = new Date(2026, 6, 17);
    expect(suggestRounds(date)).toEqual(['FRI3']);
  });

  it('suggests MON3 for 20 Jul 2026', () => {
    const date = new Date(2026, 6, 20);
    expect(suggestRounds(date)).toEqual(['MON3']);
  });

  it('suggests FRI4 for 24 Jul 2026', () => {
    const date = new Date(2026, 6, 24);
    expect(suggestRounds(date)).toEqual(['FRI4']);
  });

  it('returns empty array for days without matching rounds', () => {
    // Thursday 2 Jul 2026 (week 1 Thursday - not mon/tue/wed)
    expect(suggestRounds(new Date(2026, 6, 2))).toEqual([]);
    // Saturday 4 Jul 2026
    expect(suggestRounds(new Date(2026, 6, 4))).toEqual([]);
    // Sunday 5 Jul 2026
    expect(suggestRounds(new Date(2026, 6, 5))).toEqual([]);
    // Tuesday 14 Jul 2026 (week 2 Tuesday - not week 1)
    expect(suggestRounds(new Date(2026, 6, 14))).toEqual([]);
  });
});

describe('getNthWeekdayOfMonth', () => {
  it('correctly calculates the week occurrence', () => {
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 1))).toBe(1);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 7))).toBe(1);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 8))).toBe(2);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 14))).toBe(2);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 15))).toBe(3);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 21))).toBe(3);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 22))).toBe(4);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 28))).toBe(4);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 29))).toBe(5);
    expect(getNthWeekdayOfMonth(new Date(2026, 6, 31))).toBe(5);
  });
});

describe('ROUND_NAMES and ALL_ROUND_IDS', () => {
  it('has mappings for all round IDs', () => {
    expect(ALL_ROUND_IDS).toHaveLength(11);
    for (const rid of ALL_ROUND_IDS) {
      expect(ROUND_NAMES[rid]).toBeDefined();
    }
  });
});

describe('export helpers', () => {
  it('creates monthly workbook with all expected sheets and data', () => {
    const day: Day = {
      id: 'd1',
      date: '2026-07-06',
      roundId: 'MON1',
      closed: true,
      bankedAmount: 540,
      bankedNote: 'All cash banked',
    };

    const visits: Visit[] = [
      {
        id: 'v1',
        name: 'Account Client',
        order: 1,
        group: 'Main',
        price: 215,
        amount: 215,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v2',
        name: 'Cash Client',
        order: 2,
        group: 'Main',
        price: 540,
        amount: 540,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
    ];

    const wb = createMonthlyWorkbook([{ day, visits }], 0.4);
    expect(wb.SheetNames).toEqual(['Daily Totals', 'All Visits', 'Account Invoices']);
    expect(wb.Sheets['Daily Totals']).toBeDefined();
    expect(wb.Sheets['All Visits']).toBeDefined();
    expect(wb.Sheets['Account Invoices']).toBeDefined();
  });

  it('creates businesses workbook with expected structure', () => {
    const businesses: Business[] = [
      {
        id: 'b1',
        name: 'Acme Corp',
        suburb: 'Castle Hill',
        street: 'Main St',
        defaultPayment: 'account',
        status: 'active',
        updatedAt: Date.now(),
        updatedBy: 'tester',
      },
    ];

    const wb = createBusinessesWorkbook(businesses);
    expect(wb.SheetNames).toEqual(['Businesses']);
    expect(wb.Sheets['Businesses']).toBeDefined();
  });
});

describe('describeFrequency', () => {
  it('formats weekly frequency', () => {
    expect(describeFrequency('W')).toBe('Weekly');
    expect(describeFrequency('Weekly')).toBe('Weekly');
    expect(describeFrequency('weekly')).toBe('Weekly');
  });

  it('formats fortnightly frequency variations', () => {
    expect(describeFrequency('F/N')).toBe('Fortnightly');
    expect(describeFrequency('F/N WK2&4')).toBe('Fortnightly (Wk 2 & 4)');
    expect(describeFrequency('F/N WK 2|WK4')).toBe('Fortnightly (Wk 2 & 4)');
    expect(describeFrequency('FN WK 1 &3')).toBe('Fortnightly (Wk 1 & 3)');
    expect(describeFrequency('F/N WK 1| WK 3')).toBe('Fortnightly (Wk 1 & 3)');
  });

  it('formats monthly week frequency variations', () => {
    expect(describeFrequency('M - W1')).toBe('Monthly (Wk 1)');
    expect(describeFrequency('M - W2')).toBe('Monthly (Wk 2)');
    expect(describeFrequency('M - W3')).toBe('Monthly (Wk 3)');
    expect(describeFrequency('M - W4')).toBe('Monthly (Wk 4)');
    expect(describeFrequency('M-WK 1')).toBe('Monthly (Wk 1)');
    expect(describeFrequency('M-WK4')).toBe('Monthly (Wk 4)');
    expect(describeFrequency('M - W4- ask first')).toBe('Monthly (Wk 4 - ask first)');
  });

  it('formats multi-month and interval frequency variations', () => {
    expect(describeFrequency('M2 - W3')).toBe('Every 2 Months (Wk 3)');
    expect(describeFrequency('M2-WK 1')).toBe('Every 2 Months (Wk 1)');
    expect(describeFrequency('M3 - W1')).toBe('Every 3 Months (Wk 1)');
    expect(describeFrequency('EVERY 3 WKS')).toBe('Every 3 Weeks');
    expect(describeFrequency('EVERY 3 WKS ON MON')).toBe('Every 3 Weeks on Monday');
    expect(describeFrequency('Every 3 Weeks on Friday')).toBe('Every 3 Weeks on Friday');
    expect(describeFrequency('EVERY 3 MONTHS')).toBe('Every 3 Months');
    expect(describeFrequency('Every 10 Days')).toBe('Every 10 Days');
  });

  it('handles empty or missing frequency values', () => {
    expect(describeFrequency('')).toBe('');
    expect(describeFrequency(null)).toBe('');
    expect(describeFrequency(undefined)).toBe('');
  });
});

describe('formatFrequencyFromRounds', () => {
  it('returns empty string for empty rounds array', () => {
    expect(formatFrequencyFromRounds([])).toBe('');
  });

  it('formats single round correctly', () => {
    expect(formatFrequencyFromRounds(['FRI1'])).toBe('Friday WK 1');
    expect(formatFrequencyFromRounds(['FRI2'])).toBe('Friday WK 2');
    expect(formatFrequencyFromRounds(['MON1'])).toBe('Monday WK 1');
    expect(formatFrequencyFromRounds(['MONTHLY1'])).toBe('Week 1 Monthly');
  });

  it('formats Friday WK 2 and Friday WK 4 cleanly', () => {
    expect(formatFrequencyFromRounds(['FRI2', 'FRI4'])).toBe('Friday WK 2, Friday WK 4');
    // Sorts regardless of input order
    expect(formatFrequencyFromRounds(['FRI4', 'FRI2'])).toBe('Friday WK 2, Friday WK 4');
  });

  it('formats weekly rounds correctly', () => {
    expect(formatFrequencyFromRounds(['FRI1', 'FRI2', 'FRI3', 'FRI4', 'FRI5'])).toBe('Weekly (Friday)');
    expect(formatFrequencyFromRounds(['MON1', 'MON2', 'MON3', 'MON4'])).toBe('Weekly (Monday)');
  });

  it('formats mixed multiple rounds in round sequence', () => {
    expect(formatFrequencyFromRounds(['FRI2', 'MON1', 'FRI4'])).toBe('Monday WK 1, Friday WK 2, Friday WK 4');
  });
});

describe('ROUND_OPTIONS and ROUND_SHORT_LABELS', () => {
  it('contains labels for every RoundId', () => {
    for (const rid of ALL_ROUND_IDS) {
      expect(ROUND_SHORT_LABELS[rid]).toBeDefined();
    }
  });

  it('ROUND_OPTIONS contains all 11 round entries with valid category', () => {
    expect(ROUND_OPTIONS).toHaveLength(11);
    for (const opt of ROUND_OPTIONS) {
      expect(ALL_ROUND_IDS).toContain(opt.id);
      expect(['friday', 'monday', 'monthly']).toContain(opt.category);
    }
  });
});

describe('parseIntervalFrequency and formatIntervalFrequency', () => {
  it('parses every 3 weeks variations', () => {
    expect(parseIntervalFrequency('Every 3 Weeks')).toEqual({ value: 3, unit: 'weeks', day: undefined });
    expect(parseIntervalFrequency('EVERY 3 WKS')).toEqual({ value: 3, unit: 'weeks', day: undefined });
    expect(parseIntervalFrequency('every 3 week')).toEqual({ value: 3, unit: 'weeks', day: undefined });
    expect(parseIntervalFrequency('Every 3 Weeks on Monday')).toEqual({ value: 3, unit: 'weeks', day: 'Monday' });
    expect(parseIntervalFrequency('EVERY 3 WKS ON MON')).toEqual({ value: 3, unit: 'weeks', day: 'Monday' });
    expect(parseIntervalFrequency('Every 3 Weeks on Friday')).toEqual({ value: 3, unit: 'weeks', day: 'Friday' });
  });

  it('parses days and months intervals', () => {
    expect(parseIntervalFrequency('Every 10 Days')).toEqual({ value: 10, unit: 'days', day: undefined });
    expect(parseIntervalFrequency('EVERY 2 MONTHS')).toEqual({ value: 2, unit: 'months', day: undefined });
    expect(parseIntervalFrequency('Every 2 Months on Friday')).toEqual({ value: 2, unit: 'months', day: 'Friday' });
  });

  it('returns null for non-interval frequencies', () => {
    expect(parseIntervalFrequency('Friday WK 2, Friday WK 4')).toBeNull();
    expect(parseIntervalFrequency('Weekly')).toBeNull();
    expect(parseIntervalFrequency('')).toBeNull();
    expect(parseIntervalFrequency(null)).toBeNull();
  });

  it('formats interval frequencies correctly with singular and plural', () => {
    expect(formatIntervalFrequency(3, 'weeks')).toBe('Every 3 Weeks');
    expect(formatIntervalFrequency(3, 'weeks', 'Monday')).toBe('Every 3 Weeks on Monday');
    expect(formatIntervalFrequency(3, 'weeks', 'Friday')).toBe('Every 3 Weeks on Friday');
    expect(formatIntervalFrequency(1, 'weeks')).toBe('Every 1 Week');
    expect(formatIntervalFrequency(10, 'days')).toBe('Every 10 Days');
    expect(formatIntervalFrequency(1, 'days')).toBe('Every 1 Day');
    expect(formatIntervalFrequency(2, 'months')).toBe('Every 2 Months');
    expect(formatIntervalFrequency(2, 'months', 'Monday')).toBe('Every 2 Months on Monday');
    expect(formatIntervalFrequency(1, 'months')).toBe('Every 1 Month');
    expect(formatIntervalFrequency(0, 'weeks')).toBe('');
  });
});

describe('isJobDueOnDate and getUpcomingDueDates (Continuous Rebound Logic)', () => {
  it('fixed week-of-month jobs always return true (calendar-pinned)', () => {
    // Businesses relying on a specific week of the month (e.g. MON2, FRI2 & 4)
    // always return true when checked on their assigned round date
    expect(isJobDueOnDate({ frequency: 'Monday WK 2', targetDate: '2026-10-12' })).toBe(true);
    expect(isJobDueOnDate({ frequency: 'Friday WK 2, Friday WK 4', targetDate: '2026-10-23' })).toBe(true);
    expect(isJobDueOnDate({ frequency: 'Weekly', targetDate: '2026-10-12' })).toBe(true);
    expect(isJobDueOnDate({ frequency: 'Monthly (Wk 1)', targetDate: '2026-10-05' })).toBe(true);
  });

  it('rebounding 3-week job rebounds continuously regardless of week of month', () => {
    // Product of Italy Minchinbury: Every 3 Weeks on Monday
    const freq = 'Every 3 Weeks on Monday';

    // 1. Initial clean on Mon 5 Oct 2026 (Monday Week 1)
    const lastDone1 = '2026-10-05';

    // 1 week later (Mon 12 Oct) -> NOT DUE (7 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone1, targetDate: '2026-10-12' })).toBe(false);

    // 2 weeks later (Mon 19 Oct) -> NOT DUE (14 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone1, targetDate: '2026-10-19' })).toBe(false);

    // 3 weeks later (Mon 26 Oct, which is Week 4) -> DUE! (21 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone1, targetDate: '2026-10-26' })).toBe(true);

    // Wrong day of week (Friday 23 Oct) -> NOT DUE
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone1, targetDate: '2026-10-23' })).toBe(false);

    // 2. Cleaned on Mon 26 Oct 2026 (Monday Week 4)
    const lastDone2 = '2026-10-26';

    // Next Monday (Mon 2 Nov, Week 1 of Nov) -> NOT DUE (7 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone2, targetDate: '2026-11-02' })).toBe(false);

    // Mon 9 Nov (Week 2 of Nov) -> NOT DUE (14 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone2, targetDate: '2026-11-09' })).toBe(false);

    // Mon 16 Nov (Week 3 of Nov) -> DUE! (21 days)
    // Notice it lands on WEEK 3 this month! (Not Week 2 or Week 5)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone2, targetDate: '2026-11-16' })).toBe(true);

    // 3. Cleaned on Mon 16 Nov 2026 (Monday Week 3)
    const lastDone3 = '2026-11-16';

    // Mon 23 Nov -> NOT DUE (7 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone3, targetDate: '2026-11-23' })).toBe(false);

    // Mon 30 Nov -> NOT DUE (14 days)
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone3, targetDate: '2026-11-30' })).toBe(false);

    // Mon 7 Dec (Week 1 of Dec) -> DUE! (21 days)
    // Notice it lands on WEEK 1 in December!
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone3, targetDate: '2026-12-07' })).toBe(true);

    // 4. Cleaned on Mon 7 Dec 2026 (Monday Week 1)
    const lastDone4 = '2026-12-07';

    // Mon 28 Dec (Week 4 of Dec) -> DUE! (21 days)
    // Notice it lands on WEEK 4 in late December!
    expect(isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone4, targetDate: '2026-12-28' })).toBe(true);
  });

  it('getUpcomingDueDates calculates future dates and their week occurrences accurately', () => {
    const dates = getUpcomingDueDates({
      frequency: 'Every 3 Weeks on Monday',
      lastDoneDate: '2026-10-05',
      count: 4,
    });

    expect(dates).toHaveLength(4);
    expect(dates[0].date).toBe('2026-10-26');
    expect(dates[0].label).toContain('(Wk 4)');
    expect(dates[1].date).toBe('2026-11-16');
    expect(dates[1].label).toContain('(Wk 3)');
    expect(dates[2].date).toBe('2026-12-07');
    expect(dates[2].label).toContain('(Wk 1)');
    expect(dates[3].date).toBe('2026-12-28');
    expect(dates[3].label).toContain('(Wk 4)');
  });
});


describe('selectDueEntries', () => {
  const mk = (roundId: any) => ({ id: 'e_' + roundId, businessId: 'b1', roundId, frequency: 'EVERY 3 WKS', lastDoneDate: '2026-10-26', active: true } as any);
  const entries = [mk('MON1'), mk('MON2'), mk('MON4')];
  it('shows the rebounding shop on MON3 (16 Nov) even with no MON3 entry', () => {
    expect(selectDueEntries(entries, 'MON3', '2026-11-16')).toHaveLength(1);
  });
  it('excludes future MON4 preview before due date and rebounds onto MON4 once overdue without duplicating MON5', () => {
    expect(selectDueEntries(entries, 'MON2', '2026-11-09', false, '2026-11-01')).toHaveLength(0);
    expect(selectDueEntries(entries, 'MON4', '2026-11-23', false, '2026-11-01')).toHaveLength(0);
    expect(selectDueEntries(entries, 'MON4', '2026-11-23', false, '2026-11-17')).toHaveLength(1);
    expect(selectDueEntries(entries, 'MON4', '2026-11-23')).toHaveLength(1);
    expect(selectDueEntries(entries, 'MON5', '2026-11-30', false, '2026-11-17')).toHaveLength(0);
  });
});

describe('sortVisitsByRoundOrder', () => {
  const mkVisit = (overrides: Partial<Visit> & { id: string; name: string; order: number }): Visit => ({
    group: 'Old Group',
    price: 50,
    status: 'pending',
    amount: 50,
    payment: 'cash',
    isExtra: false,
    updatedBy: 'tester',
    updatedAt: 1,
    ...overrides,
  });

  const mkEntry = (
    overrides: Partial<RoundEntry> & { id: string; businessId: string; order: number }
  ): RoundEntry => ({
    roundId: 'MON1',
    group: 'Main St',
    jobDescription: 'Outside',
    frequency: 'Monthly',
    irregular: false,
    price: 50,
    priceHistory: [],
    active: true,
    ...overrides,
  });

  it('reorders visits with stale visit.order to match RoundEntry.order from Rounds tab', () => {
    const visits: Visit[] = [
      mkVisit({ id: 'v1', roundEntryId: 'e1', businessId: 'b1', name: 'Shop A', order: 0 }),
      mkVisit({ id: 'v2', roundEntryId: 'e2', businessId: 'b2', name: 'Shop B', order: 1 }),
      mkVisit({ id: 'v3', roundEntryId: 'e3', businessId: 'b3', name: 'Shop C', order: 2 }),
    ];

    const roundEntries: RoundEntry[] = [
      mkEntry({ id: 'e3', businessId: 'b3', order: 0 }),
      mkEntry({ id: 'e1', businessId: 'b1', order: 1 }),
      mkEntry({ id: 'e2', businessId: 'b2', order: 2 }),
    ];

    const result = sortVisitsByRoundOrder(visits, roundEntries);
    expect(result.map((v) => v.name)).toEqual(['Shop C', 'Shop A', 'Shop B']);
  });

  it('keeps extra and on-request visits at the end in their own order', () => {
    const visits: Visit[] = [
      mkVisit({ id: 'vx1', name: 'Extra 2', order: 10, isExtra: true, group: 'Extra Jobs' }),
      mkVisit({ id: 'v1', roundEntryId: 'e1', businessId: 'b1', name: 'Shop A', order: 12 }),
      mkVisit({ id: 'vx0', name: 'Extra 1', order: 3, isExtra: true, group: 'Extra Jobs' }),
      mkVisit({ id: 'v2', roundEntryId: 'e2', businessId: 'b2', name: 'Shop B', order: 0 }),
    ];

    const roundEntries: RoundEntry[] = [
      mkEntry({ id: 'e1', businessId: 'b1', order: 0 }),
      mkEntry({ id: 'e2', businessId: 'b2', order: 1 }),
    ];

    const result = sortVisitsByRoundOrder(visits, roundEntries);
    expect(result.map((v) => v.name)).toEqual(['Shop A', 'Shop B', 'Extra 1', 'Extra 2']);
  });

  it('preserves distinct entries for the same businessId via roundEntryId', () => {
    const visits: Visit[] = [
      mkVisit({ id: 'v_first', roundEntryId: 'e_first', businessId: 'laing', name: 'Laing 1', order: 0 }),
      mkVisit({ id: 'v_mid', roundEntryId: 'e_mid', businessId: 'other', name: 'Other Shop', order: 1 }),
      mkVisit({ id: 'v_second', roundEntryId: 'e_second', businessId: 'laing', name: 'Laing 2', order: 2 }),
    ];

    const roundEntries: RoundEntry[] = [
      mkEntry({ id: 'e_second', businessId: 'laing', order: 0 }),
      mkEntry({ id: 'e_mid', businessId: 'other', order: 1 }),
      mkEntry({ id: 'e_first', businessId: 'laing', order: 2 }),
    ];

    const result = sortVisitsByRoundOrder(visits, roundEntries);
    expect(result.map((v) => v.id)).toEqual(['v_second', 'v_mid', 'v_first']);
  });

  it('syncs updated group names from RoundEntry onto sorted visits', () => {
    const visits: Visit[] = [
      mkVisit({ id: 'v1', roundEntryId: 'e1', businessId: 'b1', name: 'Shop A', order: 0, group: 'Old North' }),
      mkVisit({ id: 'v2', businessId: 'b2', name: 'Shop B', order: 1, group: 'Old South' }),
      mkVisit({ id: 'vx', name: 'Extra', order: 2, isExtra: true, group: 'Extra Jobs' }),
    ];

    const roundEntries: RoundEntry[] = [
      mkEntry({ id: 'e2', businessId: 'b2', order: 0, group: '  New West  ' }),
      mkEntry({ id: 'e1', businessId: 'b1', order: 1, group: 'New East' }),
    ];

    const result = sortVisitsByRoundOrder(visits, roundEntries);
    expect(result.map((v) => ({ name: v.name, group: v.group }))).toEqual([
      { name: 'Shop B', group: 'New West' },
      { name: 'Shop A', group: 'New East' },
      { name: 'Extra', group: 'Extra Jobs' },
    ]);
  });

  it('sorts and syncs groups accurately for multiple jobs on the same business using jobId and roundEntryId', () => {
    const visits: Visit[] = [
      mkVisit({ id: 'v_part', businessId: 'laing', jobId: 'job_part', roundEntryId: 'stale_id', name: 'Laing & Simmons', order: 0, group: 'Old' }),
      mkVisit({ id: 'v_out', businessId: 'laing', jobId: 'job_out', roundEntryId: 'e_out', name: 'Laing & Simmons', order: 5, group: 'Old' }),
      mkVisit({ id: 'v_mid', businessId: 'other', roundEntryId: 'e_mid', name: 'Other Shop', order: 1, group: 'Mid' }),
    ];

    const roundEntries: RoundEntry[] = [
      mkEntry({ id: 'e_out', businessId: 'laing', jobId: 'job_out', order: 0, group: 'Ropes Crossing Doors', jobDescription: 'Outside/door' }),
      mkEntry({ id: 'e_mid', businessId: 'other', order: 1, group: 'Ropes Crossing Center' }),
      mkEntry({ id: 'e_part', businessId: 'laing', jobId: 'job_part', order: 2, group: 'Ropes Crossing Offices', jobDescription: 'Office partitions in/out' }),
    ];

    const result = sortVisitsByRoundOrder(visits, roundEntries);
    expect(result.map((v) => ({ id: v.id, group: v.group }))).toEqual([
      { id: 'v_out', group: 'Ropes Crossing Doors' },
      { id: 'v_mid', group: 'Ropes Crossing Center' },
      { id: 'v_part', group: 'Ropes Crossing Offices' },
    ]);
  });
});

describe('stripIntervalFromExtraInfo and week-pinned monthly parsing', () => {
  it('strips leading interval phrases from extraInfo while preserving notes', () => {
    expect(stripIntervalFromExtraInfo('EVERY 3 WKS')).toBe('');
    expect(stripIntervalFromExtraInfo('EVERY 3 WKS - ask manager')).toBe('ask manager');
    expect(stripIntervalFromExtraInfo('Every 3 Months on Monday (Wk 4) | call ahead')).toBe('call ahead');
    expect(stripIntervalFromExtraInfo('Ladder needed')).toBe('Ladder needed');
    expect(stripIntervalFromExtraInfo('')).toBe('');
    expect(stripIntervalFromExtraInfo(null)).toBe('');
  });

  it('parses week-pinned monthly interval with or without parentheses', () => {
    expect(parseIntervalFrequency('Every 3 Months on Monday Wk 4')).toEqual({
      value: 3,
      unit: 'months',
      day: 'Monday',
      week: 4,
    });
    expect(parseIntervalFrequency('Every 3 Months on Monday (Wk 4)')).toEqual({
      value: 3,
      unit: 'months',
      day: 'Monday',
      week: 4,
    });
  });
});

describe('assignJobKeys and groupEntriesByJob (Multi-job per business)', () => {
  const mkEntry = (overrides: Partial<RoundEntry> & { id: string; roundId: RoundEntry['roundId'] }): RoundEntry => ({
    businessId: 'laing_ropes',
    order: 0,
    group: 'Ropes Crossing',
    jobDescription: '',
    frequency: 'Monthly',
    irregular: false,
    price: 50,
    priceHistory: [],
    active: true,
    ...overrides,
  });

  it('groups legacy multi-round entries with matching description into one job', () => {
    const entries = [
      mkEntry({ id: 'e1', roundId: 'MON2', jobDescription: 'Outside/door', frequency: 'Monday WK 2, Monday WK 4' }),
      mkEntry({ id: 'e2', roundId: 'MON4', jobDescription: 'Outside/door', frequency: 'Monday WK 2, Monday WK 4' }),
    ];
    const groups = groupEntriesByJob(entries);
    expect(groups).toHaveLength(1);
    expect(groups[0].roundIds).toEqual(['MON2', 'MON4']);
    expect(groups[0].jobDescription).toBe('Outside/door');
  });

  it('separates legacy entries with different descriptions into distinct jobs', () => {
    const entries = [
      mkEntry({ id: 'e1', roundId: 'MON2', jobDescription: 'Outside/door', price: 40, frequency: 'Monday WK 2, Monday WK 4' }),
      mkEntry({ id: 'e2', roundId: 'MON4', jobDescription: 'Outside/door', price: 40, frequency: 'Monday WK 2, Monday WK 4' }),
      mkEntry({ id: 'e3', roundId: 'MON4', jobDescription: 'Office partitions in/out', price: 80, frequency: 'Every 3 Months on Monday Wk 4' }),
    ];
    const groups = groupEntriesByJob(entries);
    expect(groups).toHaveLength(2);
    const doorJob = groups.find((g) => g.jobDescription === 'Outside/door')!;
    const partJob = groups.find((g) => g.jobDescription === 'Office partitions in/out')!;
    expect(doorJob.roundIds).toEqual(['MON2', 'MON4']);
    expect(doorJob.price).toBe(40);
    expect(partJob.roundIds).toEqual(['MON4']);
    expect(partJob.price).toBe(80);
    expect(partJob.customInterval).toBe('Every 3 Months on Monday Wk 4');
  });

  it('separates two legacy entries on the same roundId even when sharing the same description', () => {
    const entries = [
      mkEntry({ id: 'e1', roundId: 'MON4', jobDescription: 'Outside', order: 1, price: 30 }),
      mkEntry({ id: 'e2', roundId: 'MON4', jobDescription: 'Outside', order: 2, price: 60 }),
    ];
    const keys = assignJobKeys(entries);
    expect(keys.get('e1')).not.toBe(keys.get('e2'));
    expect(groupEntriesByJob(entries)).toHaveLength(2);
  });

  it('groups by explicit jobId even if descriptions differ and separates distinct jobIds with same description', () => {
    const entries = [
      mkEntry({ id: 'e1', jobId: 'j_a', roundId: 'MON2', jobDescription: 'Doors v1' }),
      mkEntry({ id: 'e2', jobId: 'j_a', roundId: 'MON4', jobDescription: 'Doors v2' }),
      mkEntry({ id: 'e3', jobId: 'j_b', roundId: 'MON4', jobDescription: 'Doors v1' }),
    ];
    const groups = groupEntriesByJob(entries);
    expect(groups).toHaveLength(2);
    expect(groups.find((g) => g.jobId === 'j_a')?.entries.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(groups.find((g) => g.jobId === 'j_b')?.entries.map((e) => e.id)).toEqual(['e3']);
  });

  it('resolves customInterval and lastDoneDate across any entry in the job', () => {
    const entries = [
      mkEntry({ id: 'e1', roundId: 'MON1', jobDescription: 'Shop', frequency: 'Weekly', extraInfo: 'Ladder needed' }),
      mkEntry({ id: 'e2', roundId: 'MON2', jobDescription: 'Shop', frequency: 'Every 3 Weeks on Monday', lastDoneDate: '2026-10-12' }),
      mkEntry({ id: 'e3', roundId: 'MON3', jobDescription: 'Shop', frequency: 'Weekly', lastDoneDate: '2026-11-02' }),
    ];
    const groups = groupEntriesByJob(entries);
    expect(groups).toHaveLength(1);
    expect(groups[0].customInterval).toBe('Every 3 Weeks on Monday');
    expect(groups[0].lastDoneDate).toBe('2026-11-02');
    expect(groups[0].extraInfo).toBe('Ladder needed');
  });
});

describe('selectDueEntries multi-job isolation (Laing & Simmons Ropes Crossing)', () => {
  const buildEntries = (withJobIds: boolean): RoundEntry[] => [
    {
      id: 'e_door_mon2',
      businessId: 'laing_ropes',
      ...(withJobIds ? { jobId: 'job_door' } : {}),
      roundId: 'MON2',
      order: 1,
      group: 'Ropes Crossing',
      jobDescription: 'Outside/door',
      frequency: 'Monday WK 2, Monday WK 4',
      irregular: false,
      price: 45,
      priceHistory: [],
      active: true,
    },
    {
      id: 'e_door_mon4',
      businessId: 'laing_ropes',
      ...(withJobIds ? { jobId: 'job_door' } : {}),
      roundId: 'MON4',
      order: 1,
      group: 'Ropes Crossing',
      jobDescription: 'Outside/door',
      frequency: 'Monday WK 2, Monday WK 4',
      irregular: false,
      price: 45,
      priceHistory: [],
      active: true,
    },
    {
      id: 'e_part_mon4',
      businessId: 'laing_ropes',
      ...(withJobIds ? { jobId: 'job_partitions' } : {}),
      roundId: 'MON4',
      order: 2,
      group: 'Ropes Crossing',
      jobDescription: 'Office partitions in/out',
      frequency: 'Every 3 Months on Monday Wk 4',
      lastDoneDate: '2026-08-24',
      irregular: false,
      price: 85,
      priceHistory: [],
      active: true,
    },
  ];

  it.each([true, false])(
    'evaluates each job independently (withJobIds=%s)',
    (withJobIds) => {
      const entries = buildEntries(withJobIds);

      // MON2 (9 Nov 2026): ONLY Outside/door
      const mon2 = selectDueEntries(entries, 'MON2', '2026-11-09');
      expect(mon2.map((e) => e.jobDescription)).toEqual(['Outside/door']);

      // MON4 (26 Oct 2026 - 2 months after 2026-08-24): ONLY Outside/door
      const mon4NotDue = selectDueEntries(entries, 'MON4', '2026-10-26');
      expect(mon4NotDue.map((e) => e.jobDescription)).toEqual(['Outside/door']);

      // MON4 (23 Nov 2026 - 3 months after 2026-08-24): BOTH jobs appear
      const mon4BothDue = selectDueEntries(entries, 'MON4', '2026-11-23');
      expect(mon4BothDue.map((e) => e.jobDescription)).toEqual([
        'Outside/door',
        'Office partitions in/out',
      ]);
    }
  );

  it('keeps fixed MON2 job separate from continuous 3-week rebounding job on the same business', () => {
    const entries: RoundEntry[] = [
      {
        id: 'e_fixed',
        businessId: 'biz_1',
        jobId: 'job_fixed',
        roundId: 'MON2',
        order: 1,
        group: 'Main',
        jobDescription: 'Front glass',
        frequency: 'Monday WK 2',
        irregular: false,
        price: 35,
        priceHistory: [],
        active: true,
      },
      {
        id: 'e_rebound_mon1',
        businessId: 'biz_1',
        jobId: 'job_rebound',
        roundId: 'MON1',
        order: 2,
        group: 'Main',
        jobDescription: 'Internal mirrors',
        frequency: 'Every 3 Weeks on Monday',
        lastDoneDate: '2026-10-19',
        irregular: false,
        price: 50,
        priceHistory: [],
        active: true,
      },
    ];

    // 2026-11-09 is MON2 AND 21 days after 2026-10-19 -> both jobs due
    const mon2 = selectDueEntries(entries, 'MON2', '2026-11-09');
    expect(mon2.map((e) => e.jobDescription)).toEqual(['Front glass', 'Internal mirrors']);

    // Previewing MON3 (2026-11-16) before 2026-11-09 has passed -> neither due
    expect(selectDueEntries(entries, 'MON3', '2026-11-16', false, '2026-11-09')).toHaveLength(0);

    // If 2026-11-09 was missed (lastDoneDate still 2026-10-19), ONLY the overdue rebounding job rebounds onto MON3
    expect(
      selectDueEntries(entries, 'MON3', '2026-11-16').map((e) => e.jobDescription)
    ).toEqual(['Internal mirrors']);

    // Once anchored at 2026-11-09 -> MON3 (2026-11-16) has neither due, and MON5 (2026-11-30, 21 days) has only rebounding job
    const afterNov9 = entries.map((e) =>
      e.jobId === 'job_rebound' ? { ...e, lastDoneDate: '2026-11-09' } : e
    );
    expect(selectDueEntries(afterNov9, 'MON3', '2026-11-16')).toHaveLength(0);
    const reboundOnly = selectDueEntries(afterNov9, 'MON5', '2026-11-30');
    expect(reboundOnly.map((e) => e.jobDescription)).toEqual(['Internal mirrors']);
  });
});

describe('Pinned schedule continuity, overdue rebound, and findMatchingReboundingJobs', () => {
  it('keeps Every 3 Months on Monday Wk 4 pinned on MON4 even when done out of schedule', () => {
    const freq = 'Every 3 Months on Monday Wk 4';
    // Completed out of schedule on MON2 (2026-12-14)
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: '2026-12-14', targetDate: '2026-12-28' })
    ).toBe(false);
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: '2026-12-14', targetDate: '2027-03-08' })
    ).toBe(false); // MON2 March 2027
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: '2026-12-14', targetDate: '2027-03-22' })
    ).toBe(true); // MON4 March 2027

    // Even if completed late in December on Wednesday 2026-12-30, 3 months later stays March (not April)
    const upcomingFromWed = getUpcomingDueDates({
      frequency: freq,
      lastDoneDate: '2026-12-30',
      count: 2,
    });
    expect(upcomingFromWed.map((u) => u.date)).toEqual(['2027-03-22', '2027-06-28']);
  });

  it('rebounds missed month-pinned job onto subsequent pinned MON4 rounds without jumping to MON2', () => {
    const freq = 'Every 3 Months on Monday Wk 4';
    const lastDone = '2026-09-28'; // Due 2026-12-28

    // Previewing 2027-01-25 while today is still 2026-12-14 -> not overdue yet
    expect(
      isJobDueOnDate({
        frequency: freq,
        lastDoneDate: lastDone,
        targetDate: '2027-01-25',
        referenceDate: '2026-12-14',
      })
    ).toBe(false);

    // Once 2026-12-28 is missed, rebounds to 2027-01-25 (MON4) and 2027-02-22 (MON4)
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone, targetDate: '2027-01-25' })
    ).toBe(true);
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone, targetDate: '2027-02-22' })
    ).toBe(true);
    // Does not rebound onto non-pinned MON2
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: lastDone, targetDate: '2027-01-11' })
    ).toBe(false);
  });

  it('keeps weekday-pinned weekly rebound on its pinned weekday when cleaned out of schedule', () => {
    const freq = 'Every 3 Weeks on Monday';
    // Done early on Friday 2026-12-11 instead of Monday 2026-12-14
    const upcoming = getUpcomingDueDates({
      frequency: freq,
      lastDoneDate: '2026-12-11',
      count: 2,
    });
    expect(upcoming.map((u) => u.date)).toEqual(['2027-01-04', '2027-01-25']);
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: '2026-12-11', targetDate: '2027-01-04' })
    ).toBe(true);
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: '2026-12-11', targetDate: '2027-01-01' })
    ).toBe(false);

    // Done one day late on Tuesday 2026-12-15
    expect(
      getUpcomingDueDates({ frequency: freq, lastDoneDate: '2026-12-15', count: 1 })[0]?.date
    ).toBe('2027-01-04');
    expect(
      isJobDueOnDate({ frequency: freq, lastDoneDate: '2026-12-15', targetDate: '2027-01-04' })
    ).toBe(true);
  });

  it('matches linked, same-business, and fuzzy unlinked rebounding jobs while filtering unrelated or newer ones', () => {
    const businesses: Business[] = [
      {
        id: 'biz_ls_ropes',
        name: 'Laing & Simmons Ropes Crossing',
        suburb: 'Ropes Crossing',
        defaultPayment: 'account',
        status: 'active',
        updatedAt: 1,
        updatedBy: 'admin',
      },
      {
        id: 'biz_kebab',
        name: 'Ropes Crossing Kebab',
        suburb: 'Ropes Crossing',
        defaultPayment: 'cash',
        status: 'active',
        updatedAt: 1,
        updatedBy: 'admin',
      },
    ];

    const entries: RoundEntry[] = [
      {
        id: 'HIPRT9i1ml6n7gqppOR9',
        businessId: 'biz_ls_ropes',
        jobId: 'job_partitions',
        roundId: 'MON4',
        order: 18,
        group: 'ROPES CROSSING',
        jobDescription: 'Office partitions in/out',
        frequency: 'Every 3 Months on Monday Wk 4',
        irregular: false,
        price: 30,
        priceHistory: [],
        lastDoneDate: '2026-09-28',
        active: true,
      },
      {
        id: 're_door_mon2',
        businessId: 'biz_ls_ropes',
        jobId: 'job_door',
        roundId: 'MON2',
        order: 16,
        group: 'ROPES CROSSING',
        jobDescription: 'OUTSIDE/DOOR',
        frequency: 'Monday WK 2, Monday WK 4',
        irregular: false,
        price: 30,
        priceHistory: [],
        lastDoneDate: '2026-12-14',
        active: true,
      },
      {
        id: 're_kebab',
        businessId: 'biz_kebab',
        roundId: 'MON2',
        order: 17,
        group: 'ROPES CROSSING',
        jobDescription: 'Inside/Out',
        frequency: 'Fortnightly',
        irregular: false,
        price: 30,
        priceHistory: [],
        active: true,
      },
    ];

    // 1. Linked by roundEntryId
    const linked = findMatchingReboundingJobs({
      visit: {
        businessId: 'biz_ls_ropes',
        roundEntryId: 'HIPRT9i1ml6n7gqppOR9',
        name: 'Laing & Simmons Ropes Crossing',
        jobDescription: 'Office partitions in/out',
      },
      visitDate: '2026-12-14',
      businesses,
      allEntries: entries,
    });
    expect(linked).toHaveLength(1);
    expect(linked[0].matchReason).toBe('linked');
    expect(linked[0].representativeEntryId).toBe('HIPRT9i1ml6n7gqppOR9');
    expect(linked[0].currentNextDue?.date).toBe('2026-12-28');
    expect(linked[0].updatedNextDue?.date).toBe('2027-03-22');

    // 2. Linked to fixed OUTSIDE/DOOR job -> should NOT prompt for Partitions
    const fixedOnly = findMatchingReboundingJobs({
      visit: {
        businessId: 'biz_ls_ropes',
        roundEntryId: 're_door_mon2',
        name: 'Laing & Simmons Ropes Crossing',
        jobDescription: 'OUTSIDE/DOOR',
      },
      visitDate: '2026-12-14',
      businesses,
      allEntries: entries,
    });
    expect(fixedOnly).toHaveLength(0);

    // 3. Business-level match ("General / Other clean")
    const byBiz = findMatchingReboundingJobs({
      visit: {
        businessId: 'biz_ls_ropes',
        name: 'Laing & Simmons Ropes Crossing',
      },
      visitDate: '2026-12-14',
      businesses,
      allEntries: entries,
    });
    expect(byBiz).toHaveLength(1);
    expect(byBiz[0].matchReason).toBe('business');

    // 4. Fuzzy unlinked Extra Job matching Gary's actual 2026-12-14 entry
    const fuzzy = findMatchingReboundingJobs({
      visit: {
        name: 'L&S Ropes Crossing Office Partitions',
        note: 'I&OUT office partition',
      },
      visitDate: '2026-12-14',
      businesses,
      allEntries: entries,
    });
    expect(fuzzy).toHaveLength(1);
    expect(fuzzy[0].matchReason).toBe('fuzzy');
    expect(fuzzy[0].representativeEntryId).toBe('HIPRT9i1ml6n7gqppOR9');

    // 5. Unrelated one-off extra job -> no match
    const none = findMatchingReboundingJobs({
      visit: { name: 'Cafe Nero', jobDescription: 'Front glass' },
      visitDate: '2026-12-14',
      businesses,
      allEntries: entries,
    });
    expect(none).toHaveLength(0);

    // 6. Skips rebounding job already completed on/after visitDate
    const alreadyUpdated = findMatchingReboundingJobs({
      visit: { name: 'L&S Ropes Crossing Office Partitions' },
      visitDate: '2026-12-14',
      businesses,
      allEntries: entries.map((e) =>
        e.id === 'HIPRT9i1ml6n7gqppOR9' ? { ...e, lastDoneDate: '2026-12-14' } : e
      ),
    });
    expect(alreadyUpdated).toHaveLength(0);
  });
});

