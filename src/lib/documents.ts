import { Business, DocType, DocumentData, InvoiceProfile, PaymentType, Visit } from '../types';

/**
 * Escapes characters with special meaning in HTML to prevent XSS / injection.
 */
export function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Returns local date in YYYY-MM-DD format (avoids UTC off-by-one-day drift).
 */
export function getLocalDateString(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns true if the visit is a cash job marked unpaid (or not paid).
 */
export function isUnpaidCashVisit(visit: Visit): boolean {
  return visit.payment === 'cash' && (visit.unpaid === true || visit.paid === false);
}

/**
 * Determines document type based on payment method:
 * - cash, prepaid -> receipt
 * - transfer, account, cheque -> invoice
 */
export function docTypeFor(payment: PaymentType): DocType {
  switch (payment) {
    case 'cash':
    case 'prepaid':
      return 'receipt';
    case 'transfer':
    case 'account':
    case 'cheque':
      return 'invoice';
    default:
      return 'invoice';
  }
}

/**
 * Splits on comma, semicolon, whitespace; trims, validates standard email format, deduplicates.
 */
export function parseEmails(s?: string | null): string[] {
  if (!s || typeof s !== 'string') return [];
  const tokens = s.split(/[\s,;]+/);
  const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z0-9]{2,}$/;
  const result: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    if (emailRegex.test(trimmed)) {
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        result.push(lower);
      }
    }
  }
  return result;
}

/**
 * Formats a date string (YYYY-MM-DD or parseable date) as "14 Oct 2026".
 */
export function formatDisplayDate(dateStr: string | Date): string {
  if (!dateStr) return '';
  let d: Date;
  if (dateStr instanceof Date) {
    d = dateStr;
  } else if (typeof dateStr === 'string') {
    const parts = dateStr.split('-').map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      d = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      d = new Date(dateStr);
    }
  } else {
    d = new Date(dateStr);
  }

  if (Number.isNaN(d.getTime())) {
    return String(dateStr);
  }

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = d.getDate();
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Adds a given number of days to a date string (YYYY-MM-DD) and returns the new date string (YYYY-MM-DD).
 */
export function addDays(dateStr: string, days: number): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  let d: Date;
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    d = new Date(parts[0], parts[1] - 1, parts[2]);
  } else {
    d = new Date(dateStr);
  }
  if (Number.isNaN(d.getTime())) {
    return dateStr;
  }
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Helper to resolve line item description from visit and business.
 */
function resolveLineDescription(visit: Visit, business?: Business | null): string {
  const jobDesc = visit.jobDescription;
  if (typeof jobDesc === 'string' && jobDesc.trim()) {
    return jobDesc.trim();
  }
  if (visit.note && visit.note.trim()) {
    return visit.note.trim();
  }
  if (visit.name && visit.name.trim()) {
    if (business && business.name && visit.name.trim().toLowerCase() === business.name.trim().toLowerCase()) {
      return 'Window cleaning';
    }
    return visit.name.trim();
  }
  return 'Window cleaning';
}

export interface BuildDocumentInput {
  visit: Visit;
  business?: Business | null;
  profile: InvoiceProfile;
  date: string;
  docNumber: string;
}

/**
 * Builds DocumentData from visit, business, invoice profile, date, and docNumber.
 */
export function buildDocument(input: BuildDocumentInput): DocumentData {
  const { visit, business, profile, date, docNumber } = input;
  const expectedType = isUnpaidCashVisit(visit) ? 'invoice' : docTypeFor(visit.payment);
  const docType: DocType = isUnpaidCashVisit(visit)
    ? 'invoice'
    : visit.docType === expectedType
    ? visit.docType
    : expectedType;

  const lineDescription = resolveLineDescription(visit, business);

  const amount =
    typeof visit.amount === 'number' && !Number.isNaN(visit.amount)
      ? visit.amount
      : typeof visit.price === 'number' && !Number.isNaN(visit.price)
      ? visit.price
      : 0;

  const customerName = business?.name?.trim() || visit.name?.trim() || 'Customer';

  let customerAddress = business?.address?.trim();
  if (!customerAddress && business) {
    const parts = [business.street?.trim(), business.suburb?.trim()].filter(Boolean);
    if (parts.length > 0) {
      customerAddress = parts.join(', ');
    }
  }

  const emailSource = business?.email && business.email.trim() ? business.email : visit.emailTo;
  const customerEmails = parseEmails(emailSource);

  const dueDate = docType === 'invoice' ? addDays(date, profile.paymentTermsDays ?? 0) : undefined;

  return {
    type: docType,
    number: docNumber,
    issueDate: date,
    dueDate,
    seller: profile,
    customer: {
      name: customerName,
      address: customerAddress || undefined,
      email: customerEmails,
    },
    lines: [
      {
        description: lineDescription,
        amount,
      },
    ],
    total: amount,
    paymentMethod: visit.payment,
    accountCycle: business?.accountCycle?.trim() || undefined,
  };
}

