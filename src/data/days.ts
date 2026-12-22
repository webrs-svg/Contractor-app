import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  DocumentData,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { assignJobKeys, isJobDueOnDate, parseIntervalFrequency, selectDueEntries } from '../lib/rounds';
import { hasDayActivity } from '../lib/totals';
import { DEFAULT_LEGACY_CONTRACTOR_EMAIL, emailToIdSlug, getTodayIsoDate, normalizeEmail } from '../lib/users';
import { listRoundEntries } from './rounds';
import {
  Business,
  BusinessCleanRecord,
  BusinessStatus,
  Day,
  PaymentType,
  RoundEntry,
  RoundId,
  Visit,
} from '../types';

export type Unsubscribe = () => void;

export interface DayContractorContext {
  email?: string;
  name?: string;
  share?: number;
  legacyContractorEmail?: string;
}

function getCurrentUserEmail(): string {
  return normalizeEmail(auth.currentUser?.email) || 'system';
}

async function getExcludedBusinessIds(): Promise<Set<string>> {
  const snap = await getDocs(collection(db, 'businesses'));
  const excluded = new Set<string>();
  snap.docs.forEach((d) => {
    const status = (d.data() as { status?: BusinessStatus }).status;
    if (status === 'paused' || status === 'removed') {
      excluded.add(d.id);
    }
  });
  return excluded;
}

function buildUniqueJobKeyByBusiness(
  entries: RoundEntry[],
  jobKeys: Map<string, string>
): Map<string, string> {
  const perBiz = new Map<string, Set<string>>();
  for (const entry of entries) {
    const key = jobKeys.get(entry.id);
    if (!key) continue;
    const set = perBiz.get(entry.businessId) || new Set<string>();
    set.add(key);
    perBiz.set(entry.businessId, set);
  }
  const uniqueMap = new Map<string, string>();
  for (const [bizId, keys] of perBiz.entries()) {
    if (keys.size === 1) {
      uniqueMap.set(bizId, Array.from(keys)[0]);
    }
  }
  return uniqueMap;
}

function resolveVisitJobKey(
  visit: Pick<Visit, 'roundEntryId' | 'businessId' | 'jobId'>,
  jobKeys: Map<string, string>,
  uniqueByBiz: Map<string, string>
): string | undefined {
  if (visit.roundEntryId && jobKeys.has(visit.roundEntryId)) {
    return jobKeys.get(visit.roundEntryId);
  }
  if (visit.businessId && visit.jobId?.trim()) {
    return `${visit.businessId}::id::${visit.jobId.trim()}`;
  }
  if (visit.businessId && !visit.roundEntryId && !visit.jobId?.trim() && uniqueByBiz.has(visit.businessId)) {
    return uniqueByBiz.get(visit.businessId);
  }
  return undefined;
}

export function buildDayDocId(date: string, roundId: RoundId, contractorEmail?: string): string {
  if (contractorEmail && contractorEmail.trim()) {
    return `${date}_${roundId}_${emailToIdSlug(contractorEmail)}`;
  }
  return `${date}_${roundId}`;
}

export async function formatDayId(
  date: string,
  roundId: RoundId,
  contractor?: { email?: string; legacyContractorEmail?: string }
): Promise<string> {
  if (!contractor?.email?.trim()) {
    return buildDayDocId(date, roundId);
  }

  const normEmail = normalizeEmail(contractor.email);
  const scopedId = buildDayDocId(date, roundId, normEmail);
  const scopedSnap = await getDoc(doc(db, 'days', scopedId));
  if (scopedSnap.exists()) {
    return scopedId;
  }

  const legacyId = buildDayDocId(date, roundId);
  const legacySnap = await getDoc(doc(db, 'days', legacyId));
  if (legacySnap.exists()) {
    const legacyData = legacySnap.data() as Partial<Day>;
    const legacyOwner = normalizeEmail(
      legacyData.contractorEmail || contractor.legacyContractorEmail || DEFAULT_LEGACY_CONTRACTOR_EMAIL
    );
    if (legacyOwner === normEmail) {
      return legacyId;
    }
  }

  return scopedId;
}

