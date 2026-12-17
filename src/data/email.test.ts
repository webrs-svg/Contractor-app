import { describe, it, expect } from 'vitest';
import { planDayEmails, shouldPromptSendReceiptAfterEmailAdded } from './email';
import { Visit, Business } from '../types';

describe('planDayEmails', () => {
  const dummyBusiness: Business = {
    id: 'bus-1',
    name: 'Cafe Sunshine',
    suburb: 'Coburg',
    defaultPayment: 'cash',
    status: 'active',
    updatedAt: 12345678,
    updatedBy: 'tester',
    email: 'info@cafesunshine.com.au',
  };

  const businessMap = new Map<string, Business>([
    ['bus-1', dummyBusiness],
    [
      'bus-2',
      {
        ...dummyBusiness,
        id: 'bus-2',
        name: 'No Email Shop',
        email: '',
      },
    ],
  ]);

  it('skips visits that are not marked done or have zero amount', () => {
    const visits: Visit[] = [
      {
        id: 'v-pending',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 45,
        amount: 45,
        payment: 'cash',
        status: 'pending',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-zero',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 2,
        group: 'Main',
        price: 0,
        amount: 0,
        payment: 'cash',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-not-done',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 3,
        group: 'Main',
        price: 50,
        amount: 50,
        payment: 'cash',
        status: 'notDone',
        notDoneReason: 'closed',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(0);
    expect(result.skipped).toHaveLength(3);
  });

  it('identifies already sent visits and does not duplicate send', () => {
    const visits: Visit[] = [
      {
        id: 'v-sent',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 45,
        amount: 45,
        payment: 'cash',
        status: 'done',
        emailStatus: 'sent',
        docNumber: 'REC-0001',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(0);
    expect(result.alreadySent).toHaveLength(1);
    expect(result.alreadySent[0].id).toBe('v-sent');
  });

  it('flags visits with missing or invalid business email', () => {
    const visits: Visit[] = [
      {
        id: 'v-no-email',
        businessId: 'bus-2',
        name: 'No Email Shop',
        order: 1,
        group: 'Main',
        price: 60,
        amount: 60,
        payment: 'transfer',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-no-bus',
        businessId: 'bus-unknown',
        name: 'Unknown Shop',
        order: 2,
        group: 'Main',
        price: 60,
        amount: 60,
        payment: 'transfer',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(0);
    expect(result.missingEmail).toHaveLength(2);
  });

  it('plans cash/prepaid as receipt and transfer/account/cheque as invoice', () => {
    const visits: Visit[] = [
      {
        id: 'v-cash',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 40,
        amount: 40,
        payment: 'cash',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-transfer',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 2,
        group: 'Main',
        price: 80,
        amount: 80,
        payment: 'transfer',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-prepaid',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 3,
        group: 'Main',
        price: 55,
        amount: 55,
        payment: 'prepaid',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-account',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 4,
        group: 'Main',
        price: 120,
        amount: 120,
        payment: 'account',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(4);
    expect(result.toSend.find((item) => item.visit.id === 'v-cash')?.docType).toBe('receipt');
    expect(result.toSend.find((item) => item.visit.id === 'v-prepaid')?.docType).toBe('receipt');
    expect(result.toSend.find((item) => item.visit.id === 'v-transfer')?.docType).toBe('invoice');
    expect(result.toSend.find((item) => item.visit.id === 'v-account')?.docType).toBe('invoice');
  });

  it('allows retrying visits that previously had error status', () => {
    const visits: Visit[] = [
      {
        id: 'v-err',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 45,
        amount: 45,
        payment: 'cash',
        status: 'done',
        emailStatus: 'error',
        emailError: 'Network timeout',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(1);
    expect(result.toSend[0].visit.id).toBe('v-err');
  });

  it('correctly checks whether email is registered for shop card indicators', () => {
    const isEmailRegistered = (visit: Visit, business?: Business | null): boolean => {
      const email = (business?.email?.trim() || visit.emailTo?.trim()) || '';
      return Boolean(email);
    };

    const visitWithBusinessEmail: Visit = {
      id: 'v-1',
      businessId: 'bus-1',
      name: 'Cafe Sunshine',
      order: 1,
      group: 'Main',
      price: 45,
      amount: 45,
      payment: 'cash',
      status: 'pending',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1000,
    };

    const visitWithoutBusinessEmail: Visit = {
      id: 'v-2',
      businessId: 'bus-2',
      name: 'No Email Shop',
      order: 2,
      group: 'Main',
      price: 35,
      amount: 35,
      payment: 'cash',
      status: 'pending',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1000,
    };

    const extraVisitWithoutBusiness: Visit = {
      id: 'v-3',
      name: 'Ad-hoc Extra Job',
      order: 3,
      group: 'Extra Jobs',
      price: 50,
      amount: 50,
      payment: 'cash',
      status: 'pending',
      isExtra: true,
      updatedBy: 'tester',
      updatedAt: 1000,
    };

    const visitWithEmailToOverride: Visit = {
      id: 'v-4',
      name: 'Shop with visit emailTo',
      order: 4,
      group: 'Main',
      price: 60,
      amount: 60,
      payment: 'transfer',
      status: 'done',
      emailTo: 'override@example.com',
      isExtra: false,
      updatedBy: 'tester',
      updatedAt: 1000,
    };

    expect(isEmailRegistered(visitWithBusinessEmail, dummyBusiness)).toBe(true);
    expect(isEmailRegistered(visitWithoutBusinessEmail, businessMap.get('bus-2'))).toBe(false);
    expect(isEmailRegistered(extraVisitWithoutBusiness, null)).toBe(false);
    expect(isEmailRegistered(visitWithEmailToOverride, null)).toBe(true);
  });

  it('skips unpaid cash visits into skipped rather than toSend or missingEmail', () => {
    const visits: Visit[] = [
      {
        id: 'v-unpaid-cash-flag',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 50,
        amount: 50,
        payment: 'cash',
        unpaid: true,
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-unpaid-cash-paid-false',
        businessId: 'bus-2',
        name: 'No Email Shop',
        order: 2,
        group: 'Main',
        price: 60,
        amount: 60,
        payment: 'cash',
        paid: false,
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-paid-cash',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 3,
        group: 'Main',
        price: 45,
        amount: 45,
        payment: 'cash',
        paid: true,
        unpaid: false,
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.skipped.map((v) => v.id)).toEqual([
      'v-unpaid-cash-flag',
      'v-unpaid-cash-paid-false',
    ]);
    expect(result.missingEmail).toHaveLength(0);
    expect(result.toSend).toHaveLength(1);
    expect(result.toSend[0].visit.id).toBe('v-paid-cash');
    expect(result.toSend[0].docType).toBe('receipt');
  });

  it('includes extra jobs without businessId when visit.emailTo is set using fallback Business', () => {
    const visits: Visit[] = [
      {
        id: 'v-extra-with-email',
        name: 'One-off Cafe',
        order: 1,
        group: 'Extra Jobs',
        price: 75,
        amount: 75,
        payment: 'transfer',
        status: 'done',
        emailTo: 'owner@oneoff.com.au, accounts@oneoff.com.au',
        isExtra: true,
        updatedBy: 'tester',
        updatedAt: 1234,
      },
      {
        id: 'v-extra-no-email',
        name: 'Walk-in Cash Shop',
        order: 2,
        group: 'Extra Jobs',
        price: 30,
        amount: 30,
        payment: 'cash',
        paid: true,
        status: 'done',
        isExtra: true,
        updatedBy: 'tester',
        updatedAt: 1234,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(1);
    expect(result.toSend[0].visit.id).toBe('v-extra-with-email');
    expect(result.toSend[0].docType).toBe('invoice');
    expect(result.toSend[0].recipientEmails).toEqual([
      'owner@oneoff.com.au',
      'accounts@oneoff.com.au',
    ]);
    expect(result.toSend[0].business).toEqual({
      id: 'extra',
      name: 'One-off Cafe',
      suburb: '',
      email: 'owner@oneoff.com.au, accounts@oneoff.com.au',
      defaultPayment: 'transfer',
      status: 'active',
      updatedAt: 1234,
      updatedBy: 'tester',
    });
    expect(result.missingEmail.map((v) => v.id)).toEqual(['v-extra-no-email']);
  });

  it('recomputes docType from visit.payment when payment changed and stale docType exists', () => {
    const visits: Visit[] = [
      {
        id: 'v-transfer-stale-receipt',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 90,
        amount: 90,
        payment: 'transfer',
        docType: 'receipt',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-cash-stale-invoice',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 2,
        group: 'Main',
        price: 45,
        amount: 45,
        payment: 'cash',
        paid: true,
        docType: 'invoice',
        status: 'done',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend).toHaveLength(2);
    expect(
      result.toSend.find((item) => item.visit.id === 'v-transfer-stale-receipt')?.docType
    ).toBe('invoice');
    expect(
      result.toSend.find((item) => item.visit.id === 'v-cash-stale-invoice')?.docType
    ).toBe('receipt');
  });

  it("skips active 'sending' visits and includes stale 'sending' locks for recovery", () => {
    const visits: Visit[] = [
      {
        id: 'v-sending-active',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 1,
        group: 'Main',
        price: 55,
        amount: 55,
        payment: 'cash',
        paid: true,
        status: 'done',
        emailStatus: 'sending',
        emailSendingAt: Date.now(),
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
      {
        id: 'v-sending-stale',
        businessId: 'bus-1',
        name: 'Cafe Sunshine',
        order: 2,
        group: 'Main',
        price: 60,
        amount: 60,
        payment: 'cash',
        paid: true,
        status: 'done',
        emailStatus: 'sending',
        emailSendingAt: Date.now() - 120_000,
        docNumber: 'REC-0166',
        isExtra: false,
        updatedBy: 'tester',
        updatedAt: 1000,
      },
    ];

    const result = planDayEmails(visits, businessMap);
    expect(result.toSend.map((item) => item.visit.id)).toEqual(['v-sending-stale']);
    expect(result.skipped.map((v) => v.id)).toEqual(['v-sending-active']);
  });
});

describe('shouldPromptSendReceiptAfterEmailAdded', () => {
  const baseVisit: Pick<
    Visit,
    'status' | 'amount' | 'price' | 'payment' | 'paid' | 'unpaid' | 'emailStatus' | 'emailSendingAt'
  > = {
    status: 'done',
    amount: 50,
    price: 50,
    payment: 'cash',
    paid: true,
    unpaid: false,
    emailStatus: undefined,
  };

  it('returns true when adding a first valid email to a done billable shop in an unfinished round', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: baseVisit,
      })
    ).toBe(true);
  });

  it('returns true for done account or transfer jobs even before payment', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: null,
        newEmail: 'accounts@shop.com.au',
        visit: { ...baseVisit, payment: 'account', paid: false, unpaid: false },
      })
    ).toBe(true);

    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: undefined,
        newEmail: 'transfer@shop.com.au',
        visit: { ...baseVisit, payment: 'transfer', paid: false, unpaid: false },
      })
    ).toBe(true);
  });

  it('returns false when the round is already closed/finished', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: true,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: baseVisit,
      })
    ).toBe(false);
  });

  it('returns false when editing an existing email address', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: 'old@shop.com.au',
        newEmail: 'new@shop.com.au',
        visit: baseVisit,
      })
    ).toBe(false);
  });

  it('returns false when new email is empty or invalid', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'not-an-email',
        visit: baseVisit,
      })
    ).toBe(false);
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: '   ',
        visit: baseVisit,
      })
    ).toBe(false);
  });

  it('returns false when shop is not done or already sent or currently sending', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: { ...baseVisit, status: 'pending' },
      })
    ).toBe(false);
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: { ...baseVisit, emailStatus: 'sent' },
      })
    ).toBe(false);
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: { ...baseVisit, emailStatus: 'sending', emailSendingAt: Date.now() },
      })
    ).toBe(false);
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: { ...baseVisit, emailStatus: 'sending', emailSendingAt: Date.now() - 120_000 },
      })
    ).toBe(true);
  });

  it('returns false for zero-amount or unpaid cash visits', () => {
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: { ...baseVisit, amount: 0, price: 0 },
      })
    ).toBe(false);
    expect(
      shouldPromptSendReceiptAfterEmailAdded({
        dayClosed: false,
        previousEmail: '',
        newEmail: 'owner@shop.com.au',
        visit: { ...baseVisit, payment: 'cash', paid: false, unpaid: true },
      })
    ).toBe(false);
  });
});

