import { describe, it, expect } from 'vitest';
import {
  filterCompletedCleanRecords,
  formatDateDisplay,
  formatRelativeTime,
} from '../src/components/business/CleanHistoryView';
import { BusinessCleanRecord } from '../src/types';

describe('Clean History View and Utilities', () => {
  describe('formatDateDisplay', () => {
    it('formats ISO dates into readable Australian dates', () => {
      const result = formatDateDisplay('2026-10-25');
      expect(result).toContain('2026');
      expect(result).toContain('Oct');
      expect(result).toContain('25');
    });

    it('handles empty or invalid date gracefully', () => {
      expect(formatDateDisplay('')).toBe('Unknown Date');
      expect(formatDateDisplay('invalid-date')).toBe('invalid-date');
    });
  });

  describe('formatRelativeTime', () => {
    it('returns empty string for empty input', () => {
      expect(formatRelativeTime('')).toBe('');
    });

    it('formats past dates into relative descriptions', () => {
      // Calculate a date 10 days ago
      const d = new Date();
      d.setDate(d.getDate() - 10);
      const iso = d.toISOString().slice(0, 10);
      const rel = formatRelativeTime(iso);
      expect(rel).toContain('ago');
    });
  });

  describe('Clean History Records Processing', () => {
    const mockRecords: BusinessCleanRecord[] = [
      {
        id: 'visit-1',
        dayId: '2026-10-20_MON1',
        date: '2026-10-20',
        roundId: 'MON1',
        status: 'done',
        price: 55,
        amount: 55,
        payment: 'transfer',
        paid: false,
        isExtra: false,
        note: 'Cleaned front and back',
        docNumber: 'INV-2026-0010',
      },
      {
        id: 'visit-2',
        dayId: '2026-09-22_MON1',
        date: '2026-09-22',
        roundId: 'MON1',
        status: 'done',
        price: 55,
        amount: 55,
        payment: 'cash',
        paid: true,
        isExtra: false,
      },
      {
        id: 'visit-3',
        dayId: '2026-08-25_MON1',
        date: '2026-08-25',
        roundId: 'MON1',
        status: 'notDone',
        notDoneReason: 'closed',
        price: 55,
        amount: 55,
        payment: 'cash',
        isExtra: false,
      },
      {
        id: 'visit-4',
        dayId: '2026-10-22_FRI1',
        date: '2026-10-22',
        roundId: 'FRI1',
        status: 'done',
        price: 30,
        amount: 30,
        payment: 'transfer',
        paid: true,
        paidAt: 1729600000000,
        isExtra: true,
      },
    ];

    it('filterCompletedCleanRecords excludes pending and notDone visits', () => {
      const withPending: BusinessCleanRecord[] = [
        ...mockRecords,
        {
          id: 'visit-pending',
          dayId: '2026-12-22_MON1',
          date: '2026-12-22',
          roundId: 'MON1',
          status: 'pending',
          price: 55,
          amount: 55,
          payment: 'cash',
          isExtra: false,
        },
      ];
      const completed = filterCompletedCleanRecords(withPending);
      expect(completed).toHaveLength(3);
      expect(completed.every((r) => r.status === 'done')).toBe(true);
    });

    it('computes correct metrics from clean history records', () => {
      const doneList = mockRecords.filter((r) => r.status === 'done');
      expect(doneList.length).toBe(3);

      const totalBilled = doneList.reduce((sum, r) => sum + r.amount, 0);
      expect(totalBilled).toBe(55 + 55 + 30); // 140

      const unpaidNonCash = doneList.filter((r) => r.payment !== 'cash' && !r.paid);
      const totalUnpaid = unpaidNonCash.reduce((sum, r) => sum + r.amount, 0);
      expect(totalUnpaid).toBe(55); // visit-1 is unpaid transfer
    });

    it('correctly filters completed vs skipped cleans', () => {
      const doneOnly = mockRecords.filter((r) => r.status === 'done');
      expect(doneOnly).toHaveLength(3);

      const skippedOnly = mockRecords.filter((r) => r.status === 'notDone');
      expect(skippedOnly).toHaveLength(1);
      expect(skippedOnly[0].notDoneReason).toBe('closed');
    });

    it('sorts records descending by date', () => {
      const sorted = [...mockRecords].sort((a, b) => b.date.localeCompare(a.date));
      expect(sorted[0].date).toBe('2026-10-22');
      expect(sorted[1].date).toBe('2026-10-20');
      expect(sorted[2].date).toBe('2026-09-22');
      expect(sorted[3].date).toBe('2026-08-25');
    });
  });
});
