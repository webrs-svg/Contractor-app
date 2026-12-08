import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch,
  deleteField,
  deleteDoc,
  collectionGroup,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Day, Visit, RoundId, Business, BusinessStatus, RoundEntry, PaymentType, BusinessCleanRecord } from '../types';
import { listRoundEntries } from './rounds';
import { assignJobKeys, isJobDueOnDate, parseIntervalFrequency, selectDueEntries } from '../lib/rounds';

export type Unsubscribe = () => void;

function getCurrentUserEmail(): string {
  return auth.currentUser?.email || 'system';
}

/** IDs of businesses that must not appear on runs (paused or removed). */
async function getExcludedBusinessIds(): Promise<Set<string>> {
  const snap = await getDocs(collection(db, 'businesses'));
  const ids = new Set<string>();
  snap.docs.forEach((d) => {
    const status = (d.data() as { status?: string }).status;
    if (status === 'paused' || status === 'removed') ids.add(d.id);
  });
  return ids;
}

function buildSingleJobKeyMap(
  entries: RoundEntry[],
  jobKeyById: Map<string, string>
): Map<string, string> {
  const keysByBiz = new Map<string, Set<string>>();
  for (const e of entries) {
    const jk = jobKeyById.get(e.id);
    if (!jk) continue;
    const set = keysByBiz.get(e.businessId) || new Set<string>();
    set.add(jk);
    keysByBiz.set(e.businessId, set);
  }
  const result = new Map<string, string>();
  for (const [bizId, set] of keysByBiz.entries()) {
    if (set.size === 1) {
      result.set(bizId, Array.from(set)[0]);
    }
  }
  return result;
}

function resolveVisitJobKey(
  v: Visit,
  jobKeyById: Map<string, string>,
  singleJobKeyByBiz: Map<string, string>
): string | undefined {
  if (v.roundEntryId && jobKeyById.has(v.roundEntryId)) {
    return jobKeyById.get(v.roundEntryId);
  }
  if (v.businessId && v.jobId?.trim()) {
    return `${v.businessId}::id::${v.jobId.trim()}`;
  }
  if (v.businessId && !v.roundEntryId && !v.jobId?.trim() && singleJobKeyByBiz.has(v.businessId)) {
    return singleJobKeyByBiz.get(v.businessId);
  }
  return undefined;
}

export function formatDayId(date: string, roundId: RoundId): string {
  return `${date}_${roundId}`;
}

