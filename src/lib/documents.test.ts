import { describe, it, expect } from 'vitest';
import {
  docTypeFor,
  parseEmails,
  escapeHtml,
  getLocalDateString,
  isUnpaidCashVisit,
  formatDisplayDate,
  addDays,
  buildDocument,
  renderEmailSubject,
  renderEmailHtml,
  renderEmailText,
} from './documents';
import { renderPdfBase64, renderPdfBlob } from './pdf';
import { Business, InvoiceProfile, Visit, DocumentData } from '../types';

const mockProfile: InvoiceProfile = {
  tradingName: "Sutton's Window Cleaning",
  abn: '12 345 678 901',
  address: '123 High Street, Sydney NSW 2000',
  phone: '0400 123 456',
  senderEmail: 'accounts@suttonswindows.com.au',
  bankName: 'Commonwealth Bank',
  bsb: '062-000',
  accountNumber: '12345678',
  accountName: "Sutton's Window Cleaning",
  paymentTermsDays: 7,
};

const mockBusiness: Business = {
  id: 'biz-1',
  name: "Joe's Cafe",
  suburb: 'Castle Hill',
  street: '10 Main Rd',
  address: '10 Main Rd, Castle Hill NSW 2154',
  defaultPayment: 'transfer',
  accountCycle: 'End of month',
  email: 'joe@cafe.com.au, accounts@cafe.com.au',
  status: 'active',
  updatedAt: Date.now(),
  updatedBy: 'tester',
};

const mockVisit: Visit = {
  id: 'vis-1',
  businessId: 'biz-1',
  name: "Joe's Cafe",
  order: 1,
  group: 'Town Centre',
  price: 55.0,
  amount: 55.0,
  status: 'done',
  payment: 'transfer',
  isExtra: false,
  note: 'Front shop windows',
  updatedBy: 'tester',
  updatedAt: Date.now(),
};

describe('docTypeFor', () => {
  it('returns receipt for cash and prepaid', () => {
    expect(docTypeFor('cash')).toBe('receipt');
    expect(docTypeFor('prepaid')).toBe('receipt');
  });

  it('returns invoice for transfer, account, and cheque', () => {
    expect(docTypeFor('transfer')).toBe('invoice');
    expect(docTypeFor('account')).toBe('invoice');
    expect(docTypeFor('cheque')).toBe('invoice');
  });
});

describe('parseEmails', () => {
  it('returns empty array for empty, undefined, or invalid input', () => {
    expect(parseEmails()).toEqual([]);
    expect(parseEmails(undefined)).toEqual([]);
    expect(parseEmails('')).toEqual([]);
    expect(parseEmails('   ')).toEqual([]);
    expect(parseEmails('not-an-email, another-bad-one')).toEqual([]);
  });

  it('splits on comma, semicolon, and whitespace', () => {
    const input = 'alice@example.com, bob@example.com; charlie@example.com  dana@example.com\neve@example.com';
    const result = parseEmails(input);
    expect(result).toEqual([
      'alice@example.com',
      'bob@example.com',
      'charlie@example.com',
      'dana@example.com',
      'eve@example.com',
    ]);
  });

  it('trims whitespace and validates email format', () => {
    const input = '  clean@example.com ,  invalid-email ; good.user+tag@domain.co.uk ';
    const result = parseEmails(input);
    expect(result).toEqual(['clean@example.com', 'good.user+tag@domain.co.uk']);
  });

  it('deduplicates emails case-insensitively', () => {
    const input = 'test@example.com, TEST@example.com; Test@Example.Com';
    const result = parseEmails(input);
    expect(result).toEqual(['test@example.com']);
  });
});

describe('escapeHtml', () => {
  it('escapes &, <, >, ", and \'', () => {
    const raw = `Tom & Jerry <script>alert("XSS")</script> 'test'`;
    const escaped = escapeHtml(raw);
    expect(escaped).toBe('Tom &amp; Jerry &lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt; &#39;test&#39;');
  });

  it('handles null, undefined, and non-strings', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(123)).toBe('123');
  });
});

