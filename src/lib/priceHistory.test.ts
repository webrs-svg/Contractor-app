import { describe, it, expect } from 'vitest';
import { Business, RoundEntry } from '../types';
import { buildClientPriceHistory, buildCurrentJobPrices } from './priceHistory';

function makeEntry(overrides: Partial<RoundEntry> = {}): RoundEntry {
  return {
    id: overrides.id || 'e-1',
    businessId: 'b-1',
    jobId: overrides.jobId || 'j-1',
    roundId: overrides.roundId || 'FRI1',
    order: 0,
    group: 'Main',
    jobDescription: overrides.jobDescription ?? 'In and out',
    frequency: overrides.frequency || 'Weekly',
    irregular: false,
    price: overrides.price ?? 15,
    priceHistory: overrides.priceHistory || [],
    active: overrides.active ?? true,
  };
}

describe('priceHistory helpers', () => {
  describe('buildCurrentJobPrices', () => {
    it('deduplicates the same price across multiple weekly rounds into a single row', () => {
      const entries = [
        makeEntry({ id: 'e1', roundId: 'FRI1', price: 15, jobDescription: 'In and out' }),
        makeEntry({ id: 'e2', roundId: 'FRI2', price: 15, jobDescription: 'In and out' }),
        makeEntry({ id: 'e3', roundId: 'FRI3', price: 15, jobDescription: 'In and out' }),
        makeEntry({ id: 'e4', roundId: 'FRI4', price: 15, jobDescription: 'In and out' }),
      ];
      expect(buildCurrentJobPrices(entries)).toEqual([
        { price: 15, jobDescription: 'In and out', active: true },
      ]);
    });

    it('keeps different prices in different rounds separate with their job description notes', () => {
      const entries = [
        makeEntry({ id: 'e1', jobId: 'j1', roundId: 'MON1', price: 15, jobDescription: 'in and out' }),
        makeEntry({ id: 'e2', jobId: 'j2', roundId: 'FRI1', price: 20, jobDescription: 'including mirrors' }),
      ];
      expect(buildCurrentJobPrices(entries)).toEqual([
        { price: 15, jobDescription: 'in and out', active: true },
        { price: 20, jobDescription: 'including mirrors', active: true },
      ]);
    });
  });

  describe('buildClientPriceHistory', () => {
    it('merges legacy roundEntries[].priceHistory with business.priceHistory without duplicates and sorts newest-first', () => {
      const business: Partial<Business> = {
        id: 'b-1',
        priceHistory: [
          {
            date: '2026-05-01',
            to: 15,
            jobDescription: 'in and out',
            source: 'quote',
            by: 'admin@test.com',
          },
          {
            date: '2026-08-10',
            from: 15,
            to: 18,
            jobDescription: 'in and out',
            source: 'schedule',
            by: 'admin@test.com',
          },
        ],
      };

      const entries = [
        // 4 weekly round entries all carrying the same change record
        ...(['FRI1', 'FRI2', 'FRI3', 'FRI4'] as const).map((r) =>
          makeEntry({
            id: `e-${r}`,
            roundId: r,
            jobId: 'j1',
            jobDescription: 'in and out',
            price: 18,
            priceHistory: [
              { date: '2026-08-10', from: 15, to: 18, by: 'admin@test.com' },
              { date: '2026-03-01', from: 12, to: 15, by: 'admin@test.com' },
            ],
          })
        ),
        // Separate job with a different price
        makeEntry({
          id: 'e-mirrors',
          roundId: 'MON1',
          jobId: 'j2',
          jobDescription: 'including mirrors',
          price: 20,
          priceHistory: [{ date: '2026-08-10', from: 18, to: 20, by: 'admin@test.com' }],
        }),
      ];

      const merged = buildClientPriceHistory(business, entries);
      expect(merged).toEqual([
        {
          date: '2026-08-10',
          from: 15,
          to: 18,
          jobDescription: 'in and out',
          source: 'schedule',
          by: 'admin@test.com',
        },
        {
          date: '2026-08-10',
          from: 18,
          to: 20,
          jobDescription: 'including mirrors',
          source: 'schedule',
          by: 'admin@test.com',
        },
        {
          date: '2026-05-01',
          to: 15,
          jobDescription: 'in and out',
          source: 'quote',
          by: 'admin@test.com',
        },
        {
          date: '2026-03-01',
          from: 12,
          to: 15,
          jobDescription: 'in and out',
          source: 'schedule',
          by: 'admin@test.com',
        },
      ]);
    });

    it('prefers entry with jobDescription when deduplicating an identical bare entry', () => {
      const business: Partial<Business> = {
        id: 'b-1',
        priceHistory: [{ date: '2026-09-01', from: 10, to: 12, by: 'admin@test.com' }],
      };
      const entries = [
        makeEntry({
          jobDescription: 'Front glass',
          priceHistory: [{ date: '2026-09-01', from: 10, to: 12, by: 'admin@test.com' }],
        }),
      ];
      expect(buildClientPriceHistory(business, entries)).toEqual([
        {
          date: '2026-09-01',
          from: 10,
          to: 12,
          by: 'admin@test.com',
          jobDescription: 'Front glass',
          source: 'schedule',
        },
      ]);
    });
  });
});
