import { Business, ClientPriceHistoryEntry, RoundEntry } from '../types';
import { groupEntriesByJob } from './rounds';

export interface CurrentJobPrice {
  price: number;
  jobDescription: string;
  active: boolean;
}

function normalizeDesc(desc?: string): string {
  return (desc || '').trim().toLowerCase();
}

/**
 * Returns unique current scheduled prices for a client.
 * - A weekly job spanning multiple rounds with the same price appears ONCE.
 * - Different jobs/rounds with different prices (e.g. "$15 in and out", "$20 including mirrors")
 *   appear separately with their job description note.
 */
export function buildCurrentJobPrices(roundEntries: RoundEntry[]): CurrentJobPrice[] {
  const jobs = groupEntriesByJob(roundEntries);
  const byPriceAndDesc = new Map<string, CurrentJobPrice>();

  for (const job of jobs) {
    const desc = (job.jobDescription || '').trim();
    const key = `${job.price}|${normalizeDesc(desc)}`;
    const existing = byPriceAndDesc.get(key);
    if (existing) {
      existing.active = existing.active || job.active;
    } else {
      byPriceAndDesc.set(key, {
        price: job.price,
        jobDescription: desc,
        active: job.active,
      });
    }
  }

  return Array.from(byPriceAndDesc.values());
}

/**
 * Merges and deduplicates a client's permanent `business.priceHistory` with any
 * legacy `roundEntries[].priceHistory` entries (enriching legacy entries with
 * their jobDescription), sorted newest-first.
 */
export function buildClientPriceHistory(
  business: Partial<Business> | null | undefined,
  roundEntries: RoundEntry[]
): ClientPriceHistoryEntry[] {
  const raw: ClientPriceHistoryEntry[] = [];

  if (business?.priceHistory && Array.isArray(business.priceHistory)) {
    for (const h of business.priceHistory) {
      raw.push({
        date: h.date,
        ...(h.from !== undefined ? { from: h.from } : {}),
        to: h.to,
        ...(h.by ? { by: h.by } : {}),
        ...(h.jobDescription?.trim() ? { jobDescription: h.jobDescription.trim() } : {}),
        ...(h.source ? { source: h.source } : {}),
      });
    }
  }

  for (const entry of roundEntries) {
    if (!entry.priceHistory || !Array.isArray(entry.priceHistory)) continue;
    const desc = entry.jobDescription?.trim() || undefined;
    for (const h of entry.priceHistory) {
      raw.push({
        date: h.date,
        from: h.from,
        to: h.to,
        by: h.by,
        ...(desc ? { jobDescription: desc } : {}),
        source: 'schedule',
      });
    }
  }

  // Deduplicate by (date, from, to, normalizedJobDescription).
  // If an identical (date, from, to) exists where one entry has a jobDescription
  // and the other does not, prefer keeping the one with the jobDescription.
  const result: ClientPriceHistoryEntry[] = [];
  for (const item of raw) {
    const itemDescNorm = normalizeDesc(item.jobDescription);
    const exactIdx = result.findIndex(
      (existing) =>
        existing.date === item.date &&
        existing.from === item.from &&
        existing.to === item.to &&
        normalizeDesc(existing.jobDescription) === itemDescNorm
    );
    if (exactIdx !== -1) {
      if (!result[exactIdx].source && item.source) {
        result[exactIdx].source = item.source;
      }
      continue;
    }

    if (itemDescNorm) {
      const bareIdx = result.findIndex(
        (existing) =>
          existing.date === item.date &&
          existing.from === item.from &&
          existing.to === item.to &&
          !normalizeDesc(existing.jobDescription)
      );
      if (bareIdx !== -1) {
        result[bareIdx] = { ...result[bareIdx], ...item };
        continue;
      }
    } else {
      const enrichedExists = result.some(
        (existing) =>
          existing.date === item.date &&
          existing.from === item.from &&
          existing.to === item.to &&
          Boolean(normalizeDesc(existing.jobDescription))
      );
      if (enrichedExists) continue;
    }

    result.push({ ...item });
  }

  return result.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
