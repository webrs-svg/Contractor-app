import {
  Day,
  LeavePeriod,
  Note,
  RoundAssignment,
  RoundId,
  Settings,
  UserAccount,
} from '../types';
import { ALL_ROUND_IDS } from './rounds';

export const BOOTSTRAPPED_ADMIN_EMAILS: string[] = [
  'suttonswindowcleaning@gmail.com',
  'sttnwndwcleaning@gmail.com',
];

export const DEFAULT_LEGACY_CONTRACTOR_EMAIL = 'webertyrodrigues@outlook.com';

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function emailToIdSlug(email?: string | null): string {
  return (
    normalizeEmail(email)
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '') || 'contractor'
  );
}

export function defaultNameFromEmail(email?: string | null): string {
  const norm = normalizeEmail(email);
  if (norm === 'suttonswindowcleaning@gmail.com') return 'Suttons Admin';
  if (norm === 'sttnwndwcleaning@gmail.com') return 'Suttons Gmail';
  if (norm === 'webertyrodrigues@outlook.com') return 'Weberty';
  if (!norm) return 'Unknown';
  const local = norm.split('@')[0] || norm;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isBootstrappedAdmin(normalizedEmail: string): boolean {
  return BOOTSTRAPPED_ADMIN_EMAILS.includes(normalizedEmail);
}

export function clampShare(val: unknown): number | undefined {
  if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) {
    return undefined;
  }
  return Math.min(1, Math.max(0, val));
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizeLeavePeriod(raw: unknown): LeavePeriod | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { startDate?: unknown; endDate?: unknown };
  const startDate =
    typeof r.startDate === 'string' && ISO_DATE_RE.test(r.startDate.trim())
      ? r.startDate.trim()
      : '';
  const endDate =
    typeof r.endDate === 'string' && ISO_DATE_RE.test(r.endDate.trim())
      ? r.endDate.trim()
      : '';
  if (!startDate || !endDate) return undefined;
  return startDate <= endDate ? { startDate, endDate } : { startDate: endDate, endDate: startDate };
}

export function isUserOnLeave(user?: UserAccount | null, targetDate?: string): boolean {
  const period = normalizeLeavePeriod(user?.leavePeriod);
  if (!period) return false;
  const checkDate =
    targetDate && ISO_DATE_RE.test(targetDate.trim()) ? targetDate.trim() : getTodayIsoDate();
  return checkDate >= period.startDate && checkDate <= period.endDate;
}

export function normalizeRoundAssignment(raw: unknown): RoundAssignment | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as {
    allRounds?: unknown;
    roundIds?: unknown;
    startDate?: unknown;
    endDate?: unknown;
  };
  const allRounds = !!r.allRounds;
  const rawIds = Array.isArray(r.roundIds) ? (r.roundIds as unknown[]) : [];
  const validSet = new Set(rawIds.filter((id): id is RoundId => ALL_ROUND_IDS.includes(id as RoundId)));
  const roundIds = allRounds ? [...ALL_ROUND_IDS] : ALL_ROUND_IDS.filter((id) => validSet.has(id));
  const startDate =
    typeof r.startDate === 'string' && ISO_DATE_RE.test(r.startDate.trim())
      ? r.startDate.trim()
      : undefined;
  const endDate =
    typeof r.endDate === 'string' && ISO_DATE_RE.test(r.endDate.trim())
      ? r.endDate.trim()
      : undefined;
  return {
    allRounds,
    roundIds,
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  };
}

export function computeDurationEndDate(
  startDate: string,
  preset: '1w' | '2w' | '4w' | '1m'
): string {
  const base = ISO_DATE_RE.test(startDate) ? startDate : getTodayIsoDate();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (preset === '1w') dt.setDate(dt.getDate() + 7);
  else if (preset === '2w') dt.setDate(dt.getDate() + 14);
  else if (preset === '4w') dt.setDate(dt.getDate() + 28);
  else if (preset === '1m') dt.setMonth(dt.getMonth() + 1);
  return getTodayIsoDate(dt);
}

