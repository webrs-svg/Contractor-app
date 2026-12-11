import * as XLSX from 'xlsx';
import { Business, Day, Visit } from '../types';
import { dayTotals, round2 } from './totals';

export interface DayExportData {
  day: Day;
  visits: Visit[];
}

export interface ExportContractorResolver {
  getContractorName?: (day: Day) => string;
}

function resolveExportContractorName(day: Day, resolver?: ExportContractorResolver): string {
  if (resolver?.getContractorName) {
    return resolver.getContractorName(day);
  }
  return day.contractorName || day.contractorEmail || 'Default';
}

/**
 * Creates an XLSX WorkBook with Daily Totals, All Visits, Account Invoices,
 * and (when multi-contractor) Contractor Summary sheets.
 */
export function createMonthlyWorkbook(
  daysWithVisits: DayExportData[],
  share: number | ((day: Day) => number) = 0.4,
  contractorResolver?: ExportContractorResolver
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const dailyHeaders = [
    'Date',
    'Round',
    'Contractor',
    'Closed',
    'Jobs Done',
    'Total Jobs',
    'Cash ($)',
    'Transfer ($)',
    'Account ($)',
    'Prepaid ($)',
    'Cheque ($)',
    'Bank Total ($)',
    'Day Total ($)',
    'Share (%)',
    'Contractor Share ($)',
    'Banked ($)',
    'Banked Difference ($)',
    'Notes',
  ];

  let sumCash = 0;
  let sumTransfer = 0;
  let sumAccount = 0;
  let sumPrepaid = 0;
  let sumCheque = 0;
  let sumBank = 0;
  let sumTotal = 0;
  let sumShare = 0;
  let sumBanked = 0;
  let sumJobsDone = 0;
  let sumTotalJobs = 0;

  const dailyRows: (string | number)[][] = [];
  const byContractor = new Map<
    string,
    {
      name: string;
      runs: number;
      jobsDone: number;
      cash: number;
      bank: number;
      total: number;
      payout: number;
    }
  >();

  for (const { day, visits } of daysWithVisits) {
    const dayShare = typeof share === 'function' ? share(day) : share;
    const sharePct = Math.round(dayShare * 100);
    const contractorName = resolveExportContractorName(day, contractorResolver);
    const dt = dayTotals(visits, dayShare, day.bankedAmount);
    const jobsDone = visits.filter((v) => v.status === 'done').length;
    const totalJobs = visits.length;

    sumJobsDone += jobsDone;
    sumTotalJobs += totalJobs;
    sumCash += dt.cash;
    sumTransfer += dt.bankBreakdown.transfer;
    sumAccount += dt.bankBreakdown.account;
    sumPrepaid += dt.bankBreakdown.prepaid;
    sumCheque += dt.bankBreakdown.cheque;
    sumBank += dt.bank;
    sumTotal += dt.total;
    sumShare += dt.contractorShare;
    if (day.bankedAmount != null) {
      sumBanked += day.bankedAmount;
    }

    const existing = byContractor.get(contractorName);
    if (existing) {
      existing.runs += 1;
      existing.jobsDone += jobsDone;
      existing.cash += dt.cash;
      existing.bank += dt.bank;
      existing.total += dt.total;
      existing.payout += dt.contractorShare;
    } else {
      byContractor.set(contractorName, {
        name: contractorName,
        runs: 1,
        jobsDone,
        cash: dt.cash,
        bank: dt.bank,
        total: dt.total,
        payout: dt.contractorShare,
      });
    }

    dailyRows.push([
      day.date,
      day.roundId,
      contractorName,
      day.closed ? 'Yes' : 'No',
      jobsDone,
      totalJobs,
      dt.cash,
      dt.bankBreakdown.transfer,
      dt.bankBreakdown.account,
      dt.bankBreakdown.prepaid,
      dt.bankBreakdown.cheque,
      dt.bank,
      dt.total,
      `${sharePct}%`,
      dt.contractorShare,
      day.bankedAmount != null ? day.bankedAmount : '',
      dt.bankedDifference != null ? dt.bankedDifference : '',
      day.bankedNote ?? '',
    ]);
  }

  const dailyTotalsRow: (string | number)[] = [
    'TOTALS',
    '',
    '',
    '',
    sumJobsDone,
    sumTotalJobs,
    round2(sumCash),
    round2(sumTransfer),
    round2(sumAccount),
    round2(sumPrepaid),
    round2(sumCheque),
    round2(sumBank),
    round2(sumTotal),
    '',
    round2(sumShare),
    round2(sumBanked),
    round2(sumBanked - sumCash),
    '',
  ];

  const dailyData = [dailyHeaders, ...dailyRows, dailyTotalsRow];
  const dailySheet = XLSX.utils.aoa_to_sheet(dailyData);
  XLSX.utils.book_append_sheet(wb, dailySheet, 'Daily Totals');

  const visitHeaders = [
    'Date',
    'Round',
    'Contractor',
    'Business / Job',
    'Group',
    'Order',
    'Status',
    'Reason',
    'Price ($)',
    'Amount ($)',
    'Payment',
    'Extra',
    'Notes',
  ];

  const visitRows: (string | number)[][] = [];
  const accountRows: (string | number)[][] = [];

  for (const { day, visits } of daysWithVisits) {
    const contractorName = resolveExportContractorName(day, contractorResolver);
    for (const v of visits) {
      visitRows.push([
        day.date,
        day.roundId,
        contractorName,
        v.name,
        v.group,
        v.order,
        v.status,
        v.notDoneReason ?? '',
        v.price,
        v.amount,
        v.payment,
        v.isExtra ? 'Yes' : 'No',
        v.note ?? '',
      ]);

      if (v.status === 'done' && v.payment === 'account') {
        accountRows.push([
          day.date,
          day.roundId,
          v.name,
          v.amount,
          v.note ?? '',
        ]);
      }
    }
  }

  const visitSheet = XLSX.utils.aoa_to_sheet([visitHeaders, ...visitRows]);
  XLSX.utils.book_append_sheet(wb, visitSheet, 'All Visits');

  const accountHeaders = ['Date', 'Round', 'Business Name', 'Amount ($)', 'Notes'];
  const accountSheet = XLSX.utils.aoa_to_sheet([accountHeaders, ...accountRows]);
  XLSX.utils.book_append_sheet(wb, accountSheet, 'Account Invoices');

  if (byContractor.size > 1) {
    const contractorHeaders = [
      'Contractor',
      'Runs',
      'Jobs Done',
      'Cash ($)',
      'Bank ($)',
      'Gross Total ($)',
      'Contractor Payout ($)',
      'Business Share ($)',
    ];
    const contractorRows = Array.from(byContractor.values()).map((entry) => {
      const total = round2(entry.total);
      const payout = round2(entry.payout);
      return [
        entry.name,
        entry.runs,
        entry.jobsDone,
        round2(entry.cash),
        round2(entry.bank),
        total,
        payout,
        round2(total - payout),
      ];
    });
    const contractorSheet = XLSX.utils.aoa_to_sheet([contractorHeaders, ...contractorRows]);
    XLSX.utils.book_append_sheet(wb, contractorSheet, 'Contractor Summary');
  }

  return wb;
}

