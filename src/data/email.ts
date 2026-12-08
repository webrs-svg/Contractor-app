import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { Visit, Business, DocType, InvoiceProfile, DocumentData } from '../types';
import {
  docTypeFor,
  parseEmails,
  buildDocument,
  renderEmailSubject,
  renderEmailHtml,
  renderEmailText,
  getLocalDateString,
  isUnpaidCashVisit,
} from '../lib/documents';
import { renderPdfBase64, renderPdfBlob } from '../lib/pdf';
import { buildMimeMessage, toBase64Url } from '../lib/mime';
import { requestGmailToken, verifySenderAccount, sendRawEmail } from '../lib/gmail';
import { updateVisit } from './days';

export interface SendItem {
  visit: Visit;
  business: Business;
  docType: DocType;
  recipientEmails: string[];
}

export interface PlanDayEmailsResult {
  toSend: SendItem[];
  missingEmail: Visit[];
  alreadySent: Visit[];
  skipped: Visit[];
}

export interface SendResult {
  visitId: string;
  docNumber: string;
  docType: DocType;
  status: 'sent' | 'error';
  recipient: string;
  error?: string;
  messageId?: string;
}

/**
 * Plans which visits on a given day should receive invoices or receipts.
 */
export function planDayEmails(
  visits: Visit[],
  businesses: Map<string, Business>
): PlanDayEmailsResult {
  const toSend: SendItem[] = [];
  const missingEmail: Visit[] = [];
  const alreadySent: Visit[] = [];
  const skipped: Visit[] = [];

  for (const visit of visits) {
    const amount = typeof visit.amount === 'number' ? visit.amount : visit.price;
    // Only visits marked as done, with amount > 0, and not unpaid cash are eligible
    if (visit.status !== 'done' || amount <= 0 || isUnpaidCashVisit(visit)) {
      skipped.push(visit);
      continue;
    }

    if (visit.emailStatus === 'sent') {
      alreadySent.push(visit);
      continue;
    }

    const bus = visit.businessId ? businesses.get(visit.businessId) : undefined;
    const busEmails = parseEmails(bus?.email);
    const recipients = busEmails.length > 0 ? busEmails : parseEmails(visit.emailTo);

    if (recipients.length === 0) {
      missingEmail.push(visit);
      continue;
    }

    const targetBusiness: Business = bus || {
      id: visit.businessId || 'extra',
      name: visit.name,
      suburb: '',
      email: visit.emailTo || '',
      defaultPayment: visit.payment || 'cash',
      status: 'active',
      updatedAt: visit.updatedAt || 0,
      updatedBy: visit.updatedBy || 'system',
    };

    const docType: DocType = docTypeFor(visit.payment);
    toSend.push({
      visit,
      business: targetBusiness,
      docType,
      recipientEmails: recipients,
    });
  }

  return {
    toSend,
    missingEmail,
    alreadySent,
    skipped,
  };
}

/**
 * Reserves an incremental invoice or receipt number via Firestore transaction.
 * If visit already has a docNumber, returns it.
 */
export async function reserveDocNumber(
  dayId: string,
  visit: Visit,
  type: DocType
): Promise<string> {
  if (visit.docNumber) {
    return visit.docNumber;
  }

  const counterRef = doc(db, 'config', 'counters');
  const docNumber = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(counterRef);
    const data = snap.exists() ? snap.data() : {};
    const current = typeof data[type] === 'number' ? data[type] : 0;
    const next = current + 1;

    transaction.set(counterRef, { [type]: next }, { merge: true });

    const prefix = type === 'invoice' ? 'INV-' : 'REC-';
    return `${prefix}${String(next).padStart(4, '0')}`;
  });

  return docNumber;
}

/**
 * Sends emails in sequence for all items planned for the day.
 */