export async function startDay(
  date: string,
  roundId: RoundId,
  contractor?: DayContractorContext
): Promise<string> {
  const dayId = await formatDayId(date, roundId, contractor);
  const dayRef = doc(db, 'days', dayId);
  const daySnap = await getDoc(dayRef);
  const contractorEmail = contractor?.email ? normalizeEmail(contractor.email) : undefined;

  if (daySnap.exists()) {
    const dayData = daySnap.data() as Omit<Day, 'id'>;
    const visitsCol = collection(db, 'days', dayId, 'visits');
    const existingVisits = await getDocs(visitsCol);
    const fromCache = !!existingVisits.metadata?.fromCache;

    if (existingVisits.empty && (dayData.closed || fromCache)) {
      return dayId;
    }

    if (!existingVisits.empty) {
      const isClosed = !!dayData.closed;
      if (contractor && !isClosed) {
        const metaPatch: Record<string, unknown> = {};
        if (!dayData.contractorEmail && contractorEmail) {
          metaPatch.contractorEmail = contractorEmail;
        }
        if (!dayData.contractorName && contractor.name) {
          metaPatch.contractorName = contractor.name;
        }
        const visitsList: Visit[] = existingVisits.docs.map((vDoc) => ({
          id: vDoc.id,
          ...(vDoc.data() as Omit<Visit, 'id'>),
        }));
        if (
          !hasDayActivity({ id: dayId, ...dayData }, visitsList) &&
          dayData.contractorShare !== contractor.share
        ) {
          metaPatch.contractorShare = contractor.share;
        }
        if (Object.keys(metaPatch).length > 0) {
          await updateDoc(dayRef, metaPatch);
        }
      }

      try {
        const allEntries = await listRoundEntries();
        const excludedIds = isClosed ? new Set<string>() : await getExcludedBusinessIds();
        const jobKeys = assignJobKeys(allEntries);
        const uniqueByBiz = buildUniqueJobKeyByBusiness(allEntries, jobKeys);

        const todayIso = getTodayIsoDate();
        const refDate = date <= todayIso ? date : todayIso;
        const dueEntries = selectDueEntries(allEntries, roundId, date, false, refDate)
          .filter((e) => !excludedIds.has(e.businessId))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

        const entryMap = new Map<string, { entry: RoundEntry; order: number; jobKey: string }>();
        const jobKeyMap = new Map<string, { entry: RoundEntry; order: number; jobKey: string }>();

        dueEntries.forEach((entry, idx) => {
          const order = entry.order ?? idx;
          const jobKey = jobKeys.get(entry.id) || entry.id;
          const item = { entry, order, jobKey };
          entryMap.set(entry.id, item);
          if (!jobKeyMap.has(jobKey)) {
            jobKeyMap.set(jobKey, item);
          }
        });

        const intervalJobKeys = new Set<string>();
        if (!isClosed) {
          for (const e of allEntries) {
            if (parseIntervalFrequency(e.frequency) || parseIntervalFrequency(e.extraInfo)) {
              const key = jobKeys.get(e.id);
              if (key) intervalJobKeys.add(key);
            }
          }
        }

        const presentEntryIds = new Set<string>();
        const presentJobKeys = new Set<string>();

        for (const vDoc of existingVisits.docs) {
          const v = vDoc.data() as Visit;
          const resolvedJobKey = resolveVisitJobKey(v, jobKeys, uniqueByBiz);
          const match = v.isExtra
            ? undefined
            : (v.roundEntryId ? entryMap.get(v.roundEntryId) : undefined) ??
              (resolvedJobKey ? jobKeyMap.get(resolvedJobKey) : undefined);

          if (!isClosed && v.status === 'pending' && !v.isExtra && v.businessId) {
            if (excludedIds.has(v.businessId)) {
              await deleteDoc(vDoc.ref);
              continue;
            }
            if (resolvedJobKey && intervalJobKeys.has(resolvedJobKey) && !match) {
              await deleteDoc(vDoc.ref);
              continue;
            }
            if (v.roundEntryId && allEntries.length > 0 && !match) {
              await deleteDoc(vDoc.ref);
              continue;
            }
          }

          if (v.roundEntryId) presentEntryIds.add(v.roundEntryId);
          if (resolvedJobKey) presentJobKeys.add(resolvedJobKey);

          if (match) {
            presentEntryIds.add(match.entry.id);
            presentJobKeys.add(match.jobKey);
          }

          if (!v.isExtra && match) {
            const newOrder = match.order;
            const newGroup = match.entry.group ?? v.group ?? '';
            const newDesc = match.entry.jobDescription ?? '';
            const newJobId = match.entry.jobId;
            const patch: Record<string, unknown> = {};

            if (v.order !== newOrder) patch.order = newOrder;

            if (!isClosed) {
              if (v.group !== newGroup) patch.group = newGroup;
              if (v.roundEntryId !== match.entry.id) patch.roundEntryId = match.entry.id;
              if (newJobId && v.jobId !== newJobId) patch.jobId = newJobId;

              if (v.status === 'pending') {
                if ((v.jobDescription ?? '') !== newDesc) patch.jobDescription = newDesc;
                if ((v.frequency ?? '') !== (match.entry.frequency || '')) {
                  patch.frequency = match.entry.frequency || '';
                }
                const targetPrice = match.entry.price ?? 0;
                if (v.price !== targetPrice) {
                  if (v.amount === v.price) patch.amount = targetPrice;
                  patch.price = targetPrice;
                }
              } else if (v.jobDescription === undefined && newDesc) {
                patch.jobDescription = newDesc;
              }
            }

            if (Object.keys(patch).length > 0) {
              await updateDoc(vDoc.ref, patch);
            }
          }
        }

        if (!isClosed) {
          const now = Date.now();
          const user = getCurrentUserEmail();
          const effectiveEmail = dayData.contractorEmail
            ? normalizeEmail(dayData.contractorEmail)
            : contractorEmail;

          for (let i = 0; i < dueEntries.length; i++) {
            const entry = dueEntries[i];
            const jobKey = jobKeys.get(entry.id) || entry.id;
            if (!presentEntryIds.has(entry.id) && !presentJobKeys.has(jobKey)) {
              const busSnap = await getDoc(doc(db, 'businesses', entry.businessId));
              const bus = busSnap.exists()
                ? ({ id: busSnap.id, ...(busSnap.data() as Omit<Business, 'id'>) } as Business)
                : undefined;

              const visitRef = doc(visitsCol);
              const visitData: Omit<Visit, 'id'> = {
                roundEntryId: entry.id,
                businessId: entry.businessId,
                ...(entry.jobId ? { jobId: entry.jobId } : {}),
                name: bus?.name || entry.jobDescription || 'Unknown',
                jobDescription: entry.jobDescription || '',
                order: entry.order ?? i,
                group: entry.group ?? '',
                price: entry.price ?? 0,
                status: 'pending',
                amount: entry.price ?? 0,
                payment: bus?.defaultPayment || 'cash',
                isExtra: false,
                updatedBy: user,
                updatedAt: now,
                frequency: entry.frequency || '',
                ...(effectiveEmail ? { contractorEmail: effectiveEmail } : {}),
              };
              await setDoc(visitRef, visitData);
              presentEntryIds.add(entry.id);
              presentJobKeys.add(jobKey);
            }
          }
        }
      } catch (err) {
        console.warn('Notice: Could not reconcile visits on startDay:', err);
      }
      return dayId;
    }
  }

  await setDoc(
    dayRef,
    {
      date,
      roundId,
      closed: false,
      startedAt: Date.now(),
      ...(contractorEmail ? { contractorEmail } : {}),
      ...(contractor?.name ? { contractorName: contractor.name } : {}),
      ...(typeof contractor?.share === 'number' ? { contractorShare: contractor.share } : {}),
    },
    { merge: true }
  );

  const allEntries = await listRoundEntries();
  const excludedIds = await getExcludedBusinessIds();
  const todayIso = getTodayIsoDate();
  const refDate = date <= todayIso ? date : todayIso;
  const dueEntries = selectDueEntries(allEntries, roundId, date, false, refDate)
    .filter((e) => !excludedIds.has(e.businessId))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (dueEntries.length === 0) {
    return dayId;
  }

  const busSnaps = await Promise.all(
    dueEntries.map((e) => getDoc(doc(db, 'businesses', e.businessId)))
  );
  const busMap = new Map<string, Business>();
  busSnaps.forEach((s) => {
    if (s.exists()) {
      busMap.set(s.id, { id: s.id, ...(s.data() as Omit<Business, 'id'>) });
    }
  });

  const now = Date.now();
  const user = getCurrentUserEmail();

  const batch = writeBatch(db);
  for (let i = 0; i < dueEntries.length; i++) {
    const entry = dueEntries[i];
    const bus = busMap.get(entry.businessId);
    const visitRef = doc(collection(db, 'days', dayId, 'visits'));

    const visitData: Omit<Visit, 'id'> = {
      roundEntryId: entry.id,
      businessId: entry.businessId,
      ...(entry.jobId ? { jobId: entry.jobId } : {}),
      name: bus?.name || entry.jobDescription || 'Unknown',
      jobDescription: entry.jobDescription || '',
      order: entry.order ?? i,
      group: entry.group ?? '',
      price: entry.price ?? 0,
      status: 'pending',
      amount: entry.price ?? 0,
      payment: bus?.defaultPayment || 'cash',
      isExtra: false,
      updatedBy: user,
      updatedAt: now,
      frequency: entry.frequency || '',
      ...(contractorEmail ? { contractorEmail } : {}),
    };

    batch.set(visitRef, visitData);
  }

  await batch.commit();
  return dayId;
}

export function watchDay(
  dayId: string,
  cb: (day: Day | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const dayRef = doc(db, 'days', dayId);
  return onSnapshot(
    dayRef,
    (snap) => {
      if (snap.exists()) {
        cb({ id: snap.id, ...(snap.data() as Omit<Day, 'id'>) });
      } else {
        cb(null);
      }
    },
    (err) => {
      console.error(`watchDay(${dayId}) error:`, err);
      onError?.(err);
    }
  );
}

export function watchVisits(
  dayId: string,
  cb: (visits: Visit[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const visitsCol = collection(db, 'days', dayId, 'visits');
  return onSnapshot(
    visitsCol,
    (snap) => {
      const visits: Visit[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Visit, 'id'>),
      }));
      visits.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      cb(visits);
    },
    (err) => {
      console.error(`watchVisits(${dayId}) error:`, err);
      onError?.(err);
    }
  );
}

export function watchDaysForDate(
  date: string,
  cb: (days: Day[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'days'), where('date', '==', date));
  return onSnapshot(
    q,
    (snap) => {
      const list: Day[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Day, 'id'>),
      }));
      cb(list);
    },
    (err) => {
      console.error(`watchDaysForDate(${date}) error:`, err);
      onError?.(err);
    }
  );
}

