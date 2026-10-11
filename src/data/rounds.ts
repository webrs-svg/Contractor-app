import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Round, RoundEntry, RoundId } from '../types';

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

export async function saveRoundEntry(
  entry: Partial<RoundEntry> & { businessId: string; roundId: RoundId }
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

  if (
    existingData !== null &&
    typeof entry.price === 'number' &&
    existingData.price !== undefined &&
    entry.price !== existingData.price
  ) {
    priceHistory.push({
      date: today,
      from: existingData.price,
      to: entry.price,
      by: user,
    });
  }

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
    ...(entry.extraInfo !== undefined ? { extraInfo: entry.extraInfo } : (existingData?.extraInfo !== undefined ? { extraInfo: existingData.extraInfo } : {})),
    ...(entry.lastDoneDate !== undefined ? { lastDoneDate: entry.lastDoneDate } : (existingData?.lastDoneDate !== undefined ? { lastDoneDate: existingData.lastDoneDate } : {})),
  };

  await setDoc(targetDoc, dataToSave, { merge: true });
  return targetDoc.id;
}

export async function reorderRound(roundId: RoundId, orderedIds: string[]): Promise<void> {
  const batch = writeBatch(db);
  orderedIds.forEach((id, index) => {
    const ref = doc(db, 'roundEntries', id);
    batch.update(ref, { order: index });
  });
  await batch.commit();
}