export async function startDay(date: string, roundId: RoundId): Promise<string> {
  const dayId = formatDayId(date, roundId);
  const dayRef = doc(db, 'days', dayId);
  const daySnap = await getDoc(dayRef);

  if (daySnap.exists()) {
    const visitsCol = collection(db, 'days', dayId, 'visits');
    const visitsSnap = await getDocs(visitsCol);
    if (!visitsSnap.empty) {
      const isClosed = Boolean(daySnap.data().closed);
      try {
        const allEntries = await listRoundEntries();
        const excludedIds = isClosed ? new Set<string>() : await getExcludedBusinessIds();
        const jobKeyById = assignJobKeys(allEntries);
        const singleJobKeyByBiz = buildSingleJobKeyMap(allEntries, jobKeyById);

        const dueEntries = selectDueEntries(allEntries, roundId, date)
          .filter((e) => !excludedIds.has(e.businessId))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

        const dueByEntryId = new Map<string, { entry: RoundEntry; order: number; jobKey: string }>();
        const dueByJobKey = new Map<string, { entry: RoundEntry; order: number; jobKey: string }>();
        dueEntries.forEach((entry, idx) => {
          const order = entry.order ?? idx;
          const jk = jobKeyById.get(entry.id) || entry.id;
          const item = { entry, order, jobKey: jk };
          dueByEntryId.set(entry.id, item);
          if (!dueByJobKey.has(jk)) {
            dueByJobKey.set(jk, item);
          }
        });

        // Identify all logical jobs that have an interval frequency across any round
        const intervalJobKeys = new Set<string>();
        if (!isClosed) {
          for (const e of allEntries) {
            if (parseIntervalFrequency(e.frequency) || parseIntervalFrequency(e.extraInfo)) {
              const jk = jobKeyById.get(e.id);
              if (jk) intervalJobKeys.add(jk);
            }
          }
        }

        const existingRoundEntryIds = new Set<string>();
        const existingJobKeys = new Set<string>();
        for (const vDoc of visitsSnap.docs) {
          const vData = vDoc.data() as Visit;
          const vJobKey = resolveVisitJobKey(vData, jobKeyById, singleJobKeyByBiz);
          const matched = !vData.isExtra
            ? (vData.roundEntryId ? dueByEntryId.get(vData.roundEntryId) : undefined) ??
              (vJobKey ? dueByJobKey.get(vJobKey) : undefined)
            : undefined;

          if (!isClosed && vData.status === 'pending' && !vData.isExtra && vData.businessId) {
            // Drop untouched visits for paused/removed businesses
            if (excludedIds.has(vData.businessId)) {
              await deleteDoc(vDoc.ref);
              continue;
            }
            // If it's a pending visit for a rebounding job that is NOT due on this date, remove it
            if (vJobKey && intervalJobKeys.has(vJobKey) && !matched) {
              await deleteDoc(vDoc.ref);
              continue;
            }
            // If its round entry was removed or deactivated (and not due), remove untouched pending visit
            if (vData.roundEntryId && allEntries.length > 0 && !matched) {
              await deleteDoc(vDoc.ref);
              continue;
            }
          }

          if (vData.roundEntryId) {
            existingRoundEntryIds.add(vData.roundEntryId);
          }
          if (vJobKey) {
            existingJobKeys.add(vJobKey);
          }
          if (matched) {
            existingRoundEntryIds.add(matched.entry.id);
            existingJobKeys.add(matched.jobKey);
          }

          // Keep visit order (and group / roundEntryId / job info on open days) synced with Rounds tab order
          if (!vData.isExtra && matched) {
            const targetOrder = matched.order;
            const targetGroup = matched.entry.group ?? vData.group ?? '';
            const targetJobDesc = matched.entry.jobDescription ?? '';
            const targetJobId = matched.entry.jobId;

            const patch: Record<string, any> = {};
            if (vData.order !== targetOrder) {
              patch.order = targetOrder;
            }
            if (!isClosed) {
              if (vData.group !== targetGroup) patch.group = targetGroup;
              if (vData.roundEntryId !== matched.entry.id) patch.roundEntryId = matched.entry.id;
              if (targetJobId && vData.jobId !== targetJobId) patch.jobId = targetJobId;
              if (vData.status === 'pending') {
                if ((vData.jobDescription ?? '') !== targetJobDesc) {
                  patch.jobDescription = targetJobDesc;
                }
                if ((vData.frequency ?? '') !== (matched.entry.frequency || '')) {
                  patch.frequency = matched.entry.frequency || '';
                }
                const targetPrice = matched.entry.price ?? 0;
                if (vData.price !== targetPrice) {
                  if (vData.amount === vData.price) {
                    patch.amount = targetPrice;
                  }
                  patch.price = targetPrice;
                }
              } else if (vData.jobDescription === undefined && targetJobDesc) {
                patch.jobDescription = targetJobDesc;
              }
            }
            if (Object.keys(patch).length > 0) {
              await updateDoc(vDoc.ref, patch);
            }
          }
        }

        // On unclosed days, add any due entries not yet present in the day's visits
        if (!isClosed) {
          const now = Date.now();
          const user = getCurrentUserEmail();
          for (let idx = 0; idx < dueEntries.length; idx++) {
            const entry = dueEntries[idx];
            const jk = jobKeyById.get(entry.id) || entry.id;
            if (!existingRoundEntryIds.has(entry.id) && !existingJobKeys.has(jk)) {
              const busSnap = await getDoc(doc(db, 'businesses', entry.businessId));
              const bus = busSnap.exists()
                ? ({ id: busSnap.id, ...(busSnap.data() as Omit<Business, 'id'>) } as Business)
                : undefined;
              const newRef = doc(visitsCol);
              const visitData: Omit<Visit, 'id'> = {
                roundEntryId: entry.id,
                businessId: entry.businessId,
                ...(entry.jobId ? { jobId: entry.jobId } : {}),
                name: bus?.name || entry.jobDescription || 'Unknown',
                jobDescription: entry.jobDescription || '',
                order: entry.order ?? idx,
                group: entry.group ?? '',
                price: entry.price ?? 0,
                status: 'pending',
                amount: entry.price ?? 0,
                payment: bus?.defaultPayment || 'cash',
                isExtra: false,
                updatedBy: user,
                updatedAt: now,
                frequency: entry.frequency || '',
              };
              await setDoc(newRef, visitData);
              existingRoundEntryIds.add(entry.id);
              existingJobKeys.add(jk);
            }
          }
        }
      } catch (err) {
        console.warn('Notice: Could not reconcile visits on startDay:', err);
      }
      return dayId;
    }
  }

  // Create the day doc
  await setDoc(dayRef, {
    date,
    roundId,
    closed: false,
  }, { merge: true });

  // Load active round entries for this roundId in order
  const allEntries = await listRoundEntries();
  const excludedIds = await getExcludedBusinessIds();
  const dueEntries = selectDueEntries(allEntries, roundId, date)
    .filter((e) => !excludedIds.has(e.businessId))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (dueEntries.length === 0) {
    return dayId;
  }

  // Fetch businesses for snapshots (name, defaultPayment)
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

  // Write in batches of up to 400 (firestore limit is 500)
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
    };

    batch.set(visitRef, visitData);
  }

  await batch.commit();
  return dayId;
}