export async function updateJobLastDoneDate(
  roundEntryId: string,
  lastDoneDate: string | null
): Promise<void> {
  const entryRef = doc(db, 'roundEntries', roundEntryId);
  const entrySnap = await getDoc(entryRef);
  if (!entrySnap.exists()) return;

  const entry = entrySnap.data() as RoundEntry;
  const businessId = entry.businessId;
  const value = lastDoneDate || deleteField();

  if (businessId) {
    const allBizEntries = await listRoundEntries(undefined, businessId);
    const jobKeys = assignJobKeys(allBizEntries);
    const targetKey = jobKeys.get(roundEntryId);
    const siblings = targetKey
      ? allBizEntries.filter((e) => jobKeys.get(e.id) === targetKey)
      : allBizEntries.filter((e) => e.id === roundEntryId);

    if (siblings.length > 0) {
      const batch = writeBatch(db);
      siblings.forEach((s) => {
        batch.update(doc(db, 'roundEntries', s.id), { lastDoneDate: value });
      });
      await batch.commit();
    } else {
      await updateDoc(entryRef, { lastDoneDate: value });
    }
  } else {
    await updateDoc(entryRef, { lastDoneDate: value });
  }
}

export async function findPreviousDoneDateForJob(params: {
  businessId?: string;
  roundEntryId?: string;
  jobId?: string;
  excludeDayId?: string;
  excludeVisitId?: string;
}): Promise<string | null> {
  const { businessId, roundEntryId, jobId, excludeDayId, excludeVisitId } = params;

  const targetEntryIds = new Set<string>();
  if (roundEntryId) targetEntryIds.add(roundEntryId);

  let hasSingleJobForBiz = false;
  if (businessId) {
    const bizEntries = await listRoundEntries(undefined, businessId);
    const jobKeys = assignJobKeys(bizEntries);
    const distinctKeys = new Set(jobKeys.values());
    hasSingleJobForBiz = distinctKeys.size === 1;

    let targetKey = roundEntryId ? jobKeys.get(roundEntryId) : undefined;
    if (!targetKey && jobId?.trim()) {
      const matched = bizEntries.find((e) => e.jobId?.trim() === jobId.trim());
      if (matched) targetKey = jobKeys.get(matched.id);
    }
    if (!targetKey && hasSingleJobForBiz) {
      targetKey = Array.from(distinctKeys)[0];
    }

    if (targetKey) {
      for (const e of bizEntries) {
        if (jobKeys.get(e.id) === targetKey) {
          targetEntryIds.add(e.id);
        }
      }
    }
  }

  const daysSnap = await getDocs(query(collection(db, 'days'), orderBy('date', 'desc')));
  for (const dDoc of daysSnap.docs) {
    if (excludeDayId && dDoc.id === excludeDayId && !excludeVisitId) continue;
    const dDate = (dDoc.data().date as string) || dDoc.id.split('_')[0];
    if (!dDate) continue;

    const vSnap = await getDocs(collection(db, 'days', dDoc.id, 'visits'));
    for (const vDoc of vSnap.docs) {
      if (excludeDayId && dDoc.id === excludeDayId && excludeVisitId && vDoc.id === excludeVisitId) {
        continue;
      }
      const v = vDoc.data() as Visit;
      if (v.status !== 'done' || v.isExtra) continue;

      const matchesByEntry = Boolean(v.roundEntryId && targetEntryIds.has(v.roundEntryId));
      const matchesByJobId = Boolean(jobId?.trim() && v.jobId?.trim() === jobId.trim());
      const matchesLegacy = Boolean(
        hasSingleJobForBiz && businessId && v.businessId === businessId && !v.roundEntryId && !v.jobId?.trim()
      );
      if (matchesByEntry || matchesByJobId || matchesLegacy) {
        return dDate;
      }
    }
  }
  return null;
}

export interface UpdateVisitOptions {
  existingVisit?: Pick<
    Visit,
    'status' | 'roundEntryId' | 'businessId' | 'jobId' | 'prevLastDoneDate'
  >;
  dayDate?: string;
  currentLastDoneDate?: string;
  backgroundSync?: boolean;
  onBackgroundError?: (err: unknown) => void;
  syncLastDoneDate?: boolean;
}

function resolveDayDateSync(dayId: string, explicit?: string): string | undefined {
  if (explicit && /^\d{4}-\d{2}-\d{2}$/.test(explicit)) return explicit;
  const fromId = dayId.split('_')[0];
  if (fromId && /^\d{4}-\d{2}-\d{2}$/.test(fromId)) return fromId;
  return undefined;
}

export async function updateVisit(
  dayId: string,
  visitId: string,
  patch: Partial<Visit>,
  options?: UpdateVisitOptions
): Promise<void> {
  const visitRef = doc(db, 'days', dayId, 'visits', visitId);
  const now = Date.now();
  const user = getCurrentUserEmail();

  const cleanPatch: Record<string, unknown> = {
    updatedAt: now,
    updatedBy: user,
  };

  for (const [k, v] of Object.entries(patch)) {
    if (k === 'id') continue;
    if (v === undefined) {
      if (
        k === 'notDoneReason' ||
        k === 'note' ||
        k === 'paidAt' ||
        k === 'solvedAt' ||
        k === 'unpaid' ||
        k === 'prevLastDoneDate' ||
        k === 'reboundUpdated' ||
        k === 'emailError' ||
        k === 'emailSendingAt' ||
        k === 'doneAt'
      ) {
        cleanPatch[k] = deleteField();
      }
    } else {
      cleanPatch[k] = v;
    }
  }

  if (patch.status && patch.status !== 'notDone') {
    cleanPatch.notDoneReason = deleteField();
  }

  let prevVisit: Visit | undefined;
  let prevStatus: Visit['status'] | undefined;
  let targetRoundEntryId = patch.roundEntryId;

  if (patch.status !== undefined) {
    if (options?.existingVisit) {
      prevVisit = options.existingVisit as Visit;
      prevStatus = prevVisit.status;
      targetRoundEntryId = patch.roundEntryId || prevVisit.roundEntryId;
    } else {
      try {
        let vSnap;
        try {
          vSnap = await getDocFromCache(visitRef);
        } catch {
          vSnap = undefined;
        }
        if (!vSnap || !vSnap.exists()) {
          vSnap = await getDoc(visitRef);
        }
        if (vSnap.exists()) {
          prevVisit = vSnap.data() as Visit;
          prevStatus = prevVisit.status;
          targetRoundEntryId = patch.roundEntryId || prevVisit.roundEntryId;
        }
      } catch (err) {
        console.warn('Notice: Could not inspect previous visit state before updateDoc:', err);
      }
    }
  }

  const shouldSyncLastDone = options?.syncLastDoneDate !== false;
  const transitioningToDone = patch.status === 'done';
  const revertingFromDone =
    prevStatus === 'done' && Boolean(patch.status) && patch.status !== 'done';

  if (patch.status === 'done' && prevStatus !== 'done' && patch.doneAt === undefined) {
    cleanPatch.doneAt = now;
  } else if (revertingFromDone) {
    cleanPatch.doneAt = deleteField();
  }

  let dayDate = resolveDayDateSync(dayId, options?.dayDate);
  if (shouldSyncLastDone && patch.status === 'done' && prevStatus !== 'done' && targetRoundEntryId) {
    if (options?.currentLastDoneDate !== undefined) {
      if (dayDate && options.currentLastDoneDate !== dayDate) {
        cleanPatch.prevLastDoneDate = options.currentLastDoneDate;
      }
    } else {
      try {
        const [daySnap, entrySnap] = await Promise.all([
          dayDate ? Promise.resolve(null) : getDoc(doc(db, 'days', dayId)),
          getDoc(doc(db, 'roundEntries', targetRoundEntryId)),
        ]);
        if (!dayDate && daySnap && daySnap.exists()) {
          dayDate = (daySnap.data().date as string) || undefined;
        }
        if (dayDate && entrySnap.exists() && entrySnap.data().lastDoneDate !== dayDate) {
          cleanPatch.prevLastDoneDate = (entrySnap.data() as RoundEntry).lastDoneDate || '';
        }
      } catch (err) {
        console.warn('Notice: Could not capture prevLastDoneDate before updateDoc:', err);
      }
    }
  } else if (revertingFromDone) {
    cleanPatch.reboundUpdated = deleteField();
    if (shouldSyncLastDone) {
      cleanPatch.prevLastDoneDate = deleteField();
    }
  }

  const syncRoundEntryAfterUpdate = async () => {
    if (!shouldSyncLastDone) return;
    if (transitioningToDone && targetRoundEntryId) {
      try {
        let effectiveDate = dayDate;
        if (!effectiveDate) {
          const daySnap = await getDoc(doc(db, 'days', dayId));
          effectiveDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;
        }
        if (effectiveDate) {
          await updateJobLastDoneDate(targetRoundEntryId, effectiveDate);
        }
      } catch (err) {
        console.warn('Notice: Could not update lastDoneDate on roundEntry:', err);
      }
    } else if (revertingFromDone && targetRoundEntryId) {
      try {
        let dDate = dayDate;
        if (!dDate) {
          const daySnap = await getDoc(doc(db, 'days', dayId));
          dDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;
        }
        let entryExists = true;
        let entryLastDoneDate: string | undefined;
        if (options?.currentLastDoneDate !== undefined) {
          entryLastDoneDate = options.currentLastDoneDate || undefined;
        } else {
          const entrySnap = await getDoc(doc(db, 'roundEntries', targetRoundEntryId));
          entryExists = entrySnap.exists();
          entryLastDoneDate = entrySnap.exists()
            ? (entrySnap.data().lastDoneDate as string | undefined)
            : undefined;
        }
        if (entryExists && dDate && entryLastDoneDate === dDate) {
          const prevDate =
            prevVisit?.prevLastDoneDate !== undefined
              ? prevVisit.prevLastDoneDate || null
              : await findPreviousDoneDateForJob({
                  businessId: prevVisit?.businessId,
                  roundEntryId: targetRoundEntryId,
                  jobId: prevVisit?.jobId,
                  excludeDayId: dayId,
                  excludeVisitId: visitId,
                });
          await updateJobLastDoneDate(targetRoundEntryId, prevDate);
        }
      } catch (err) {
        console.warn('Notice: Could not revert lastDoneDate on roundEntry:', err);
      }
    }
  };

  if (options?.backgroundSync) {
    void updateDoc(visitRef, cleanPatch)
      .then(() => syncRoundEntryAfterUpdate())
      .catch((err) => {
        console.warn('Background updateVisit sync error:', err);
        options.onBackgroundError?.(err);
      });
    return;
  }

  await updateDoc(visitRef, cleanPatch);
  await syncRoundEntryAfterUpdate();
}