describe('getLocalDateString', () => {
  it('returns YYYY-MM-DD matching local calendar year, month, and day', () => {
    expect(getLocalDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(getLocalDateString(new Date(2026, 10, 24))).toBe('2026-11-24');
    expect(getLocalDateString(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
    expect(getLocalDateString(new Date(2026, 0, 1, 0, 5, 0))).toBe('2026-01-01');
  });

  it('defaults to the current local date when no date argument is passed', () => {
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    expect(getLocalDateString()).toBe(expected);
  });
});

describe('isUnpaidCashVisit', () => {
  it('returns true for cash visits with unpaid: true or paid: false', () => {
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'cash', unpaid: true })).toBe(true);
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'cash', paid: false })).toBe(true);
    expect(
      isUnpaidCashVisit({ ...mockVisit, payment: 'cash', unpaid: true, paid: false })
    ).toBe(true);
  });

  it('returns false for paid cash visits', () => {
    expect(
      isUnpaidCashVisit({ ...mockVisit, payment: 'cash', paid: true, unpaid: false })
    ).toBe(false);
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'cash', paid: true })).toBe(false);
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'cash' })).toBe(false);
  });

  it('returns false for non-cash visits even when unpaid: true or paid: false', () => {
    expect(
      isUnpaidCashVisit({ ...mockVisit, payment: 'transfer', unpaid: true, paid: false })
    ).toBe(false);
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'account', unpaid: true })).toBe(false);
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'cheque', unpaid: true })).toBe(false);
    expect(isUnpaidCashVisit({ ...mockVisit, payment: 'prepaid', unpaid: true })).toBe(false);
  });
});

describe('Date formatting and due date calculation', () => {
  it('formats dates in "14 Oct 2026" format', () => {
    expect(formatDisplayDate('2026-10-14')).toBe('14 Oct 2026');
    expect(formatDisplayDate('2026-07-06')).toBe('6 Jul 2026');
    expect(formatDisplayDate('2026-01-01')).toBe('1 Jan 2026');
  });

  it('adds days correctly across month boundaries and leap years', () => {
    expect(addDays('2026-10-14', 7)).toBe('2026-10-21');
    expect(addDays('2026-10-14', 14)).toBe('2026-10-28');
    expect(addDays('2026-10-25', 10)).toBe('2026-11-04');
    expect(addDays('2026-12-25', 10)).toBe('2027-01-04');
    expect(addDays('2026-10-14', 0)).toBe('2026-10-14');
  });
});

describe('buildDocument', () => {
  it('builds an invoice document with dueDate calculated from paymentTermsDays', () => {
    const doc = buildDocument({
      visit: mockVisit,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0043',
    });

    expect(doc.type).toBe('invoice');
    expect(doc.number).toBe('INV-0043');
    expect(doc.issueDate).toBe('2026-10-14');
    expect(doc.dueDate).toBe('2026-10-21');
    expect(doc.total).toBe(55.0);
    expect(doc.customer.name).toBe("Joe's Cafe");
    expect(doc.customer.address).toBe('10 Main Rd, Castle Hill NSW 2154');
    expect(doc.customer.email).toEqual(['joe@cafe.com.au', 'accounts@cafe.com.au']);
    expect(doc.accountCycle).toBe('End of month');
    expect(doc.lines).toHaveLength(1);
    expect(doc.lines[0].description).toBe('Front shop windows');
    expect(doc.lines[0].amount).toBe(55.0);
  });

  it('builds a receipt document without dueDate for cash/prepaid', () => {
    const cashVisit: Visit = {
      ...mockVisit,
      payment: 'cash',
      amount: 40.0,
      note: undefined,
    };
    const doc = buildDocument({
      visit: cashVisit,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'REC-0108',
    });

    expect(doc.type).toBe('receipt');
    expect(doc.number).toBe('REC-0108');
    expect(doc.dueDate).toBeUndefined();
    expect(doc.total).toBe(40.0);
    expect(doc.lines[0].description).toBe('Window cleaning');
  });

  it('uses jobDescription from visit if present', () => {
    const visitWithJobDesc = {
      ...mockVisit,
      note: undefined,
      jobDescription: 'Exterior glass & balustrades',
    } as any;

    const doc = buildDocument({
      visit: visitWithJobDesc,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0001',
    });

    expect(doc.lines[0].description).toBe('Exterior glass & balustrades');
  });

  it('uses visit name if distinct from business name and no note/jobDesc', () => {
    const visitCustomName: Visit = {
      ...mockVisit,
      name: 'Secondary Showroom',
      note: undefined,
    };

    const doc = buildDocument({
      visit: visitCustomName,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0002',
    });

    expect(doc.lines[0].description).toBe('Secondary Showroom');
  });

  it('falls back gracefully when business is null', () => {
    const standaloneVisit: Visit = {
      ...mockVisit,
      businessId: undefined,
      name: 'Adhoc Client',
      note: undefined,
      emailTo: 'adhoc@example.com',
    };

    const doc = buildDocument({
      visit: standaloneVisit,
      business: null,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0099',
    });

    expect(doc.customer.name).toBe('Adhoc Client');
    expect(doc.customer.address).toBeUndefined();
    expect(doc.customer.email).toEqual(['adhoc@example.com']);
  });

  it('returns type invoice (never receipt) for unpaid cash visits even with stale docType', () => {
    const unpaidFlagCash: Visit = {
      ...mockVisit,
      payment: 'cash',
      unpaid: true,
      docType: 'receipt',
    };
    const paidFalseCash: Visit = {
      ...mockVisit,
      payment: 'cash',
      paid: false,
      docType: 'receipt',
    };

    const docFromUnpaidFlag = buildDocument({
      visit: unpaidFlagCash,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0100',
    });
    const docFromPaidFalse = buildDocument({
      visit: paidFalseCash,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0101',
    });

    expect(docFromUnpaidFlag.type).toBe('invoice');
    expect(docFromUnpaidFlag.dueDate).toBe('2026-10-21');
    expect(docFromPaidFalse.type).toBe('invoice');
    expect(docFromPaidFalse.dueDate).toBe('2026-10-21');
  });

  it('returns type receipt for a paid cash visit', () => {
    const paidCashVisit: Visit = {
      ...mockVisit,
      payment: 'cash',
      paid: true,
      unpaid: false,
    };

    const doc = buildDocument({
      visit: paidCashVisit,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'REC-0110',
    });

    expect(doc.type).toBe('receipt');
    expect(doc.dueDate).toBeUndefined();
  });

  it('recomputes type invoice when payment is transfer even if visit.docType was receipt', () => {
    const staleReceiptTransfer: Visit = {
      ...mockVisit,
      payment: 'transfer',
      docType: 'receipt',
    };

    const doc = buildDocument({
      visit: staleReceiptTransfer,
      business: mockBusiness,
      profile: mockProfile,
      date: '2026-10-14',
      docNumber: 'INV-0102',
    });

    expect(doc.type).toBe('invoice');
    expect(doc.dueDate).toBe('2026-10-21');
  });
});