export function watchDay(dayId: string, cb: (day: Day | null) => void): Unsubscribe {
  const ref = doc(db, 'days', dayId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        cb(null);
      } else {
        cb({ id: snap.id, ...(snap.data() as Omit<Day, 'id'>) });
      }
    },
    (err) => {
      console.error(`watchDay(${dayId}) error:`, err);
    }
  );
}

export function watchVisits(dayId: string, cb: (visits: Visit[]) => void): Unsubscribe {
  const col = collection(db, 'days', dayId, 'visits');
  return onSnapshot(
    col,
    (snap) => {
      const visits = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as Omit<Visit, 'id'>) })
      );
      visits.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      cb(visits);
    },
    (err) => {
      console.error(`watchVisits(${dayId}) error:`, err);
    }
  );
}

async function updateJobLastDoneDate(
  roundEntryId: string,
  newDate: string | null
): Promise<void> {
  const entryRef = doc(db, 'roundEntries', roundEntryId);
  const entrySnap = await getDoc(entryRef);
  if (!entrySnap.exists()) return;

  const entryData = entrySnap.data() as RoundEntry;
  const businessId = entryData.businessId;
  const nextValue = newDate ? newDate : deleteField();

  if (businessId) {
    // Update lastDoneDate across entries of THIS logical job only
    // so separate jobs on the same business keep independent cycle anchors
    const allBizEntries = await listRoundEntries(undefined, businessId);
    const jobKeyById = assignJobKeys(allBizEntries);
    const targetJobKey = jobKeyById.get(roundEntryId);
    const sameJobEntries = targetJobKey
      ? allBizEntries.filter((e) => jobKeyById.get(e.id) === targetJobKey)
      : allBizEntries.filter((e) => e.id === roundEntryId);
    if (sameJobEntries.length > 0) {
      const batch = writeBatch(db);
      sameJobEntries.forEach((e) => {
        batch.update(doc(db, 'roundEntries', e.id), { lastDoneDate: nextValue });
      });
      await batch.commit();
    } else {
      await updateDoc(entryRef, {
        lastDoneDate: nextValue,
      });
    }
  } else {
    await updateDoc(entryRef, {
      lastDoneDate: nextValue,
    });
  }
}