export async function sendDayEmails(
  dayId: string,
  date: string,
  items: SendItem[],
  profile: InvoiceProfile,
  onProgress?: (completed: number, total: number) => void,
  options?: { interactive?: boolean }
): Promise<SendResult[]> {
  let token: string | null = null;
  let tokenError: string | null = null;

  try {
    token = await requestGmailToken(profile.senderEmail, {
      interactive: options?.interactive ?? true,
    });
    await verifySenderAccount(token, profile.senderEmail);
  } catch (err: any) {
    if (options?.interactive === false) {
      tokenError = err?.message || String(err);
    } else {
      throw err;
    }
  }

  const results: SendResult[] = [];

  for (let i = 0; i < items.length; i++) {
    onProgress?.(i, items.length);
    const item = items[i];
    const recipientStr = item.recipientEmails.join(', ');

    const docTypeChanged = Boolean(item.visit.docType && item.visit.docType !== item.docType);
    const effectiveVisit = docTypeChanged
      ? { ...item.visit, docNumber: undefined }
      : item.visit;
    let docNumber = docTypeChanged ? '' : (item.visit.docNumber || '');

    try {
      if (!token) {
        throw new Error(tokenError || 'Gmail authorization not configured yet.');
      }

      if (!docNumber) {
        docNumber = await reserveDocNumber(dayId, effectiveVisit, item.docType);
      }

      const docData = buildDocument({
        visit: effectiveVisit,
        business: item.business,
        profile,
        date,
        docNumber,
      });

      const pdfBase64 = await renderPdfBase64(docData);
      const subject = renderEmailSubject(docData);
      const html = renderEmailHtml(docData);
      const text = renderEmailText(docData);
      const filename = `${docNumber}.pdf`;

      const mimeString = buildMimeMessage({
        from: profile.senderEmail,
        fromName: profile.tradingName,
        to: item.recipientEmails,
        subject,
        text,
        html,
        attachments: [
          {
            filename,
            mimeType: 'application/pdf',
            base64: pdfBase64,
          },
        ],
      });

      const rawBase64Url = toBase64Url(mimeString);
      const res = await sendRawEmail(token, rawBase64Url);

      await updateVisit(dayId, item.visit.id, {
        docType: item.docType,
        docNumber,
        emailStatus: 'sent',
        emailTo: recipientStr,
        emailedAt: Date.now(),
        gmailMessageId: res.id,
      });

      results.push({
        visitId: item.visit.id,
        docNumber,
        docType: item.docType,
        status: 'sent',
        recipient: recipientStr,
        messageId: res.id,
      });
    } catch (err: any) {
      console.error(`Failed to send email for visit ${item.visit.id}:`, err);
      const errorMsg = err?.message || String(err);

      try {
        await updateVisit(dayId, item.visit.id, {
          docType: item.docType,
          docNumber: docNumber || undefined,
          emailStatus: 'error',
          emailError: errorMsg,
        });
      } catch (updateErr) {
        console.error('Failed to update visit with email error status:', updateErr);
      }

      results.push({
        visitId: item.visit.id,
        docNumber: docNumber || 'PENDING',
        docType: item.docType,
        status: 'error',
        recipient: recipientStr,
        error: errorMsg,
      });
    }
  }

  onProgress?.(items.length, items.length);
  return results;
}

/**
 * Resends an email for an individual visit (e.g. from Day Summary table).
 */
export async function resendVisitEmail(
  dayId: string,
  date: string,
  visit: Visit,
  business: Business,
  profile: InvoiceProfile
): Promise<SendResult> {
  if (isUnpaidCashVisit(visit)) {
    throw new Error(
      'Cannot send a cash receipt for an unpaid cash job. Mark it as Paid first or switch payment method.'
    );
  }

  const recipients = parseEmails(business.email);
  if (recipients.length === 0) {
    throw new Error('Business does not have a valid email address configured.');
  }

  const docType: DocType = docTypeFor(visit.payment);
  const items: SendItem[] = [
    {
      visit,
      business,
      docType,
      recipientEmails: recipients,
    },
  ];

  const results = await sendDayEmails(dayId, date, items, profile);
  return results[0];
}

