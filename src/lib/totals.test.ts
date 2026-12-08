import { describe, it, expect } from 'vitest';
import { dayTotals, monthTotals, round2, hasDayActivity } from './totals';
import { Visit, Day } from '../types';

describe('round2', () => {
  it('rounds standard decimals correctly', () => {
    expect(round2(10.554)).toBe(10.55);
    expect(round2(10.555)).toBe(10.56);
    expect(round2(10.556)).toBe(10.56);
    expect(round2(0)).toBe(0);
    expect(round2(-0)).toBe(0);
  });

  it('handles floating point precision quirks', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
  });
});

describe('dayTotals', () => {
  it('passes the real fixture test for Monday Week 1 (6 Jul 2026): Total = 755, Account = 215, Cash = 540', () => {
    // Real fixture reconstruction from Monday Week 1
    const visits: Visit[] = [
      // Account jobs: Forty Winks ($60), Woodbury ($25), Carpet Call ($30), Post Office ($25), Nova ($75) = 215
      {
        id: 'v1',
        name: 'FORTY WINKS',
        order: 1,
        group: 'CASTLEHILL',
        price: 30,
        amount: 60,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v2',
        name: 'WOODBURY HOUSE',
        order: 2,
        group: 'CASTLEHILL',
        price: 25,
        amount: 25,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v3',
        name: 'CARPET CALL',
        order: 3,
        group: 'CASTLEHILL',
        price: 30,
        amount: 30,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v4',
        name: 'POST OFFICE',
        order: 4,
        group: 'PLUMPTON',
        price: 25,
        amount: 25,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v5',
        name: 'NOVA EMPLOYMENT',
        order: 5,
        group: 'STMARYS',
        price: 75,
        amount: 75,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },

      // Cash jobs summing to 540
      {
        id: 'v6',
        name: 'BEACON LIGHTING',
        order: 6,
        group: 'CASTLEHILL',
        price: 15,
        amount: 15,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v7',
        name: 'Nash BBQ & Fire',
        order: 7,
        group: 'CASTLEHILL',
        price: 80,
        amount: 80,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v8',
        name: 'Xs Exspresso Plumpton',
        order: 8,
        group: 'PLUMPTON',
        price: 35,
        amount: 35,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v9',
        name: 'Thaitory',
        order: 9,
        group: 'PLUMPTON',
        price: 30,
        amount: 30,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v10',
        name: 'Pizza Bakery',
        order: 10,
        group: 'PLUMPTON',
        price: 25,
        amount: 25,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v11',
        name: 'Plumpton Dental',
        order: 11,
        group: 'PLUMPTON',
        price: 15,
        amount: 15,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v12',
        name: 'INSTANT MEGA CASH',
        order: 12,
        group: 'EMERTON',
        price: 10,
        amount: 10,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v13',
        name: 'ROOTY HILL MEDICAL CENTRE',
        order: 13,
        group: 'ROOTY HILL',
        price: 75,
        amount: 75,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v14',
        name: 'ROOTY HILL IGA',
        order: 14,
        group: 'ROOTY HILL',
        price: 45,
        amount: 45,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v15',
        name: 'MELCHRISHEL BAKERY',
        order: 15,
        group: 'ROOTY HILL',
        price: 20,
        amount: 20,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v16',
        name: 'Annette Dry Cleaners',
        order: 16,
        group: 'ROOTY HILL',
        price: 30,
        amount: 30,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v17',
        name: 'Revolution Gym',
        order: 17,
        group: 'STMARYS',
        price: 35,
        amount: 35,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v18',
        name: 'Xs Exspresso Minchinbury',
        order: 18,
        group: 'MINCHINBURY',
        price: 45,
        amount: 45,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v19',
        name: 'Plumpton Dental inside',
        order: 19,
        group: 'PLUMPTON',
        price: 50,
        amount: 50,
        status: 'done',
        payment: 'cash',
        isExtra: true,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v20',
        name: 'Product of Italy tops',
        order: 20,
        group: 'MINCHINBURY',
        price: 30,
        amount: 30,
        status: 'done',
        payment: 'cash',
        isExtra: true,
        updatedBy: 'tester',
        updatedAt: 1,
      },

      // Not done jobs (should not count)
      {
        id: 'v23',
        name: 'IMS WINDOWS',
        order: 23,
        group: 'CASTLEHILL',
        price: 25,
        amount: 25,
        status: 'notDone',
        notDoneReason: 'closed',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v24',
        name: 'Dee charcoal chicken',
        order: 24,
        group: 'MINCHINBURY',
        price: 30,
        amount: 30,
        status: 'notDone',
        notDoneReason: 'closed',
        payment: 'cash',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
    ];

    const share = 0.4;
    const banked = 540;
    const result = dayTotals(visits, share, banked);

    expect(result.cash).toBe(540);
    expect(result.bankBreakdown.account).toBe(215);
    expect(result.bankBreakdown.transfer).toBe(0);
    expect(result.bankBreakdown.prepaid).toBe(0);
    expect(result.bankBreakdown.cheque).toBe(0);
    expect(result.bank).toBe(215);
    expect(result.total).toBe(755);
    expect(result.contractorShare).toBe(302); // 755 * 0.4 = 302
    expect(result.bankedDifference).toBe(0); // 540 - 540 = 0
    expect(result.onAccountList).toHaveLength(5);
    expect(result.notDoneList).toHaveLength(2);
  });

  it('only counts done visits towards total, cash, and bank', () => {
    const visits: Visit[] = [
      {
        id: '1',
        name: 'Job 1',
        order: 1,
        group: 'G1',
        price: 100,
        amount: 100,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
      {
        id: '2',
        name: 'Job 2',
        order: 2,
        group: 'G1',
        price: 50,
        amount: 50,
        status: 'pending',
        payment: 'cash',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
      {
        id: '3',
        name: 'Job 3',
        order: 3,
        group: 'G1',
        price: 75,
        amount: 75,
        status: 'notDone',
        notDoneReason: 'askedNot',
        payment: 'cash',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
    ];

    const totals = dayTotals(visits, 0.4);
    expect(totals.total).toBe(100);
    expect(totals.cash).toBe(100);
    expect(totals.bank).toBe(0);
    expect(totals.notDoneList).toHaveLength(1);
    expect(totals.notDoneList[0].id).toBe('3');
  });

  it('correctly categorizes all bank payment types', () => {
    const visits: Visit[] = [
      {
        id: '1',
        name: 'V1',
        order: 1,
        group: 'G',
        price: 10,
        amount: 10,
        status: 'done',
        payment: 'transfer',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
      {
        id: '2',
        name: 'V2',
        order: 2,
        group: 'G',
        price: 20,
        amount: 20,
        status: 'done',
        payment: 'account',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
      {
        id: '3',
        name: 'V3',
        order: 3,
        group: 'G',
        price: 30,
        amount: 30,
        status: 'done',
        payment: 'prepaid',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
      {
        id: '4',
        name: 'V4',
        order: 4,
        group: 'G',
        price: 40,
        amount: 40,
        status: 'done',
        payment: 'cheque',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
      {
        id: '5',
        name: 'V5',
        order: 5,
        group: 'G',
        price: 50,
        amount: 50,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
    ];

    const res = dayTotals(visits, 0.5);
    expect(res.cash).toBe(50);
    expect(res.bankBreakdown.transfer).toBe(10);
    expect(res.bankBreakdown.account).toBe(20);
    expect(res.bankBreakdown.prepaid).toBe(30);
    expect(res.bankBreakdown.cheque).toBe(40);
    expect(res.bank).toBe(100);
    expect(res.total).toBe(150);
    expect(res.contractorShare).toBe(75);
    expect(res.onAccountList).toHaveLength(1);
    expect(res.onAccountList[0].id).toBe('2');
  });

  it('calculates bankedDifference correctly or returns null when banked is omitted', () => {
    const visits: Visit[] = [
      {
        id: '1',
        name: 'Cash Job',
        order: 1,
        group: 'G',
        price: 200,
        amount: 200,
        status: 'done',
        payment: 'cash',
        isExtra: false,
        updatedBy: 't',
        updatedAt: 1,
      },
    ];

    expect(dayTotals(visits, 0.4).bankedDifference).toBeNull();
    expect(dayTotals(visits, 0.4, null).bankedDifference).toBeNull();
    expect(dayTotals(visits, 0.4, 200).bankedDifference).toBe(0);
    expect(dayTotals(visits, 0.4, 180).bankedDifference).toBe(-20);
    expect(dayTotals(visits, 0.4, 250).bankedDifference).toBe(50);
  });
});

describe('monthTotals', () => {
  it('aggregates multiple days correctly', () => {
    const day1: Day = { id: 'd1', date: '2026-07-06', roundId: 'MON1', closed: true, bankedAmount: 100 };
    const day2: Day = { id: 'd2', date: '2026-07-10', roundId: 'FRI1', closed: true, bankedAmount: 200 };

    const visitsDay1: Visit[] = [
      { id: '1', name: 'J1', order: 1, group: 'G', price: 100, amount: 100, status: 'done', payment: 'cash', isExtra: false, updatedBy: 't', updatedAt: 1 },
      { id: '2', name: 'J2', order: 2, group: 'G', price: 50, amount: 50, status: 'done', payment: 'account', isExtra: false, updatedBy: 't', updatedAt: 1 },
    ];

    const visitsDay2: Visit[] = [
      { id: '3', name: 'J3', order: 1, group: 'G', price: 200, amount: 200, status: 'done', payment: 'cash', isExtra: false, updatedBy: 't', updatedAt: 1 },
      { id: '4', name: 'J4', order: 2, group: 'G', price: 50, amount: 50, status: 'notDone', payment: 'cash', isExtra: false, updatedBy: 't', updatedAt: 1 },
    ];

    const res = monthTotals(
      [
        { day: day1, visits: visitsDay1 },
        { day: day2, visits: visitsDay2 },
      ],
      0.4
    );

    expect(res.cash).toBe(300); // 100 + 200
    expect(res.bank).toBe(50); // 50 account
    expect(res.total).toBe(350);
    expect(res.contractorShare).toBe(140); // 350 * 0.4
    expect(res.banked).toBe(300); // 100 + 200
    expect(res.bankedDifference).toBe(0); // 300 - 300
    expect(res.completedVisitsCount).toBe(3);
    expect(res.notDoneVisitsCount).toBe(1);
  });
});

describe('hasDayActivity', () => {
  const baseDay: Day = {
    id: '2026-10-30_MON1',
    date: '2026-10-30',
    roundId: 'MON1',
    closed: false,
  };

  const pendingVisits: Visit[] = [
    {
      id: 'v1',
      name: 'Shop 1',
      order: 1,
      group: 'G1',
      price: 50,
      amount: 50,
      status: 'pending',
      payment: 'cash',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v2',
      name: 'Shop 2',
      order: 2,
      group: 'G1',
      price: 30,
      amount: 30,
      status: 'pending',
      payment: 'transfer',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
  ];

  it('returns false for an untouched run opened in Today Run with pending visits', () => {
    expect(hasDayActivity(baseDay, pendingVisits)).toBe(false);
  });

  it('returns false for null, undefined, or empty day with no visits', () => {
    expect(hasDayActivity(null, null)).toBe(false);
    expect(hasDayActivity(undefined, undefined)).toBe(false);
    expect(hasDayActivity(baseDay, [])).toBe(false);
  });

  it('returns true when a visit is completed (status === "done")', () => {
    const visits: Visit[] = [
      ...pendingVisits.slice(0, 1),
      { ...pendingVisits[1], status: 'done' },
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when a visit is skipped/not done (status === "notDone")', () => {
    const visits: Visit[] = [
      { ...pendingVisits[0], status: 'notDone', notDoneReason: 'closed' },
      pendingVisits[1],
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when an extra visit was added', () => {
    const visits: Visit[] = [
      ...pendingVisits,
      {
        id: 'v3',
        name: 'Extra Shop',
        order: 3,
        group: 'G1',
        price: 40,
        amount: 40,
        status: 'pending',
        payment: 'cash',
        isExtra: true,
        updatedBy: 'tester',
        updatedAt: 1,
      },
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when a visit has notes', () => {
    const visits: Visit[] = [
      { ...pendingVisits[0], note: 'Client requested back window only' },
      pendingVisits[1],
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when visit amount was customized', () => {
    const visits: Visit[] = [
      { ...pendingVisits[0], price: 50, amount: 75 },
      pendingVisits[1],
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when a visit has payment status updated', () => {
    const visits: Visit[] = [
      { ...pendingVisits[0], paid: true },
      pendingVisits[1],
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when a visit has email activity', () => {
    const visits: Visit[] = [
      { ...pendingVisits[0], emailStatus: 'sent' },
      pendingVisits[1],
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when a visit has invoice/receipt docNumber', () => {
    const visits: Visit[] = [
      { ...pendingVisits[0], docNumber: 'INV-001' },
      pendingVisits[1],
    ];
    expect(hasDayActivity(baseDay, visits)).toBe(true);
  });

  it('returns true when day is marked closed', () => {
    expect(hasDayActivity({ ...baseDay, closed: true }, pendingVisits)).toBe(true);
  });

  it('returns true when banked amount is recorded', () => {
    expect(hasDayActivity({ ...baseDay, bankedAmount: 150 }, pendingVisits)).toBe(true);
  });

  it('returns true when banked note is recorded', () => {
    expect(hasDayActivity({ ...baseDay, bankedNote: 'Deposited into ATM' }, pendingVisits)).toBe(true);
  });
});
