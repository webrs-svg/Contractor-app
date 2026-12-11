import { Note, NotDoneReason, PaymentType, Visit, VisitEditEntry } from '../types';
import { getVisitAmount, round2 } from './totals';

export const NOT_DONE_REASON_LABELS: Record<NotDoneReason, string> = {
  closed: 'Shop Closed',
  askedNot: 'Asked Not To Clean',
  notDue: 'Not Due Yet',
  noTime: 'Ran Out Of Time',
  other: 'Other Reason',
};

export const PAYMENT_LABELS: Record<PaymentType, string> = {
  cash: 'Cash',
  transfer: 'Transfer',
  account: 'Account',
  prepaid: 'Prepaid',
  cheque: 'Cheque',
};

export const STATUS_LABELS: Record<Visit['status'], string> = {
  pending: 'Pending',
  done: 'Done',
  notDone: 'Not Done',
};

export function isPriceChanged(v: Visit): boolean {
  return v.status === 'done' && round2(getVisitAmount(v)) !== round2(v.price);
}

export function priceDiff(v: Visit): number {
  return round2(getVisitAmount(v) - v.price);
}

export function isVisitUnpaid(v: Visit): boolean {
  if (v.unpaid === true) return true;
  if (v.status !== 'done') return false;
  return v.paid === false || (v.payment !== 'cash' && v.payment !== 'prepaid' && v.paid !== true);
}

export function getVisitNoteText(v: Visit, linkedNote?: Note): string {
  return (v.note ?? linkedNote?.text ?? '').trim();
}

export function hasVisitNote(v: Visit, linkedNote?: Note): boolean {
  return getVisitNoteText(v, linkedNote).length > 0;
}

export function isVisitFollowUp(v: Visit, linkedNote?: Note): boolean {
  return !!v.followUp || !!(linkedNote?.followUp && !linkedNote?.resolved);
}

export type AttentionReason =
  | 'notDone'
  | 'pending'
  | 'followUp'
  | 'unpaid'
  | 'priceChanged'
  | 'note';

export function getAttentionReasons(v: Visit, linkedNote?: Note): AttentionReason[] {
  const reasons: AttentionReason[] = [];
  if (v.status === 'notDone') reasons.push('notDone');
  if (v.status === 'pending') reasons.push('pending');
  if (isVisitFollowUp(v, linkedNote)) reasons.push('followUp');
  if (isVisitUnpaid(v)) reasons.push('unpaid');
  if (isPriceChanged(v)) reasons.push('priceChanged');
  if (hasVisitNote(v, linkedNote)) reasons.push('note');
  return reasons;
}

export function needsAttention(v: Visit, linkedNote?: Note): boolean {
  return getAttentionReasons(v, linkedNote).length > 0;
}

export type VisitSummaryTier =
  | 'notDone'
  | 'pending'
  | 'followUp'
  | 'priceChanged'
  | 'note'
  | 'done';

export function getVisitSummaryTier(v: Visit, linkedNote?: Note): VisitSummaryTier {
  if (v.status === 'notDone') return 'notDone';
  if (v.status === 'pending') return 'pending';
  if (isVisitFollowUp(v, linkedNote) || isVisitUnpaid(v)) return 'followUp';
  if (isPriceChanged(v)) return 'priceChanged';
  if (hasVisitNote(v, linkedNote)) return 'note';
  return 'done';
}

export type SummaryFilter =
  | 'all'
  | 'attention'
  | 'done'
  | 'notDone'
  | 'priceChanged'
  | 'onAccount'
  | 'notes';

export function matchesSummaryFilter(
  v: Visit,
  filter: SummaryFilter,
  linkedNote?: Note
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'attention':
      return needsAttention(v, linkedNote);
    case 'done':
      return v.status === 'done';
    case 'notDone':
      return v.status === 'notDone' || v.status === 'pending';
    case 'priceChanged':
      return isPriceChanged(v);
    case 'onAccount':
      return v.status === 'done' && v.payment === 'account';
    case 'notes':
      return hasVisitNote(v, linkedNote);
    default:
      return true;
  }
}

export interface SummaryCounts {
  all: number;
  attention: number;
  done: number;
  notDoneOnly: number;
  pendingOnly: number;
  notDone: number;
  priceChanged: number;
  onAccount: number;
  notes: number;
  followUps: number;
  unpaid: number;
}

