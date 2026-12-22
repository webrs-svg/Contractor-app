import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch,
  deleteField,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { ClientPriceHistoryEntry, Round, RoundEntry, RoundId } from '../types';
import {
  assignJobKeys,
  formatFrequencyFromRounds,
  generateJobId,
  parseIntervalFrequency,
  stripIntervalFromExtraInfo,
} from '../lib/rounds';
import { syncVisitsForRoundEntryChange, syncVisitsOrderForRound } from './days';
import { recordBusinessPriceHistory } from './businesses';

export type Unsubscribe = () => void;

function getCurrentUserEmail(): string {
  return auth.currentUser?.email || 'system';
}

function getTodayString(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export async function listRounds(): Promise<Round[]> {
  const col = collection(db, 'rounds');
  const snap = await getDocs(col);
  return snap.docs.map((d) => ({ id: d.id as RoundId, ...(d.data() as Omit<Round, 'id'>) }));
}

export async function listRoundEntries(
  roundId?: RoundId,
  businessId?: string
): Promise<RoundEntry[]> {
  const col = collection(db, 'roundEntries');
  const constraints = [];
  if (roundId) {
    constraints.push(where('roundId', '==', roundId));
  }
  if (businessId) {
    constraints.push(where('businessId', '==', businessId));
  }

  const q = constraints.length > 0 ? query(col, ...constraints) : query(col);
  const snap = await getDocs(q);
  const entries = snap.docs.map(
    (d) => ({ id: d.id, ...(d.data() as Omit<RoundEntry, 'id'>) })
  );
  // Sort in memory by order ascending
  return entries.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function watchRoundEntries(
  roundId: RoundId,
  cb: (entries: RoundEntry[]) => void
): Unsubscribe {
  const col = collection(db, 'roundEntries');
  const q = query(col, where('roundId', '==', roundId));
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as Omit<RoundEntry, 'id'>) })
      );
      entries.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      cb(entries);
    },
    (err) => {
      console.error(`watchRoundEntries(${roundId}) error:`, err);
    }
  );
}

export function watchAllRoundEntries(
  cb: (entries: RoundEntry[]) => void
): Unsubscribe {
  const col = collection(db, 'roundEntries');
  return onSnapshot(
    col,
    (snap) => {
      const entries = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as Omit<RoundEntry, 'id'>) })
      );
      entries.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      cb(entries);
    },
    (err) => {
      console.error('watchAllRoundEntries error:', err);
    }
  );
}