async function findPreviousDoneDateForJob(params: {
  businessId?: string;
  roundEntryId?: string;
  jobId?: string;
  excludeDayId?: string;
  excludeVisitId?: string;
}): Promise<string | null> {
  const { businessId, roundEntryId, jobId, excludeDayId, excludeVisitId } = params;
  const sameJobEntryIds = new Set<string>();
  if (roundEntryId) {
    sameJobEntryIds.add(roundEntryId);
  }

  let isSingleJobBusiness = false;
  if (businessId) {
    const allBizEntries = await listRoundEntries(undefined, businessId);
    const jobKeyById = assignJobKeys(allBizEntries);
    const uniqueJobKeys = new Set(jobKeyById.values());
    isSingleJobBusiness = uniqueJobKeys.size === 1;

    let targetJobKey = roundEntryId ? jobKeyById.get(roundEntryId) : undefined;
    if (!targetJobKey && jobId?.trim()) {
      const byJobId = allBizEntries.find((e) => e.jobId?.trim() === jobId.trim());
      if (byJobId) {
        targetJobKey = jobKeyById.get(byJobId.id);
      }
    }
    if (!targetJobKey && isSingleJobBusiness) {
      targetJobKey = Array.from(uniqueJobKeys)[0];
    }
    if (targetJobKey) {
      for (const e of allBizEntries) {
        if (jobKeyById.get(e.id) === targetJobKey) {
          sameJobEntryIds.add(e.id);
        }
      }
    }
  }

  const daysSnap = await getDocs(query(collection(db, 'days'), orderBy('date', 'desc')));
  for (const dayDoc of daysSnap.docs) {
    if (excludeDayId && dayDoc.id === excludeDayId && !excludeVisitId) {
      continue;
    }
    const dayDate = (dayDoc.data() as { date?: string }).date || dayDoc.id.split('_')[0];
    if (!dayDate) continue;

    const visitsSnap = await getDocs(collection(db, 'days', dayDoc.id, 'visits'));
    for (const vDoc of visitsSnap.docs) {
      if (
        excludeDayId &&
        dayDoc.id === excludeDayId &&
        excludeVisitId &&
        vDoc.id === excludeVisitId
      ) {
        continue;
      }
      const v = vDoc.data() as Visit;
      if (v.status !== 'done' || v.isExtra) continue;

      const matchesEntry = Boolean(v.roundEntryId && sameJobEntryIds.has(v.roundEntryId));
      const matchesJobId = Boolean(jobId?.trim() && v.jobId?.trim() === jobId.trim());
      const matchesSingleBiz = Boolean(
        isSingleJobBusiness &&
          businessId &&
          v.businessId === businessId &&
          !v.roundEntryId &&
          !v.jobId?.trim()
      );

      if (matchesEntry || matchesJobId || matchesSingleBiz) {
        return dayDate;
      }
    }
  }

  return null;
}

export async function updateVisit(
  dayId: string,
  visitId: string,
  patch: Partial<Visit>
): Promise<void> {
  const visitRef = doc(db, 'days', dayId, 'visits', visitId);
  const now = Date.now();
  const user = getCurrentUserEmail();

  const dataToUpdate: Record<string, any> = {
    updatedAt: now,
    updatedBy: user,
  };

  for (const [key, val] of Object.entries(patch)) {
    if (key === 'id') continue;
    if (val === undefined) {
      if (
        key === 'notDoneReason' ||
        key === 'note' ||
        key === 'paidAt' ||
        key === 'solvedAt' ||
        key === 'unpaid' ||
        key === 'prevLastDoneDate'
      ) {
        dataToUpdate[key] = deleteField();
      }
    } else {
      dataToUpdate[key] = val;
    }
  }

  // If status is not notDone, ensure notDoneReason is removed from document
  if (patch.status && patch.status !== 'notDone') {
    dataToUpdate.notDoneReason = deleteField();
  }

  // Read current visit doc to check roundEntryId and status transition if needed
  let existingVisit: Visit | undefined;
  let prevStatus: Visit['status'] | undefined;
  let effectiveRoundEntryId: string | undefined = patch.roundEntryId;

  if (patch.status !== undefined) {
    const vSnap = await getDoc(visitRef);
    if (vSnap.exists()) {
      existingVisit = vSnap.data() as Visit;
      prevStatus = existingVisit.status;
      effectiveRoundEntryId = patch.roundEntryId || existingVisit.roundEntryId;
    }
  }

  const shouldUpdateRoundEntry = patch.status === 'done';
  const isRevertingFromDone =
    prevStatus === 'done' && Boolean(patch.status) && patch.status !== 'done';

  let cachedDayDate: string | undefined;
  if (patch.status === 'done' && prevStatus !== 'done' && effectiveRoundEntryId) {
    try {
      const [daySnap, entrySnap] = await Promise.all([
        getDoc(doc(db, 'days', dayId)),
        getDoc(doc(db, 'roundEntries', effectiveRoundEntryId)),
      ]);
      cachedDayDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;
      if (
        cachedDayDate &&
        entrySnap.exists() &&
        (entrySnap.data() as RoundEntry).lastDoneDate !== cachedDayDate
      ) {
        dataToUpdate.prevLastDoneDate = (entrySnap.data() as RoundEntry).lastDoneDate || '';
      }
    } catch (err) {
      console.warn('Notice: Could not capture prevLastDoneDate before updateDoc:', err);
    }
  } else if (isRevertingFromDone) {
    dataToUpdate.prevLastDoneDate = deleteField();
  }

  await updateDoc(visitRef, dataToUpdate);

  if (shouldUpdateRoundEntry && effectiveRoundEntryId) {
    try {
      let dayDate = cachedDayDate;
      if (!dayDate) {
        const daySnap = await getDoc(doc(db, 'days', dayId));
        dayDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;
      }
      if (dayDate) {
        await updateJobLastDoneDate(effectiveRoundEntryId, dayDate);
      }
    } catch (err) {
      console.warn('Notice: Could not update lastDoneDate on roundEntry:', err);
    }
  } else if (isRevertingFromDone && effectiveRoundEntryId) {
    try {
      const [daySnap, entrySnap] = await Promise.all([
        getDoc(doc(db, 'days', dayId)),
        getDoc(doc(db, 'roundEntries', effectiveRoundEntryId)),
      ]);
      const dayDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;
      if (
        entrySnap.exists() &&
        dayDate &&
        (entrySnap.data() as RoundEntry).lastDoneDate === dayDate
      ) {
        const prevDate =
          existingVisit?.prevLastDoneDate !== undefined
            ? existingVisit.prevLastDoneDate || null
            : await findPreviousDoneDateForJob({
                businessId: existingVisit?.businessId,
                roundEntryId: effectiveRoundEntryId,
                jobId: existingVisit?.jobId,
                excludeDayId: dayId,
                excludeVisitId: visitId,
              });
        await updateJobLastDoneDate(effectiveRoundEntryId, prevDate);
      }
    } catch (err) {
      console.warn('Notice: Could not revert lastDoneDate on roundEntry:', err);
    }
  }
}