/**
 * Automatically sends an email receipt or invoice for a visit when it is marked as done,
 * provided the visit is eligible (amount > 0, not already sent, and business has a valid email).
 * Uses `interactive: false` so field workers never get interrupted by a Google OAuth login popup;
 * instead it silently uses the shared refresh token stored in Firestore (`config/gmailAuth`).
 * Returns null if the visit is skipped (no email configured, already sent, or amount <= 0).
 */
export async function sendVisitEmailIfEligible(
  dayId: string,
  date: string,
  visit: Visit,
  business?: Business | null,
  profile?: InvoiceProfile | null
): Promise<SendResult | null> {
  if (!business || !profile) return null;

  const amount = typeof visit.amount === 'number' ? visit.amount : visit.price;
  if (visit.status !== 'done' || amount <= 0 || isUnpaidCashVisit(visit)) return null;

  if (visit.emailStatus === 'sent') return null;

  const recipients = parseEmails(business.email);
  if (recipients.length === 0) return null;

  const docType: DocType = docTypeFor(visit.payment);
  const items: SendItem[] = [
    {
      visit,
      business,
      docType,
      recipientEmails: recipients,
    },
  ];

  const results = await sendDayEmails(dayId, date, items, profile, undefined, {
    interactive: false,
  });
  return results[0] || null;
}

/**
 * Opens or downloads the PDF receipt/invoice for a visit.
 */
export async function viewVisitPdf(
  date: string,
  visit: Visit,
  business?: Business | null,
  profile?: InvoiceProfile | null
): Promise<void> {
  if (!profile) {
    throw new Error('Invoice profile settings are not loaded.');
  }
  const docType: DocType = visit.docType || docTypeFor(visit.payment);
  const docNumber =
    visit.docNumber || (docType === 'receipt' ? 'REC-PREVIEW' : 'INV-PREVIEW');

  const docData = buildDocument({
    visit,
    business,
    profile,
    date,
    docNumber,
  });

  const blob = await renderPdfBlob(docData);
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docNumber}.pdf`;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

/**
 * Sends a sample test email with an attached PDF to the configured sender address
 * to verify that Gmail API credentials, OAuth scope, and MIME transport work properly.
 */
export async function sendTestEmail(profile: InvoiceProfile): Promise<{ id: string }> {
  const token = await requestGmailToken(profile.senderEmail);
  await verifySenderAccount(token, profile.senderEmail);

  const todayIso = getLocalDateString();
  const sampleDoc: DocumentData = {
    type: 'invoice',
    number: 'TEST-0001',
    issueDate: todayIso,
    dueDate: todayIso,
    seller: profile,
    customer: {
      name: 'Verification Test Customer',
      address: '123 Test Street, Melbourne VIC',
      email: [profile.senderEmail],
    },
    lines: [
      { description: 'Test Invoice - Gmail API Dispatch Verification', amount: 0.01 },
    ],
    total: 0.01,
    paymentMethod: 'transfer',
    accountCycle: 'Verification Test',
  };

  const subject = `[TEST] ${renderEmailSubject(sampleDoc)}`;
  const html = renderEmailHtml(sampleDoc);
  const text = renderEmailText(sampleDoc);
  const pdfBase64 = await renderPdfBase64(sampleDoc);

  const rawMime = buildMimeMessage({
    from: profile.senderEmail,
    fromName: profile.tradingName || 'Window Cleaning',
    to: [profile.senderEmail],
    replyTo: profile.senderEmail,
    subject,
    text,
    html,
    attachments: [
      {
        filename: `${sampleDoc.number}.pdf`,
        mimeType: 'application/pdf',
        base64: pdfBase64,
      },
    ],
  });

  return sendRawEmail(token, toBase64Url(rawMime));
}
