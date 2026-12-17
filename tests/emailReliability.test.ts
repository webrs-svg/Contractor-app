import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Business, InvoiceProfile, Visit } from '../src/types';

const mockRunTransaction = vi.fn();
const mockUpdateVisit = vi.fn();
const mockRequestGmailToken = vi.fn();
const mockVerifySenderAccount = vi.fn();
const mockSendRawEmail = vi.fn();
const mockRenderPdfBase64 = vi.fn();

vi.mock('../src/firebase', () => ({
  auth: { currentUser: { email: 'lori@example.com' } },
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  })),
  runTransaction: (...args: unknown[]) => mockRunTransaction(...args),
}));

vi.mock('../src/data/days', () => ({
  updateVisit: (...args: unknown[]) => mockUpdateVisit(...args),
}));

vi.mock('../src/lib/pdf', () => ({
  renderPdfBase64: (...args: unknown[]) => mockRenderPdfBase64(...args),
  renderPdfBlob: vi.fn(),
}));

vi.mock('../src/lib/mime', () => ({
  buildMimeMessage: vi.fn(() => 'MIME-PAYLOAD'),
  toBase64Url: vi.fn(() => 'RAW-BASE64URL'),
}));

vi.mock('../src/lib/gmail', () => ({
  requestGmailToken: (...args: unknown[]) => mockRequestGmailToken(...args),
  verifySenderAccount: (...args: unknown[]) => mockVerifySenderAccount(...args),
  sendRawEmail: (...args: unknown[]) => mockSendRawEmail(...args),
}));

import {
  isVisitEmailInFlight,
  resendVisitEmail,
  sendDayEmails,
  sendVisitEmailIfEligible,
} from '../src/data/email';

interface MockDocRef {
  path: string;
}

const TEST_PROFILE: InvoiceProfile = {
  tradingName: "Sutton's Window Cleaning",
  abn: '12 345 678 901',
  address: '1 Main St, Sydney NSW',
  phone: '0400 000 000',
  senderEmail: 'sttnwndwcleaning@gmail.com',
  bankName: 'CBA',
  bsb: '062-000',
  accountNumber: '12345678',
  accountName: "Sutton's Window Cleaning",
  paymentTermsDays: 14,
};

function makeVisit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: 'v-1',
    businessId: 'biz-1',
    roundEntryId: 're-1',
    name: 'Enhance Supplements',
    order: 1,
    group: 'Main',
    price: 45,
    amount: 45,
    payment: 'cash',
    paid: true,
    status: 'done',
    isExtra: false,
    updatedAt: 1000,
    updatedBy: 'lori@example.com',
    ...overrides,
  };
}

function makeBusiness(overrides: Partial<Business> = {}): Business {
  return {
    id: 'biz-1',
    name: 'Enhance Supplements',
    suburb: 'Ropes Crossing',
    defaultPayment: 'cash',
    email: 'owner@enhance.com.au',
    status: 'active',
    updatedAt: 1000,
    updatedBy: 'lori@example.com',
    ...overrides,
  };
}

