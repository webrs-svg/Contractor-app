import { describe, it, expect } from 'vitest';
import { suggestRounds, getNthWeekdayOfMonth, ROUND_NAMES, ALL_ROUND_IDS } from './rounds';
import { createMonthlyWorkbook, createBusinessesWorkbook } from './export';
import { Business, Day, Visit } from '../types';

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