export function computeSummaryCounts(
  visits: Visit[],
  notesByVisitId: Map<string, Note>
): SummaryCounts {
  const counts: SummaryCounts = {
    all: visits.length,
    attention: 0,
    done: 0,
    notDoneOnly: 0,
    pendingOnly: 0,
    notDone: 0,
    priceChanged: 0,
    onAccount: 0,
    notes: 0,
    followUps: 0,
    unpaid: 0,
  };

  for (const v of visits) {
    const linkedNote = notesByVisitId.get(v.id);
    if (needsAttention(v, linkedNote)) counts.attention++;
    if (v.status === 'done') counts.done++;
    if (v.status === 'notDone') {
      counts.notDoneOnly++;
      counts.notDone++;
    }
    if (v.status === 'pending') {
      counts.pendingOnly++;
      counts.notDone++;
    }
    if (isPriceChanged(v)) counts.priceChanged++;
    if (v.status === 'done' && v.payment === 'account') counts.onAccount++;
    if (hasVisitNote(v, linkedNote)) counts.notes++;
    if (isVisitFollowUp(v, linkedNote)) counts.followUps++;
    if (isVisitUnpaid(v)) counts.unpaid++;
  }

  return counts;
}

export function describeVisitChanges(
  prev: Visit,
  patch: Partial<Visit>,
  linkedNote?: Note
): string[] {
  const changes: string[] = [];

  if (patch.status !== undefined && patch.status !== prev.status) {
    changes.push(`Status: ${STATUS_LABELS[prev.status]} → ${STATUS_LABELS[patch.status]}`);
  }

  if (patch.amount !== undefined) {
    const prevAmt = round2(getVisitAmount(prev));
    const nextAmt = round2(patch.amount);
    if (prevAmt !== nextAmt) {
      changes.push(`Amount: $${prevAmt.toFixed(2)} → $${nextAmt.toFixed(2)}`);
    }
  }

  if (patch.payment !== undefined && patch.payment !== prev.payment) {
    changes.push(
      `Payment: ${PAYMENT_LABELS[prev.payment] || prev.payment} → ${PAYMENT_LABELS[patch.payment] || patch.payment}`
    );
  }

  if (patch.unpaid !== undefined || patch.paid !== undefined) {
    const prevUnpaid = isVisitUnpaid(prev);
    const nextStatus = patch.status ?? prev.status;
    const nextUnpaid =
      patch.unpaid !== undefined ? patch.unpaid === true : patch.paid === false && nextStatus === 'done';
    if (prevUnpaid !== nextUnpaid) {
      changes.push(`Unpaid: ${prevUnpaid ? 'Yes' : 'No'} → ${nextUnpaid ? 'Yes' : 'No'}`);
    }
  }

  const effectiveStatus = patch.status ?? prev.status;
  if (
    effectiveStatus === 'notDone' &&
    patch.notDoneReason !== undefined &&
    patch.notDoneReason !== prev.notDoneReason
  ) {
    changes.push(`Reason: ${NOT_DONE_REASON_LABELS[patch.notDoneReason] || patch.notDoneReason}`);
  }

  if ('note' in patch) {
    const prevNote = getVisitNoteText(prev, linkedNote);
    const nextNote = (patch.note ?? '').trim();
    if (prevNote !== nextNote) {
      if (!prevNote && nextNote) changes.push('Note added');
      else if (prevNote && !nextNote) changes.push('Note cleared');
      else changes.push('Note edited');
    }
  }

  if (patch.followUp !== undefined) {
    const prevFollowUp = isVisitFollowUp(prev, linkedNote);
    const nextFollowUp = !!patch.followUp;
    if (prevFollowUp !== nextFollowUp) {
      changes.push(`Follow-up: ${prevFollowUp ? 'On' : 'Off'} → ${nextFollowUp ? 'On' : 'Off'}`);
    }
  }

  return changes;
}

export function appendEditHistory(
  existing: VisitEditEntry[] | undefined,
  entry: VisitEditEntry,
  limit = 25
): VisitEditEntry[] {
  const next = [...(existing || []), entry];
  return next.length <= limit ? next : next.slice(next.length - limit);
}

export function formatShortTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatLongDate(dateStr?: string): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const y = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const d = parseInt(match[3], 10);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return dateStr;
  }
  return dt.toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function appendUniqueNoteLine(existing: string | undefined, line: string): string {
  const trimmedLine = line.trim();
  const base = (existing || '').trim();
  if (!trimmedLine) return base;
  if (!base) return trimmedLine;
  const lines = base.split(/\r?\n/).map((s) => s.trim());
  if (lines.includes(trimmedLine)) return base;
  return `${base}\n${trimmedLine}`;
}
