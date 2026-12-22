import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
  deleteField,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Business, ClientPriceHistoryEntry } from '../types';

export type Unsubscribe = () => void;

function getCurrentUserEmail(): string {
  return auth.currentUser?.email || 'system';
}

export async function listBusinesses(filter?: {
  status?: string;
  suburb?: string;
}): Promise<Business[]> {
  const col = collection(db, 'businesses');
  const constraints = [];
  if (filter?.status) {
    constraints.push(where('status', '==', filter.status));
  }
  if (filter?.suburb) {
    constraints.push(where('suburb', '==', filter.suburb));
  }

  const q = constraints.length > 0 ? query(col, ...constraints) : query(col);
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) }));
}

export function watchBusinesses(cb: (businesses: Business[]) => void): Unsubscribe {
  const col = collection(db, 'businesses');
  return onSnapshot(
    col,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) }));
      cb(list);
    },
    (err) => {
      console.error('watchBusinesses error:', err);
    }
  );
}

export function watchBusiness(id: string, cb: (b: Business | null) => void): Unsubscribe {
  const ref = doc(db, 'businesses', id);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        cb(null);
      } else {
        cb({ id: snap.id, ...(snap.data() as Omit<Business, 'id'>) });
      }
    },
    (err) => {
      console.error(`watchBusiness(${id}) error:`, err);
    }
  );
}

export async function saveBusiness(
  b: Omit<Partial<Business>, 'location'> & {
    name: string;
    location?: Business['location'] | null;
  }
): Promise<string> {
  const col = collection(db, 'businesses');
  const targetDoc = b.id ? doc(db, 'businesses', b.id) : doc(col);
  const now = Date.now();
  const user = getCurrentUserEmail();

  const data: Record<string, any> = {
    updatedAt: now,
    updatedBy: user,
  };
  for (const [key, val] of Object.entries(b)) {
    if (key === 'id' || val === undefined) continue;
    data[key] = val === null ? deleteField() : val;
  }

  await setDoc(targetDoc, data, { merge: true });
  return targetDoc.id;
}

export async function deleteBusiness(id: string): Promise<void> {
  const ref = doc(db, 'businesses', id);
  await deleteDoc(ref);

  // Clean up any associated round entries so no orphaned stops remain on rounds
  const entriesSnap = await getDocs(
    query(collection(db, 'roundEntries'), where('businessId', '==', id))
  );
  if (!entriesSnap.empty) {
    const batch = writeBatch(db);
    entriesSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  // Clean up any associated photos subcollection
  const photosSnap = await getDocs(collection(db, 'businesses', id, 'photos'));
  if (!photosSnap.empty) {
    const batch = writeBatch(db);
    photosSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/**
 * Appends a price history entry to `businesses/{businessId}.priceHistory`,
 * deduplicating identical `(date, from, to, normalizedJobDescription)` entries.
 */
export async function recordBusinessPriceHistory(
  businessId: string,
  entry: ClientPriceHistoryEntry
): Promise<void> {
  const ref = doc(db, 'businesses', businessId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const existing: ClientPriceHistoryEntry[] = Array.isArray(snap.data()?.priceHistory)
    ? [...snap.data()!.priceHistory]
    : [];

  const normDesc = (d?: string) => (d || '').trim().toLowerCase();
  const isDuplicate = existing.some(
    (h) =>
      h.date === entry.date &&
      h.from === entry.from &&
      h.to === entry.to &&
      normDesc(h.jobDescription) === normDesc(entry.jobDescription)
  );
  if (isDuplicate) return;

  const cleanEntry: ClientPriceHistoryEntry = {
    date: entry.date,
    to: entry.to,
    ...(entry.from !== undefined ? { from: entry.from } : {}),
    ...(entry.by ? { by: entry.by } : {}),
    ...(entry.jobDescription?.trim() ? { jobDescription: entry.jobDescription.trim() } : {}),
    ...(entry.source ? { source: entry.source } : {}),
  };

  existing.push(cleanEntry);
  await setDoc(ref, { priceHistory: existing }, { merge: true });
}
