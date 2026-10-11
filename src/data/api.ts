import {
  Business,
  Round,
  RoundEntry,
  Day,
  Visit,
  Note,
  Settings,
  RoundId,
  PaymentType,
} from '../types';
import { SeedFile } from '../seed.schema';

export type Unsubscribe = () => void;

// Businesses
export async function listBusinesses(filter?: { status?: string; suburb?: string }): Promise<Business[]> {
  throw new Error('TODO: implement in WP3');
}

export function watchBusinesses(cb: (businesses: Business[]) => void): Unsubscribe {
  throw new Error('TODO: implement in WP3');
}

export function watchBusiness(id: string, cb: (b: Business | null) => void): Unsubscribe {
  throw new Error('TODO: implement in WP3');
}

export async function saveBusiness(b: Partial<Business> & { name: string }): Promise<string> {
  throw new Error('TODO: implement in WP3');
}

export async function deleteBusiness(id: string): Promise<void> {
  throw new Error('TODO: implement in WP3');
}

// Rounds & Round Entries
export async function listRounds(): Promise<Round[]> {
  throw new Error('TODO: implement in WP3');
}

export async function listRoundEntries(roundId?: RoundId, businessId?: string): Promise<RoundEntry[]> {
  throw new Error('TODO: implement in WP3');
}

export function watchRoundEntries(roundId: RoundId, cb: (entries: RoundEntry[]) => void): Unsubscribe {
  throw new Error('TODO: implement in WP3');
}

export async function saveRoundEntry(entry: Partial<RoundEntry> & { businessId: string; roundId: RoundId }): Promise<string> {
  throw new Error('TODO: implement in WP3');
}

export async function reorderRound(roundId: RoundId, orderedIds: string[]): Promise<void> {
  throw new Error('TODO: implement in WP3');
}

// Days & Visits
export async function startDay(date: string, roundId: RoundId): Promise<string> {
  throw new Error('TODO: implement in WP3');
}

export function watchDay(dayId: string, cb: (day: Day | null) => void): Unsubscribe {
  throw new Error('TODO: implement in WP3');
}

export function watchVisits(dayId: string, cb: (visits: Visit[]) => void): Unsubscribe {
  throw new Error('TODO: implement in WP3');
}

export async function updateVisit(dayId: string, visitId: string, patch: Partial<Visit>): Promise<void> {
  throw new Error('TODO: implement in WP3');
}

export async function addExtraVisit(dayId: string, visit: Omit<Visit, 'id' | 'order' | 'isExtra' | 'updatedAt' | 'updatedBy'>): Promise<string> {
  throw new Error('TODO: implement in WP3');
}

export async function addOnRequestVisit(dayId: string, businessId: string): Promise<string> {
  throw new Error('TODO: implement in WP3');
}

export async function setBanked(dayId: string, amount: number, note?: string): Promise<void> {
  throw new Error('TODO: implement in WP3');
}

export async function listDaysInMonth(yyyyMm: string): Promise<{ day: Day; visits: Visit[] }[]> {
  throw new Error('TODO: implement in WP3');
}

// Notes
export async function addNote(n: Omit<Note, 'id' | 'resolved'>): Promise<string> {
  throw new Error('TODO: implement in WP3');
}

export async function listNotes(range?: { followUpOnly?: boolean; limit?: number }): Promise<Note[]> {
  throw new Error('TODO: implement in WP3');
}

export async function resolveNote(id: string): Promise<void> {
  throw new Error('TODO: implement in WP3');
}

// Settings & Import
export async function getSettings(): Promise<Settings> {
  throw new Error('TODO: implement in WP3');
}

export async function saveSettings(s: Partial<Settings>): Promise<void> {
  throw new Error('TODO: implement in WP3');
}

export async function importSeed(seed: SeedFile, onProgress?: (msg: string) => void): Promise<void> {
  throw new Error('TODO: implement in WP3');
}
