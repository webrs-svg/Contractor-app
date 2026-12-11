import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  QueryConstraint,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { normalizeEmail } from '../lib/users';
import { Note } from '../types';

function getCurrentUserEmail(): string {
  return normalizeEmail(auth.currentUser?.email) || 'system';
}

function cleanNotePayload(obj: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean;
}

export async function addNote(n: Omit<Note, 'id' | 'resolved'>): Promise<string> {
  const col = collection(db, 'notes');
  const noteRef = doc(col);
  const currentEmail = getCurrentUserEmail();

  const noteData = cleanNotePayload({
    ...n,
    author: normalizeEmail(n.author) || currentEmail,
    resolved: false,
  });

  await setDoc(noteRef, noteData);
  return noteRef.id;
}

export async function listNotes(range?: {
  followUpOnly?: boolean;
  limit?: number;
}): Promise<Note[]> {
  const col = collection(db, 'notes');
  const constraints: QueryConstraint[] = [];

  if (range?.followUpOnly) {
    constraints.push(where('followUp', '==', true));
  }
  if (range?.limit && range.limit > 0) {
    constraints.push(limit(range.limit));
  }

  const q = constraints.length > 0 ? query(col, ...constraints) : query(col);
  const snap = await getDocs(q);

  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Note, 'id'>) }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export function watchNotesForDay(
  dayId: string,
  cb: (notes: Note[]) => void
): () => void {
  const col = collection(db, 'notes');
  const q = query(col, where('dayId', '==', dayId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Note, 'id'>) }));
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      cb(list);
    },
    (err) => {
      console.error(`watchNotesForDay(${dayId}) error:`, err);
    }
  );
}

export function watchNotes(cb: (notes: Note[]) => void): () => void {
  const col = collection(db, 'notes');
  return onSnapshot(
    query(col),
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Note, 'id'>) }));
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      cb(list);
    },
    (err) => {
      console.error('watchNotes error:', err);
    }
  );
}

export async function syncNotesForVisit(params: {
  visitId?: string;
  noteId?: string;
  patch: Partial<Pick<Note, 'text' | 'followUp' | 'resolved'>>;
}): Promise<void> {
  const { visitId, noteId, patch } = params;
  const cleanPatch = cleanNotePayload(patch as Record<string, unknown>);
  if (Object.keys(cleanPatch).length === 0) return;

  const ids = new Set<string>();
  if (noteId) ids.add(noteId);

  if (visitId) {
    try {
      const snap = await getDocs(query(collection(db, 'notes'), where('visitId', '==', visitId)));
      snap?.docs?.forEach((d) => ids.add(d.id));
    } catch (err) {
      console.warn(`syncNotesForVisit(${visitId}) query fallback:`, err);
    }
  }

  if (ids.size === 0) return;

  const updatedBy = getCurrentUserEmail();
  const updatedAt = Date.now();
  await Promise.all(
    Array.from(ids).map((id) =>
      updateDoc(doc(db, 'notes', id), {
        ...cleanPatch,
        updatedBy,
        updatedAt,
      })
    )
  );
}

export async function updateNote(
  id: string,
  patch: Partial<Pick<Note, 'text' | 'followUp' | 'resolved'>>
): Promise<void> {
  const noteRef = doc(db, 'notes', id);
  const clean = cleanNotePayload(patch as Record<string, unknown>);
  if (Object.keys(clean).length === 0) return;
  await updateDoc(noteRef, {
    ...clean,
    updatedBy: getCurrentUserEmail(),
    updatedAt: Date.now(),
  });
}

export async function resolveNote(id: string): Promise<void> {
  await updateNote(id, { resolved: true });
}