export async function saveRoundEntry(
  entry: Partial<RoundEntry> & { businessId: string; roundId: RoundId },
  options?: { skipBusinessPriceHistory?: boolean }
): Promise<string> {
  const col = collection(db, 'roundEntries');
  const targetDoc = entry.id ? doc(db, 'roundEntries', entry.id) : doc(col);
  const user = getCurrentUserEmail();
  const today = getTodayString();

  let existingData: RoundEntry | null = null;
  if (entry.id) {
    const existingSnap = await getDoc(targetDoc);
    if (existingSnap.exists()) {
      existingData = { id: existingSnap.id, ...(existingSnap.data() as Omit<RoundEntry, 'id'>) };
    }
  }

  const priceHistory = existingData?.priceHistory ? [...existingData.priceHistory] : (entry.priceHistory ? [...entry.priceHistory] : []);
  const priceChanged =
    existingData !== null &&
    typeof entry.price === 'number' &&
    existingData.price !== undefined &&
    entry.price !== existingData.price;

  if (priceChanged) {
    priceHistory.push({
      date: today,
      from: existingData!.price,
      to: entry.price!,
      by: user,
    });
  }

  const resolvedJobId =
    entry.jobId !== undefined ? entry.jobId.trim() : existingData?.jobId?.trim();

  const dataToSave: Record<string, any> = {
    businessId: entry.businessId,
    roundId: entry.roundId,
    order: entry.order ?? existingData?.order ?? 0,
    group: entry.group ?? existingData?.group ?? '',
    jobDescription: entry.jobDescription ?? existingData?.jobDescription ?? '',
    frequency: entry.frequency ?? existingData?.frequency ?? '',
    irregular: entry.irregular ?? existingData?.irregular ?? false,
    price: entry.price ?? existingData?.price ?? 0,
    priceHistory,
    active: entry.active !== undefined ? entry.active : (existingData?.active !== undefined ? existingData.active : true),
    ...(resolvedJobId ? { jobId: resolvedJobId } : {}),
    ...(entry.extraInfo !== undefined ? { extraInfo: entry.extraInfo } : (existingData?.extraInfo !== undefined ? { extraInfo: existingData.extraInfo } : {})),
  };

  if (entry.lastDoneDate === '') {
    if (existingData !== null) {
      dataToSave.lastDoneDate = deleteField();
    }
  } else if (entry.lastDoneDate !== undefined) {
    dataToSave.lastDoneDate = entry.lastDoneDate;
  } else if (existingData?.lastDoneDate !== undefined) {
    dataToSave.lastDoneDate = existingData.lastDoneDate;
  }

  await setDoc(targetDoc, dataToSave, { merge: true });

  if (priceChanged && !options?.skipBusinessPriceHistory) {
    try {
      await recordBusinessPriceHistory(entry.businessId, {
        date: today,
        from: existingData!.price,
        to: entry.price!,
        by: user,
        jobDescription: (dataToSave.jobDescription || '').trim() || undefined,
        source: 'schedule',
      });
    } catch (err) {
      console.warn('Warning: recordBusinessPriceHistory failed in saveRoundEntry:', err);
    }
  }

  return targetDoc.id;
}

export async function reorderRound(roundId: RoundId, orderedIds: string[]): Promise<void> {
  const allEntries = await listRoundEntries();
  const entryMap = new Map<string, RoundEntry>();
  allEntries.forEach((e) => entryMap.set(e.id, e));

  const col = collection(db, 'roundEntries');
  const batch = writeBatch(db);
  orderedIds.forEach((id, index) => {
    const existing = entryMap.get(id);
    if (!existing || existing.roundId === roundId) {
      const ref = doc(db, 'roundEntries', id);
      batch.update(ref, { order: index });
    } else {
      const { id: _ignored, ...entryData } = existing;
      const newRef = doc(col);
      batch.set(newRef, {
        ...entryData,
        roundId,
        order: index,
      });
    }
  });
  await batch.commit();

  try {
    await syncVisitsOrderForRound(roundId);
  } catch (err) {
    console.warn('Warning: syncVisitsOrderForRound failed:', err);
  }
}

export async function deleteRoundEntry(id: string): Promise<void> {
  const ref = doc(db, 'roundEntries', id);
  await deleteDoc(ref);
}