export async function addExtraVisit(
  dayId: string,
  visit: Omit<Visit, 'id' | 'order' | 'isExtra' | 'updatedAt' | 'updatedBy'>
): Promise<string> {
  const col = collection(db, 'days', dayId, 'visits');
  const snap = await getDocs(col);
  let maxOrder = -1;
  snap.docs.forEach((d) => {
    const o = d.data().order;
    if (typeof o === 'number' && o > maxOrder) {
      maxOrder = o;
    }
  });

  const now = Date.now();
  const user = getCurrentUserEmail();
  const newRef = doc(col);

  // Strip undefined fields to ensure clean data in Firestore
  const cleanVisit: Record<string, any> = {};
  for (const [key, val] of Object.entries(visit)) {
    if (val !== undefined) {
      cleanVisit[key] = val;
    }
  }

  const newVisit: Record<string, any> = {
    ...cleanVisit,
    order: maxOrder + 1,
    isExtra: true,
    updatedAt: now,
    updatedBy: user,
  };

  await setDoc(newRef, newVisit);
  return newRef.id;
}

export async function addOnRequestVisit(dayId: string, businessId: string): Promise<string> {
  const busRef = doc(db, 'businesses', businessId);
  const busSnap = await getDoc(busRef);
  if (!busSnap.exists()) {
    throw new Error(`Business not found: ${businessId}`);
  }
  const bus = busSnap.data() as Business;

  // Look for any roundEntry for this business to find price & group
  const entries = await listRoundEntries(undefined, businessId);
  const price = entries.length > 0 ? (entries[0].price ?? 0) : 0;
  const group =
    (entries.length > 0 && entries[0].group) ||
    (bus.suburb ? `${bus.suburb} (On-Request)` : 'On-Request');

  const visitData: Omit<Visit, 'id' | 'order' | 'isExtra' | 'updatedAt' | 'updatedBy'> = {
    businessId,
    ...(entries.length > 0 && entries[0]?.jobId ? { jobId: entries[0].jobId } : {}),
    name: bus.name,
    jobDescription: entries.length > 0 ? entries[0]?.jobDescription || '' : '',
    group,
    price,
    status: 'pending',
    amount: price,
    payment: bus.defaultPayment || 'cash',
    frequency: entries.length > 0 && entries[0].frequency ? entries[0].frequency : 'On Request',
  };

  if (entries.length > 0 && entries[0]?.id) {
    visitData.roundEntryId = entries[0].id;
  }

  return addExtraVisit(dayId, visitData);
}

export async function setBanked(dayId: string, amount: number, note?: string): Promise<void> {
  const dayRef = doc(db, 'days', dayId);
  const patch: Record<string, any> = {
    bankedAmount: amount,
  };
  if (note !== undefined) {
    patch.bankedNote = note;
  }
  await updateDoc(dayRef, patch);
}

