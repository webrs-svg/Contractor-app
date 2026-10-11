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
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Day, Visit, RoundId, Business, RoundEntry, PaymentType } from '../types';
import { listRoundEntries } from './rounds';

export type Unsubscribe = () => void;

function getCurrentUserEmail(): string {
  return auth.currentUser?.email || 'system';
}

export function formatDayId(date: string, roundId: RoundId): string {
  return `${date}_${roundId}`;
}

export async function startDay(date: string, roundId: RoundId): Promise<string> {
  const dayId = formatDayId(date, roundId);
  const dayRef = doc(db, 'days', dayId);
  const daySnap = await getDoc(dayRef);

  if (daySnap.exists()) {
    return dayId;
  }

  // Create the day doc
  await setDoc(dayRef, {
    date,
    roundId,
    closed: false,
  });

  // Load active round entries for this roundId in order
  const entries = await listRoundEntries(roundId);
  const activeEntries = entries.filter((e) => e.active !== false);

  if (activeEntries.length === 0) {
    return dayId;
  }

  // Fetch businesses for snapshots (name, defaultPayment)
  const busSnaps = await Promise.all(
    activeEntries.map((e) => getDoc(doc(db, 'businesses', e.businessId)))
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
  for (let i = 0; i < activeEntries.length; i++) {
    const entry = activeEntries[i];
    const bus = busMap.get(entry.businessId);
    const visitRef = doc(collection(db, 'days', dayId, 'visits'));

    const visitData: Omit<Visit, 'id'> = {
      roundEntryId: entry.id,
      businessId: entry.businessId,
      name: bus?.name || entry.jobDescription || 'Unknown',
      order: entry.order ?? i,
      group: entry.group ?? '',
      price: entry.price ?? 0,
      status: 'pending',
      amount: entry.price ?? 0,
      payment: bus?.defaultPayment || 'cash',
      isExtra: false,
      updatedBy: user,
      updatedAt: now,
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

export async function updateVisit(
  dayId: string,
  visitId: string,
  patch: Partial<Visit>
): Promise<void> {
  const visitRef = doc(db, 'days', dayId, 'visits', visitId);
  const now = Date.now();
  const user = getCurrentUserEmail();

  const dataToUpdate: Record<string, any> = {
    ...patch,
    updatedAt: now,
    updatedBy: user,
  };
  delete dataToUpdate.id;

  // Read current visit doc to check roundEntryId and status transition if needed
  let roundEntryIdToUpdate: string | undefined = patch.roundEntryId;
  let shouldUpdateRoundEntry = patch.status === 'done';

  if (shouldUpdateRoundEntry && !roundEntryIdToUpdate) {
    const vSnap = await getDoc(visitRef);
    if (vSnap.exists()) {
      roundEntryIdToUpdate = vSnap.data().roundEntryId;
    }
  }

  await updateDoc(visitRef, dataToUpdate);

  if (shouldUpdateRoundEntry && roundEntryIdToUpdate) {
    const dayRef = doc(db, 'days', dayId);
    const daySnap = await getDoc(dayRef);
    const dayDate = daySnap.exists() ? (daySnap.data().date as string) : undefined;
    if (dayDate) {
      const entryRef = doc(db, 'roundEntries', roundEntryIdToUpdate);
      await updateDoc(entryRef, {
        lastDoneDate: dayDate,
      });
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

  const newVisit: Omit<Visit, 'id'> = {
    ...visit,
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
  const price = entries.length > 0 ? entries[0].price : 0;
  const group = entries.length > 0 ? entries[0].group : '';

  return addExtraVisit(dayId, {
    businessId,
    roundEntryId: entries.length > 0 ? entries[0].id : undefined,
    name: bus.name,
    group,
    price,
    status: 'pending',
    amount: price,
    payment: bus.defaultPayment || 'cash',
  });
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

export async function listDaysInMonth(yyyyMm: string): Promise<{ day: Day; visits: Visit[] }[]> {
  const col = collection(db, 'days');
  const start = `${yyyyMm}-01`;
  const end = `${yyyyMm}-31\uf8ff`;

  const q = query(col, where('date', '>=', start), where('date', '<=', end));
  const snap = await getDocs(q);

  const results: { day: Day; visits: Visit[] }[] = [];
  for (const dayDoc of snap.docs) {
    const day: Day = { id: dayDoc.id, ...(dayDoc.data() as Omit<Day, 'id'>) };
    const visitsCol = collection(db, 'days', dayDoc.id, 'visits');
    const visitsSnap = await getDocs(visitsCol);
    const visits = visitsSnap.docs.map(
      (v) => ({ id: v.id, ...(v.data() as Omit<Visit, 'id'>) })
    );
    visits.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    results.push({ day, visits });
  }

  // Sort days by date ascending
  results.sort((a, b) => a.day.date.localeCompare(b.day.date));
  return results;
}