export async function addExtraVisit(
  dayId: string,
  v: Omit<Visit, 'id' | 'order' | 'updatedAt' | 'updatedBy' | 'isExtra'>
): Promise<string> {
  const visitsCol = collection(db, 'days', dayId, 'visits');
  const existing = await getDocs(visitsCol);

  let maxOrder = -1;
  existing.docs.forEach((d) => {
    const order = d.data().order;
    if (typeof order === 'number' && order > maxOrder) {
      maxOrder = order;
    }
  });

  const now = Date.now();
  const user = getCurrentUserEmail();
  const visitRef = doc(visitsCol);

  const cleanInput: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (val !== undefined) {
      cleanInput[k] = val;
    }
  }

  const visitData: Record<string, unknown> = {
    ...cleanInput,
    order: maxOrder + 1,
    isExtra: true,
    updatedAt: now,
    updatedBy: user,
    ...(v.status === 'done' && v.doneAt === undefined ? { doneAt: now } : {}),
  };

  await setDoc(visitRef, visitData);
  return visitRef.id;
}

export async function addOnRequestVisit(
  dayId: string,
  businessId: string,
  options?: {
    roundEntryId?: string;
    jobId?: string;
    jobDescription?: string;
    price?: number;
    frequency?: string;
    group?: string;
    contractorEmail?: string;
  }
): Promise<string> {
  const busRef = doc(db, 'businesses', businessId);
  const busSnap = await getDoc(busRef);
  if (!busSnap.exists()) {
    throw new Error(`Business not found: ${businessId}`);
  }
  const bus = busSnap.data() as Business;

  const entries = await listRoundEntries(undefined, businessId);
  const selectedEntry = options
    ? options.roundEntryId
      ? entries.find((e) => e.id === options.roundEntryId)
      : undefined
    : entries[0];

  const price = options?.price ?? selectedEntry?.price ?? 0;
  const fallbackGroup =
    selectedEntry?.group ||
    entries[0]?.group ||
    (bus.suburb ? `${bus.suburb} (On-Request)` : 'On-Request');
  const group = options?.group || fallbackGroup;
  const resolvedJobId = options ? options.jobId ?? selectedEntry?.jobId : entries[0]?.jobId;
  const resolvedRoundEntryId = options ? options.roundEntryId : entries[0]?.id;

  const visitData: Omit<Visit, 'id' | 'order' | 'updatedAt' | 'updatedBy' | 'isExtra'> = {
    businessId,
    ...(resolvedJobId ? { jobId: resolvedJobId } : {}),
    name: bus.name,
    jobDescription: options?.jobDescription ?? selectedEntry?.jobDescription ?? '',
    group,
    price,
    status: 'pending',
    amount: price,
    payment: bus.defaultPayment || 'cash',
    frequency: options?.frequency ?? (selectedEntry?.frequency || 'On Request'),
    ...(options?.contractorEmail ? { contractorEmail: options.contractorEmail } : {}),
  };

  if (resolvedRoundEntryId) {
    visitData.roundEntryId = resolvedRoundEntryId;
  }

  return addExtraVisit(dayId, visitData);
}

export async function setBanked(dayId: string, amount: number, note?: string): Promise<void> {
  const dayRef = doc(db, 'days', dayId);
  const patch: Record<string, unknown> = {
    bankedAmount: amount,
    bankedBy: getCurrentUserEmail(),
    bankedAt: Date.now(),
  };
  if (note !== undefined) {
    patch.bankedNote = note;
  }
  await updateDoc(dayRef, patch);
}

export async function setDayClosed(
  dayId: string,
  closed: boolean,
  options?: { lockShare?: number; contractorEmail?: string; contractorName?: string }
): Promise<void> {
  const dayRef = doc(db, 'days', dayId);
  const patch: Record<string, unknown> = {
    closed,
    closedAt: closed ? Date.now() : deleteField(),
  };

  if (closed && options) {
    try {
      const snap = await getDoc(dayRef);
      const existing = snap.exists() ? (snap.data() as Partial<Day>) : undefined;
      if (existing?.contractorShare === undefined && typeof options.lockShare === 'number') {
        patch.contractorShare = options.lockShare;
      }
      if (!existing?.contractorEmail && options.contractorEmail?.trim()) {
        patch.contractorEmail = normalizeEmail(options.contractorEmail);
      }
      if (!existing?.contractorName && options.contractorName?.trim()) {
        patch.contractorName = options.contractorName.trim();
      }
    } catch {
      if (typeof options.lockShare === 'number') {
        patch.contractorShare = options.lockShare;
      }
    }
  }

  await updateDoc(dayRef, patch);
}