export function getEffectiveUsers(settings?: Settings | null): UserAccount[] {
  const defaultShare = clampShare(settings?.contractorShare) ?? 0.7;

  if (Array.isArray(settings?.users) && settings.users.length > 0) {
    const seen = new Set<string>();
    const result: UserAccount[] = [];
    for (const u of settings.users) {
      const email = normalizeEmail(u.email);
      if (!email || seen.has(email)) continue;
      seen.add(email);
      const role = u.role === 'admin' ? 'admin' : 'contractor';
      const share = role === 'contractor' ? clampShare(u.share) ?? defaultShare : clampShare(u.share);
      const roundAssignment = role === 'contractor' ? normalizeRoundAssignment(u.roundAssignment) : undefined;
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

  const emails = new Set<string>([
    ...BOOTSTRAPPED_ADMIN_EMAILS,
    DEFAULT_LEGACY_CONTRACTOR_EMAIL,
    ...(settings?.allowedEmails || []).map(normalizeEmail).filter(Boolean),
  ]);

  const result: UserAccount[] = [];
  for (const email of emails) {
    const role = isBootstrappedAdmin(email) ? 'admin' : 'contractor';
    result.push({
      email,
      name: defaultNameFromEmail(email),
      role,
      active: true,
      ...(role === 'contractor' ? { share: defaultShare } : {}),
    });
  }
  return result;
}

export function applyUserProfileOverrides(
  settings: Settings | null,
  profiles?: Record<string, string>
): Settings | null {
  if (!settings) return null;
  const normalized: Record<string, string> = {};
  for (const [rawEmail, rawName] of Object.entries(profiles || {})) {
    const email = normalizeEmail(rawEmail);
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (email && name) {
      normalized[email] = name;
    }
  }
  if (Object.keys(normalized).length === 0) return settings;

  const effective = getEffectiveUsers(settings);
  let changed = false;
  const updated = effective.map((u) => {
    const override = normalized[normalizeEmail(u.email)];
    if (override && override !== u.name) {
      changed = true;
      return { ...u, name: override };
    }
    return u;
  });

  if (!changed && Array.isArray(settings.users) && settings.users.length > 0) {
    return settings;
  }
  return {
    ...settings,
    users: updated,
  };
}

export function deriveAllowedEmails(users: UserAccount[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const u of users) {
    const email = normalizeEmail(u.email);
    if (!email || u.active === false || seen.has(email)) continue;
    seen.add(email);
    result.push(email);
  }
  return result;
}

export function deriveAdminEmails(users: UserAccount[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const u of users) {
    const email = normalizeEmail(u.email);
    if (!email || u.active === false || u.role !== 'admin' || seen.has(email)) continue;
    seen.add(email);
    result.push(email);
  }
  return result;
}

export function getUserProfile(
  email?: string | null,
  settings?: Settings | null
): UserAccount | null {
  const norm = normalizeEmail(email);
  if (!norm) return null;
  return getEffectiveUsers(settings).find((u) => u.email === norm) || null;
}

export function hasActiveContractors(settings?: Settings | null): boolean {
  return getEffectiveUsers(settings).some((u) => u.role === 'contractor' && u.active !== false);
}

export function isSoloAdminMode(settings?: Settings | null): boolean {
  return !hasActiveContractors(settings);
}

export function isUserAdmin(email?: string | null, settings?: Settings | null): boolean {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  const profile = getUserProfile(norm, settings);
  if (profile) {
    return profile.role === 'admin' && profile.active !== false;
  }
  return isBootstrappedAdmin(norm);
}

export function isUserApproved(email?: string | null, settings?: Settings | null): boolean {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  if (isBootstrappedAdmin(norm)) return true;
  if (Array.isArray(settings?.users) && settings.users.length > 0) {
    const profile = getEffectiveUsers(settings).find((u) => u.email === norm);
    return !!(profile && profile.active !== false);
  }
  return (
    (settings?.allowedEmails || []).map(normalizeEmail).includes(norm) ||
    norm === DEFAULT_LEGACY_CONTRACTOR_EMAIL
  );
}

export function resolveDayContractorEmail(
  day?: Partial<Day> | null,
  settings?: Settings | null
): string {
  if (day?.contractorEmail != null && day.contractorEmail.trim()) {
    return normalizeEmail(day.contractorEmail);
  }
  return normalizeEmail(settings?.legacyContractorEmail || DEFAULT_LEGACY_CONTRACTOR_EMAIL);
}

export function resolveDayContractorName(
  day?: Partial<Day> | null,
  settings?: Settings | null
): string {
  const email = resolveDayContractorEmail(day, settings);
  const profile = getUserProfile(email, settings);
  if (profile?.name != null && profile.name.trim()) {
    return profile.name.trim();
  }
  if (day?.contractorName != null && day.contractorName.trim()) {
    return day.contractorName.trim();
  }
  return defaultNameFromEmail(email);
}

export function resolveUserShare(
  email?: string | null,
  settings?: Settings | null
): number {
  const profile = getUserProfile(email, settings);
  const explicitShare = clampShare(profile?.share);
  if (isUserAdmin(email, settings) || profile?.role === 'admin') {
    return explicitShare ?? 0;
  }
  if (explicitShare !== undefined) {
    return explicitShare;
  }
  return clampShare(settings?.contractorShare) ?? 0.7;
}

export function resolveDayShare(
  day?: Partial<Day> | null,
  settings?: Settings | null
): number {
  const locked = clampShare(day?.contractorShare);
  if (locked !== undefined) return locked;
  const email = resolveDayContractorEmail(day, settings);
  if (isUserAdmin(email, settings)) {
    return clampShare(getUserProfile(email, settings)?.share) ?? 0;
  }
  const legacyShare = clampShare(settings?.legacyContractorShare);
  if (legacyShare !== undefined) return legacyShare;
  return clampShare(settings?.contractorShare) ?? 0.7;
}

export function canUserAccessDay(
  userEmail: string | null | undefined,
  day: Partial<Day>,
  settings?: Settings | null
): boolean {
  if (isUserAdmin(userEmail, settings)) return true;
  const norm = normalizeEmail(userEmail);
  if (!norm) return false;
  return resolveDayContractorEmail(day, settings) === norm;
}

export function canUserAccessNote(
  userEmail: string | null | undefined,
  note: Note,
  settings?: Settings | null,
  dayContractorMap?: Map<string, string>
): boolean {
  if (isUserAdmin(userEmail, settings)) return true;
  const norm = normalizeEmail(userEmail);
  if (!norm) return false;
  if (note.dayId && dayContractorMap?.has(note.dayId)) {
    return normalizeEmail(dayContractorMap.get(note.dayId)) === norm;
  }
  const author = normalizeEmail(note.author);
  if (author && author.includes('@')) {
    return author === norm;
  }
  return normalizeEmail(settings?.legacyContractorEmail || DEFAULT_LEGACY_CONTRACTOR_EMAIL) === norm;
}

export function formatUserDisplayName(
  emailOrAuthor?: string | null,
  settings?: Settings | null
): string {
  const norm = normalizeEmail(emailOrAuthor);
  if (!norm) return 'System';
  if (!norm.includes('@')) return (emailOrAuthor || '').trim();
  const profile = getUserProfile(norm, settings);
  if (profile?.name != null && profile.name.trim()) {
    return profile.name.trim();
  }
  return defaultNameFromEmail(norm);
}

export function getAssignedRoundsForUser(
  email?: string | null,
  settings?: Settings | null,
  targetDate?: string
): RoundId[] {
  if (isUserAdmin(email, settings)) return [...ALL_ROUND_IDS];
  const profile = getUserProfile(email, settings);
  const checkDate =
    targetDate && ISO_DATE_RE.test(targetDate.trim()) ? targetDate.trim() : getTodayIsoDate();
  if (isUserOnLeave(profile, checkDate)) return [];
  const assignment = profile?.roundAssignment;
  if (!assignment) return [...ALL_ROUND_IDS];
  if (assignment.startDate && checkDate < assignment.startDate) return [];
  if (assignment.endDate && checkDate > assignment.endDate) return [];
  if (assignment.allRounds) return [...ALL_ROUND_IDS];
  const allowed = new Set(assignment.roundIds);
  return ALL_ROUND_IDS.filter((id) => allowed.has(id));
}

export function findOverlappingRoundAssignments(
  settings?: Settings | null,
  targetDate?: string
): Map<RoundId, UserAccount[]> {
  const checkDate =
    targetDate && ISO_DATE_RE.test(targetDate.trim()) ? targetDate.trim() : getTodayIsoDate();
  const contractors = getEffectiveUsers(settings).filter(
    (u) => u.role === 'contractor' && u.active !== false && !isUserOnLeave(u, checkDate)
  );
  const map = new Map<RoundId, UserAccount[]>();
  for (const user of contractors) {
    const assigned = getAssignedRoundsForUser(user.email, settings, checkDate);
    for (const roundId of assigned) {
      const list = map.get(roundId) || [];
      list.push(user);
      map.set(roundId, list);
    }
  }
  const overlaps = new Map<RoundId, UserAccount[]>();
  for (const [roundId, list] of map.entries()) {
    if (list.length > 1) {
      overlaps.set(roundId, list);
    }
  }
  return overlaps;
}

export interface RoundAssignmentDescription {
  roundsLabel: string;
  durationLabel: string;
  dateLabel?: string;
  leaveLabel?: string;
  status: 'active' | 'none' | 'scheduled' | 'expired' | 'onLeave';
}

export function describeRoundAssignment(
  assignment?: RoundAssignment,
  referenceDate: string = getTodayIsoDate(),
  leavePeriod?: LeavePeriod
): RoundAssignmentDescription {
  const normLeave = normalizeLeavePeriod(leavePeriod);
  const onLeave = !!(normLeave && referenceDate >= normLeave.startDate && referenceDate <= normLeave.endDate);
  const leaveLabel = normLeave ? `${normLeave.startDate} → ${normLeave.endDate}` : undefined;

  if (!assignment) {
    return {
      roundsLabel: 'All Rounds',
      durationLabel: 'Undefined (No end date)',
      ...(leaveLabel ? { leaveLabel } : {}),
      status: onLeave ? 'onLeave' : 'active',
    };
  }

  const roundsLabel = assignment.allRounds
    ? 'All Rounds'
    : assignment.roundIds.length === 0
      ? 'No Rounds Assigned'
      : assignment.roundIds.join(', ');

  let durationLabel = 'Undefined (No end date)';
  let dateLabel: string | undefined;
  if (assignment.endDate && assignment.startDate) {
    durationLabel = `${assignment.startDate} → ${assignment.endDate}`;
    dateLabel = durationLabel;
  } else if (assignment.endDate) {
    durationLabel = `Until ${assignment.endDate}`;
    dateLabel = durationLabel;
  } else if (assignment.startDate) {
    durationLabel = `From ${assignment.startDate} • Undefined end`;
    dateLabel = `From ${assignment.startDate}`;
  }

  let status: RoundAssignmentDescription['status'] = 'active';
  if (onLeave) status = 'onLeave';
  else if (!assignment.allRounds && assignment.roundIds.length === 0) status = 'none';
  else if (assignment.endDate && referenceDate > assignment.endDate) status = 'expired';
  else if (assignment.startDate && referenceDate < assignment.startDate) status = 'scheduled';

  return {
    roundsLabel,
    durationLabel,
    ...(dateLabel ? { dateLabel } : {}),
    ...(leaveLabel ? { leaveLabel } : {}),
    status,
  };
}
