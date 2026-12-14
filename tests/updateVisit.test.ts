import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetDoc = vi.fn();
const mockGetDocFromCache = vi.fn();
const mockGetDocs = vi.fn();
const mockUpdateDoc = vi.fn();

vi.mock('../src/firebase', () => ({
  auth: { currentUser: { email: 'lori@example.com' } },
  db: {},
}));

vi.mock('../src/data/rounds', () => ({
  listRoundEntries: vi.fn(async () => []),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  })),
  doc: vi.fn((...args: unknown[]) => ({ args })),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  getDocFromCache: (...args: unknown[]) => mockGetDocFromCache(...args),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  setDoc: vi.fn(),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  query: vi.fn((target: unknown) => target),
  where: vi.fn(),
  orderBy: vi.fn(),
  onSnapshot: vi.fn(),
  writeBatch: vi.fn(),
  deleteField: vi.fn(() => '__deleteField__'),
  deleteDoc: vi.fn(),
  collectionGroup: vi.fn(),
}));

import { updateVisit } from '../src/data/days';
import { buildQuickDonePatch } from '../src/lib/totals';
import type { Visit } from '../src/types';

function makeVisit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: 'v1',
    businessId: 'biz-1',
    roundEntryId: 're-1',
    name: 'Test Shop',
    price: 45,
    payment: 'cash',
    order: 0,
    status: 'pending',
    updatedAt: 1000,
    updatedBy: 'lori@example.com',
    ...overrides,
  };
}

describe('updateVisit fast path and offline safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDoc.mockResolvedValue({ exists: () => false });
    mockGetDocFromCache.mockResolvedValue({ exists: () => false });
    mockGetDocs.mockResolvedValue({ docs: [] });
    mockUpdateDoc.mockResolvedValue(undefined);
  });

  it('performs zero getDoc calls and resolves immediately when backgroundSync is true even if updateDoc hangs', async () => {
    mockUpdateDoc.mockImplementationOnce(() => new Promise(() => {}));

    await updateVisit(
      '2026-12-08_lori_MON1',
      'v1',
      { status: 'done' },
      {
        existingVisit: {
          status: 'pending',
          roundEntryId: 're-1',
          businessId: 'biz-1',
        },
        dayDate: '2026-12-08',
        currentLastDoneDate: '2026-12-01',
        backgroundSync: true,
      }
    );

    expect(mockGetDoc).not.toHaveBeenCalled();
    expect(mockGetDocFromCache).not.toHaveBeenCalled();
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        status: 'done',
        doneAt: expect.any(Number),
        prevLastDoneDate: '2026-12-01',
        updatedBy: 'lori@example.com',
      })
    );
  });

  it('reports background updateDoc errors via onBackgroundError without blocking', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const boom = new Error('network down');
    mockUpdateDoc.mockRejectedValueOnce(boom);
    const onBackgroundError = vi.fn();

    await updateVisit(
      '2026-12-08_lori_MON1',
      'v1',
      { status: 'done' },
      {
        existingVisit: {
          status: 'pending',
          roundEntryId: 're-1',
          businessId: 'biz-1',
        },
        dayDate: '2026-12-08',
        currentLastDoneDate: '2026-12-01',
        backgroundSync: true,
        onBackgroundError,
      }
    );

    await vi.waitFor(() => {
      expect(onBackgroundError).toHaveBeenCalledWith(boom);
    });
    warnSpy.mockRestore();
  });

  it('falls back gracefully when existingVisit is omitted and both getDocFromCache and getDoc reject', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockGetDocFromCache.mockRejectedValueOnce(new Error('not in cache'));
    mockGetDoc.mockRejectedValue(new Error('offline'));

    await expect(
      updateVisit('2026-12-08_lori_MON1', 'v2', { status: 'done' })
    ).resolves.toBeUndefined();

    expect(mockGetDocFromCache).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        status: 'done',
        doneAt: expect.any(Number),
      })
    );
    warnSpy.mockRestore();
  });

  it('clears doneAt, prevLastDoneDate, and reboundUpdated with deleteField when reverting done -> pending', async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ id: 're-1', businessId: '' }),
    });

    await updateVisit(
      '2026-12-08_lori_MON1',
      'v3',
      { status: 'pending' },
      {
        existingVisit: {
          status: 'done',
          roundEntryId: 're-1',
          businessId: 'biz-1',
          prevLastDoneDate: '2026-12-01',
        },
        dayDate: '2026-12-08',
        currentLastDoneDate: '2026-12-08',
      }
    );

    expect(mockUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        status: 'pending',
        doneAt: '__deleteField__',
        prevLastDoneDate: '__deleteField__',
        reboundUpdated: '__deleteField__',
      })
    );
  });

  it('skips prevLastDoneDate capture and roundEntries sync when syncLastDoneDate is false', async () => {
    await updateVisit(
      '2026-12-14_sttnwndwcleaning-gmail-com_MON2',
      'extra-1',
      { status: 'done' },
      {
        existingVisit: {
          status: 'pending',
          roundEntryId: 'HIPRT9i1ml6n7gqppOR9',
          businessId: 'biz_laing_simmons_ropes_crossing_ropes_crossing',
        },
        dayDate: '2026-12-14',
        currentLastDoneDate: '2026-09-28',
        syncLastDoneDate: false,
      }
    );

    expect(mockGetDoc).not.toHaveBeenCalled();
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        status: 'done',
        doneAt: expect.any(Number),
      })
    );
    expect(mockUpdateDoc.mock.calls[0][1]).not.toHaveProperty('prevLastDoneDate');
  });
});

describe('buildQuickDonePatch', () => {
  it('keeps account jobs unpaid by default and leaves paidAt undefined', () => {
    const patch = buildQuickDonePatch(makeVisit({ payment: 'account', price: 60 }), 123456);
    expect(patch).toEqual({
      status: 'done',
      amount: 60,
      payment: 'account',
      paid: false,
      unpaid: true,
      paidAt: undefined,
    });
  });

  it('preserves account job paid status when already marked paid: true', () => {
    const patch = buildQuickDonePatch(
      makeVisit({ payment: 'account', paid: true, amount: 75 }),
      123456
    );
    expect(patch).toEqual({
      status: 'done',
      amount: 75,
      payment: 'account',
      paid: true,
      unpaid: false,
      paidAt: 123456,
    });
  });

  it('marks cash jobs paid with timestamp by default', () => {
    const patch = buildQuickDonePatch(makeVisit({ payment: 'cash', price: 35 }), 999999);
    expect(patch).toEqual({
      status: 'done',
      amount: 35,
      payment: 'cash',
      paid: true,
      unpaid: false,
      paidAt: 999999,
    });
  });

  it('preserves unpaid cash jobs as unpaid without setting paidAt', () => {
    const patch = buildQuickDonePatch(
      makeVisit({ payment: 'cash', price: 35, unpaid: true }),
      999999
    );
    expect(patch).toEqual({
      status: 'done',
      amount: 35,
      payment: 'cash',
      paid: false,
      unpaid: true,
      paidAt: undefined,
    });
  });
});
