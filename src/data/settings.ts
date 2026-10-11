import {
  doc,
  getDoc,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { Settings } from '../types';
import { SeedFile } from '../seed.schema';

const DEFAULT_SETTINGS: Settings = {
  contractorShare: 0.6,
  allowedEmails: [
    'suttonswindowcleaning@gmail.com',
    'webertyrodrigues@outlook.com',
  ],
};

export async function getSettings(): Promise<Settings> {
  const ref = doc(db, 'config', 'settings');
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return DEFAULT_SETTINGS;
  }
  const data = snap.data();
  return {
    contractorShare: data.contractorShare ?? DEFAULT_SETTINGS.contractorShare,
    allowedEmails: data.allowedEmails ?? DEFAULT_SETTINGS.allowedEmails,
  };
}

export async function saveSettings(s: Partial<Settings>): Promise<void> {
  const ref = doc(db, 'config', 'settings');
  await setDoc(ref, s, { merge: true });
}

export async function importSeed(
  seed: SeedFile,
  onProgress?: (msg: string) => void
): Promise<void> {
  const BATCH_SIZE = 400;

  // 1. Settings
  if (seed.settings) {
    onProgress?.('Importing settings...');
    await saveSettings(seed.settings);
  }

  // 2. Rounds
  if (seed.rounds && seed.rounds.length > 0) {
    onProgress?.(`Importing ${seed.rounds.length} rounds...`);
    let batch = writeBatch(db);
    let count = 0;
    for (const r of seed.rounds) {
      const ref = doc(db, 'rounds', r.id);
      batch.set(ref, {
        name: r.name,
        weekday: r.weekday,
        week: r.week,
        ...(r.startNote !== undefined ? { startNote: r.startNote } : {}),
      });
      count++;
      if (count >= BATCH_SIZE) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  }

  // 3. Businesses
  if (seed.businesses && seed.businesses.length > 0) {
    const total = seed.businesses.length;
    onProgress?.(`Importing ${total} businesses...`);
    const now = Date.now();
    let batch = writeBatch(db);
    let count = 0;
    let processed = 0;

    for (const b of seed.businesses) {
      const ref = doc(db, 'businesses', b.id);
      const data: Record<string, any> = {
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
      if (b.permanentNotes !== undefined) data.permanentNotes = b.permanentNotes;
      if (b.statusNote !== undefined) data.statusNote = b.statusNote;

      batch.set(ref, data);
      count++;
      processed++;

      if (count >= BATCH_SIZE) {
        await batch.commit();
        onProgress?.(`Imported ${processed}/${total} businesses...`);
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  }

  // 4. Round Entries
  if (seed.roundEntries && seed.roundEntries.length > 0) {
    const total = seed.roundEntries.length;
    onProgress?.(`Importing ${total} round entries...`);
    let batch = writeBatch(db);
    let count = 0;
    let processed = 0;

    for (const re of seed.roundEntries) {
      const ref = doc(db, 'roundEntries', re.id);
      const data: Record<string, any> = {
        businessId: re.businessId,
        roundId: re.roundId,
        order: re.order,
        group: re.group,
        jobDescription: re.jobDescription,
        frequency: re.frequency,
        irregular: re.irregular,
        price: re.price,
        priceHistory: re.priceHistory || [],
        active: re.active,
      };
      if (re.extraInfo !== undefined) data.extraInfo = re.extraInfo;

      batch.set(ref, data);
      count++;
      processed++;

      if (count >= BATCH_SIZE) {
        await batch.commit();
        onProgress?.(`Imported ${processed}/${total} round entries...`);
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  }

  onProgress?.('Seed import completed.');
}