export async function setDayClosed(dayId: string, closed: boolean): Promise<void> {
  const dayRef = doc(db, 'days', dayId);
  await updateDoc(dayRef, { closed });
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
      let noteBatch = writeBatch(db);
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

  // Fetch all days' visits concurrently in parallel instead of sequentially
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

  // Sort days by date ascending
  results.sort((a, b) => a.day.date.localeCompare(b.day.date));
  return results;
}

export async function resetDayVisits(date: string, roundId: RoundId): Promise<string> {
  const dayId = formatDayId(date, roundId);
  const dayRef = doc(db, 'days', dayId);

  // Delete all existing visits for this day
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

  // Ensure day doc exists
  await setDoc(dayRef, {
    date,
    roundId,
    closed: false,
  }, { merge: true });

  // Load active round entries for this roundId in order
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

export async function listPendingVisits(): Promise<PendingVisitItem[]> {
  const col = collection(db, 'days');
  const snap = await getDocs(query(col, orderBy('date', 'desc')));
  const results: PendingVisitItem[] = [];

  for (const dayDoc of snap.docs) {
    const day: Day = { id: dayDoc.id, ...(dayDoc.data() as Omit<Day, 'id'>) };
    const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
    const visitsSnap = await getDocs(visitsCol);
    for (const vDoc of visitsSnap.docs) {
      const v = { id: vDoc.id, ...(vDoc.data() as Omit<Visit, 'id'>) };
      const isPending = v.followUp === true && !v.solvedAt;
      if (isPending) {
        results.push({ day, visit: v });
      }
    }
  }
  return results;
}

export async function listSolvedVisits(): Promise<PendingVisitItem[]> {
  const col = collection(db, 'days');
  const snap = await getDocs(query(col, orderBy('date', 'desc')));
  const results: PendingVisitItem[] = [];

  for (const dayDoc of snap.docs) {
    const day: Day = { id: dayDoc.id, ...(dayDoc.data() as Omit<Day, 'id'>) };
    const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
    const visitsSnap = await getDocs(visitsCol);
    for (const vDoc of visitsSnap.docs) {
      const v = { id: vDoc.id, ...(vDoc.data() as Omit<Visit, 'id'>) };
      if (v.solvedAt) {
        results.push({ day, visit: v });
      }
    }
  }
  return results;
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

  // Find all unclosed days in Firestore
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

  // Process days in parallel
  await Promise.all(daysSnap.docs.map(async (dDoc) => {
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
    const pendingMatchingDocs = matchingDocs.filter(
      (vDoc) => (vDoc.data() as Visit).status === 'pending'
    );

    // 1. If inactive, removed from this round, or not due on this date: drop untouched pending visits for THIS job
    if (active === false || removedRoundIds.includes(dayRoundId) || !dueOnDay) {
      await Promise.all(pendingMatchingDocs.map((vDoc) => deleteDoc(vDoc.ref)));
      return;
    }

    const targetEntryId =
      addedEntryIdsByRound?.[dayRoundId] || retainedEntryIdsByRound?.[dayRoundId];
    const isTargetRound =
      addedRoundIds.includes(dayRoundId) || Boolean(retainedEntryIdsByRound?.[dayRoundId]);

    // 2. If this day's round is targeted (already verified active !== false and dueOnDay above):
    if (isTargetRound && !isExcludedBus) {
      if (matchingDocs.length === 0) {
        const allVisitsSnap = await getDocs(visitsCol);
        let maxOrder = -1;
        allVisitsSnap.forEach((v) => {
          const ord = v.data().order;
          if (typeof ord === 'number' && ord > maxOrder) maxOrder = ord;
        });

        const newVisitRef = doc(visitsCol);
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
        };
        await setDoc(newVisitRef, visitData);
        return;
      }
    }

    // 3. For any retained pending visits for this job on unclosed days, update price, group, frequency, job info
    if (!removedRoundIds.includes(dayRoundId) && pendingMatchingDocs.length > 0) {
      await Promise.all(
        pendingMatchingDocs.map((vDoc) => {
          const patch: Record<string, any> = {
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
  }));
}

export async function syncVisitsOrderForRound(roundId: RoundId): Promise<void> {
  const daysSnap = await getDocs(
    query(collection(db, 'days'), where('roundId', '==', roundId))
  );
  if (daysSnap.empty) return;

  const openDayDocs = daysSnap.docs.filter((d) => !d.data().closed);
  if (openDayDocs.length === 0) return;

  const allEntries = await listRoundEntries();
  const jobKeyById = assignJobKeys(allEntries);
  const singleJobKeyByBiz = buildSingleJobKeyMap(allEntries, jobKeyById);

  await Promise.all(
    openDayDocs.map(async (dayDoc) => {
      const dayData = dayDoc.data();
      const dayDate = (dayData.date as string) || dayDoc.id.split('_')[0];
      const dueEntries = selectDueEntries(allEntries, roundId, dayDate).sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0)
      );
      if (dueEntries.length === 0) return;

      const dueByEntryId = new Map<string, { entry: RoundEntry; order: number }>();
      const dueByJobKey = new Map<string, { entry: RoundEntry; order: number }>();
      dueEntries.forEach((entry, idx) => {
        const order = entry.order ?? idx;
        dueByEntryId.set(entry.id, { entry, order });
        const jk = jobKeyById.get(entry.id);
        if (jk && !dueByJobKey.has(jk)) {
          dueByJobKey.set(jk, { entry, order });
        }
      });

      const visitsSnap = await getDocs(collection(db, 'days', dayDoc.id, 'visits'));
      if (visitsSnap.empty) return;

      let batch = writeBatch(db);
      let opCount = 0;

      for (const vDoc of visitsSnap.docs) {
        const vData = vDoc.data() as Visit;
        if (vData.isExtra) continue;

        const vJobKey = resolveVisitJobKey(vData, jobKeyById, singleJobKeyByBiz);
        const matched =
          (vData.roundEntryId ? dueByEntryId.get(vData.roundEntryId) : undefined) ??
          (vJobKey ? dueByJobKey.get(vJobKey) : undefined);
        if (!matched) continue;

        const targetOrder = matched.order;
        const targetGroup = matched.entry.group ?? vData.group ?? '';
        const targetJobId = matched.entry.jobId;

        if (
          vData.order !== targetOrder ||
          vData.group !== targetGroup ||
          vData.roundEntryId !== matched.entry.id ||
          (targetJobId && vData.jobId !== targetJobId)
        ) {
          const patch: Record<string, any> = {
            order: targetOrder,
            group: targetGroup,
            roundEntryId: matched.entry.id,
          };
          if (targetJobId) patch.jobId = targetJobId;
          batch.update(vDoc.ref, patch);
          opCount++;
          if (opCount >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            opCount = 0;
          }
        }
      }

      if (opCount > 0) {
        await batch.commit();
      }
    })
  );
}

function toBusinessCleanRecord(
  id: string,
  dayId: string,
  date: string,
  roundId: RoundId | undefined,
  v: Visit
): BusinessCleanRecord {
  return {
    id,
    dayId,
    date,
    roundId,
    status: v.status || 'pending',
    notDoneReason: v.notDoneReason,
    price: v.price ?? 0,
    amount: v.amount ?? 0,
    payment: v.payment || 'cash',
    paid: v.paid,
    paidAt: v.paidAt,
    unpaid: v.unpaid,
    isExtra: !!v.isExtra,
    note: v.note,
    docType: v.docType,
    docNumber: v.docNumber,
    emailStatus: v.emailStatus,
    updatedBy: v.updatedBy,
    updatedAt: v.updatedAt,
    group: v.group,
    frequency: v.frequency,
    jobDescription: v.jobDescription,
  };
}

export async function listBusinessCleanHistory(
  businessId: string
): Promise<BusinessCleanRecord[]> {
  if (!businessId) return [];

  // Attempt 1: collectionGroup query (fastest single-roundtrip)
  try {
    const visitsCol = collectionGroup(db, 'visits');
    const q = query(visitsCol, where('businessId', '==', businessId));
    const snap = await getDocs(q);

    const records: BusinessCleanRecord[] = [];
    for (const d of snap.docs) {
      const v = d.data() as Visit;
      const dayRef = d.ref.parent.parent;
      const dayId = dayRef ? dayRef.id : '';
      let date = '';
      let roundId: RoundId | undefined = undefined;
      if (dayId) {
        const parts = dayId.split('_');
        date = parts[0] || '';
        roundId = (parts[1] as RoundId) || undefined;
      }

      records.push(toBusinessCleanRecord(d.id, dayId, date, roundId, v));
    }

    records.sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    return records;
  } catch (err) {
    console.warn(
      'collectionGroup query for visits failed (index may be required in Firebase console). Falling back to scanning days:',
      err
    );
  }

  // Attempt 2 (Fallback): Query days and fetch matching visits for this businessId
  try {
    const daysCol = collection(db, 'days');
    const daysSnap = await getDocs(query(daysCol, orderBy('date', 'desc')));
    const records: BusinessCleanRecord[] = [];

    const promises = daysSnap.docs.map(async (dayDoc) => {
      const dayData = dayDoc.data() as Day;
      const dayDate = dayData.date || dayDoc.id.split('_')[0] || '';
      const dayRound = dayData.roundId || (dayDoc.id.split('_')[1] as RoundId);

      const visitsSnap = await getDocs(
        query(
          collection(db, 'days', dayDoc.id, 'visits'),
          where('businessId', '==', businessId)
        )
      );

      return visitsSnap.docs.map((vDoc) =>
        toBusinessCleanRecord(
          vDoc.id,
          dayDoc.id,
          dayDate,
          dayRound,
          vDoc.data() as Visit
        )
      );
    });

    const results = await Promise.all(promises);
    for (const list of results) {
      records.push(...list);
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
  status: BusinessStatus
): Promise<void> {
  const daysSnap = await getDocs(
    query(collection(db, 'days'), where('closed', '==', false))
  );
  if (daysSnap.empty) return;

  if (status === 'paused' || status === 'removed') {
    await Promise.all(
      daysSnap.docs.map(async (dayDoc) => {
        const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
        const bizVisitsSnap = await getDocs(
          query(visitsCol, where('businessId', '==', businessId))
        );
        const toDelete = bizVisitsSnap.docs.filter((vDoc) => {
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

  if (status === 'active') {
    const [busSnap, allEntries] = await Promise.all([
      getDoc(doc(db, 'businesses', businessId)),
      listRoundEntries(),
    ]);
    const bus = busSnap.exists()
      ? ({ id: busSnap.id, ...(busSnap.data() as Omit<Business, 'id'>) } as Business)
      : undefined;
    const jobKeyById = assignJobKeys(allEntries);
    const singleJobKeyByBiz = buildSingleJobKeyMap(allEntries, jobKeyById);
    const now = Date.now();
    const user = getCurrentUserEmail();

    await Promise.all(
      daysSnap.docs.map(async (dayDoc) => {
        const dayData = dayDoc.data();
        const dayRoundId = dayData.roundId as RoundId;
        const dayDate = (dayData.date as string) || dayDoc.id.split('_')[0];
        if (!dayRoundId || !dayDate) return;

        const dueEntries = selectDueEntries(allEntries, dayRoundId, dayDate)
          .filter((e) => e.businessId === businessId)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        if (dueEntries.length === 0) return;

        const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
        const visitsSnap = await getDocs(visitsCol);

        const existingEntryIds = new Set<string>();
        const existingJobKeys = new Set<string>();
        for (const vDoc of visitsSnap.docs) {
          const v = vDoc.data() as Visit;
          if (v.isExtra) continue;
          if (v.roundEntryId) existingEntryIds.add(v.roundEntryId);
          const jk = resolveVisitJobKey(v, jobKeyById, singleJobKeyByBiz);
          if (jk) existingJobKeys.add(jk);
        }

        for (let idx = 0; idx < dueEntries.length; idx++) {
          const entry = dueEntries[idx];
          const jk = jobKeyById.get(entry.id) || entry.id;
          if (existingEntryIds.has(entry.id) || existingJobKeys.has(jk)) {
            continue;
          }

          const newRef = doc(visitsCol);
          const visitData: Omit<Visit, 'id'> = {
            roundEntryId: entry.id,
            businessId: entry.businessId,
            ...(entry.jobId ? { jobId: entry.jobId } : {}),
            name: bus?.name || entry.jobDescription || 'Unknown',
            jobDescription: entry.jobDescription || '',
            order: entry.order ?? idx,
            group: entry.group ?? '',
            price: entry.price ?? 0,
            amount: entry.price ?? 0,
            payment: bus?.defaultPayment || 'cash',
            status: 'pending',
            isExtra: false,
            frequency: entry.frequency || '',
            updatedBy: user,
            updatedAt: now,
          };
          await setDoc(newRef, visitData);
          existingEntryIds.add(entry.id);
          existingJobKeys.add(jk);
        }
      })
    );
  }
}


