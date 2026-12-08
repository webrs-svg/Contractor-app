import { Day, Visit } from '../types';

export interface BankBreakdown {
  transfer: number;
  account: number;
  prepaid: number;
  cheque: number;
}

export interface DayTotals {
  total: number;
  cash: number;
  bank: number;
  bankBreakdown: BankBreakdown;
  contractorShare: number;
  bankedDifference: number | null;
  onAccountList: Visit[];
  notDoneList: Visit[];
}

export interface MonthTotals {
  total: number;
  cash: number;
  bank: number;
  bankBreakdown: BankBreakdown;
  contractorShare: number;
  banked: number;
  bankedDifference: number;
  completedVisitsCount: number;
  notDoneVisitsCount: number;
}

/**
 * Rounds a number to two decimal places.
 * Handles floating-point quirks and negative numbers accurately.
 */
export function round2(n: number): number {
  if (n === 0) return 0;
  const sign = n < 0 ? -1 : 1;
  return (Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100) * sign;
}

/**
 * Helper to extract visit monetary amount.
 * Prefers `v.amount` if defined, otherwise falls back to `v.price`.
 */
export function getVisitAmount(v: Visit): number {
  if (typeof v.amount === 'number' && !Number.isNaN(v.amount)) {
    return v.amount;
  }
  if (typeof v.price === 'number' && !Number.isNaN(v.price)) {
    return v.price;
  }
  return 0;
}

/**
 * Calculates day totals for a given list of visits, contractor share, and banked amount.
 * - done visits only count towards day total (not pending, not notDone).
 * - all payment types (cash, transfer, account, prepaid, cheque) done on the day count towards the day total.
 * - cash = sum of done visits where payment === 'cash'.
 * - bankBreakdown = { transfer, account, prepaid, cheque } where payment is that type.
 * - bank = sum of bankBreakdown.
 * - total = cash + bank.
 * - contractorShare = round2(total * share).
 * - onAccountList = done visits where payment === 'account'.
 * - notDoneList = visits where status === 'notDone'.
 * - bankedDifference = banked == null ? null : round2(banked - cash).
 */
export function dayTotals(
  visits: Visit[],
  share: number,
  banked?: number | null
): DayTotals {
  let cashRaw = 0;
  let transferRaw = 0;
  let accountRaw = 0;
  let prepaidRaw = 0;
  let chequeRaw = 0;

  const onAccountList: Visit[] = [];
  const notDoneList: Visit[] = [];

  for (const v of visits) {
    if (v.status === 'notDone') {
      notDoneList.push(v);
    }

    if (v.status === 'done') {
      const amt = getVisitAmount(v);
      switch (v.payment) {
        case 'cash':
          cashRaw += amt;
          break;
        case 'transfer':
          transferRaw += amt;
          break;
        case 'account':
          accountRaw += amt;
          onAccountList.push(v);
          break;
        case 'prepaid':
          prepaidRaw += amt;
          break;
        case 'cheque':
          chequeRaw += amt;
          break;
      }
    }
  }

  const cash = round2(cashRaw);
  const bankBreakdown: BankBreakdown = {
    transfer: round2(transferRaw),
    account: round2(accountRaw),
    prepaid: round2(prepaidRaw),
    cheque: round2(chequeRaw),
  };
  const bank = round2(
    bankBreakdown.transfer +
      bankBreakdown.account +
      bankBreakdown.prepaid +
      bankBreakdown.cheque
  );
  const total = round2(cash + bank);
  const contractorShare = round2(total * share);
  const bankedDifference =
    banked == null ? null : round2(banked - cash);

  return {
    total,
    cash,
    bank,
    bankBreakdown,
    contractorShare,
    bankedDifference,
    onAccountList,
    notDoneList,
  };
}

/**
 * Aggregates dayTotals across a list of days in a month.
 */
export function monthTotals(
  daysWithVisits: { day: { bankedAmount?: number }; visits: Visit[] }[],
  share: number
): MonthTotals {
  let cashRaw = 0;
  let bankRaw = 0;
  let totalRaw = 0;
  let contractorShareRaw = 0;
  let bankedRaw = 0;
  let transferRaw = 0;
  let accountRaw = 0;
  let prepaidRaw = 0;
  let chequeRaw = 0;
  let completedCount = 0;
  let notDoneCount = 0;

  for (const { day, visits } of daysWithVisits) {
    const dt = dayTotals(visits, share, day.bankedAmount);
    cashRaw += dt.cash;
    bankRaw += dt.bank;
    totalRaw += dt.total;
    contractorShareRaw += dt.contractorShare;
    transferRaw += dt.bankBreakdown.transfer;
    accountRaw += dt.bankBreakdown.account;
    prepaidRaw += dt.bankBreakdown.prepaid;
    chequeRaw += dt.bankBreakdown.cheque;
    bankedRaw += day.bankedAmount ?? 0;

    for (const v of visits) {
      if (v.status === 'done') completedCount++;
      else if (v.status === 'notDone') notDoneCount++;
    }
  }

  const cash = round2(cashRaw);
  const bankBreakdown: BankBreakdown = {
    transfer: round2(transferRaw),
    account: round2(accountRaw),
    prepaid: round2(prepaidRaw),
    cheque: round2(chequeRaw),
  };
  const bank = round2(bankRaw);
  const total = round2(totalRaw);
  const contractorShare = round2(contractorShareRaw);
  const banked = round2(bankedRaw);
  const bankedDifference = round2(banked - cash);

  return {
    total,
    cash,
    bank,
    bankBreakdown,
    contractorShare,
    banked,
    bankedDifference,
    completedVisitsCount: completedCount,
    notDoneVisitsCount: notDoneCount,
  };
}

/**
 * Determines whether a day run has any recorded activity.
 * A run is considered to have activity if:
 * - At least one visit has been marked done or notDone (status !== 'pending')
 * - Any extra visit was added to the run (v.isExtra === true)
 * - Any visit amount was modified from its original price
 * - Any visit has a note, payment status, email status, or document number
 * - The day was closed (day.closed === true)
 * - Banked amount or banked note was recorded
 */
export function hasDayActivity(
  day?: Partial<Day> | null,
  visits?: Visit[] | null
): boolean {
  if (!day && (!visits || visits.length === 0)) return false;

  if (day) {
    if (day.closed) return true;
    if (typeof day.bankedAmount === 'number' && day.bankedAmount > 0) return true;
    if (typeof day.bankedNote === 'string' && day.bankedNote.trim().length > 0) return true;
  }

  if (visits && visits.length > 0) {
    for (const v of visits) {
      if (v.status === 'done' || v.status === 'notDone') return true;
      if (v.isExtra) return true;
      if (typeof v.note === 'string' && v.note.trim().length > 0) return true;
      if (v.paid != null || v.unpaid != null) return true;
      if (v.emailStatus === 'sent' || v.emailStatus === 'error') return true;
      if (typeof v.docNumber === 'string' && v.docNumber.trim().length > 0) return true;
      if (typeof v.amount === 'number' && typeof v.price === 'number' && v.amount !== v.price) return true;
    }
  }

  return false;
}