export async function updateDayContractorMeta(
  dayId: string,
  patch: { contractorShare?: number; contractorEmail?: string; contractorName?: string }
): Promise<void> {
  const dayRef = doc(db, 'days', dayId);
  const clean: Record<string, unknown> = {};
  if (typeof patch.contractorShare === 'number' && !Number.isNaN(patch.contractorShare)) {
    clean.contractorShare = Math.min(1, Math.max(0, patch.contractorShare));
  }
  if (patch.contractorEmail !== undefined) {
    clean.contractorEmail = normalizeEmail(patch.contractorEmail);
  }
  if (patch.contractorName !== undefined) {
    clean.contractorName = patch.contractorName.trim();
  }
  if (Object.keys(clean).length === 0) return;
  await updateDoc(dayRef, clean);
}

export async function deleteDay(dayId: string): Promise<void> {
  const dayRef = doc(db, 'days', dayId);
  const daySnap = await getDoc(dayRef);
  const dayDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;

  const visitsCol = collection(db, 'days', dayId, 'visits');
  const visitsSnap = await getDocs(visitsCol);

  const doneVisitsWithEntry: Visit[] = [];
  visitsSnap.docs.forEach((vDoc) => {
    const v = { id: vDoc.id, ...(vDoc.data() as Omit<Visit, 'id'>) };
    if (v.status === 'done' && v.roundEntryId) {
      doneVisitsWithEntry.push(v);
    }
  });

  if (!visitsSnap.empty) {
    let delBatch = writeBatch(db);
    let delCount = 0;
    for (const v of visitsSnap.docs) {
      delBatch.delete(v.ref);
      delCount++;
      if (delCount >= 400) {
        await delBatch.commit();
        delBatch = writeBatch(db);
        delCount = 0;
      }
    }
    if (delCount > 0) {
      await delBatch.commit();
    }
  }

  try {
    const notesCol = collection(db, 'notes');
    const notesSnap = await getDocs(query(notesCol, where('dayId', '==', dayId)));
    if (!notesSnap.empty) {
      const noteBatch = writeBatch(db);
      for (const n of notesSnap.docs) {
        noteBatch.delete(n.ref);
      }
      await noteBatch.commit();
    }
  } catch (err) {
    console.warn('Could not clean up notes for day:', dayId, err);
  }

  await deleteDoc(dayRef);

  if (dayDate && doneVisitsWithEntry.length > 0) {
    const seenEntryIds = new Set<string>();
    for (const v of doneVisitsWithEntry) {
      const entryId = v.roundEntryId!;
      if (seenEntryIds.has(entryId)) continue;
      seenEntryIds.add(entryId);
      try {
        const entrySnap = await getDoc(doc(db, 'roundEntries', entryId));
        if (entrySnap.exists() && (entrySnap.data() as RoundEntry).lastDoneDate === dayDate) {
          const prevDate =
            v.prevLastDoneDate !== undefined
              ? v.prevLastDoneDate || null
              : await findPreviousDoneDateForJob({
                  businessId: v.businessId,
                  roundEntryId: entryId,
                  jobId: v.jobId,
                  excludeDayId: dayId,
                });
          await updateJobLastDoneDate(entryId, prevDate);
        }
      } catch (err) {
        console.warn('Notice: Could not revert lastDoneDate on roundEntry after deleteDay:', err);
      }
    }
  }
}

export async function listDaysInMonth(yyyyMm: string): Promise<{ day: Day; visits: Visit[] }[]> {
  const col = collection(db, 'days');
  const start = `${yyyyMm}-01`;
  const end = `${yyyyMm}-31\uf8ff`;

  const q = query(col, where('date', '>=', start), where('date', '<=', end));
  const snap = await getDocs(q);

  if (snap.empty) {
    return [];
  }

  const results: { day: Day; visits: Visit[] }[] = await Promise.all(
    snap.docs.map(async (dayDoc) => {
      const day: Day = { id: dayDoc.id, ...(dayDoc.data() as Omit<Day, 'id'>) };
      const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
      const visitsSnap = await getDocs(visitsCol);
      const visits = visitsSnap.docs.map(
        (v) => ({ id: v.id, ...(v.data() as Omit<Visit, 'id'>) })
      );
      visits.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return { day, visits };
    })
  );

  results.sort((a, b) => a.day.date.localeCompare(b.day.date));
  return results;
}

export async function resetDayVisits(
  date: string,
  roundId: RoundId,
  contractor?: DayContractorContext
): Promise<string> {
  const dayId = await formatDayId(date, roundId, contractor);
  const dayRef = doc(db, 'days', dayId);
  const contractorEmail = contractor?.email ? normalizeEmail(contractor.email) : undefined;

  const visitsSnap = await getDocs(collection(db, 'days', dayId, 'visits'));
  if (!visitsSnap.empty) {
    let delBatch = writeBatch(db);
    let delCount = 0;
    for (const v of visitsSnap.docs) {
      delBatch.delete(v.ref);
      delCount++;
      if (delCount >= 400) {
        await delBatch.commit();
        delBatch = writeBatch(db);
        delCount = 0;
      }
    }
    if (delCount > 0) {
      await delBatch.commit();
    }
  }

  await setDoc(
    dayRef,
    {
      date,
      roundId,
      closed: false,
      startedAt: Date.now(),
      closedAt: deleteField(),
      ...(contractorEmail ? { contractorEmail } : {}),
      ...(contractor?.name ? { contractorName: contractor.name } : {}),
      ...(typeof contractor?.share === 'number' ? { contractorShare: contractor.share } : {}),
    },
    { merge: true }
  );

  const allEntries = await listRoundEntries();
  const excludedIds = await getExcludedBusinessIds();
  const dueEntries = selectDueEntries(allEntries, roundId, date)
    .filter((e) => !excludedIds.has(e.businessId))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (dueEntries.length === 0) {
    return dayId;
  }

  const busSnaps = await Promise.all(
    dueEntries.map((e) => getDoc(doc(db, 'businesses', e.businessId)))
  );
  const busMap = new Map<string, Business>();
  busSnaps.forEach((s) => {
    if (s.exists()) {
      busMap.set(s.id, { id: s.id, ...(s.data() as Omit<Business, 'id'>) });
    }
  });

  const now = Date.now();
  const user = getCurrentUserEmail();

  const batch = writeBatch(db);
  for (let i = 0; i < dueEntries.length; i++) {
    const entry = dueEntries[i];
    const bus = busMap.get(entry.businessId);
    const visitRef = doc(collection(db, 'days', dayId, 'visits'));

    const visitData: Omit<Visit, 'id'> = {
      roundEntryId: entry.id,
      businessId: entry.businessId,
      ...(entry.jobId ? { jobId: entry.jobId } : {}),
      name: bus?.name || entry.jobDescription || 'Unknown',
      jobDescription: entry.jobDescription || '',
      order: entry.order ?? i,
      group: entry.group ?? '',
      price: entry.price ?? 0,
      status: 'pending',
      amount: entry.price ?? 0,
      payment: bus?.defaultPayment || 'cash',
      isExtra: false,
      updatedBy: user,
      updatedAt: now,
      frequency: entry.frequency || '',
      ...(contractorEmail ? { contractorEmail } : {}),
    };

    batch.set(visitRef, visitData);
  }

  await batch.commit();
  return dayId;
}

export async function toggleVisitPaid(
  dayId: string,
  visitId: string,
  paid: boolean
): Promise<void> {
  await updateVisit(dayId, visitId, {
    paid,
    paidAt: paid ? Date.now() : undefined,
  });
}

export interface PendingVisitItem {
  day: Day;
  visit: Visit;
}

const isPendingVisitPredicate = (v: Visit): boolean => v.followUp === true && !v.solvedAt;
const isSolvedVisitPredicate = (v: Visit): boolean => Boolean(v.solvedAt);

