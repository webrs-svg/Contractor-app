import { doc, runTransaction, Transaction } from 'firebase/firestore';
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

const inFlightVisitKeys = new Set<string>();
const STALE_SENDING_LOCK_MS = 90_000;

export function isVisitEmailInFlight(dayId: string, visitId: string): boolean {
  return inFlightVisitKeys.has(`${dayId}::${visitId}`);
}

export function isEmailSendingActive(
  visit: Pick<Visit, 'emailStatus' | 'emailSendingAt'>,
  now: number = Date.now()
): boolean {
  if (visit.emailStatus !== 'sending') return false;
  if (typeof visit.emailSendingAt !== 'number') return false;
  return now - visit.emailSendingAt < STALE_SENDING_LOCK_MS;
}

function isTransientTransactionError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
  if (code === 'aborted' || code === 'failed-precondition') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return /stored version|base version|aborted|contention/i.test(msg);
}

async function runTransactionWithRetry<T>(
  fn: (transaction: Transaction) => Promise<T>,
  maxAttempts: number = 5
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await runTransaction(db, fn);
    } catch (err) {
      lastErr = err;
      if (attempt >= maxAttempts || !isTransientTransactionError(err)) {
        throw err;
      }
      const isTest = typeof process !== 'undefined' && Boolean(process.env?.VITEST);
      const delayMs = isTest
        ? 10
        : 150 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 80);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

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

    if (isEmailSendingActive(visit)) {
      skipped.push(visit);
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
  _dayId: string,
  visit: Visit,
  type: DocType
): Promise<string> {
  if (visit.docNumber) {
    return visit.docNumber;
  }

  const counterRef = doc(db, 'config', 'counters');
  const docNumber = await runTransactionWithRetry(async (transaction) => {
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

type ClaimVisitResult =
  | { outcome: 'already_sent'; docNumber: string }
  | { outcome: 'in_progress'; docNumber: string }
  | { outcome: 'claimed'; docNumber: string };

async function claimVisitAndReserveDocNumber(
  dayId: string,
  visit: Visit,
  type: DocType,
  allowResend: boolean
): Promise<ClaimVisitResult> {
  const visitRef = doc(db, 'days', dayId, 'visits', visit.id);
  const counterRef = doc(db, 'config', 'counters');

  return runTransactionWithRetry(async (transaction) => {
    const visitSnap = await transaction.get(visitRef);
    const liveVisit: Partial<Visit> = visitSnap.exists()
      ? (visitSnap.data() as Partial<Visit>)
      : visit;

    if (!allowResend && liveVisit.emailStatus === 'sent') {
      return {
        outcome: 'already_sent',
        docNumber: liveVisit.docNumber || visit.docNumber || '',
      };
    }

    if (isEmailSendingActive(liveVisit)) {
      return {
        outcome: 'in_progress',
        docNumber: liveVisit.docNumber || visit.docNumber || '',
      };
    }

    const docTypeChanged = Boolean(liveVisit.docType && liveVisit.docType !== type);
    let docNumber = docTypeChanged
      ? ''
      : liveVisit.docNumber ||
        (!visit.docType || visit.docType === type ? visit.docNumber || '' : '');

    if (!docNumber) {
      const counterSnap = await transaction.get(counterRef);
      const data = counterSnap.exists() ? counterSnap.data() : {};
      const current = typeof data[type] === 'number' ? data[type] : 0;
      const next = current + 1;

      transaction.set(counterRef, { [type]: next }, { merge: true });

      const prefix = type === 'invoice' ? 'INV-' : 'REC-';
      docNumber = `${prefix}${String(next).padStart(4, '0')}`;
    }

    transaction.set(
      visitRef,
      {
        docType: type,
        docNumber,
        emailStatus: 'sending',
        emailSendingAt: Date.now(),
      },
      { merge: true }
    );

    return {
      outcome: 'claimed',
      docNumber,
    };
  });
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
  options?: { interactive?: boolean; allowResend?: boolean }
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
  const allowResend = Boolean(options?.allowResend);

  for (let i = 0; i < items.length; i++) {
    onProgress?.(i, items.length);
    const item = items[i];
    const recipientStr = item.recipientEmails.join(', ');
    const flightKey = `${dayId}::${item.visit.id}`;

    if (inFlightVisitKeys.has(flightKey)) {
      continue;
    }

    inFlightVisitKeys.add(flightKey);
    let docNumber = '';

    try {
      if (!token) {
        throw new Error(tokenError || 'Gmail authorization not configured yet.');
      }

      const claim = await claimVisitAndReserveDocNumber(dayId, item.visit, item.docType, allowResend);
      if (claim.outcome === 'already_sent') {
        results.push({
          visitId: item.visit.id,
          docNumber: claim.docNumber,
          docType: item.docType,
          status: 'sent',
          recipient: recipientStr,
        });
        continue;
      }
      if (claim.outcome === 'in_progress') {
        continue;
      }

      docNumber = claim.docNumber;
      const effectiveVisit: Visit = {
        ...item.visit,
        docType: item.docType,
        docNumber,
      };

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

      try {
        await updateVisit(dayId, item.visit.id, {
          docType: item.docType,
          docNumber,
          emailStatus: 'sent',
          emailTo: recipientStr,
          emailedAt: Date.now(),
          gmailMessageId: res.id,
          emailError: undefined,
          emailSendingAt: undefined,
        });
      } catch (postUpdateErr) {
        console.error(
          `Email sent (${res.id}) for visit ${item.visit.id}, but failed to update visit record:`,
          postUpdateErr
        );
      }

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
          docNumber: docNumber || item.visit.docNumber || undefined,
          emailStatus: 'error',
          emailError: errorMsg,
          emailSendingAt: undefined,
        });
      } catch (updateErr) {
        console.error('Failed to update visit with email error status:', updateErr);
      }

      results.push({
        visitId: item.visit.id,
        docNumber: docNumber || item.visit.docNumber || 'PENDING',
        docType: item.docType,
        status: 'error',
        recipient: recipientStr,
        error: errorMsg,
      });
    } finally {
      inFlightVisitKeys.delete(flightKey);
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
  if (isVisitEmailInFlight(dayId, visit.id) || isEmailSendingActive(visit)) {
    throw new Error('An email for this visit is already being sent. Please wait a moment.');
  }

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

  const results = await sendDayEmails(dayId, date, items, profile, undefined, {
    allowResend: true,
  });
  if (!results[0]) {
    throw new Error('An email for this visit is already being sent. Please wait a moment.');
  }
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

  if (
    visit.emailStatus === 'sent' ||
    isEmailSendingActive(visit) ||
    isVisitEmailInFlight(dayId, visit.id)
  ) {
    return null;
  }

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
    allowResend: false,
  });
  return results[0] || null;
}

/**
 * Determines whether the app should prompt to send today's receipt/invoice
 * after an email address is added to a shop that was already marked done
 * during an unfinished round.
 */
export function shouldPromptSendReceiptAfterEmailAdded(params: {
  dayClosed?: boolean;
  previousEmail?: string | null;
  newEmail?: string | null;
  visit: Pick<
    Visit,
    'status' | 'amount' | 'price' | 'payment' | 'paid' | 'unpaid' | 'emailStatus' | 'emailSendingAt'
  >;
}): boolean {
  if (params.dayClosed) return false;
  if ((params.previousEmail || '').trim()) return false;
  if (parseEmails(params.newEmail).length === 0) return false;
  const { visit } = params;
  if (visit.status !== 'done') return false;
  if (visit.emailStatus === 'sent' || isEmailSendingActive(visit)) return false;
  const amount = typeof visit.amount === 'number' ? visit.amount : visit.price;
  if (amount <= 0) return false;
  if (isUnpaidCashVisit(visit as Visit)) return false;
  return true;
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
