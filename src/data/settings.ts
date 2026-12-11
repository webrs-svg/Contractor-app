import { collection, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { SeedFile } from '../seed.schema';
import { InvoiceProfile, RoundEntry, Settings, UserAccount } from '../types';
import {
  BOOTSTRAPPED_ADMIN_EMAILS,
  DEFAULT_LEGACY_CONTRACTOR_EMAIL,
  defaultNameFromEmail,
  deriveAdminEmails,
  deriveAllowedEmails,
  normalizeEmail,
  normalizeLeavePeriod,
  normalizeRoundAssignment,
} from '../lib/users';

export type { Settings };

export const DEFAULT_INVOICE_PROFILE: InvoiceProfile = {
  tradingName: "Sutton's Window Cleaning",
  abn: '',
  address: '',
  phone: '',
  senderEmail: 'sttnwndwcleaning@gmail.com',
  bankName: '',
  bsb: '',
  accountNumber: '',
  accountName: '',
  paymentTermsDays: 14,
};

export const DEFAULT_USERS: UserAccount[] = [
  {
    email: 'suttonswindowcleaning@gmail.com',
    name: 'Suttons Admin',
    role: 'admin',
    active: true,
  },
  {
    email: 'sttnwndwcleaning@gmail.com',
    name: 'Suttons Gmail',
    role: 'admin',
    active: true,
  },
  {
    email: 'webertyrodrigues@outlook.com',
    name: 'Weberty',
    role: 'contractor',
    share: 0.7,
    active: true,
  },
];

export const DEFAULT_SETTINGS: Settings = {
  contractorShare: 0.7,
  allowedEmails: [
    'suttonswindowcleaning@gmail.com',
    'sttnwndwcleaning@gmail.com',
    'webertyrodrigues@outlook.com',
  ],
  adminEmails: [...BOOTSTRAPPED_ADMIN_EMAILS],
  users: DEFAULT_USERS,
  legacyContractorEmail: DEFAULT_LEGACY_CONTRACTOR_EMAIL,
  legacyContractorShare: 0.7,
  invoiceProfile: DEFAULT_INVOICE_PROFILE,
};

export function normalizeUsers(users: UserAccount[], defaultShare: number): UserAccount[] {
  const seen = new Set<string>();
  const result: UserAccount[] = [];
  for (const u of users) {
    const email = normalizeEmail(u.email);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    const role = u.role === 'admin' ? 'admin' : 'contractor';
    const rawShare = typeof u.share === 'number' && !Number.isNaN(u.share) ? u.share : undefined;
    const share =
      role === 'contractor'
        ? Math.min(1, Math.max(0, rawShare ?? defaultShare))
        : rawShare !== undefined
          ? Math.min(1, Math.max(0, rawShare))
          : undefined;
    const roundAssignment =
      role === 'contractor' ? normalizeRoundAssignment(u.roundAssignment) : undefined;
    const leavePeriod = role === 'contractor' ? normalizeLeavePeriod(u.leavePeriod) : undefined;

    result.push({
      email,
      name: u.name?.trim() || defaultNameFromEmail(email),
      role,
      active: u.active !== false,
      ...(share !== undefined ? { share } : {}),
      ...(roundAssignment ? { roundAssignment } : {}),
      ...(leavePeriod ? { leavePeriod } : {}),
    });
  }
  return result;
}

export function normalizeSettings(data?: Partial<Settings> | null): Settings {
  if (!data) return DEFAULT_SETTINGS;
  const contractorShare =
    typeof data.contractorShare === 'number'
      ? data.contractorShare
      : DEFAULT_SETTINGS.contractorShare;
  const legacyContractorShare =
    typeof data.legacyContractorShare === 'number' ? data.legacyContractorShare : contractorShare;
  const legacyContractorEmail =
    typeof data.legacyContractorEmail === 'string' && data.legacyContractorEmail.trim()
      ? normalizeEmail(data.legacyContractorEmail)
      : DEFAULT_LEGACY_CONTRACTOR_EMAIL;
  const allowedEmails = Array.isArray(data.allowedEmails)
    ? data.allowedEmails
    : DEFAULT_SETTINGS.allowedEmails;
  const users =
    Array.isArray(data.users) && data.users.length > 0
      ? normalizeUsers(data.users, contractorShare)
      : undefined;
  const adminEmails = Array.isArray(data.adminEmails)
    ? data.adminEmails
    : users
      ? deriveAdminEmails(users)
      : [...BOOTSTRAPPED_ADMIN_EMAILS];

  return {
    contractorShare,
    allowedEmails,
    adminEmails,
    ...(users ? { users } : {}),
    legacyContractorEmail,
    legacyContractorShare,
    invoiceProfile: data.invoiceProfile
      ? { ...DEFAULT_INVOICE_PROFILE, ...data.invoiceProfile }
      : DEFAULT_INVOICE_PROFILE,
  };
}

export async function getSettings(): Promise<Settings> {
  const docRef = doc(db, 'config', 'settings');
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    return DEFAULT_SETTINGS;
  }
  return normalizeSettings(snap.data() as Partial<Settings>);
}