export async function updateBusinessRounds(params: {
  businessId: string;
  targetRoundIds: RoundId[];
  entryTemplate: {
    price: number;
    group: string;
    jobDescription: string;
    extraInfo?: string;
    irregular: boolean;
    active: boolean;
    lastDoneDate?: string;
  };
  frequencyDisplay?: string;
  jobId?: string;
  existingEntryIds?: string[];
  isNewJob?: boolean;
}): Promise<string> {
  const {
    businessId,
    targetRoundIds: rawTargetRoundIds,
    entryTemplate,
    frequencyDisplay,
    jobId,
    existingEntryIds,
    isNewJob,
  } = params;

  const targetRoundIds = Array.from(new Set(rawTargetRoundIds));

  // 1. Fetch all current round entries for this business and scope to this logical job
  const allBizEntries = await listRoundEntries(undefined, businessId);
  const existingBizJobKeys = new Set(assignJobKeys(allBizEntries).values());
  const matchLegacyWithoutIds = !isNewJob && existingBizJobKeys.size <= 1;

  let currentEntries: RoundEntry[];
  if (isNewJob) {
    currentEntries = [];
  } else if ((existingEntryIds && existingEntryIds.length > 0) || jobId) {
    const idSet = new Set(existingEntryIds || []);
    currentEntries = allBizEntries.filter(
      (e) => idSet.has(e.id) || (jobId && e.jobId === jobId)
    );
  } else {
    currentEntries = allBizEntries;
  }

  const effectiveJobId =
    (!isNewJob && (jobId || currentEntries.find((e) => e.jobId)?.jobId)) || generateJobId();

  const currentRoundIds = currentEntries.map((e) => e.roundId);
  const existingLastDoneDate = currentEntries.find((e) => e.lastDoneDate)?.lastDoneDate;
  const effectiveLastDoneDate =
    entryTemplate.lastDoneDate === ''
      ? ''
      : entryTemplate.lastDoneDate !== undefined
      ? entryTemplate.lastDoneDate
      : existingLastDoneDate;

  const cleanedExtraInfo = stripIntervalFromExtraInfo(entryTemplate.extraInfo);

  // 2. Identify removals, additions, updates
  const toRemove = currentEntries.filter((e) => !targetRoundIds.includes(e.roundId));
  const toAdd = targetRoundIds.filter((rId) => !currentRoundIds.includes(rId));
  const toUpdate = currentEntries.filter((e) => targetRoundIds.includes(e.roundId));

  // Preserve price history even if all previous rounds are replaced (e.g., MON1 -> MON2)
  const user = getCurrentUserEmail();
  const today = getTodayString();
  const existingPrice = !isNewJob && currentEntries.length > 0 ? currentEntries[0].price : undefined;
  const inheritedPriceHistory = Array.from(
    new Map(
      currentEntries
        .flatMap((e) => e.priceHistory || [])
        .map((h) => [`${h.date}|${h.from}|${h.to}|${h.by}`, h])
    ).values()
  );
  if (
    !isNewJob &&
    existingPrice !== undefined &&
    entryTemplate.price !== existingPrice
  ) {
    inheritedPriceHistory.push({
      date: today,
      from: existingPrice,
      to: entryTemplate.price,
      by: user,
    });
  }

  // 3. Compute clean frequency string
  const freqStr = frequencyDisplay || formatFrequencyFromRounds(targetRoundIds);

  // 4. Delete entries for removed rounds (in parallel)
  await Promise.all(toRemove.map((entry) => deleteRoundEntry(entry.id)));

  // 5. Add entries for newly selected rounds (in parallel)
  const addedEntryIdsByRound: Partial<Record<RoundId, string>> = {};
  await Promise.all(
    toAdd.map(async (rId) => {
      const existingInRound = await listRoundEntries(rId);
      const maxOrder = existingInRound.reduce((max, e) => Math.max(max, e.order ?? -1), -1);
      const newOrder = maxOrder + 1;

      const newId = await saveRoundEntry(
        {
          businessId,
          jobId: effectiveJobId,
          roundId: rId,
          order: newOrder,
          price: entryTemplate.price,
          priceHistory: inheritedPriceHistory,
          group: entryTemplate.group,
          jobDescription: entryTemplate.jobDescription,
          extraInfo: cleanedExtraInfo,
          frequency: freqStr,
          irregular: entryTemplate.irregular,
          active: entryTemplate.active,
          ...(effectiveLastDoneDate !== undefined ? { lastDoneDate: effectiveLastDoneDate } : {}),
        },
        { skipBusinessPriceHistory: true }
      );
      addedEntryIdsByRound[rId] = newId;
    })
  );

  // 6. Update entries for retained rounds (in parallel)
  const retainedEntryIdsByRound: Partial<Record<RoundId, string>> = {};
  await Promise.all(
    toUpdate.map(async (entry) => {
      await saveRoundEntry(
        {
          ...entry,
          jobId: effectiveJobId,
          price: entryTemplate.price,
          group: entryTemplate.group,
          jobDescription: entryTemplate.jobDescription,
          extraInfo: cleanedExtraInfo,
          frequency: freqStr,
          irregular: entryTemplate.irregular,
          active: entryTemplate.active,
          ...(effectiveLastDoneDate !== undefined ? { lastDoneDate: effectiveLastDoneDate } : {}),
        },
        { skipBusinessPriceHistory: true }
      );
      retainedEntryIdsByRound[entry.roundId] = entry.id;
    })
  );

  // 6b. Record once to client-level priceHistory (no parallel races or duplicates across weekly rounds)
  try {
    const trimmedDesc = entryTemplate.jobDescription.trim() || undefined;
    if (!isNewJob && existingPrice !== undefined && entryTemplate.price !== existingPrice) {
      await recordBusinessPriceHistory(businessId, {
        date: today,
        from: existingPrice,
        to: entryTemplate.price,
        by: user,
        ...(trimmedDesc ? { jobDescription: trimmedDesc } : {}),
        source: 'schedule',
      });
    } else if (isNewJob && entryTemplate.price > 0) {
      const bizSnap = await getDoc(doc(db, 'businesses', businessId));
      const existingBizHistory: ClientPriceHistoryEntry[] =
        bizSnap.exists() && Array.isArray(bizSnap.data()?.priceHistory)
          ? bizSnap.data()!.priceHistory
          : [];
      const lastEntry =
        existingBizHistory.length > 0 ? existingBizHistory[existingBizHistory.length - 1] : undefined;

      if (lastEntry && lastEntry.source === 'quote' && lastEntry.date === today) {
        if (lastEntry.to !== entryTemplate.price) {
          await recordBusinessPriceHistory(businessId, {
            date: today,
            from: lastEntry.to,
            to: entryTemplate.price,
            by: user,
            ...(trimmedDesc ? { jobDescription: trimmedDesc } : {}),
            source: 'schedule',
          });
        }
      } else {
        await recordBusinessPriceHistory(businessId, {
          date: today,
          to: entryTemplate.price,
          by: user,
          ...(trimmedDesc ? { jobDescription: trimmedDesc } : {}),
          source: 'schedule',
        });
      }
    }
  } catch (err) {
    console.warn('Warning: recordBusinessPriceHistory failed in updateBusinessRounds:', err);
  }

  // 7. Sync open visits across the app
  try {
    await syncVisitsForRoundEntryChange({
      businessId,
      jobId: effectiveJobId,
      removedRoundIds: toRemove.map((e) => e.roundId),
      addedRoundIds: toAdd,
      removedEntryIds: toRemove.map((e) => e.id),
      addedEntryIdsByRound,
      retainedEntryIdsByRound,
      active: entryTemplate.active,
      matchLegacyWithoutIds,
      entryData: {
        price: entryTemplate.price,
        group: entryTemplate.group,
        jobDescription: entryTemplate.jobDescription,
        frequency: freqStr,
        extraInfo: cleanedExtraInfo,
        lastDoneDate: effectiveLastDoneDate || undefined,
      },
    });
  } catch (err) {
    console.warn('Warning: syncVisitsForRoundEntryChange failed:', err);
  }

  return effectiveJobId;
}