/**
 * Renders subject line for invoice / receipt emails.
 * e.g. "Invoice INV-0043 - Sutton's Window Cleaning - 14 Oct 2026"
 */
export function renderEmailSubject(doc: DocumentData): string {
  const typeLabel = doc.type === 'receipt' ? 'Receipt' : 'Invoice';
  const displayDate = formatDisplayDate(doc.issueDate);
  const tradingName = doc.seller.tradingName || 'Window Cleaning';
  return `${typeLabel} ${doc.number} - ${tradingName} - ${displayDate}`;
}

/**
 * Formats payment method for receipt display: "Cash", "Prepaid", etc.
 */
function formatPaymentMethodLabel(payment: PaymentType): string {
  switch (payment) {
    case 'cash':
      return 'Cash';
    case 'prepaid':
      return 'Prepaid';
    case 'transfer':
      return 'Direct Transfer';
    case 'account':
      return 'Account';
    case 'cheque':
      return 'Cheque';
    default:
      return String(payment);
  }
}

/**
 * Renders clean, mobile-friendly HTML email with inline styles.
 * All dynamic data is escaped. No GST is shown anywhere.
 */
export function renderEmailHtml(doc: DocumentData): string {
  const isReceipt = doc.type === 'receipt';
  const docTitle = isReceipt ? 'RECEIPT' : 'INVOICE';
  const displayIssueDate = formatDisplayDate(doc.issueDate);
  const displayDueDate = doc.dueDate ? formatDisplayDate(doc.dueDate) : '';
  const totalFormatted = doc.total.toFixed(2);
  const paymentMethodLabel = formatPaymentMethodLabel(doc.paymentMethod);

  // Line items HTML
  const linesHtml = doc.lines
    .map(
      (line) => `
        <tr>
          <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 14px; color: #1e293b;">
            ${escapeHtml(line.description)}
          </td>
          <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; font-size: 14px; color: #1e293b; text-align: right; white-space: nowrap;">
            $${line.amount.toFixed(2)}
          </td>
        </tr>
      `
    )
    .join('');

  // Seller header block
  const sellerPhoneHtml = doc.seller.phone
    ? `<div style="font-size: 13px; color: #64748b; margin-top: 2px;">Phone: ${escapeHtml(doc.seller.phone)}</div>`
    : '';
  const sellerAddressHtml = doc.seller.address
    ? `<div style="font-size: 13px; color: #64748b; margin-top: 2px;">${escapeHtml(doc.seller.address)}</div>`
    : '';
  const sellerEmailHtml = doc.seller.senderEmail
    ? `<div style="font-size: 13px; color: #64748b; margin-top: 2px;">Email: ${escapeHtml(doc.seller.senderEmail)}</div>`
    : '';

  // Customer block
  const customerAddressHtml = doc.customer.address
    ? `<div style="font-size: 13px; color: #475569; margin-top: 3px;">${escapeHtml(doc.customer.address)}</div>`
    : '';
  const customerEmailHtml =
    doc.customer.email.length > 0
      ? `<div style="font-size: 13px; color: #64748b; margin-top: 3px;">${escapeHtml(doc.customer.email.join(', '))}</div>`
      : '';

  // Payment status block (Receipt: prominent PAID box, Invoice: payment details)
  let paymentBlockHtml = '';
  if (isReceipt) {
    paymentBlockHtml = `
      <div style="background-color: #ecfdf5; border: 2px solid #059669; border-radius: 8px; padding: 14px 20px; text-align: center; margin: 24px 0;">
        <span style="font-size: 17px; font-weight: 700; color: #065f46; letter-spacing: 0.5px;">PAID - ${escapeHtml(paymentMethodLabel)}</span>
      </div>
    `;
  } else {
    // Invoice bank details & due date
    const bankRows: string[] = [];
    if (doc.seller.bankName) {
      bankRows.push(`
        <tr>
          <td style="padding: 3px 0; color: #64748b; font-size: 13px; width: 120px;">Bank:</td>
          <td style="padding: 3px 0; color: #1e293b; font-size: 13px; font-weight: 500;">${escapeHtml(doc.seller.bankName)}</td>
        </tr>
      `);
    }
    if (doc.seller.bsb) {
      bankRows.push(`
        <tr>
          <td style="padding: 3px 0; color: #64748b; font-size: 13px;">BSB:</td>
          <td style="padding: 3px 0; color: #1e293b; font-size: 13px; font-weight: 500;">${escapeHtml(doc.seller.bsb)}</td>
        </tr>
      `);
    }
    if (doc.seller.accountNumber) {
      bankRows.push(`
        <tr>
          <td style="padding: 3px 0; color: #64748b; font-size: 13px;">Account Number:</td>
          <td style="padding: 3px 0; color: #1e293b; font-size: 13px; font-weight: 500;">${escapeHtml(doc.seller.accountNumber)}</td>
        </tr>
      `);
    }
    if (doc.seller.accountName) {
      bankRows.push(`
        <tr>
          <td style="padding: 3px 0; color: #64748b; font-size: 13px;">Account Name:</td>
          <td style="padding: 3px 0; color: #1e293b; font-size: 13px; font-weight: 500;">${escapeHtml(doc.seller.accountName)}</td>
        </tr>
      `);
    }
    bankRows.push(`
      <tr>
        <td style="padding: 3px 0; color: #64748b; font-size: 13px;">Reference:</td>
        <td style="padding: 3px 0; color: #0f172a; font-size: 13px; font-weight: 700;">${escapeHtml(doc.number)}</td>
      </tr>
    `);

    const accountCycleHtml = doc.accountCycle
      ? `<div style="margin-top: 10px; font-size: 12px; color: #64748b; font-style: italic;">Account billing cycle: ${escapeHtml(doc.accountCycle)}</div>`
      : '';

    paymentBlockHtml = `
      <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px; margin: 24px 0;">
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 14px;">
          <tr>
            <td style="font-size: 14px; color: #475569;">Amount Due:</td>
            <td style="font-size: 20px; font-weight: 700; color: #0f172a; text-align: right;">$${totalFormatted}</td>
          </tr>
          ${
            displayDueDate
              ? `<tr>
                  <td style="font-size: 14px; color: #475569; padding-top: 4px;">Due Date:</td>
                  <td style="font-size: 14px; font-weight: 600; color: #0f172a; text-align: right; padding-top: 4px;">${escapeHtml(displayDueDate)}</td>
                </tr>`
              : ''
          }
        </table>
        <div style="border-top: 1px solid #e2e8f0; padding-top: 12px;">
          <div style="font-size: 12px; font-weight: 700; color: #334155; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">
            Payment Details
          </div>
          <table style="width: 100%; border-collapse: collapse;">
            ${bankRows.join('')}
          </table>
          ${accountCycleHtml}
        </div>
      </div>
    `;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(renderEmailSubject(doc))}</title>
</head>
<body style="margin: 0; padding: 20px 10px; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.5;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
    
    <!-- Header -->
    <div style="padding: 24px; border-bottom: 1px solid #e2e8f0;">
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="vertical-align: top;">
            <div style="font-size: 18px; font-weight: 700; color: #0f172a;">${escapeHtml(doc.seller.tradingName || 'Window Cleaning')}</div>
            <div style="font-size: 13px; color: #64748b; margin-top: 4px;">ABN: ${escapeHtml(doc.seller.abn)}</div>
            ${sellerAddressHtml}
            ${sellerPhoneHtml}
            ${sellerEmailHtml}
          </td>
          <td style="vertical-align: top; text-align: right;">
            <div style="font-size: 24px; font-weight: 800; color: #0f172a; letter-spacing: 0.5px;">${docTitle}</div>
            <div style="font-size: 14px; font-weight: 600; color: #475569; margin-top: 4px;">${escapeHtml(doc.number)}</div>
            <div style="font-size: 13px; color: #64748b; margin-top: 4px;">Date: ${escapeHtml(displayIssueDate)}</div>
            ${
              !isReceipt && displayDueDate
                ? `<div style="font-size: 13px; font-weight: 600; color: #0f172a; margin-top: 2px;">Due: ${escapeHtml(displayDueDate)}</div>`
                : ''
            }
          </td>
        </tr>
      </table>
    </div>

    <!-- Body -->
    <div style="padding: 24px;">
      
      <!-- Customer Info -->
      <div style="margin-bottom: 24px;">
        <div style="font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
          ${isReceipt ? 'Receipt To' : 'Bill To'}
        </div>
        <div style="font-size: 15px; font-weight: 700; color: #0f172a;">${escapeHtml(doc.customer.name)}</div>
        ${customerAddressHtml}
        ${customerEmailHtml}
      </div>

      <!-- Line Items Table -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 8px;">
        <thead>
          <tr style="background-color: #f8fafc; border-bottom: 2px solid #e2e8f0;">
            <th style="padding: 10px 16px; text-align: left; font-size: 12px; font-weight: 600; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">
              Description
            </th>
            <th style="padding: 10px 16px; text-align: right; font-size: 12px; font-weight: 600; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          ${linesHtml}
        </tbody>
        <tfoot>
          <tr style="border-top: 2px solid #cbd5e1;">
            <td style="padding: 14px 16px; font-size: 15px; font-weight: 700; color: #0f172a;">
              Total AUD
            </td>
            <td style="padding: 14px 16px; font-size: 16px; font-weight: 700; color: #0f172a; text-align: right;">
              $${totalFormatted}
            </td>
          </tr>
        </tfoot>
      </table>

      <!-- Payment / Paid Details -->
      ${paymentBlockHtml}

      <!-- Footer Note -->
      <div style="text-align: center; color: #94a3b8; font-size: 12px; margin-top: 30px; padding-top: 16px; border-top: 1px solid #f1f5f9;">
        Thank you for your business!
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Plain-text fallback for emails.
 * No GST is shown anywhere.
 */
export function renderEmailText(doc: DocumentData): string {
  const isReceipt = doc.type === 'receipt';
  const docTitle = isReceipt ? 'RECEIPT' : 'INVOICE';
  const displayIssueDate = formatDisplayDate(doc.issueDate);
  const displayDueDate = doc.dueDate ? formatDisplayDate(doc.dueDate) : '';
  const totalFormatted = `$${doc.total.toFixed(2)}`;
  const paymentMethodLabel = formatPaymentMethodLabel(doc.paymentMethod);

  const linesText = doc.lines
    .map((line) => `  * ${line.description.padEnd(40, ' ')} $${line.amount.toFixed(2)}`)
    .join('\n');

  const customerAddress = doc.customer.address ? `\n  ${doc.customer.address}` : '';
  const customerEmail =
    doc.customer.email.length > 0 ? `\n  ${doc.customer.email.join(', ')}` : '';

  let paymentSection = '';
  if (isReceipt) {
    paymentSection = `----------------------------------------\nSTATUS: PAID - ${paymentMethodLabel}\n----------------------------------------`;
  } else {
    const bankDetails: string[] = [];
    if (doc.seller.bankName) bankDetails.push(`  Bank:           ${doc.seller.bankName}`);
    if (doc.seller.bsb) bankDetails.push(`  BSB:            ${doc.seller.bsb}`);
    if (doc.seller.accountNumber) bankDetails.push(`  Account Number: ${doc.seller.accountNumber}`);
    if (doc.seller.accountName) bankDetails.push(`  Account Name:   ${doc.seller.accountName}`);
    bankDetails.push(`  Reference:      ${doc.number}`);
    if (displayDueDate) bankDetails.push(`  Due Date:       ${displayDueDate}`);
    if (doc.accountCycle) bankDetails.push(`  Billing cycle:  ${doc.accountCycle}`);

    paymentSection = `----------------------------------------\nAMOUNT DUE: ${totalFormatted}\n${displayDueDate ? `DUE DATE:   ${displayDueDate}\n` : ''}HOW TO PAY / BANK DETAILS:\n${bankDetails.join('\n')}\n----------------------------------------`;
  }

  const sellerAddress = doc.seller.address ? `\n${doc.seller.address}` : '';
  const sellerPhone = doc.seller.phone ? `\nPhone: ${doc.seller.phone}` : '';
  const sellerEmail = doc.seller.senderEmail ? `\nEmail: ${doc.seller.senderEmail}` : '';

  return `========================================
${doc.seller.tradingName || 'Window Cleaning'}
ABN: ${doc.seller.abn}${sellerAddress}${sellerPhone}${sellerEmail}
========================================

${docTitle}: ${doc.number}
Date: ${displayIssueDate}${!isReceipt && displayDueDate ? `\nDue Date: ${displayDueDate}` : ''}

${isReceipt ? 'RECEIPT TO:' : 'BILL TO:'}
  ${doc.customer.name}${customerAddress}${customerEmail}

SERVICES:
----------------------------------------
${linesText}
----------------------------------------
Total AUD: ${totalFormatted}

${paymentSection}

Thank you for your business!
`;
}
