import { describe, it, expect } from 'vitest';
import { Day, Visit } from '../src/types';
import { dayTotals, hasDayActivity, monthTotals } from '../src/lib/totals';

describe('Monthly Tab and Run Finished Workflow', () => {
  const closedDay: Day = {
    id: '2026-11-02_MON1',
    date: '2026-11-02',
    roundId: 'MON1',
    closed: true,
    bankedAmount: 580,
  };

  const inProgressDay: Day = {
    id: '2026-11-03_MONTHLY1',
    date: '2026-11-03',
    roundId: 'MONTHLY1',
    closed: false,
  };

  const accidentalDay: Day = {
    id: '2026-11-01_MON1',
    date: '2026-11-01',
    roundId: 'MON1',
    closed: false,
  };

  const visitsClosedDay: Visit[] = [
    {
      id: 'v1',
      name: 'Shop A',
      order: 1,
      group: 'North',
      price: 50,
      amount: 50,
      status: 'done',
      payment: 'cash',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v2',
      name: 'Shop B',
      order: 2,
      group: 'North',
      price: 100,
      amount: 100,
      status: 'done',
      payment: 'transfer',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
  ];

  const visitsInProgressDay: Visit[] = [
    {
      id: 'v3',
      name: 'Shop C',
      order: 1,
      group: 'South',
      price: 80,
      amount: 80,
      status: 'done',
      payment: 'cash',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v4',
      name: 'Shop D',
      order: 2,
      group: 'South',
      price: 60,
      amount: 60,
      status: 'pending',
      payment: 'cash',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
  ];

  const visitsAccidentalDay: Visit[] = [
    {
      id: 'v5',
      name: 'Accidental Shop',
      order: 1,
      group: 'North',
      price: 100,
      amount: 100,
      status: 'done',
      payment: 'cash',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
  ];

  it('correctly filters: only finished (closed) runs are included in monthly registered totals', () => {
    const allDays = [
      { day: closedDay, visits: visitsClosedDay },
      { day: inProgressDay, visits: visitsInProgressDay },
      { day: accidentalDay, visits: visitsAccidentalDay },
    ];

    // Filter rule implemented in Monthly.tsx:
    const finishedDays = allDays.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
    const inProgressDays = allDays.filter(({ day, visits }) => !day.closed && hasDayActivity(day, visits));

    // Only 2026-11-02 is finished
    expect(finishedDays).toHaveLength(1);
    expect(finishedDays[0].day.id).toBe('2026-11-02_MON1');

    // Both inProgressDay and accidentalDay are detected as in progress / not registered
    expect(inProgressDays).toHaveLength(2);
    expect(inProgressDays.map(d => d.day.id)).toContain('2026-11-03_MONTHLY1');
    expect(inProgressDays.map(d => d.day.id)).toContain('2026-11-01_MON1');

    // Monthly totals should only reflect the finished day
    const totals = monthTotals(finishedDays, 0.7);
    expect(totals.total).toBe(150); // 50 cash + 100 transfer
    expect(totals.cash).toBe(50);
    expect(totals.bank).toBe(100);
    expect(totals.completedVisitsCount).toBe(2);
  });

  it('adds a day to the monthly totals when user clicks "Run finished" (closed transitions from false to true)', () => {
    // Before clicking "Run finished"
    let allDays = [
      { day: closedDay, visits: visitsClosedDay },
      { day: inProgressDay, visits: visitsInProgressDay },
    ];

    let finishedDays = allDays.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
    expect(finishedDays).toHaveLength(1);

    // User clicks "Run finished" on today's run
    const nowClosedToday: Day = { ...inProgressDay, closed: true };
    allDays = [
      { day: closedDay, visits: visitsClosedDay },
      { day: nowClosedToday, visits: visitsInProgressDay },
    ];

    finishedDays = allDays.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
    expect(finishedDays).toHaveLength(2);

    const totals = monthTotals(finishedDays, 0.7);
    // 150 from day 1 + 80 done from day 2 = 230
    expect(totals.total).toBe(230);
    expect(totals.cash).toBe(130);
    expect(totals.bank).toBe(100);
    expect(totals.completedVisitsCount).toBe(3);
  });

  it('removes accidental log completely when deleted', () => {
    const allDays = [
      { day: closedDay, visits: visitsClosedDay },
      { day: accidentalDay, visits: visitsAccidentalDay },
    ];

    // Deleting accidentalDay leaves only closedDay
    const remainingDays = allDays.filter(d => d.day.id !== '2026-11-01_MON1');
    expect(remainingDays).toHaveLength(1);
    expect(remainingDays[0].day.id).toBe('2026-11-02_MON1');

    const finished = remainingDays.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
    const totals = monthTotals(finished, 0.7);
    expect(totals.total).toBe(150);
  });
});