export async function deleteBusinessJob(params: {
  businessId: string;
  jobId?: string;
  entryIds: string[];
}): Promise<void> {
  const { businessId, jobId, entryIds } = params;
  const allBizEntries = await listRoundEntries(undefined, businessId);
  const existingBizJobKeys = new Set(assignJobKeys(allBizEntries).values());
  const matchLegacyWithoutIds = existingBizJobKeys.size <= 1;

  const idSet = new Set(entryIds);
  const targets = allBizEntries.filter(
    (e) => idSet.has(e.id) || (jobId && e.jobId === jobId)
  );
  if (targets.length === 0) return;

  await Promise.all(targets.map((e) => deleteRoundEntry(e.id)));

  const first = targets[0];
  try {
    await syncVisitsForRoundEntryChange({
      businessId,
      jobId: jobId || first.jobId,
      removedRoundIds: Array.from(new Set(targets.map((e) => e.roundId))),
      removedEntryIds: targets.map((e) => e.id),
      addedRoundIds: [],
      matchLegacyWithoutIds,
      entryData: {
        price: first.price ?? 0,
        group: first.group ?? '',
        jobDescription: first.jobDescription ?? '',
        frequency: first.frequency ?? '',
        extraInfo: first.extraInfo,
        lastDoneDate: first.lastDoneDate,
      },
    });
  } catch (err) {
    console.warn('Warning: syncVisitsForRoundEntryChange failed on deleteBusinessJob:', err);
  }
}

