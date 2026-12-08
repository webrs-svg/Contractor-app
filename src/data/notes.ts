import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  limit as firestoreLimit,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Note } from '../types';

function getCurrentUserEmail(): string {
  return auth.currentUser?.email || 'system';
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      clean[key] = val;
    }
  }
  return clean;
}

export async function addNote(n: Omit<Note, 'id' | 'resolved'>): Promise<string> {
  const col = collection(db, 'notes');
  const ref = doc(col);
  const user = getCurrentUserEmail();

  const noteData = stripUndefined({
    ...n,
    author: n.author || user,
    resolved: false,
  });

  await setDoc(ref, noteData);
  return ref.id;
}

export async function listNotes(range?: {
  followUpOnly?: boolean;
  limit?: number;
}): Promise<Note[]> {
  const col = collection(db, 'notes');
  const constraints = [];

  if (range?.followUpOnly) {
    constraints.push(where('followUp', '==', true));
  }
  if (range?.limit && range.limit > 0) {
    constraints.push(firestoreLimit(range.limit));
  }

  const q = constraints.length > 0 ? query(col, ...constraints) : query(col);
  const snap = await getDocs(q);
  const notes = snap.docs.map(
    (d) => ({ id: d.id, ...(d.data() as Omit<Note, 'id'>) })
  );

  // Sort by date descending
  return notes.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export async function resolveNote(id: string): Promise<void> {
  const ref = doc(db, 'notes', id);
  await updateDoc(ref, {
    resolved: true,
  });
}

export async function updateNote(
  id: string,
  patch: Partial<Pick<Note, 'text' | 'followUp' | 'resolved' | 'date' | 'businessId'>>
): Promise<void> {
  const ref = doc(db, 'notes', id);
  const cleanPatch = stripUndefined(patch as Record<string, unknown>);
  if (Object.keys(cleanPatch).length === 0) return;
  await updateDoc(ref, cleanPatch);
}