export function watchSettings(
  cb: (settings: Settings) => void,
  onError?: (err: unknown) => void
): () => void {
  const docRef = doc(db, 'config', 'settings');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        cb(normalizeSettings(snap.data() as Partial<Settings>));
      } else {
        cb(DEFAULT_SETTINGS);
      }
    },
    (err) => {
      console.error('watchSettings error:', err);
      onError?.(err);
    }
  );
}

export async function saveSettings(s: Partial<Settings>): Promise<void> {
  const docRef = doc(db, 'config', 'settings');
  const patch: Partial<Settings> = { ...s };
  let existingData: Partial<Settings> | undefined;

  if (s.legacyContractorShare === undefined) {
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        existingData = snap.data() as Partial<Settings>;
      }
    } catch {
      // Ignore read fallback errors during save
    }

    if (existingData && typeof existingData.legacyContractorShare === 'number') {
      patch.legacyContractorShare = existingData.legacyContractorShare;
    } else if (existingData && typeof existingData.contractorShare === 'number') {
      patch.legacyContractorShare = existingData.contractorShare;
    } else if (typeof s.contractorShare === 'number') {
      patch.legacyContractorShare = s.contractorShare;
    } else {
      patch.legacyContractorShare = DEFAULT_SETTINGS.legacyContractorShare;
    }
  }

  if (s.legacyContractorEmail === undefined && !existingData?.legacyContractorEmail) {
    patch.legacyContractorEmail = DEFAULT_LEGACY_CONTRACTOR_EMAIL;
  }

  if (Array.isArray(s.users)) {
    const baseShare =
      typeof s.contractorShare === 'number'
        ? s.contractorShare
        : typeof existingData?.contractorShare === 'number'
          ? existingData.contractorShare
          : DEFAULT_SETTINGS.contractorShare;
    const normalized = normalizeUsers(s.users, baseShare);
    patch.users = normalized;
    patch.allowedEmails = deriveAllowedEmails(normalized);
    patch.adminEmails = deriveAdminEmails(normalized);
  }

  await setDoc(docRef, patch, { merge: true });
}

export async function getUserProfiles(): Promise<Record<string, string>> {
  try {
    const snap = await getDocs(collection(db, 'userProfiles'));
    const map: Record<string, string> = {};
    snap.forEach((d) => {
      const data = d.data() as { name?: unknown };
      const email = normalizeEmail(d.id);
      const name = typeof data?.name === 'string' ? data.name.trim() : '';
      if (email && name) {
        map[email] = name;
      }
    });
    return map;
  } catch (err) {
    console.warn('getUserProfiles fallback:', err);
    return {};
  }
}

export function watchUserProfiles(
  cb: (profiles: Record<string, string>) => void
): () => void {
  const col = collection(db, 'userProfiles');
  return onSnapshot(
    col,
    (snap) => {
      const map: Record<string, string> = {};
      snap.forEach((d) => {
        const data = d.data() as { name?: unknown };
        const email = normalizeEmail(d.id);
        const name = typeof data?.name === 'string' ? data.name.trim() : '';
        if (email && name) {
          map[email] = name;
        }
      });
      cb(map);
    },
    (err) => {
      console.warn('watchUserProfiles error:', err);
      cb({});
    }
  );
}

export async function saveUserProfile(email: string, name: string): Promise<void> {
  const normEmail = normalizeEmail(email);
  const trimmed = name.trim();
  if (!normEmail || !trimmed) {
    throw new Error('A valid email and non-empty username are required.');
  }
  const ref = doc(db, 'userProfiles', normEmail);
  await setDoc(ref, {
    name: trimmed.slice(0, 80),
    updatedAt: Date.now(),
  });
}