function sortPendingItems(items: PendingVisitItem[]): PendingVisitItem[] {
  return [...items].sort((a, b) => {
    const dateCmp = (b.day.date || '').localeCompare(a.day.date || '');
    return dateCmp !== 0 ? dateCmp : (a.visit.order ?? 0) - (b.visit.order ?? 0);
  });
}

function buildFallbackDayFromId(dayId: string): Day {
  return {
    id: dayId,
    date: dayId.split('_')[0] || '',
    roundId: (dayId.split('_')[1] as RoundId) || 'MON1',
    closed: true,
  };
}

async function fetchDaysByIds(dayIds: string[]): Promise<Map<string, Day>> {
  const uniqueIds = Array.from(new Set(dayIds.filter(Boolean)));
  const entries = await Promise.all(
    uniqueIds.map(async (id): Promise<[string, Day]> => {
      try {
        const snap = await getDoc(doc(db, 'days', id));
        if (snap && snap.exists()) {
          return [id, { id: snap.id, ...(snap.data() as Omit<Day, 'id'>) }];
        }
      } catch (err) {
        console.warn(`Notice: Could not load day ${id}, using parsed fallback:`, err);
      }
      return [id, buildFallbackDayFromId(id)];
    })
  );
  return new Map(entries);
}

function collectMatchingVisits(
  target: PendingVisitItem[],
  seenKeys: Set<string>,
  day: Day,
  docs: QueryDocumentSnapshot<DocumentData>[],
  predicate: (v: Visit) => boolean
): void {
  for (const d of docs) {
    const visit: Visit = { id: d.id, ...(d.data() as Omit<Visit, 'id'>) };
    if (!predicate(visit)) continue;
    const key = `${day.id}:${visit.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      target.push({ day, visit });
    }
  }
}

export async function listPendingAndSolvedVisits(): Promise<{
  pending: PendingVisitItem[];
  solved: PendingVisitItem[];
}> {
  const cg = collectionGroup(db, 'visits');
  if (cg) {
    try {
      const [followUpSnap, solvedSnap] = await Promise.all([
        getDocs(query(cg, where('followUp', '==', true))),
        getDocs(query(cg, where('solvedAt', '>', 0))),
      ]);

      const allDayIds = [...followUpSnap.docs, ...solvedSnap.docs]
        .map((d) => d.ref?.parent?.parent?.id)
        .filter((id): id is string => Boolean(id));

      const dayMap = await fetchDaysByIds(allDayIds);

      const pending: PendingVisitItem[] = [];
      const pendingSeen = new Set<string>();
      for (const vDoc of followUpSnap.docs) {
        const dayId = vDoc.ref?.parent?.parent?.id;
        if (!dayId) continue;
        const day = dayMap.get(dayId) ?? buildFallbackDayFromId(dayId);
        collectMatchingVisits(pending, pendingSeen, day, [vDoc], isPendingVisitPredicate);
      }

      const solved: PendingVisitItem[] = [];
      const solvedSeen = new Set<string>();
      for (const vDoc of solvedSnap.docs) {
        const dayId = vDoc.ref?.parent?.parent?.id;
        if (!dayId) continue;
        const day = dayMap.get(dayId) ?? buildFallbackDayFromId(dayId);
        collectMatchingVisits(solved, solvedSeen, day, [vDoc], isSolvedVisitPredicate);
      }

      return {
        pending: sortPendingItems(pending),
        solved: sortPendingItems(solved),
      };
    } catch (err) {
      console.warn(
        'collectionGroup query for pending/solved visits failed, falling back to scanning days:',
        err
      );
    }
  }

  const col = collection(db, 'days');
  const snap = await getDocs(query(col, orderBy('date', 'desc')));
  const perDay = await Promise.all(
    snap.docs.map(async (dayDoc) => {
      const day: Day = { id: dayDoc.id, ...(dayDoc.data() as Omit<Day, 'id'>) };
      const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
      const [followUpSnap, solvedSnap] = await Promise.all([
        getDocs(query(visitsCol, where('followUp', '==', true))),
        getDocs(query(visitsCol, where('solvedAt', '>', 0))),
      ]);
      return {
        day,
        followUpDocs: followUpSnap.docs,
        solvedDocs: solvedSnap.docs,
      };
    })
  );

  const pending: PendingVisitItem[] = [];
  const pendingSeen = new Set<string>();
  const solved: PendingVisitItem[] = [];
  const solvedSeen = new Set<string>();

  for (const { day, followUpDocs, solvedDocs } of perDay) {
    collectMatchingVisits(pending, pendingSeen, day, followUpDocs, isPendingVisitPredicate);
    collectMatchingVisits(solved, solvedSeen, day, solvedDocs, isSolvedVisitPredicate);
  }

  return {
    pending: sortPendingItems(pending),
    solved: sortPendingItems(solved),
  };
}

export async function listPendingVisits(): Promise<PendingVisitItem[]> {
  const { pending } = await listPendingAndSolvedVisits();
  return pending;
}

export async function listSolvedVisits(): Promise<PendingVisitItem[]> {
  const { solved } = await listPendingAndSolvedVisits();
  return solved;
}

export async function markVisitSolved(dayId: string, visitId: string): Promise<void> {
  const now = Date.now();
  await updateVisit(dayId, visitId, {
    followUp: false,
    unpaid: false,
    paid: true,
    paidAt: now,
    solvedAt: now,
  });
}

export async function markVisitUnpaid(dayId: string, visitId: string): Promise<void> {
  await updateVisit(dayId, visitId, {
    followUp: true,
    solvedAt: undefined,
  });
}

export interface NonCashVisitItem {
  day: Day;
  visit: Visit;
}

export async function listNonCashVisitsInMonth(yyyyMm: string): Promise<NonCashVisitItem[]> {
  const monthData = await listDaysInMonth(yyyyMm);
  const results: NonCashVisitItem[] = [];
  for (const { day, visits } of monthData) {
    for (const v of visits) {
      if (v.payment !== 'cash') {
        results.push({ day, visit: v });
      }
    }
  }
  return results;
}

export async function listAllOutstandingNonCashVisits(): Promise<NonCashVisitItem[]> {
  const col = collection(db, 'days');
  const snap = await getDocs(query(col, orderBy('date', 'desc')));

  const perDayVisits = await Promise.all(
    snap.docs.map(async (dayDoc) => {
      const day: Day = { id: dayDoc.id, ...(dayDoc.data() as Omit<Day, 'id'>) };
      const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
      const visitsSnap = await getDocs(visitsCol);
      const items: NonCashVisitItem[] = [];
      for (const vDoc of visitsSnap.docs) {
        const v = { id: vDoc.id, ...(vDoc.data() as Omit<Visit, 'id'>) };
        if (v.payment !== 'cash' && v.status === 'done' && !v.paid) {
          items.push({ day, visit: v });
        }
      }
      return items;
    })
  );

  return perDayVisits.flat();
}

export async function syncVisitsForRoundEntryChange(params: {
  businessId: string;
  jobId?: string;
  removedRoundIds: RoundId[];
  addedRoundIds: RoundId[];
  removedEntryIds?: string[];
  addedEntryIdsByRound?: Partial<Record<RoundId, string>>;
  retainedEntryIdsByRound?: Partial<Record<RoundId, string>>;
  active?: boolean;
  matchLegacyWithoutIds?: boolean;
  entryData: {
    price: number;
    group: string;
    jobDescription: string;
    frequency: string;
    extraInfo?: string;
    lastDoneDate?: string;
  };
}): Promise<void> {
  const {
    businessId,
    jobId,
    removedRoundIds,
    addedRoundIds,
    removedEntryIds,
    addedEntryIdsByRound,
    retainedEntryIdsByRound,
    active,
    matchLegacyWithoutIds,
    entryData,
  } = params;

  const daysCol = collection(db, 'days');
  const daysSnap = await getDocs(query(daysCol, where('closed', '==', false)));
  if (daysSnap.empty) return;

  const busSnap = await getDoc(doc(db, 'businesses', businessId));
  const bus: Business | null = busSnap.exists()
    ? ({ id: busSnap.id, ...(busSnap.data() as Omit<Business, 'id'>) } as Business)
    : null;
  const isExcludedBus = bus?.status === 'paused' || bus?.status === 'removed';

  const knownEntryIds = new Set<string>([
    ...(removedEntryIds || []),
    ...Object.values(addedEntryIdsByRound || {}).filter((x): x is string => Boolean(x)),
    ...Object.values(retainedEntryIdsByRound || {}).filter((x): x is string => Boolean(x)),
  ]);

  const user = getCurrentUserEmail();
  const now = Date.now();

  await Promise.all(
    daysSnap.docs.map(async (dDoc) => {
      const dayData = dDoc.data();
      const dayRoundId = dayData.roundId as RoundId;
      const dayDate = (dayData.date as string) || dDoc.id.split('_')[0];
      const visitsCol = collection(db, 'days', dDoc.id, 'visits');
      const dueOnDay = isJobDueOnDate({
        frequency: entryData.frequency,
        extraInfo: entryData.extraInfo,
        lastDoneDate: entryData.lastDoneDate,
        targetDate: dayDate,
      });

      const bizVisitsSnap = await getDocs(query(visitsCol, where('businessId', '==', businessId)));
      const matchingDocs = bizVisitsSnap.docs.filter((vDoc) => {
        const v = vDoc.data() as Visit;
        if (v.isExtra) return false;
        if (v.roundEntryId && knownEntryIds.has(v.roundEntryId)) return true;
        if (jobId && v.jobId === jobId) return true;
        if (knownEntryIds.size === 0 && !jobId) return true;
        if (matchLegacyWithoutIds && !v.roundEntryId && !v.jobId?.trim()) return true;
        return false;
      });
      const pendingMatchingDocs = matchingDocs.filter((vDoc) => (vDoc.data() as Visit).status === 'pending');

      if (active === false || removedRoundIds.includes(dayRoundId) || !dueOnDay) {
        await Promise.all(pendingMatchingDocs.map((vDoc) => deleteDoc(vDoc.ref)));
        return;
      }

      const targetEntryId = addedEntryIdsByRound?.[dayRoundId] || retainedEntryIdsByRound?.[dayRoundId];
      if ((addedRoundIds.includes(dayRoundId) || Boolean(retainedEntryIdsByRound?.[dayRoundId])) && !isExcludedBus && matchingDocs.length === 0) {
        const allDayVisitsSnap = await getDocs(visitsCol);
        let maxOrder = -1;
        allDayVisitsSnap.forEach((d) => {
          const order = d.data().order;
          if (typeof order === 'number' && order > maxOrder) maxOrder = order;
        });

        const visitRef = doc(visitsCol);
        const visitData: Omit<Visit, 'id'> = {
          ...(targetEntryId ? { roundEntryId: targetEntryId } : {}),
          businessId,
          ...(jobId ? { jobId } : {}),
          name: bus?.name || entryData.jobDescription || 'Unknown',
          jobDescription: entryData.jobDescription || '',
          order: maxOrder + 1,
          group: entryData.group || '',
          price: entryData.price || 0,
          status: 'pending',
          amount: entryData.price || 0,
          payment: bus?.defaultPayment || 'cash',
          isExtra: false,
          updatedBy: user,
          updatedAt: now,
          frequency: entryData.frequency || '',
          ...(dayData.contractorEmail
            ? { contractorEmail: normalizeEmail(dayData.contractorEmail) }
            : {}),
        };
        await setDoc(visitRef, visitData);
        return;
      }

      if (!removedRoundIds.includes(dayRoundId) && pendingMatchingDocs.length > 0) {
        await Promise.all(
          pendingMatchingDocs.map((vDoc) => {
            const patch: Record<string, unknown> = {
              price: entryData.price,
              amount: entryData.price,
              group: entryData.group,
              frequency: entryData.frequency,
              jobDescription: entryData.jobDescription || '',
              updatedAt: now,
              updatedBy: user,
            };
            if (jobId) patch.jobId = jobId;
            if (targetEntryId) patch.roundEntryId = targetEntryId;
            return updateDoc(vDoc.ref, patch);
          })
        );
      }
    })
  );
}

export async function syncVisitsOrderForRound(roundId: RoundId): Promise<void> {
  const daysSnap = await getDocs(query(collection(db, 'days'), where('roundId', '==', roundId)));
  if (daysSnap.empty) return;
  const openDays = daysSnap.docs.filter((d) => !d.data().closed);
  if (openDays.length === 0) return;

  const allEntries = await listRoundEntries();
  const jobKeys = assignJobKeys(allEntries);
  const uniqueByBiz = buildUniqueJobKeyByBusiness(allEntries, jobKeys);

  await Promise.all(
    openDays.map(async (dDoc) => {
      const dayDate = (dDoc.data().date as string) || dDoc.id.split('_')[0];
      const dueEntries = selectDueEntries(allEntries, roundId, dayDate).sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0)
      );
      if (dueEntries.length === 0) return;

      const byEntryId = new Map<string, { entry: RoundEntry; order: number }>();
      const byJobKey = new Map<string, { entry: RoundEntry; order: number }>();
      dueEntries.forEach((entry, idx) => {
        const order = entry.order ?? idx;
        byEntryId.set(entry.id, { entry, order });
        const key = jobKeys.get(entry.id);
        if (key && !byJobKey.has(key)) {
          byJobKey.set(key, { entry, order });
        }
      });

      const visitsSnap = await getDocs(collection(db, 'days', dDoc.id, 'visits'));
      if (visitsSnap.empty) return;

      let batch = writeBatch(db);
      let count = 0;

      for (const vDoc of visitsSnap.docs) {
        const v = vDoc.data() as Visit;
        if (v.isExtra) continue;
        const resolvedJobKey = resolveVisitJobKey(v, jobKeys, uniqueByBiz);
        const target =
          (v.roundEntryId ? byEntryId.get(v.roundEntryId) : undefined) ??
          (resolvedJobKey ? byJobKey.get(resolvedJobKey) : undefined);

        if (!target) continue;
        const nextOrder = target.order;
        const nextGroup = target.entry.group ?? v.group ?? '';
        const nextJobId = target.entry.jobId;

        if (
          v.order !== nextOrder ||
          v.group !== nextGroup ||
          v.roundEntryId !== target.entry.id ||
          (nextJobId && v.jobId !== nextJobId)
        ) {
          const patch: Record<string, unknown> = {
            order: nextOrder,
            group: nextGroup,
            roundEntryId: target.entry.id,
          };
          if (nextJobId) patch.jobId = nextJobId;
          batch.update(vDoc.ref, patch);
          count++;
          if (count >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            count = 0;
          }
        }
      }

      if (count > 0) {
        await batch.commit();
      }
    })
  );
}

function mapVisitToCleanRecord(
  visitId: string,
  dayId: string,
  date: string,
  roundId: RoundId | undefined,
  v: Visit,
  dayData?: Day
): BusinessCleanRecord {
  const contractorEmail = dayData?.contractorEmail || v.contractorEmail;
  const contractorName = dayData?.contractorName;
  return {
    id: visitId,
    dayId,
    date,
    roundId,
    status: v.status || 'pending',
    notDoneReason: v.notDoneReason,
    price: v.price ?? 0,
    amount: v.amount ?? 0,
    payment: (v.payment as PaymentType) || 'cash',
    paid: v.paid,
    paidAt: v.paidAt,
    unpaid: v.unpaid,
    solvedAt: v.solvedAt,
    solvedFromUnpaid: v.solvedFromUnpaid,
    followUp: v.followUp,
    noteId: v.noteId,
    isExtra: Boolean(v.isExtra),
    note: v.note,
    docType: v.docType,
    docNumber: v.docNumber,
    emailStatus: v.emailStatus,
    updatedBy: v.updatedBy,
    updatedAt: v.updatedAt,
    doneAt: v.doneAt,
    group: v.group,
    frequency: v.frequency,
    jobDescription: v.jobDescription,
    ...(contractorEmail ? { contractorEmail } : {}),
    ...(contractorName ? { contractorName } : {}),
  };
}

export async function listBusinessCleanHistory(
  businessId: string
): Promise<BusinessCleanRecord[]> {
  if (!businessId) return [];

  try {
    const cg = collectionGroup(db, 'visits');
    if (cg) {
      const q = query(cg, where('businessId', '==', businessId));
      const snap = await getDocs(q);
      const doneDocs = snap.docs.filter((d) => (d.data() as Visit).status === 'done');
      const dayIds = doneDocs
        .map((d) => d.ref.parent.parent?.id)
        .filter((id): id is string => Boolean(id));
      const dayMap = dayIds.length > 0 ? await fetchDaysByIds(dayIds) : new Map<string, Day>();

      const records: BusinessCleanRecord[] = [];
      for (const vDoc of doneDocs) {
        const v = vDoc.data() as Visit;
        const dayDocRef = vDoc.ref.parent.parent;
        const dayId = dayDocRef ? dayDocRef.id : '';
        const dayData = dayId ? dayMap.get(dayId) : undefined;
        let date = dayData?.date || '';
        let roundId: RoundId | undefined = dayData?.roundId;

        if (dayId && (!date || !roundId)) {
          const parts = dayId.split('_');
          if (!date) date = parts[0] || '';
          if (!roundId) roundId = (parts[1] as RoundId) || undefined;
        }

        records.push(mapVisitToCleanRecord(vDoc.id, dayId, date, roundId, v, dayData));
      }

      records.sort((a, b) => {
        const dateCmp = (b.date || '').localeCompare(a.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      return records;
    }
  } catch (err) {
    console.warn(
      'collectionGroup query for visits failed (index may be required in Firebase console). Falling back to scanning days:',
      err
    );
  }

  try {
    const daysCol = collection(db, 'days');
    const daysSnap = await getDocs(query(daysCol, orderBy('date', 'desc')));
    const records: BusinessCleanRecord[] = [];

    const perDayPromises = daysSnap.docs.map(async (dDoc) => {
      const dayData = dDoc.data() as Omit<Day, 'id'>;
      const date = dayData.date || dDoc.id.split('_')[0] || '';
      const roundId = dayData.roundId || (dDoc.id.split('_')[1] as RoundId | undefined);
      const vCol = collection(db, 'days', dDoc.id, 'visits');
      const vSnap = await getDocs(query(vCol, where('businessId', '==', businessId)));
      return vSnap.docs
        .filter((vDoc) => (vDoc.data() as Visit).status === 'done')
        .map((vDoc) =>
          mapVisitToCleanRecord(
            vDoc.id,
            dDoc.id,
            date,
            roundId,
            vDoc.data() as Visit,
            { id: dDoc.id, ...dayData }
          )
        );
    });

    const resolvedPerDay = await Promise.all(perDayPromises);
    for (const dayRecords of resolvedPerDay) {
      records.push(...dayRecords);
    }

    records.sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    return records;
  } catch (err) {
    console.error('Failed to list clean history for business:', err);
    return [];
  }
}

export async function syncOpenDaysForBusinessStatus(
  businessId: string,
  nextStatus: BusinessStatus
): Promise<void> {
  const daysSnap = await getDocs(query(collection(db, 'days'), where('closed', '==', false)));
  if (daysSnap.empty) return;

  if (nextStatus === 'paused' || nextStatus === 'removed') {
    await Promise.all(
      daysSnap.docs.map(async (dDoc) => {
        const visitsCol = collection(db, 'days', dDoc.id, 'visits');
        const snap = await getDocs(query(visitsCol, where('businessId', '==', businessId)));
        const toDelete = snap.docs.filter((vDoc) => {
          const v = vDoc.data() as Visit;
          return v.status === 'pending' && !v.isExtra;
        });
        if (toDelete.length > 0) {
          await Promise.all(toDelete.map((vDoc) => deleteDoc(vDoc.ref)));
        }
      })
    );
    return;
  }

  if (nextStatus === 'active') {
    const [busSnap, allEntries] = await Promise.all([
      getDoc(doc(db, 'businesses', businessId)),
      listRoundEntries(),
    ]);
    const bus = busSnap.exists()
      ? ({ id: busSnap.id, ...(busSnap.data() as Omit<Business, 'id'>) } as Business)
      : undefined;
    const jobKeys = assignJobKeys(allEntries);
    const uniqueByBiz = buildUniqueJobKeyByBusiness(allEntries, jobKeys);
    const now = Date.now();
    const user = getCurrentUserEmail();

    await Promise.all(
      daysSnap.docs.map(async (dDoc) => {
        const dayData = dDoc.data();
        const roundId = dayData.roundId as RoundId;
        const dayDate = (dayData.date as string) || dDoc.id.split('_')[0];
        if (!roundId || !dayDate) return;

        const dueForBiz = selectDueEntries(allEntries, roundId, dayDate)
          .filter((e) => e.businessId === businessId)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        if (dueForBiz.length === 0) return;

        const visitsCol = collection(db, 'days', dDoc.id, 'visits');
        const existingVisits = await getDocs(visitsCol);
        const presentEntryIds = new Set<string>();
        const presentJobKeys = new Set<string>();

        for (const vDoc of existingVisits.docs) {
          const v = vDoc.data() as Visit;
          if (v.isExtra) continue;
          if (v.roundEntryId) presentEntryIds.add(v.roundEntryId);
          const resolvedKey = resolveVisitJobKey(v, jobKeys, uniqueByBiz);
          if (resolvedKey) presentJobKeys.add(resolvedKey);
        }

        for (let i = 0; i < dueForBiz.length; i++) {
          const entry = dueForBiz[i];
          const key = jobKeys.get(entry.id) || entry.id;
          if (presentEntryIds.has(entry.id) || presentJobKeys.has(key)) continue;

          const visitRef = doc(visitsCol);
          const visitData: Omit<Visit, 'id'> = {
            roundEntryId: entry.id,
            businessId: entry.businessId,
            ...(entry.jobId ? { jobId: entry.jobId } : {}),
            name: bus?.name || entry.jobDescription || 'Unknown',
            jobDescription: entry.jobDescription || '',
            order: entry.order ?? i,
            group: entry.group ?? '',
            price: entry.price ?? 0,
            amount: entry.price ?? 0,
            payment: bus?.defaultPayment || 'cash',
            status: 'pending',
            isExtra: false,
            frequency: entry.frequency || '',
            updatedBy: user,
            updatedAt: now,
            ...(dayData.contractorEmail
              ? { contractorEmail: normalizeEmail(dayData.contractorEmail) }
              : {}),
          };
          await setDoc(visitRef, visitData);
          presentEntryIds.add(entry.id);
          presentJobKeys.add(key);
        }
      })
    );
  }
}