export function exportMonthlyToExcel(
  daysWithVisits: DayExportData[],
  filename: string = 'monthly-summary.xlsx',
  share: number | ((day: Day) => number) = 0.4,
  contractorResolver?: ExportContractorResolver
): void {
  const wb = createMonthlyWorkbook(daysWithVisits, share, contractorResolver);
  XLSX.writeFile(wb, filename);
}

export function createBusinessesWorkbook(businesses: Business[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const headers = [
    'Name',
    'Suburb',
    'Street',
    'Address',
    'Status',
    'Default Payment',
    'Account Cycle',
    'Access Info',
    'Contacts',
    'Permanent Notes',
    'Status Note',
  ];

  const rows = businesses.map((b) => [
    b.name,
    b.suburb,
    b.street ?? '',
    b.address ?? '',
    b.status,
    b.defaultPayment,
    b.accountCycle ?? '',
    b.accessInfo ?? '',
    b.contacts ?? '',
    b.permanentNotes ?? '',
    b.statusNote ?? '',
  ]);

  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Businesses');

  return wb;
}

export function exportBusinessesToExcel(
  businesses: Business[],
  filename: string = 'businesses.xlsx'
): void {
  const wb = createBusinessesWorkbook(businesses);
  XLSX.writeFile(wb, filename);
}

export function createDayWorkbook(
  day: Day,
  visits: Visit[],
  share: number = 0.4,
  contractorResolver?: ExportContractorResolver
): XLSX.WorkBook {
  return createMonthlyWorkbook([{ day, visits }], share, contractorResolver);
}

export function exportDayToExcel(
  day: Day,
  visits: Visit[],
  filename?: string,
  share: number = 0.4,
  contractorResolver?: ExportContractorResolver
): void {
  const actualFilename = filename || `run-${day.date}-${day.roundId}.xlsx`;
  const wb = createDayWorkbook(day, visits, share, contractorResolver);
  XLSX.writeFile(wb, actualFilename);
}

export interface NonCashExportItem {
  date: string;
  roundId: string;
  customer: string;
  suburb?: string;
  method: string;
  docNumber?: string;
  amount: number;
  paid: boolean;
  paidAt?: string;
  note?: string;
}

export function createNonCashPaymentsWorkbook(items: NonCashExportItem[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const headers = [
    'Date',
    'Round',
    'Customer / Business',
    'Suburb',
    'Payment Method',
    'Doc / Invoice #',
    'Amount ($)',
    'Payment Status',
    'Date Received',
    'Notes',
  ];

  let sumAmount = 0;
  let sumPaid = 0;
  let sumUnpaid = 0;

  const rows = items.map((item) => {
    sumAmount += item.amount;
    if (item.paid) {
      sumPaid += item.amount;
    } else {
      sumUnpaid += item.amount;
    }

    return [
      item.date,
      item.roundId,
      item.customer,
      item.suburb || '',
      item.method.toUpperCase(),
      item.docNumber || '',
      item.amount,
      item.paid ? 'PAID' : 'UNPAID',
      item.paidAt || '',
      item.note || '',
    ];
  });

  const summaryRow = [
    'TOTALS',
    '',
    `${items.length} Jobs`,
    '',
    '',
    '',
    round2(sumAmount),
    `Paid: $${round2(sumPaid).toFixed(2)} | Unpaid: $${round2(sumUnpaid).toFixed(2)}`,
    '',
    '',
  ];

  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows, summaryRow]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Non-Cash Payments');
  return wb;
}

export function exportNonCashPaymentsToExcel(
  items: NonCashExportItem[],
  filename: string = 'non-cash-payments.xlsx'
): void {
  const wb = createNonCashPaymentsWorkbook(items);
  XLSX.writeFile(wb, filename);
}

export interface PendingExportItem {
  date: string;
  round: string;
  customer: string;
  suburb?: string;
  amount: number;
  paymentMethod: string;
  docNumber?: string;
  note?: string;
  status: 'Pending' | 'Solved';
  solvedAt?: string;
}

export function createPendingWorkbook(items: PendingExportItem[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const headers = [
    'Date',
    'Round',
    'Customer / Business',
    'Suburb',
    'Amount ($)',
    'Payment Method',
    'Doc / Invoice #',
    'Status',
    'Date Solved',
    'Notes',
  ];

  let sumAmount = 0;
  const rows = items.map((item) => {
    sumAmount += item.amount;
    return [
      item.date,
      item.round,
      item.customer,
      item.suburb || '',
      item.amount,
      item.paymentMethod.toUpperCase(),
      item.docNumber || '',
      item.status,
      item.solvedAt || '',
      item.note || '',
    ];
  });

  const summaryRow = [
    'TOTAL',
    '',
    `${items.length} Jobs`,
    '',
    round2(sumAmount),
    '',
    '',
    '',
    '',
    '',
  ];

  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows, summaryRow]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Pending Jobs');
  return wb;
}

export function exportPendingToExcel(
  items: PendingExportItem[],
  filename: string = 'pending-unpaid-jobs.xlsx'
): void {
  const wb = createPendingWorkbook(items);
  XLSX.writeFile(wb, filename);
}