describe('renderEmailSubject', () => {
  it('renders invoice subject in expected format', () => {
    const doc: DocumentData = {
      type: 'invoice',
      number: 'INV-0043',
      issueDate: '2026-10-14',
      dueDate: '2026-10-21',
      seller: mockProfile,
      customer: { name: "Joe's Cafe", email: [] },
      lines: [{ description: 'Window cleaning', amount: 55.0 }],
      total: 55.0,
      paymentMethod: 'transfer',
    };

    expect(renderEmailSubject(doc)).toBe("Invoice INV-0043 - Sutton's Window Cleaning - 14 Oct 2026");
  });

  it('renders receipt subject in expected format', () => {
    const doc: DocumentData = {
      type: 'receipt',
      number: 'REC-0108',
      issueDate: '2026-10-14',
      seller: mockProfile,
      customer: { name: "Joe's Cafe", email: [] },
      lines: [{ description: 'Window cleaning', amount: 55.0 }],
      total: 55.0,
      paymentMethod: 'cash',
    };

    expect(renderEmailSubject(doc)).toBe("Receipt REC-0108 - Sutton's Window Cleaning - 14 Oct 2026");
  });
});

describe('renderEmailHtml and renderEmailText', () => {
  const invoiceDoc = buildDocument({
    visit: mockVisit,
    business: mockBusiness,
    profile: mockProfile,
    date: '2026-10-14',
    docNumber: 'INV-0043',
  });

  const receiptDoc = buildDocument({
    visit: { ...mockVisit, payment: 'cash' },
    business: mockBusiness,
    profile: mockProfile,
    date: '2026-10-14',
    docNumber: 'REC-0108',
  });

  const prepaidReceiptDoc = buildDocument({
    visit: { ...mockVisit, payment: 'prepaid' },
    business: mockBusiness,
    profile: mockProfile,
    date: '2026-10-14',
    docNumber: 'REC-0109',
  });

  it('receipt HTML clearly displays PAID status', () => {
    const cashHtml = renderEmailHtml(receiptDoc);
    expect(cashHtml).toContain('PAID - Cash');
    expect(cashHtml).toContain('RECEIPT');

    const prepaidHtml = renderEmailHtml(prepaidReceiptDoc);
    expect(prepaidHtml).toContain('PAID - Prepaid');
  });

  it('invoice HTML clearly displays Amount Due, Due Date, and Bank Details', () => {
    const html = renderEmailHtml(invoiceDoc);
    expect(html).toContain('INVOICE');
    expect(html).toContain('Amount Due:');
    expect(html).toContain('$55.00');
    expect(html).toContain('Due Date:');
    expect(html).toContain('21 Oct 2026');
    expect(html).toContain('Commonwealth Bank');
    expect(html).toContain('062-000');
    expect(html).toContain('12345678');
    expect(html).toContain('Sutton&#39;s Window Cleaning');
    expect(html).toContain('INV-0043');
    expect(html).toContain('End of month'); // Account cycle
  });

  it('escapes user input in rendered HTML to prevent XSS', () => {
    const maliciousDoc: DocumentData = {
      ...invoiceDoc,
      customer: {
        name: '<img src=x onerror=alert(1)>',
        address: '<script>alert("hack")</script>',
        email: ['bad<tag>@example.com'],
      },
      lines: [
        {
          description: '<b>Heavy scrub</b> & polish',
          amount: 55.0,
        },
      ],
    };

    const html = renderEmailHtml(maliciousDoc);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
    expect(html).toContain('&lt;b&gt;Heavy scrub&lt;/b&gt; &amp; polish');
  });

  it('CRITICAL: does NOT show GST anywhere in HTML or text', () => {
    const invoiceHtml = renderEmailHtml(invoiceDoc);
    const receiptHtml = renderEmailHtml(receiptDoc);
    const invoiceText = renderEmailText(invoiceDoc);
    const receiptText = renderEmailText(receiptDoc);

    // Ensure GST is not present anywhere in HTML or text output
    expect(invoiceHtml).not.toMatch(/\bgst\b/i);
    expect(receiptHtml).not.toMatch(/\bgst\b/i);
    expect(invoiceText).not.toMatch(/\bgst\b/i);
    expect(receiptText).not.toMatch(/\bgst\b/i);

    // Ensure not called "TAX INVOICE"
    expect(invoiceHtml).not.toMatch(/tax invoice/i);
    expect(receiptHtml).not.toMatch(/tax invoice/i);
    expect(invoiceText).not.toMatch(/tax invoice/i);
    expect(receiptText).not.toMatch(/tax invoice/i);
  });

  it('renders plain-text fallback with all details', () => {
    const text = renderEmailText(invoiceDoc);
    expect(text).toContain('INVOICE: INV-0043');
    expect(text).toContain('Date: 14 Oct 2026');
    expect(text).toContain('Due Date: 21 Oct 2026');
    expect(text).toContain('AMOUNT DUE: $55.00');
    expect(text).toContain('Commonwealth Bank');
    expect(text).toContain('062-000');
    expect(text).toContain('Reference:      INV-0043');
    expect(text).toContain('Billing cycle:  End of month');

    const receiptText = renderEmailText(receiptDoc);
    expect(receiptText).toContain('RECEIPT: REC-0108');
    expect(receiptText).toContain('STATUS: PAID - Cash');
  });
});

