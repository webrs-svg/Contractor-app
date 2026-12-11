import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Visit, Day } from '../src/types';
import { round2 } from '../src/lib/totals';
import {
  createNonCashPaymentsWorkbook,
  NonCashExportItem,
} from '../src/lib/export';

const mockGetDocs = vi.fn();

vi.mock('../src/firebase', () => ({
  db: {},
  auth: { currentUser: { email: 'tester@example.com' } },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  })),
  doc: vi.fn((...args: unknown[]) => ({ args })),
  getDoc: vi.fn(),
  getDocFromCache: vi.fn(),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  query: vi.fn((target: unknown) => target),
  where: vi.fn(),
  orderBy: vi.fn(),
  onSnapshot: vi.fn(),
  writeBatch: vi.fn(),
  deleteField: vi.fn(() => '__deleteField__'),
  deleteDoc: vi.fn(),
  collectionGroup: vi.fn(),
}));

import { listPendingVisits, listSolvedVisits } from '../src/data/days';

describe('Non-Cash Payments Tracking', () => {
  const mockVisits: Visit[] = [
    {
      id: 'v1',
      name: 'Alpha Bakery',
      order: 1,
      group: 'Town Center',
      price: 50,
      amount: 50,
      status: 'done',
      payment: 'transfer',
      paid: true,
      paidAt: 1729600000000,
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v2',
      name: 'Beta Motors',
      order: 2,
      group: 'Town Center',
      price: 80,
      amount: 80,
      status: 'done',
      payment: 'account',
      paid: false,
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v3',
      name: 'Gamma Cafe',
      order: 3,
      group: 'Marketplace',
      price: 40,
      amount: 40,
      status: 'done',
      payment: 'cash', // Cash job, should not be in non-cash
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v4',
      name: 'Delta Dental',
      order: 4,
      group: 'Medical',
      price: 120,
      amount: 120,
      status: 'done',
      payment: 'cheque',
      paid: false,
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
    {
      id: 'v5',
      name: 'Epsilon Salon',
      order: 5,
      group: 'Marketplace',
      price: 60,
      amount: 60,
      status: 'done',
      payment: 'prepaid',
      paid: true,
      paidAt: 1729600000000,
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1,
    },
  ];

  it('correctly filters non-cash visits', () => {
    const nonCash = mockVisits.filter((v) => v.payment !== 'cash');
    expect(nonCash).toHaveLength(4);
    expect(nonCash.map((v) => v.payment)).toEqual(['transfer', 'account', 'cheque', 'prepaid']);
  });

  it('calculates total, paid, and unpaid metrics accurately', () => {
    const nonCash = mockVisits.filter((v) => v.payment !== 'cash');
    let total = 0;
    let paid = 0;
    let paidCount = 0;
    let unpaidCount = 0;

    nonCash.forEach((v) => {
      const amt = typeof v.amount === 'number' ? v.amount : v.price;
      total += amt;
      if (v.paid) {
        paid += amt;
        paidCount++;
      } else {
        unpaidCount++;
      }
    });

    const unpaid = round2(total - paid);

    expect(total).toBe(310); // 50 + 80 + 120 + 60
    expect(paid).toBe(110); // 50 (Alpha) + 60 (Epsilon)
    expect(unpaid).toBe(200); // 80 (Beta) + 120 (Delta)
    expect(paidCount).toBe(2);
    expect(unpaidCount).toBe(2);
    expect(Math.round((paid / total) * 100)).toBe(35);
  });

  it('handles toggling paid status', () => {
    const visit = { ...mockVisits[1] }; // Beta Motors, initially paid: false
    expect(visit.paid).toBe(false);

    // Toggle to paid
    visit.paid = true;
    visit.paidAt = Date.now();
    expect(visit.paid).toBe(true);
    expect(visit.paidAt).toBeGreaterThan(0);

    // Toggle back to unpaid
    visit.paid = false;
    visit.paidAt = undefined;
    expect(visit.paid).toBe(false);
    expect(visit.paidAt).toBeUndefined();
  });

  it('generates a valid Excel workbook for non-cash payments export', () => {
    const exportItems: NonCashExportItem[] = [
      {
        date: '2026-10-22',
        roundId: 'Monday Week 1',
        customer: 'Alpha Bakery',
        suburb: 'Bondi',
        method: 'transfer',
        docNumber: 'INV-2026-0001',
        amount: 50,
        paid: true,
        paidAt: '22/10/2026',
        note: 'Paid via Osko',
      },
      {
        date: '2026-10-22',
        roundId: 'Monday Week 1',
        customer: 'Beta Motors',
        suburb: 'Double Bay',
        method: 'account',
        docNumber: 'INV-2026-0002',
        amount: 80,
        paid: false,
      },
    ];

    const wb = createNonCashPaymentsWorkbook(exportItems);
    expect(wb.SheetNames).toContain('Non-Cash Payments');

    const sheet = wb.Sheets['Non-Cash Payments'];
    expect(sheet).toBeDefined();
    // Check header cell A1
    expect(sheet['A1'].v).toBe('Date');
    // Check first data row customer in C2
    expect(sheet['C2'].v).toBe('Alpha Bakery');
    // Check payment status in H2
    expect(sheet['H2'].v).toBe('PAID');
    // Check second data row in H3
    expect(sheet['H3'].v).toBe('UNPAID');
  });

  describe('Pending Unpaid Jobs & Solved Tracking', () => {
    it('identifies visits marked as unpaid', () => {
      const visits: Visit[] = [
        {
          id: 'p1',
          name: 'Corner Bakery',
          order: 1,
          group: 'Main St',
          price: 45,
          amount: 45,
          status: 'done',
          payment: 'cash',
          unpaid: true, // Marked unpaid!
          paid: false,
          isExtra: false,
          updatedBy: 'tester',
          updatedAt: 1,
        },
        {
          id: 'p2',
          name: 'Green Grocer',
          order: 2,
          group: 'Main St',
          price: 60,
          amount: 60,
          status: 'done',
          payment: 'transfer',
          paid: false, // Explicitly unpaid
          isExtra: false,
          updatedBy: 'tester',
          updatedAt: 1,
        },
        {
          id: 'p3',
          name: 'City Gym',
          order: 3,
          group: 'Main St',
          price: 100,
          amount: 100,
          status: 'done',
          payment: 'cash',
          paid: true,
          isExtra: false,
          updatedBy: 'tester',
          updatedAt: 1,
        },
      ];

      const pending = visits.filter(
        (v) => v.unpaid === true || (v.paid === false && v.status === 'done')
      );
      expect(pending).toHaveLength(2);
      expect(pending.map((p) => p.name)).toEqual(['Corner Bakery', 'Green Grocer']);
    });

    it('marks a pending unpaid visit as solved', () => {
      const visit: Visit = {
        id: 'p1',
        name: 'Corner Bakery',
        order: 1,
        group: 'Main St',
        price: 45,
        amount: 45,
        status: 'done',
        payment: 'cash',
        unpaid: true,
        paid: false,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      };

      // Mark solved
      const now = Date.now();
      visit.unpaid = false;
      visit.paid = true;
      visit.paidAt = now;
      visit.solvedAt = now;

      expect(visit.unpaid).toBe(false);
      expect(visit.paid).toBe(true);
      expect(visit.solvedAt).toBe(now);

      // Verify it is no longer identified as pending
      const isPending = visit.unpaid === true || (visit.paid === false && visit.status === 'done');
      expect(isPending).toBe(false);
    });

    it('generates an Excel workbook for pending jobs export', async () => {
      const { createPendingWorkbook } = await import('../src/lib/export');
      const wb = createPendingWorkbook([
        {
          date: '2026-10-27',
          round: 'Monday Week 1',
          customer: 'Corner Bakery',
          suburb: 'Manly',
          amount: 45,
          paymentMethod: 'cash',
          note: 'Owner will transfer on Friday',
          status: 'Pending',
        },
      ]);

      expect(wb.SheetNames).toContain('Pending Jobs');
      const sheet = wb.Sheets['Pending Jobs'];
      expect(sheet['A1'].v).toBe('Date');
      expect(sheet['C2'].v).toBe('Corner Bakery');
      expect(sheet['E2'].v).toBe(45);
      expect(sheet['H2'].v).toBe('Pending');
    });
  });

  describe('Follow-up-only Pending & Solved History filtering', () => {
    const sampleDay: Omit<Day, 'id'> = {
      date: '2026-11-24',
      roundId: 'MON1',
      closed: true,
    };

    const visitsPool: Visit[] = [
      {
        id: 'v-followup-open',
        name: 'Follow-up Bakery',
        order: 1,
        group: 'Main St',
        price: 55,
        amount: 55,
        status: 'done',
        payment: 'cash',
        unpaid: true,
        paid: false,
        followUp: true,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v-unpaid-no-followup-false',
        name: 'Unpaid Flag False',
        order: 2,
        group: 'Main St',
        price: 70,
        amount: 70,
        status: 'done',
        payment: 'transfer',
        unpaid: true,
        paid: false,
        followUp: false,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v-unpaid-no-followup-undef',
        name: 'Unpaid Flag Undefined',
        order: 3,
        group: 'Main St',
        price: 80,
        amount: 80,
        status: 'done',
        payment: 'account',
        unpaid: true,
        paid: false,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v-followup-already-solved',
        name: 'Follow-up Already Solved',
        order: 4,
        group: 'Main St',
        price: 90,
        amount: 90,
        status: 'done',
        payment: 'cash',
        unpaid: false,
        paid: true,
        paidAt: 1732400000000,
        followUp: true,
        solvedAt: 1732400000000,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v-solved-history',
        name: 'Resolved Follow-up Shop',
        order: 5,
        group: 'Main St',
        price: 65,
        amount: 65,
        status: 'done',
        payment: 'transfer',
        unpaid: false,
        paid: true,
        paidAt: 1732401000000,
        followUp: false,
        solvedAt: 1732401000000,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
      {
        id: 'v-normal-paid',
        name: 'Normal Paid Shop',
        order: 6,
        group: 'Main St',
        price: 45,
        amount: 45,
        status: 'done',
        payment: 'cash',
        paid: true,
        unpaid: false,
        paidAt: 1732402000000,
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1,
      },
    ];

    beforeEach(() => {
      mockGetDocs.mockReset();
      mockGetDocs.mockImplementation(async (ref: { path?: string }) => {
        if (ref?.path === 'days') {
          return {
            docs: [
              {
                id: '2026-11-24_MON1',
                data: () => sampleDay,
              },
            ],
          };
        }
        if (ref?.path === 'days/2026-11-24_MON1/visits') {
          return {
            docs: visitsPool.map(({ id, ...rest }) => ({
              id,
              data: () => rest,
            })),
          };
        }
        return { docs: [] };
      });
    });

    it('pending filter (v.followUp === true && !v.solvedAt) includes open follow-ups and excludes non-follow-up unpaid and solved visits', async () => {
      const pendingFiltered = visitsPool.filter((v) => v.followUp === true && !v.solvedAt);
      expect(pendingFiltered.map((v) => v.id)).toEqual(['v-followup-open']);

      const listed = await listPendingVisits();
      expect(listed).toHaveLength(1);
      expect(listed[0].day.id).toBe('2026-11-24_MON1');
      expect(listed[0].visit.id).toBe('v-followup-open');
    });

    it('solved filter (Boolean(v.solvedAt)) includes solved visits and excludes normal paid visits without solvedAt', async () => {
      const solvedFiltered = visitsPool.filter((v) => Boolean(v.solvedAt));
      expect(solvedFiltered.map((v) => v.id)).toEqual([
        'v-followup-already-solved',
        'v-solved-history',
      ]);
      expect(solvedFiltered.some((v) => v.id === 'v-normal-paid')).toBe(false);

      const listed = await listSolvedVisits();
      expect(listed.map((item) => item.visit.id)).toEqual([
        'v-followup-already-solved',
        'v-solved-history',
      ]);
      expect(listed.some((item) => item.visit.id === 'v-normal-paid')).toBe(false);
    });
  });
});