export async function importSeed(
  seed: Partial<SeedFile>,
  onProgress?: (msg: string) => void
): Promise<void> {
  if (seed.settings) {
    onProgress?.('Importing settings...');
    await saveSettings({
      contractorShare:
        typeof seed.settings.contractorShare === 'number' ? seed.settings.contractorShare : 0.7,
      allowedEmails: seed.settings.allowedEmails || DEFAULT_SETTINGS.allowedEmails,
    });
  }

  if (seed.rounds && seed.rounds.length > 0) {
    onProgress?.(`Importing ${seed.rounds.length} rounds...`);
    let batch = writeBatch(db);
    let count = 0;

    for (const r of seed.rounds) {
      const ref = doc(db, 'rounds', r.id);
      const data: Record<string, unknown> = {
        name: r.name,
        weekday: r.weekday,
        week: r.week,
      };
      if (r.startNote !== undefined) data.startNote = r.startNote;
      batch.set(ref, data);
      count++;
      if (count >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) await batch.commit();
  }

  if (seed.businesses && seed.businesses.length > 0) {
    const total = seed.businesses.length;
    onProgress?.(`Importing ${total} businesses...`);
    const now = Date.now();
    let batch = writeBatch(db);
    let count = 0;
    let totalDone = 0;

    for (const b of seed.businesses) {
      const ref = doc(db, 'businesses', b.id);
      const data: Record<string, unknown> = {
        name: b.name,
        suburb: b.suburb,
        defaultPayment: b.defaultPayment,
        status: b.status,
        updatedAt: now,
        updatedBy: 'seed-import',
      };
      if (b.street !== undefined) data.street = b.street;
      if (b.address !== undefined) data.address = b.address;
      if (b.accountCycle !== undefined) data.accountCycle = b.accountCycle;
      if (b.accessInfo !== undefined) data.accessInfo = b.accessInfo;
      if (b.contacts !== undefined) data.contacts = b.contacts;
      if (b.email !== undefined) data.email = b.email;
      if (b.permanentNotes !== undefined) data.permanentNotes = b.permanentNotes;
      if (b.statusNote !== undefined) data.statusNote = b.statusNote;

      batch.set(ref, data);
      count++;
      totalDone++;
      if (count >= 400) {
        await batch.commit();
        onProgress?.(`Imported ${totalDone}/${total} businesses...`);
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) await batch.commit();
  }

  if (seed.roundEntries && seed.roundEntries.length > 0) {
    const total = seed.roundEntries.length;
    onProgress?.('Clearing previous round entries to prevent duplicates...');
    const existingEntries = await getDocs(collection(db, 'roundEntries'));
    if (!existingEntries.empty) {
      let delBatch = writeBatch(db);
      let delCount = 0;
      for (const existingDoc of existingEntries.docs) {
        delBatch.delete(existingDoc.ref);
        delCount++;
        if (delCount >= 400) {
          await delBatch.commit();
          delBatch = writeBatch(db);
          delCount = 0;
        }
      }
      if (delCount > 0) await delBatch.commit();
    }

    onProgress?.(`Importing ${total} round entries...`);
    let batch = writeBatch(db);
    let count = 0;
    let totalDone = 0;

    for (const entry of seed.roundEntries) {
      const ref = doc(db, 'roundEntries', entry.id);
      const data: Partial<RoundEntry> & Record<string, unknown> = {
        businessId: entry.businessId,
        roundId: entry.roundId,
        order: entry.order,
        group: entry.group,
        jobDescription: entry.jobDescription,
        frequency: entry.frequency,
        irregular: entry.irregular,
        price: entry.price,
        priceHistory: entry.priceHistory || [],
        active: entry.active,
      };
      if (entry.extraInfo !== undefined) data.extraInfo = entry.extraInfo;

      batch.set(ref, data);
      count++;
      totalDone++;
      if (count >= 400) {
        await batch.commit();
        onProgress?.(`Imported ${totalDone}/${total} round entries...`);
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) await batch.commit();
  }

  try {
    onProgress?.('Refreshing day routes...');
    const daysSnap = await getDocs(collection(db, 'days'));
    for (const dayDoc of daysSnap.docs) {
      if (!dayDoc.data().closed) {
        const visitsSnap = await getDocs(collection(db, 'days', dayDoc.id, 'visits'));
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
          if (delCount > 0) await delBatch.commit();
        }
      }
    }
  } catch (err) {
    console.warn('Day refresh notice:', err);
  }

  onProgress?.('Seed import completed.');
}
