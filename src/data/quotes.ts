import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  deleteField,
  writeBatch,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { BusinessStatus, ClientPhoto, Quote } from '../types';
import { saveBusiness, Unsubscribe } from './businesses';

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

export function watchQuotes(cb: (quotes: Quote[]) => void): Unsubscribe {
  const col = collection(db, 'quotes');
  return onSnapshot(
    col,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      cb(list);
    },
    (err) => {
      console.error('watchQuotes error:', err);
    }
  );
}

export async function saveQuote(
  q: Omit<Partial<Quote>, 'location'> & {
    name: string;
    location?: Quote['location'] | null;
  }
): Promise<string> {
  const col = collection(db, 'quotes');
  const isNew = !q.id;
  const targetDoc = q.id ? doc(db, 'quotes', q.id) : doc(col);
  const now = Date.now();
  const user = getCurrentUserEmail();

  const data: Record<string, any> = {
    updatedAt: now,
    updatedBy: user,
  };
  if (isNew) {
    data.createdAt = now;
    data.createdBy = user;
    data.photoCount = q.photoCount ?? 0;
  }
  for (const [key, val] of Object.entries(q)) {
    if (key === 'id' || val === undefined) continue;
    data[key] = val === null ? deleteField() : val;
  }

  await setDoc(targetDoc, data, { merge: true });
  return targetDoc.id;
}

export async function deleteQuote(quoteId: string): Promise<void> {
  const photosSnap = await getDocs(collection(db, 'quotes', quoteId, 'photos'));
  if (!photosSnap.empty) {
    const batch = writeBatch(db);
    photosSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, 'quotes', quoteId));
}

export function watchQuotePhotos(
  quoteId: string,
  cb: (photos: ClientPhoto[]) => void
): Unsubscribe {
  const col = collection(db, 'quotes', quoteId, 'photos');
  return onSnapshot(
    col,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ClientPhoto, 'id'>) }))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      cb(list);
    },
    (err) => {
      console.error(`watchQuotePhotos(${quoteId}) error:`, err);
    }
  );
}

export async function listQuotePhotos(quoteId: string): Promise<ClientPhoto[]> {
  const snap = await getDocs(collection(db, 'quotes', quoteId, 'photos'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<ClientPhoto, 'id'>) }))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function addQuotePhoto(
  quoteId: string,
  photo: Omit<ClientPhoto, 'id' | 'createdAt' | 'createdBy'>
): Promise<string> {
  const col = collection(db, 'quotes', quoteId, 'photos');
  const targetDoc = doc(col);
  const now = Date.now();
  const user = getCurrentUserEmail();

  await setDoc(targetDoc, {
    ...photo,
    createdAt: now,
    createdBy: user,
  });

  // Update photoCount metadata on parent quote doc
  const snap = await getDocs(col);
  await setDoc(
    doc(db, 'quotes', quoteId),
    { photoCount: snap.size, updatedAt: now, updatedBy: user },
    { merge: true }
  );

  return targetDoc.id;
}

export async function deleteQuotePhoto(quoteId: string, photoId: string): Promise<void> {
  const col = collection(db, 'quotes', quoteId, 'photos');
  await deleteDoc(doc(db, 'quotes', quoteId, 'photos', photoId));
  const snap = await getDocs(col);
  await setDoc(
    doc(db, 'quotes', quoteId),
    { photoCount: snap.size, updatedAt: Date.now(), updatedBy: getCurrentUserEmail() },
    { merge: true }
  );
}

export function watchClientPhotos(
  businessId: string,
  cb: (photos: ClientPhoto[]) => void
): Unsubscribe {
  const col = collection(db, 'businesses', businessId, 'photos');
  return onSnapshot(
    col,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ClientPhoto, 'id'>) }))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      cb(list);
    },
    (err) => {
      console.error(`watchClientPhotos(${businessId}) error:`, err);
    }
  );
}

export async function addClientPhoto(
  businessId: string,
  photo: Omit<ClientPhoto, 'id' | 'createdAt' | 'createdBy'>
): Promise<string> {
  const col = collection(db, 'businesses', businessId, 'photos');
  const targetDoc = doc(col);
  await setDoc(targetDoc, {
    ...photo,
    createdAt: Date.now(),
    createdBy: getCurrentUserEmail(),
  });
  return targetDoc.id;
}

export async function deleteClientPhoto(
  businessId: string,
  photoId: string
): Promise<void> {
  await deleteDoc(doc(db, 'businesses', businessId, 'photos', photoId));
}

/**
 * Approves a quote by:
 * 1. Creating the client in `businesses` (preserving clientType, location, details, and initial priceHistory).
 * 2. Copying all quote photos to `businesses/{newId}/photos` individually (avoiding batch size limits)
 *    BEFORE removing the quote so photos are never lost on transient errors.
 * 3. Deleting the quote and its `photos` subcollection from `quotes`.
 */
export async function approveQuote(
  quote: Quote,
  options?: { status?: BusinessStatus }
): Promise<{ businessId: string; copiedPhotoCount: number }> {
  const user = getCurrentUserEmail();
  const today = getTodayString();
  const trimmedDesc = (quote.jobDescription || '').trim();
  const price = typeof quote.price === 'number' && Number.isFinite(quote.price) ? quote.price : 0;

  const initialHistory =
    price > 0
      ? [
          {
            date: today,
            to: price,
            by: user,
            ...(trimmedDesc ? { jobDescription: trimmedDesc } : {}),
            source: 'quote' as const,
          },
        ]
      : [];

  const businessId = await saveBusiness({
    clientType: quote.clientType || 'business',
    name: quote.name.trim(),
    suburb: (quote.suburb || '').trim(),
    street: quote.street,
    address: quote.address,
    mapsUrl: quote.mapsUrl,
    location: quote.location,
    defaultPayment: quote.defaultPayment || 'cash',
    accountCycle: quote.accountCycle,
    accessInfo: quote.accessInfo,
    contacts: quote.contacts,
    email: quote.email,
    permanentNotes: quote.permanentNotes,
    status: options?.status || 'active',
    ...(initialHistory.length > 0 ? { priceHistory: initialHistory } : {}),
  });

  // Copy photos individually BEFORE deleting the quote
  const photos = await listQuotePhotos(quote.id);
  if (photos.length > 0) {
    await Promise.all(
      photos.map(({ id: photoId, ...photoData }) =>
        setDoc(doc(db, 'businesses', businessId, 'photos', photoId), photoData)
      )
    );
  }

  await deleteQuote(quote.id);

  return { businessId, copiedPhotoCount: photos.length };
}
