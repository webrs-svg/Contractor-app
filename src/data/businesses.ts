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
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Business } from '../types';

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
  b: Partial<Business> & { name: string }
): Promise<string> {
  const col = collection(db, 'businesses');
  const targetDoc = b.id ? doc(db, 'businesses', b.id) : doc(col);
  const now = Date.now();
  const user = getCurrentUserEmail();

  const data: Record<string, any> = {
    ...b,
    updatedAt: now,
    updatedBy: user,
  };
  delete data.id; // avoid storing id in document body if id is present

  await setDoc(targetDoc, data, { merge: true });
  return targetDoc.id;
}

export async function deleteBusiness(id: string): Promise<void> {
  const ref = doc(db, 'businesses', id);
  await deleteDoc(ref);
}