describe('PDF generation (renderPdfBase64 & renderPdfBlob)', () => {
  const invoiceDoc = buildDocument({
    visit: mockVisit,
    business: mockBusiness,
    profile: mockProfile,
    date: '2026-10-14',
    docNumber: 'INV-0043',
  });

  const receiptDoc = buildDocument({
    visit: { ...mockVisit, payment: 'cash' },
    business: mockBusiness,
    profile: mockProfile,
    date: '2026-10-14',
    docNumber: 'REC-0108',
  });

  it('renders valid PDF base64 without data URI prefix for invoice', async () => {
    const base64 = await renderPdfBase64(invoiceDoc);
    expect(typeof base64).toBe('string');
    expect(base64.length).toBeGreaterThan(100);
    expect(base64.startsWith('data:')).toBe(false);

    // Decode base64 header and verify it starts with %PDF-
    const decodedPrefix = Buffer.from(base64.substring(0, 40), 'base64').toString('latin1');
    expect(decodedPrefix).toContain('%PDF-');
  });

  it('renders valid PDF base64 without data URI prefix for receipt', async () => {
    const base64 = await renderPdfBase64(receiptDoc);
    expect(typeof base64).toBe('string');
    expect(base64.length).toBeGreaterThan(100);
    expect(base64.startsWith('data:')).toBe(false);

    const decodedPrefix = Buffer.from(base64.substring(0, 40), 'base64').toString('latin1');
    expect(decodedPrefix).toContain('%PDF-');
  });

  it('renders valid PDF Blob for browser preview', async () => {
    const blob = await renderPdfBlob(invoiceDoc);
    expect(blob).toBeDefined();
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(100);
  });

  it('CRITICAL: generated PDF does not contain GST or TAX INVOICE', async () => {
    const invoiceBase64 = await renderPdfBase64(invoiceDoc);
    const receiptBase64 = await renderPdfBase64(receiptDoc);

    const invoiceRaw = Buffer.from(invoiceBase64, 'base64').toString('latin1');
    const receiptRaw = Buffer.from(receiptBase64, 'base64').toString('latin1');

    expect(invoiceRaw).not.toMatch(/\bGST\b/);
    expect(invoiceRaw).not.toMatch(/TAX INVOICE/);
    expect(receiptRaw).not.toMatch(/\bGST\b/);
    expect(receiptRaw).not.toMatch(/TAX INVOICE/);
  });
});