describe('email reliability & duplicate prevention', () => {
  let docs: Map<string, Record<string, unknown>>;

  beforeEach(() => {
    vi.clearAllMocks();
    docs = new Map<string, Record<string, unknown>>();
    docs.set('config/counters', { receipt: 165, invoice: 40 });

    mockRequestGmailToken.mockResolvedValue('gmail-token-1');
    mockVerifySenderAccount.mockResolvedValue('sttnwndwcleaning@gmail.com');
    mockRenderPdfBase64.mockResolvedValue('UERG');
    mockSendRawEmail.mockResolvedValue({ id: 'gmail-msg-1' });
    mockUpdateVisit.mockResolvedValue(undefined);

    mockRunTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async (ref: MockDocRef) => {
            const data = docs.get(ref.path);
            return {
              exists: () => data !== undefined,
              data: () => (data ? { ...data } : undefined),
            };
          },
          set: (ref: MockDocRef, payload: Record<string, unknown>, options?: { merge?: boolean }) => {
            const existing = options?.merge ? docs.get(ref.path) || {} : {};
            docs.set(ref.path, { ...existing, ...payload });
          },
        };
        return fn(tx);
      }
    );
  });

  it('prevents concurrent sends for the same visit and sends Gmail only once', async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const visit = makeVisit({ id: 'v-concurrent' });
    const business = makeBusiness();
    docs.set(`days/${dayId}/visits/${visit.id}`, { ...visit });

    let releaseSend!: () => void;
    const sendGate = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });

    let sawInFlightInsideSend = false;
    let secondCallResult: unknown = 'not-called';

    mockSendRawEmail.mockImplementationOnce(async () => {
      sawInFlightInsideSend = isVisitEmailInFlight(dayId, visit.id);
      secondCallResult = await sendVisitEmailIfEligible(
        dayId,
        '2026-12-17',
        visit,
        business,
        TEST_PROFILE
      );
      await sendGate;
      return { id: 'gmail-msg-concurrent' };
    });

    const firstCallPromise = sendVisitEmailIfEligible(
      dayId,
      '2026-12-17',
      visit,
      business,
      TEST_PROFILE
    );
    await Promise.resolve();
    releaseSend();
    const firstResult = await firstCallPromise;

    expect(sawInFlightInsideSend).toBe(true);
    expect(secondCallResult).toBeNull();
    expect(mockSendRawEmail).toHaveBeenCalledTimes(1);
    expect(firstResult).toMatchObject({
      visitId: visit.id,
      docNumber: 'REC-0166',
      status: 'sent',
      messageId: 'gmail-msg-concurrent',
    });
    expect(isVisitEmailInFlight(dayId, visit.id)).toBe(false);
  });

  it('retries transient Firestore transaction version contention and increments counter only once', async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const visit = makeVisit({ id: 'v-retry' });
    const business = makeBusiness();
    docs.set(`days/${dayId}/visits/${visit.id}`, { ...visit });

    let attempt = 0;
    mockRunTransaction.mockImplementation(
      async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error('the stored version does not match the required base version');
        }
        const tx = {
          get: async (ref: MockDocRef) => {
            const data = docs.get(ref.path);
            return {
              exists: () => data !== undefined,
              data: () => (data ? { ...data } : undefined),
            };
          },
          set: (ref: MockDocRef, payload: Record<string, unknown>, options?: { merge?: boolean }) => {
            const existing = options?.merge ? docs.get(ref.path) || {} : {};
            docs.set(ref.path, { ...existing, ...payload });
          },
        };
        return fn(tx);
      }
    );

    const res = await sendVisitEmailIfEligible(dayId, '2026-12-17', visit, business, TEST_PROFILE);

    expect(mockRunTransaction).toHaveBeenCalledTimes(2);
    expect(mockSendRawEmail).toHaveBeenCalledTimes(1);
    expect(docs.get('config/counters')).toEqual({ receipt: 166, invoice: 40 });
    expect(res).toMatchObject({
      visitId: visit.id,
      docNumber: 'REC-0166',
      status: 'sent',
    });
  });

  it("skips Gmail and counter increment when server doc is already 'sent' or actively 'sending' (< 90s)", async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const sentVisit = makeVisit({ id: 'v-server-sent', emailStatus: undefined });
    const sendingVisit = makeVisit({ id: 'v-server-sending', emailStatus: undefined });
    const business = makeBusiness();

    docs.set(`days/${dayId}/visits/${sentVisit.id}`, {
      ...sentVisit,
      emailStatus: 'sent',
      docNumber: 'REC-0100',
    });
    docs.set(`days/${dayId}/visits/${sendingVisit.id}`, {
      ...sendingVisit,
      emailStatus: 'sending',
      emailSendingAt: Date.now() - 15_000,
      docNumber: 'REC-0101',
    });

    const sentRes = await sendVisitEmailIfEligible(
      dayId,
      '2026-12-17',
      sentVisit,
      business,
      TEST_PROFILE
    );
    const activeResults = await sendDayEmails(
      dayId,
      '2026-12-17',
      [
        {
          visit: sendingVisit,
          business,
          docType: 'receipt',
          recipientEmails: ['owner@enhance.com.au'],
        },
      ],
      TEST_PROFILE,
      undefined,
      { interactive: false }
    );

    expect(sentRes).toMatchObject({
      visitId: sentVisit.id,
      docNumber: 'REC-0100',
      status: 'sent',
    });
    expect(activeResults).toEqual([]);
    expect(mockSendRawEmail).not.toHaveBeenCalled();
    expect(docs.get('config/counters')).toEqual({ receipt: 165, invoice: 40 });
  });

  it("reclaims a stale 'sending' lock (> 90s) and reuses existing docNumber without incrementing counters", async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const visit = makeVisit({ id: 'v-stale-lock', emailStatus: undefined });
    const business = makeBusiness();

    docs.set(`days/${dayId}/visits/${visit.id}`, {
      ...visit,
      emailStatus: 'sending',
      emailSendingAt: Date.now() - 120_000,
      docType: 'receipt',
      docNumber: 'REC-0166',
    });

    const results = await sendDayEmails(
      dayId,
      '2026-12-17',
      [
        {
          visit,
          business,
          docType: 'receipt',
          recipientEmails: ['owner@enhance.com.au'],
        },
      ],
      TEST_PROFILE,
      undefined,
      { interactive: false }
    );

    expect(mockSendRawEmail).toHaveBeenCalledTimes(1);
    expect(docs.get('config/counters')).toEqual({ receipt: 165, invoice: 40 });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      visitId: visit.id,
      docNumber: 'REC-0166',
      status: 'sent',
    });
  });

  it('clears stale emailError and emailSendingAt via updateVisit when a retry succeeds', async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const visit = makeVisit({
      id: 'v-clear-error',
      emailStatus: 'error',
      emailError: 'Previous contention failure',
      emailSendingAt: 12345,
      docType: 'receipt',
      docNumber: 'REC-0166',
    });
    const business = makeBusiness();
    docs.set(`days/${dayId}/visits/${visit.id}`, { ...visit });

    const res = await sendVisitEmailIfEligible(dayId, '2026-12-17', visit, business, TEST_PROFILE);

    expect(res?.status).toBe('sent');
    expect(mockUpdateVisit).toHaveBeenCalledTimes(1);
    const [calledDayId, calledVisitId, patch] = mockUpdateVisit.mock.calls[0];
    expect(calledDayId).toBe(dayId);
    expect(calledVisitId).toBe(visit.id);
    expect(patch).toMatchObject({
      docType: 'receipt',
      docNumber: 'REC-0166',
      emailStatus: 'sent',
      emailTo: 'owner@enhance.com.au',
      gmailMessageId: 'gmail-msg-1',
    });
    expect('emailError' in patch).toBe(true);
    expect(patch.emailError).toBeUndefined();
    expect('emailSendingAt' in patch).toBe(true);
    expect(patch.emailSendingAt).toBeUndefined();
  });

  it("returns 'sent' and never overwrites emailStatus to 'error' if post-send updateVisit fails", async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const visit = makeVisit({ id: 'v-post-save-fail' });
    const business = makeBusiness();
    docs.set(`days/${dayId}/visits/${visit.id}`, { ...visit });

    mockSendRawEmail.mockResolvedValueOnce({ id: 'gmail-msg-999' });
    mockUpdateVisit.mockRejectedValueOnce(new Error('Transient network drop'));

    const res = await sendVisitEmailIfEligible(dayId, '2026-12-17', visit, business, TEST_PROFILE);

    expect(mockSendRawEmail).toHaveBeenCalledTimes(1);
    expect(mockUpdateVisit).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({
      visitId: visit.id,
      docNumber: 'REC-0166',
      status: 'sent',
      messageId: 'gmail-msg-999',
    });
  });

  it("resendVisitEmail reclaims a stale 'sending' lock (> 90s) and reuses existing docNumber", async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const visit = makeVisit({
      id: 'v-resend-stale',
      emailStatus: 'sending',
      emailSendingAt: Date.now() - 120_000,
      docType: 'receipt',
      docNumber: 'REC-0166',
    });
    const business = makeBusiness();
    docs.set(`days/${dayId}/visits/${visit.id}`, { ...visit });

    const res = await resendVisitEmail(dayId, '2026-12-17', visit, business, TEST_PROFILE);

    expect(mockSendRawEmail).toHaveBeenCalledTimes(1);
    expect(docs.get('config/counters')).toEqual({ receipt: 165, invoice: 40 });
    expect(res).toMatchObject({
      visitId: visit.id,
      docNumber: 'REC-0166',
      status: 'sent',
    });
  });

  it("resendVisitEmail throws when an active 'sending' lock (< 90s) is held locally or in Firestore", async () => {
    const dayId = '2026-12-17_FRI3_sttnwndwcleaning-gmail-com';
    const localActiveVisit = makeVisit({
      id: 'v-resend-active-local',
      emailStatus: 'sending',
      emailSendingAt: Date.now() - 10_000,
      docNumber: 'REC-0167',
    });
    const remoteActiveVisit = makeVisit({
      id: 'v-resend-active-remote',
      emailStatus: undefined,
    });
    const business = makeBusiness();
    docs.set(`days/${dayId}/visits/${remoteActiveVisit.id}`, {
      ...remoteActiveVisit,
      emailStatus: 'sending',
      emailSendingAt: Date.now() - 10_000,
      docNumber: 'REC-0168',
    });

    await expect(
      resendVisitEmail(dayId, '2026-12-17', localActiveVisit, business, TEST_PROFILE)
    ).rejects.toThrow(/already being sent/i);

    await expect(
      resendVisitEmail(dayId, '2026-12-17', remoteActiveVisit, business, TEST_PROFILE)
    ).rejects.toThrow(/already being sent/i);

    expect(mockSendRawEmail).not.toHaveBeenCalled();
  });
});
