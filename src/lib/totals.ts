import { Day, PaymentType, Settings, Visit } from '../types';
import { resolveDayContractorEmail, resolveDayContractorName, resolveDayShare } from './users';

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
  daysCount: number;
}

export interface ContractorAggregate {
  contractorEmail: string;
  contractorName: string;
  daysCount: number;
  completedVisitsCount: number;
  cash: number;
  bank: number;
  total: number;
  contractorShare: number;
  businessShare: number;
  sharePercents: number[];
}

/**
 * Half-away-from-zero rounding to 2 decimal places for financial calculations.
 */
export function round2(n: number): number {
  if (n === 0) return 0;
  const sign = n < 0 ? -1 : 1;
  return (Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100) * sign;
}

/**
 * Returns the monetary amount for a visit (amount if present, else price).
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
 * Calculates daily financial and operational totals from a list of visits.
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
  const bankedDifference = banked == null ? null : round2(banked - cash);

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
    daysCount: daysWithVisits.length,
  };
}

/**
 * Aggregates per-contractor totals across a list of days using each day's effective share.
 */
export function aggregateContractorTotals(
  daysWithVisits: { day: Day; visits: Visit[] }[],
  settings?: Settings | null
): ContractorAggregate[] {
  const map = new Map<
    string,
    {
      contractorEmail: string;
      contractorName: string;
      daysCount: number;
      completedVisitsCount: number;
      cash: number;
      bank: number;
      total: number;
      contractorShare: number;
      sharePercentsSet: Set<number>;
    }
  >();

  for (const { day, visits } of daysWithVisits) {
    const email = resolveDayContractorEmail(day, settings);
    const name = resolveDayContractorName(day, settings);
    const share = resolveDayShare(day, settings);
    const sharePct = Math.round(share * 100);
    const dt = dayTotals(visits, share, day.bankedAmount);
    const doneCount = visits.filter((v) => v.status === 'done').length;

    const existing = map.get(email);
    if (existing) {
      existing.daysCount += 1;
      existing.completedVisitsCount += doneCount;
      existing.cash += dt.cash;
      existing.bank += dt.bank;
      existing.total += dt.total;
      existing.contractorShare += dt.contractorShare;
      existing.sharePercentsSet.add(sharePct);
    } else {
      map.set(email, {
        contractorEmail: email,
        contractorName: name,
        daysCount: 1,
        completedVisitsCount: doneCount,
        cash: dt.cash,
        bank: dt.bank,
        total: dt.total,
        contractorShare: dt.contractorShare,
        sharePercentsSet: new Set([sharePct]),
      });
    }
  }

  return Array.from(map.values())
    .map((entry) => {
      const cash = round2(entry.cash);
      const bank = round2(entry.bank);
      const total = round2(entry.total);
      const contractorShare = round2(entry.contractorShare);
      const businessShare = round2(total - contractorShare);
      const sharePercents = Array.from(entry.sharePercentsSet).sort((a, b) => a - b);
      return {
        contractorEmail: entry.contractorEmail,
        contractorName: entry.contractorName,
        daysCount: entry.daysCount,
        completedVisitsCount: entry.completedVisitsCount,
        cash,
        bank,
        total,
        contractorShare,
        businessShare,
        sharePercents,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/**
 * Determines whether a logged Day has any actual field activity or work recorded.
 */
export function hasDayActivity(
  day: Day | null | undefined,
  visits: Visit[] | null | undefined
): boolean {
  if (!day && (!visits || visits.length === 0)) {
    return false;
  }

  if (day) {
    if (
      day.closed ||
      (typeof day.bankedAmount === 'number' && day.bankedAmount > 0) ||
      (typeof day.bankedNote === 'string' && day.bankedNote.trim().length > 0)
    ) {
      return true;
    }
  }

  if (visits && visits.length > 0) {
    for (const v of visits) {
      if (
        v.status === 'done' ||
        v.status === 'notDone' ||
        v.isExtra ||
        (typeof v.note === 'string' && v.note.trim().length > 0) ||
        v.paid != null ||
        v.unpaid != null ||
        v.emailStatus === 'sent' ||
        v.emailStatus === 'error' ||
        (typeof v.docNumber === 'string' && v.docNumber.trim().length > 0) ||
        (typeof v.amount === 'number' && typeof v.price === 'number' && v.amount !== v.price)
      ) {
        return true;
      }
    }
  }

  return false;
}

export interface QuickDonePatch {
  status: 'done';
  amount: number;
  payment: PaymentType;
  paid: boolean;
  unpaid: boolean;
  paidAt: number | undefined;
}

export function buildQuickDonePatch(visit: Visit, now: number = Date.now()): QuickDonePatch {
  const nextAmount = typeof visit.amount === 'number' ? visit.amount : visit.price;
  const nextPayment: PaymentType = visit.payment || 'cash';
  const isAccount = nextPayment === 'account';
  const shouldBeUnpaid = (isAccount && visit.paid !== true) || visit.unpaid === true;
  return {
    status: 'done',
    amount: nextAmount,
    payment: nextPayment,
    paid: !shouldBeUnpaid,
    unpaid: shouldBeUnpaid,
    paidAt: shouldBeUnpaid ? undefined : now,
  };
}