export async function deleteSingleRoundEntryAndSync(entry: RoundEntry): Promise<void> {
  const allBizEntries = await listRoundEntries(undefined, entry.businessId);
  const jobKeyById = assignJobKeys(allBizEntries);
  const existingBizJobKeys = new Set(jobKeyById.values());
  const matchLegacyWithoutIds = existingBizJobKeys.size <= 1;

  const targetJobKey = jobKeyById.get(entry.id);
  const remainingSameJob = allBizEntries.filter(
    (e) => e.id !== entry.id && (!targetJobKey || jobKeyById.get(e.id) === targetJobKey)
  );

  await deleteRoundEntry(entry.id);

  let nextFreq = entry.frequency ?? '';
  if (remainingSameJob.length > 0) {
    const remainingRoundIds = Array.from(new Set(remainingSameJob.map((e) => e.roundId)));
    const fixedFrequency = formatFrequencyFromRounds(remainingRoundIds);
    await Promise.all(
      remainingSameJob.map((sib) => {
        if (!parseIntervalFrequency(sib.frequency) && !parseIntervalFrequency(sib.extraInfo)) {
          nextFreq = fixedFrequency;
          return saveRoundEntry({ ...sib, frequency: fixedFrequency });
        }
        return Promise.resolve('');
      })
    );
  }

  try {
    await syncVisitsForRoundEntryChange({
      businessId: entry.businessId,
      jobId: entry.jobId,
      removedRoundIds: [entry.roundId],
      removedEntryIds: [entry.id],
      addedRoundIds: [],
      matchLegacyWithoutIds,
      entryData: {
        price: entry.price ?? 0,
        group: entry.group ?? '',
        jobDescription: entry.jobDescription ?? '',
        frequency: nextFreq,
        extraInfo: entry.extraInfo,
        lastDoneDate: entry.lastDoneDate,
      },
    });
  } catch (err) {
    console.warn('Warning: syncVisitsForRoundEntryChange failed on deleteSingleRoundEntryAndSync:', err);
  }
}

export async function toggleRoundEntryActiveAndSync(
  entry: RoundEntry,
  active: boolean
): Promise<void> {
  const allBizEntries = await listRoundEntries(undefined, entry.businessId);
  const existingBizJobKeys = new Set(assignJobKeys(allBizEntries).values());
  const matchLegacyWithoutIds = existingBizJobKeys.size <= 1;

  await saveRoundEntry({
    ...entry,
    active,
  });

  try {
    await syncVisitsForRoundEntryChange({
      businessId: entry.businessId,
      jobId: entry.jobId,
      removedRoundIds: active ? [] : [entry.roundId],
      addedRoundIds: active ? [entry.roundId] : [],
      removedEntryIds: active ? [] : [entry.id],
      addedEntryIdsByRound: active ? { [entry.roundId]: entry.id } : undefined,
      retainedEntryIdsByRound: active ? { [entry.roundId]: entry.id } : undefined,
      active,
      matchLegacyWithoutIds,
      entryData: {
        price: entry.price ?? 0,
        group: entry.group ?? '',
        jobDescription: entry.jobDescription ?? '',
        frequency: entry.frequency ?? '',
        extraInfo: entry.extraInfo,
        lastDoneDate: entry.lastDoneDate,
      },
    });
  } catch (err) {
    console.warn('Warning: syncVisitsForRoundEntryChange failed on toggleRoundEntryActiveAndSync:', err);
  }
}




