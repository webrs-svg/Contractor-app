import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth } from '../firebase';
import { useCurrentUser } from '../context/UserContext';
import {
  addExtraVisit,
  addNote,
  addOnRequestVisit,
  DEFAULT_INVOICE_PROFILE,
  isEmailSendingActive,
  resetDayVisits,
  saveBusiness,
  setDayClosed,
  shouldPromptSendReceiptAfterEmailAdded,
  startDay,
  syncNotesForVisit,
  updateJobLastDoneDate,
  updateVisit,
  watchAllRoundEntries,
  watchBusinesses,
  watchDay,
  watchDaysForDate,
  watchRoundEntries,
  watchVisits,
} from '../data/api';
import {
  resendVisitEmail,
  sendVisitEmailIfEligible,
  viewVisitPdf,
} from '../data/email';
import { parseEmails } from '../lib/documents';
import {
  assignJobKeys,
  findMatchingReboundingJobs,
  ReboundingJobMatch,
  ROUND_NAMES,
  selectDueEntries,
  sortVisitsByRoundOrder,
  suggestRounds,
} from '../lib/rounds';
import { buildQuickDonePatch, dayTotals } from '../lib/totals';
import {
  DEFAULT_LEGACY_CONTRACTOR_EMAIL,
  defaultNameFromEmail,
  describeRoundAssignment,
  getAssignedRoundsForUser,
  getEffectiveUsers,
  getTodayIsoDate,
  getUserProfile,
  isUserAdmin,
  isUserOnLeave,
  normalizeEmail,
  resolveDayContractorEmail,
  resolveDayContractorName,
  resolveDayShare,
  resolveUserShare,
} from '../lib/users';
import {
  appendEditHistory,
  appendUniqueNoteLine,
  describeVisitChanges,
} from '../lib/visitSummary';
import { Business, Day, RoundEntry, RoundId, Settings, Visit } from '../types';
import { ExtraJobModal } from '../components/run/ExtraJobModal';
import { OnRequestJobSelection, OnRequestModal } from '../components/run/OnRequestModal';
import { ReboundUpdateModal } from '../components/run/ReboundUpdateModal';
import { SendReceiptPromptModal } from '../components/run/SendReceiptPromptModal';
import { TotalsBanner } from '../components/run/TotalsBanner';
import { VisitDetailModal } from '../components/run/VisitDetailModal';
import { VisitRow } from '../components/run/VisitRow';
import '../components/run/run.css';

function getDayRecency(day: Day): number {
  return day.closedAt ?? day.startedAt ?? 0;
}

function selectDayForContractor(
  days: Day[],
  roundId: RoundId,
  contractorEmail: string,
  settings?: Settings | null
): Day | null {
  const norm = normalizeEmail(contractorEmail);
  const matches = days.filter(
    (d) => d.roundId === roundId && resolveDayContractorEmail(d, settings) === norm
  );
  if (matches.length === 0) return null;
  return [...matches].sort((a, b) => {
    if (Boolean(a.closed) !== Boolean(b.closed)) {
      return a.closed ? -1 : 1;
    }
    return getDayRecency(b) - getDayRecency(a);
  })[0];
}

function selectPreferredAdminDay(
  days: Day[],
  fallbackRoundId: RoundId,
  settings?: Settings | null
): { day: Day | null; contractorEmail: string; roundId: RoundId } {
  if (days.length > 0) {
    const sorted = [...days].sort((a, b) => {
      const emailA = resolveDayContractorEmail(a, settings);
      const emailB = resolveDayContractorEmail(b, settings);
      const adminA = isUserAdmin(emailA, settings);
      const adminB = isUserAdmin(emailB, settings);
      if (adminA !== adminB) return adminA ? 1 : -1;
      const roundMatchA = a.roundId === fallbackRoundId;
      const roundMatchB = b.roundId === fallbackRoundId;
      if (roundMatchA !== roundMatchB) return roundMatchA ? -1 : 1;
      if (Boolean(a.closed) !== Boolean(b.closed)) {
        return a.closed ? -1 : 1;
      }
      return getDayRecency(b) - getDayRecency(a);
    });
    const picked = sorted[0];
    return {
      day: picked,
      contractorEmail: resolveDayContractorEmail(picked, settings),
      roundId: picked.roundId,
    };
  }

  const firstContractor = getEffectiveUsers(settings).find(
    (u) => u.active !== false && u.role === 'contractor'
  );
  return {
    day: null,
    contractorEmail:
      firstContractor?.email ||
      normalizeEmail(settings?.legacyContractorEmail || DEFAULT_LEGACY_CONTRACTOR_EMAIL),
    roundId: fallbackRoundId,
  };
}

function getTodayDateString(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const TodayRun: React.FC = () => {
  const navigate = useNavigate();
  const { email, profile, isAdmin, settings, accessState } = useCurrentUser();

  const [date, setDate] = useState<string>(getTodayDateString());
  const initialSuggested = useMemo(() => suggestRounds(new Date()), []);
  const [roundId, setRoundId] = useState<RoundId>(initialSuggested[0] || 'MON1');

  const [dayId, setDayId] = useState<string | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadedDayId, setLoadedDayId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const [daysForDate, setDaysForDate] = useState<Day[]>([]);
  const [daysForDateReady, setDaysForDateReady] = useState<boolean>(false);
  const [selectedContractorEmail, setSelectedContractorEmail] = useState<string>('');
  const adminManualSelectRef = useRef<boolean>(false);
  const activeDayRef = useRef<string | null>(null);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [roundEntries, setRoundEntries] = useState<RoundEntry[]>([]);
  const [allEntries, setAllEntries] = useState<RoundEntry[]>([]);

  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [showExtraModal, setShowExtraModal] = useState<boolean>(false);
  const [showOnRequestModal, setShowOnRequestModal] = useState<boolean>(false);
  const [sendingEmailIds, setSendingEmailIds] = useState<Set<string>>(new Set());
  const sendingEmailIdsRef = useRef<Set<string>>(new Set());
  const [togglingVisitIds, setTogglingVisitIds] = useState<Set<string>>(new Set());
  const [reboundPrompt, setReboundPrompt] = useState<{
    visit: Visit;
    matches: ReboundingJobMatch[];
  } | null>(null);
  const [sendReceiptPrompt, setSendReceiptPrompt] = useState<{
    visit: Visit;
    business?: Business;
    recipientEmail: string;
  } | null>(null);
  const lastToggleAtRef = useRef<Map<string, number>>(new Map());
  const toggleTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    return () => {
      toggleTimersRef.current.forEach((timer) => clearTimeout(timer));
      toggleTimersRef.current.clear();
    };
  }, []);

  const contractorOptions = useMemo(() => {
    if (!isAdmin) return [];
    const map = new Map<string, { email: string; label: string }>();
    for (const u of getEffectiveUsers(settings)) {
      if (u.active !== false && u.role === 'contractor') {
        map.set(u.email, { email: u.email, label: u.name });
      }
    }
    for (const d of daysForDate) {
      const cEmail = resolveDayContractorEmail(d, settings);
      if (cEmail && !map.has(cEmail)) {
        map.set(cEmail, {
          email: cEmail,
          label: resolveDayContractorName(d, settings),
        });
      }
    }
    const normAdmin = normalizeEmail(email);
    if (normAdmin && !map.has(normAdmin)) {
      const label = profile?.name || defaultNameFromEmail(normAdmin);
      map.set(normAdmin, { email: normAdmin, label: `${label} (Admin)` });
    }
    return Array.from(map.values());
  }, [isAdmin, settings, daysForDate, email, profile]);

  const effectiveEmail = useMemo(() => {
    return (isAdmin && (selectedContractorEmail || contractorOptions[0]?.email)) || email;
  }, [isAdmin, email, selectedContractorEmail, contractorOptions]);

  const contractorContext = useMemo(() => {
    if (!effectiveEmail || !settings) return undefined;
    const uProfile = getUserProfile(effectiveEmail, settings);
    return {
      email: effectiveEmail,
      name: uProfile?.name?.trim() || defaultNameFromEmail(effectiveEmail),
      share: resolveUserShare(effectiveEmail, settings),
      legacyContractorEmail: settings.legacyContractorEmail,
    };
  }, [effectiveEmail, settings]);

  const allowedRounds = useMemo(
    () => getAssignedRoundsForUser(effectiveEmail, settings, date),
    [effectiveEmail, settings, date]
  );

  const autoStartedRef = useRef<boolean>(false);
  const isWaitingForRun =
    loading ||
    (Boolean(dayId) && loadedDayId !== dayId && !loadError) ||
    (isAdmin && !daysForDateReady && !dayId && !loadError);

  useEffect(() => {
    const unsubBiz = watchBusinesses((list) => {
      setBusinesses(list);
    });
    const unsubAllEntries = watchAllRoundEntries(setAllEntries);
    return () => {
      unsubBiz();
      unsubAllEntries();
    };
  }, []);

  useEffect(() => {
    const unsub = watchRoundEntries(roundId, (list) => {
      setRoundEntries(list);
    });
    return () => unsub();
  }, [roundId]);

  const handleStartDay = async (
    targetDate = date,
    targetRound = roundId,
    ctx = contractorContext
  ) => {
    if (!ctx) return;
    setLoading(true);
    setLoadError(null);
    try {
      const id = await startDay(targetDate, targetRound, ctx);
      if (id === dayId) {
        setReloadToken((t) => t + 1);
      } else {
        setDayId(id);
      }
    } catch (err: unknown) {
      console.error('Failed to start day:', err);
      const message = err instanceof Error ? err.message : String(err);
      setLoadError(message || 'Error loading/starting day run.');
    } finally {
      setLoading(false);
    }
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    setLoadError(null);
    if (isAdmin) {
      adminManualSelectRef.current = false;
      setDaysForDateReady(false);
      setDayId(null);
      return;
    }

    const userRounds = getAssignedRoundsForUser(email, settings, nextDate);
    if (userRounds.length === 0) {
      setDayId(null);
      setDay(null);
      setVisits([]);
      return;
    }

    const suggestedForDate = suggestRounds(nextDate).filter((r) => userRounds.includes(r));
    const nextRound =
      suggestedForDate.length > 0
        ? suggestedForDate[0]
        : userRounds.includes(roundId)
          ? roundId
          : userRounds[0];

    if (nextRound !== roundId) setRoundId(nextRound);
    handleStartDay(nextDate, nextRound);
  };

  const handleRoundChange = (nextRound: RoundId) => {
    if (!allowedRounds.includes(nextRound)) return;
    setRoundId(nextRound);
    setLoadError(null);

    if (isAdmin) {
      adminManualSelectRef.current = true;
      const existing = selectDayForContractor(
        daysForDate,
        nextRound,
        selectedContractorEmail || effectiveEmail,
        settings
      );
      if (existing) {
        if (existing.id === dayId) {
          setReloadToken((t) => t + 1);
        } else {
          setDayId(existing.id);
        }
      } else {
        setDayId(null);
      }
      return;
    }

    handleStartDay(date, nextRound);
  };

  const handleContractorChange = (nextEmail: string) => {
    if (!isAdmin) return;
    adminManualSelectRef.current = true;
    setSelectedContractorEmail(nextEmail);
    setLoadError(null);

    const userRounds = getAssignedRoundsForUser(nextEmail, settings, date);
    let nextRound = roundId;
    if (userRounds.length > 0 && !userRounds.includes(roundId)) {
      const suggestedForDate = suggestRounds(date).filter((r) => userRounds.includes(r));
      nextRound = suggestedForDate[0] || userRounds[0];
      setRoundId(nextRound);
    }

    const existing = selectDayForContractor(daysForDate, nextRound, nextEmail, settings);
    if (existing) {
      if (existing.id === dayId) {
        setReloadToken((t) => t + 1);
      } else {
        setDayId(existing.id);
      }
    } else {
      setDayId(null);
    }
  };

  const handleSelectExistingDay = (selectedDay: Day) => {
    adminManualSelectRef.current = true;
    setLoadError(null);
    setSelectedContractorEmail(resolveDayContractorEmail(selectedDay, settings));
    setRoundId(selectedDay.roundId);
    if (selectedDay.id === dayId) {
      setReloadToken((t) => t + 1);
    } else {
      setDayId(selectedDay.id);
    }
  };

  const handleReloadRoute = async () => {
    if (!contractorContext) return;
    if (
      !confirm(
        `Reload route for ${ROUND_NAMES[roundId]} on ${date}? This will reset today's checklist to match the clean active round entries.`
      )
    ) {
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const targetDayId = await resetDayVisits(date, roundId, contractorContext);
      if (targetDayId === dayId) {
        setReloadToken((t) => t + 1);
      } else {
        setDayId(targetDayId);
      }
    } catch (err: unknown) {
      console.error('Failed to reload route:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error reloading route: ${message || err}`);
    } finally {
      setLoading(false);
    }
  };

  const handleFinishRun = async () => {
    if (!dayId) return;
    const msg = `Finish your run for ${ROUND_NAMES[roundId] || roundId} on ${date}?\n\nThis will mark the run as finished and log it to your Monthly tab and totals registry.`;
    if (!window.confirm(msg)) return;

    setLoading(true);
    try {
      const lockShare = day ? resolveDayShare(day, settings) : resolveUserShare(effectiveEmail, settings);
      await setDayClosed(dayId, true, {
        lockShare,
        contractorEmail: contractorContext?.email,
        contractorName: contractorContext?.name,
      });
      navigate(`/day/${dayId}`, {
        state: {
          from: 'run',
          justFinished: true,
        },
      });
    } catch (err: unknown) {
      console.error('Failed to finish run:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error finishing run: ${message || err}`);
    } finally {
      setLoading(false);
    }
  };

  const handleReopenRun = async () => {
    if (!dayId) return;
    const msg = `Re-open run for ${ROUND_NAMES[roundId] || roundId} on ${date}?\n\nThis will return the run to in-progress status and temporarily remove it from Monthly totals until marked finished again.`;
    if (!window.confirm(msg)) return;

    setLoading(true);
    try {
      await setDayClosed(dayId, false);
    } catch (err: unknown) {
      console.error('Failed to reopen run:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error reopening run: ${message || err}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin || accessState !== 'approved') return;
    setDaysForDateReady(false);
    const unsub = watchDaysForDate(
      date,
      (list) => {
        setDaysForDate(list);
        setDaysForDateReady(true);
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        setLoadError(message || 'Failed to load runs for this date.');
        setDaysForDateReady(true);
      }
    );
    return () => unsub();
  }, [isAdmin, accessState, date, reloadToken]);

  useEffect(() => {
    if (!isAdmin || accessState !== 'approved' || !daysForDateReady) return;

    if (!adminManualSelectRef.current) {
      const preferred = selectPreferredAdminDay(daysForDate, roundId, settings);
      if (preferred.contractorEmail !== selectedContractorEmail) {
        setSelectedContractorEmail(preferred.contractorEmail);
      }
      if (preferred.day) {
        if (preferred.roundId !== roundId) setRoundId(preferred.roundId);
        if (preferred.day.id !== dayId) setDayId(preferred.day.id);
      } else {
        setDayId(null);
      }
      return;
    }

    const existing = selectDayForContractor(
      daysForDate,
      roundId,
      selectedContractorEmail || email,
      settings
    );
    if (existing && existing.id !== dayId) {
      setDayId(existing.id);
    } else if (!existing && dayId && !daysForDate.some((d) => d.id === dayId)) {
      setDayId(null);
    }
  }, [
    isAdmin,
    accessState,
    daysForDateReady,
    daysForDate,
    settings,
    roundId,
    selectedContractorEmail,
    dayId,
    email,
  ]);

  useEffect(() => {
    if (!isAdmin && accessState === 'approved' && contractorContext && !autoStartedRef.current) {
      autoStartedRef.current = true;
      const userRounds = getAssignedRoundsForUser(email, settings, date);
      if (userRounds.length === 0) {
        setDayId(null);
        setDay(null);
        setVisits([]);
        return;
      }
      const suggestedForDate = suggestRounds(date).filter((r) => userRounds.includes(r));
      const nextRound =
        suggestedForDate.length > 0
          ? suggestedForDate[0]
          : userRounds.includes(roundId)
            ? roundId
            : userRounds[0];
      if (nextRound !== roundId) setRoundId(nextRound);
      handleStartDay(date, nextRound, contractorContext);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, accessState, contractorContext]);

  useEffect(() => {
    if (!dayId) {
      activeDayRef.current = null;
      setDay(null);
      setVisits([]);
      setLoadedDayId(null);
      return;
    }

    if (activeDayRef.current !== dayId) {
      activeDayRef.current = dayId;
      setVisits([]);
      setDay(null);
      setLoadedDayId(null);
    }

    const unsubDay = watchDay(
      dayId,
      (d) => {
        setDay(d);
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        setLoadError(message || 'Connection error while watching day.');
      }
    );

    const unsubVisits = watchVisits(
      dayId,
      (vList) => {
        setVisits(vList);
        setLoadedDayId(dayId);
        setLoadError(null);
      },
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        setLoadError(message || 'Connection error while loading visits.');
      }
    );

    return () => {
      unsubDay();
      unsubVisits();
    };
  }, [dayId, reloadToken]);

  useEffect(() => {
    const handleReconnect = () => {
      if (document.visibilityState === 'visible' && dayId && (visits.length === 0 || loadError)) {
        setLoadError(null);
        setReloadToken((t) => t + 1);
      }
    };
    document.addEventListener('visibilitychange', handleReconnect);
    window.addEventListener('online', handleReconnect);
    return () => {
      document.removeEventListener('visibilitychange', handleReconnect);
      window.removeEventListener('online', handleReconnect);
    };
  }, [dayId, visits.length, loadError]);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const entryLookup = useMemo(() => {
    const byId = new Map<string, RoundEntry>();
    const byJobId = new Map<string, RoundEntry>();
    const singleByBiz = new Map<string, RoundEntry>();

    const mergedMap = new Map<string, RoundEntry>();
    allEntries.forEach((e) => mergedMap.set(e.id, e));
    roundEntries.forEach((e) => mergedMap.set(e.id, e));
    const mergedList = Array.from(mergedMap.values());
    const jobKeys = assignJobKeys(mergedList);
    const bizDistinctJobKeys = new Map<string, Set<string>>();

    mergedList.forEach((e) => {
      byId.set(e.id, e);
      if (e.businessId && e.jobId?.trim()) {
        const key = `${e.businessId}::id::${e.jobId.trim()}`;
        if (!byJobId.has(key)) byJobId.set(key, e);
      }
      if (e.businessId) {
        const set = bizDistinctJobKeys.get(e.businessId) || new Set<string>();
        set.add(jobKeys.get(e.id) || e.id);
        bizDistinctJobKeys.set(e.businessId, set);
      }
    });

    [...roundEntries, ...allEntries].forEach((e) => {
      if (
        e.businessId &&
        !singleByBiz.has(e.businessId) &&
        (bizDistinctJobKeys.get(e.businessId)?.size ?? 0) === 1
      ) {
        singleByBiz.set(e.businessId, e);
      }
    });

    return { byId, byJobId, singleByBiz };
  }, [allEntries, roundEntries]);

  const resolveEntryForVisit = (v: Visit): RoundEntry | undefined => {
    if (v.roundEntryId && entryLookup.byId.has(v.roundEntryId)) {
      return entryLookup.byId.get(v.roundEntryId);
    }
    if (v.businessId && v.jobId?.trim()) {
      const found = entryLookup.byJobId.get(`${v.businessId}::id::${v.jobId.trim()}`);
      if (found) return found;
    }
    if (v.businessId && !v.jobId?.trim() && entryLookup.singleByBiz.has(v.businessId)) {
      return entryLookup.singleByBiz.get(v.businessId);
    }
    return undefined;
  };

  const getFrequencyForVisit = (v: Visit): string => {
    if (v.frequency) return v.frequency;
    const resolved = resolveEntryForVisit(v);
    if (resolved?.frequency) return resolved.frequency;
    if (v.isExtra) return 'On Request';
    return '';
  };

  const getJobDescriptionForVisit = (v: Visit): string => {
    if (v.jobDescription && v.jobDescription.trim()) return v.jobDescription.trim();
    const resolved = resolveEntryForVisit(v);
    if (resolved?.jobDescription && resolved.jobDescription.trim()) {
      return resolved.jobDescription.trim();
    }
    return '';
  };

  const invoiceProfile = useMemo(() => {
    if (settings?.invoiceProfile) {
      return { ...DEFAULT_INVOICE_PROFILE, ...settings.invoiceProfile };
    }
    return DEFAULT_INVOICE_PROFILE;
  }, [settings]);

  const handleAutoSendEmail = async (v: Visit, overrideBusiness?: Business) => {
    if (!dayId) return;
    if (sendingEmailIdsRef.current.has(v.id)) return;
    if (v.emailStatus === 'sent' || isEmailSendingActive(v)) return;

    const bus =
      overrideBusiness ||
      (v.businessId ? businessMap.get(v.businessId) : undefined) ||
      (v.emailTo?.trim()
        ? ({
            id: 'extra',
            name: v.name,
            suburb: '',
            email: v.emailTo.trim(),
            defaultPayment: v.payment || 'cash',
            status: 'active',
            updatedAt: v.updatedAt || 0,
            updatedBy: v.updatedBy || 'system',
          } as Business)
        : undefined);

    if (!bus || !bus.email || !bus.email.trim()) return;

    sendingEmailIdsRef.current.add(v.id);
    setSendingEmailIds((prev) => {
      const next = new Set(prev);
      next.add(v.id);
      return next;
    });

    try {
      await sendVisitEmailIfEligible(dayId, date, v, bus, invoiceProfile);
    } catch (err) {
      console.error(`Error sending email for visit ${v.id}:`, err);
    } finally {
      sendingEmailIdsRef.current.delete(v.id);
      setSendingEmailIds((prev) => {
        const next = new Set(prev);
        next.delete(v.id);
        return next;
      });
    }
  };

  const handleResendEmail = async (v: Visit) => {
    if (!dayId) return;
    if (sendingEmailIdsRef.current.has(v.id) || isEmailSendingActive(v)) return;
    const bus =
      (v.businessId ? businessMap.get(v.businessId) : undefined) ||
      (v.emailTo
        ? ({
            id: v.businessId || 'extra',
            name: v.name,
            email: v.emailTo,
            suburb: '',
            defaultPayment: v.payment || 'cash',
            status: 'active',
            updatedAt: v.updatedAt || 0,
            updatedBy: v.updatedBy || 'system',
          } as Business)
        : undefined);

    if (!bus || !bus.email || !bus.email.trim()) {
      alert(`Please add an email address for "${v.name}" before sending.`);
      return;
    }

    let visitToSend = v;
    if (v.status !== 'done') {
      const ok = window.confirm(
        `"${v.name}" is currently marked as "${v.status}". Would you like to mark it as Done and send the email?`
      );
      if (!ok) return;

      visitToSend = {
        ...v,
        status: 'done',
        amount: typeof v.amount === 'number' ? v.amount : v.price,
      };
      await updateVisit(
        dayId,
        v.id,
        {
          status: 'done',
          amount: visitToSend.amount,
          payment: visitToSend.payment,
        },
        {
          existingVisit: v,
          dayDate: date,
          syncLastDoneDate: !v.isExtra,
        }
      );
      if (v.isExtra && !v.reboundUpdated) {
        const matches = findMatchingReboundingJobs({
          visit: visitToSend,
          visitDate: date,
          businesses,
          allEntries,
        });
        if (matches.length > 0) {
          setReboundPrompt({ visit: visitToSend, matches });
        }
      }
    } else if (typeof v.amount === 'number' || v.payment) {
      await updateVisit(dayId, v.id, {
        amount: typeof v.amount === 'number' ? v.amount : v.price,
        payment: v.payment,
      });
    }

    sendingEmailIdsRef.current.add(v.id);
    setSendingEmailIds((prev) => {
      const next = new Set(prev);
      next.add(v.id);
      return next;
    });

    try {
      const res = await resendVisitEmail(dayId, date, visitToSend, bus, invoiceProfile);
      if (res.status === 'sent') {
        alert(`Successfully sent receipt/invoice to ${res.recipient}!`);
      } else {
        alert(`Failed to send email: ${res.error || 'Unknown error'}`);
      }
    } catch (err: unknown) {
      console.error('Failed to resend email:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error sending email: ${message || err}`);
    } finally {
      sendingEmailIdsRef.current.delete(v.id);
      setSendingEmailIds((prev) => {
        const next = new Set(prev);
        next.delete(v.id);
        return next;
      });
    }
  };

  const totals = useMemo(() => {
    const share = day ? resolveDayShare(day, settings) : resolveUserShare(effectiveEmail, settings);
    return dayTotals(visits, share, day?.bankedAmount);
  }, [visits, settings, day, effectiveEmail]);

  const completedCount = useMemo(
    () => visits.filter((v) => v.status === 'done').length,
    [visits]
  );

  const dueEntries = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const refDate = date <= todayIso ? date : todayIso;
    return selectDueEntries(allEntries, roundId, date, true, refDate).sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );
  }, [allEntries, roundId, date]);

  const sortedVisits = useMemo(() => {
    return sortVisitsByRoundOrder(
      visits,
      dueEntries.length > 0 ? dueEntries : roundEntries,
      allEntries
    );
  }, [visits, dueEntries, roundEntries, allEntries]);

  const groupedVisits = useMemo(() => {
    const sections: { groupName: string; visits: Visit[] }[] = [];
    for (const v of sortedVisits) {
      const groupName = v.group?.trim() || 'General Route';
      const lastSection = sections[sections.length - 1];
      if (lastSection && lastSection.groupName === groupName) {
        lastSection.visits.push(v);
      } else {
        sections.push({ groupName, visits: [v] });
      }
    }
    return sections;
  }, [sortedVisits]);

  const handleViewPdf = async (v: Visit) => {
    try {
      const bus = v.businessId ? businessMap.get(v.businessId) : undefined;
      await viewVisitPdf(date, v, bus, invoiceProfile);
    } catch (err: unknown) {
      console.error('Failed to open PDF:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error opening PDF: ${message || err}`);
    }
  };

  const maybePromptReboundUpdate = (visit: Visit) => {
    if (!visit.isExtra || visit.reboundUpdated) return;
    const matches = findMatchingReboundingJobs({
      visit,
      visitDate: date,
      businesses,
      allEntries,
    });
    if (matches.length > 0) {
      setReboundPrompt({ visit, matches });
    }
  };

  const handleConfirmReboundUpdate = async (match: ReboundingJobMatch) => {
    if (!dayId || !reboundPrompt) return;
    await updateJobLastDoneDate(match.representativeEntryId, date);
    await updateVisit(
      dayId,
      reboundPrompt.visit.id,
      {
        reboundUpdated: true,
        prevLastDoneDate: match.currentLastDoneDate,
        roundEntryId: match.representativeEntryId,
        businessId: match.business.id,
        ...(match.job.jobId ? { jobId: match.job.jobId } : {}),
        ...(match.frequency ? { frequency: match.frequency } : {}),
      },
      {
        existingVisit: reboundPrompt.visit,
        dayDate: date,
        syncLastDoneDate: false,
      }
    );
    setReboundPrompt(null);
  };

  const handleToggleDone = async (visit: Visit) => {
    if (!dayId) return;
    const now = Date.now();
    const lastTap = lastToggleAtRef.current.get(visit.id) || 0;
    if (now - lastTap < 600) return;
    lastToggleAtRef.current.set(visit.id, now);

    const existingTimer = toggleTimersRef.current.get(visit.id);
    if (existingTimer) clearTimeout(existingTimer);
    setTogglingVisitIds((prev) => {
      const next = new Set(prev);
      next.add(visit.id);
      return next;
    });
    const timer = setTimeout(() => {
      toggleTimersRef.current.delete(visit.id);
      setTogglingVisitIds((prev) => {
        if (!prev.has(visit.id)) return prev;
        const next = new Set(prev);
        next.delete(visit.id);
        return next;
      });
    }, 500);
    toggleTimersRef.current.set(visit.id, timer);

    const resolvedEntry = resolveEntryForVisit(visit);
    const baseSyncOptions = {
      existingVisit: visit,
      dayDate: date,
      currentLastDoneDate: resolvedEntry?.lastDoneDate ?? '',
      backgroundSync: true,
      onBackgroundError: (err: unknown) => {
        console.error('Background toggle sync error:', err);
      },
    };

    try {
      if (visit.status === 'done') {
        await updateVisit(
          dayId,
          visit.id,
          {
            status: 'pending',
          },
          {
            ...baseSyncOptions,
            syncLastDoneDate: visit.isExtra ? Boolean(visit.reboundUpdated) : true,
          }
        );
      } else {
        const patch = buildQuickDonePatch(visit, now);
        await updateVisit(dayId, visit.id, patch, {
          ...baseSyncOptions,
          syncLastDoneDate: !visit.isExtra,
        });

        const updatedVisit: Visit = {
          ...visit,
          ...patch,
        };
        handleAutoSendEmail(updatedVisit);
        maybePromptReboundUpdate(updatedVisit);
      }
    } catch (err) {
      console.error('Failed to toggle visit:', err);
      alert('Error updating visit status');
    }
  };

  const handleSaveVisitDetail = async (patch: {
    amount: number;
    payment: Visit['payment'];
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: Visit['notDoneReason'];
    note?: string;
    followUp?: boolean;
    saveToPermanentNotes?: boolean;
    paid?: boolean;
    unpaid?: boolean;
  }) => {
    if (!dayId || !editingVisit) return;
    const currentVisit = visits.find((v) => v.id === editingVisit.id) || editingVisit;
    const resolvedPaidAt = patch.paid ? currentVisit.paidAt || Date.now() : undefined;
    const actor = auth.currentUser?.email || 'system';
    const now = Date.now();

    let createdNoteId: string | undefined;
    if (patch.note) {
      if (currentVisit.noteId) {
        await syncNotesForVisit({
          visitId: currentVisit.id,
          noteId: currentVisit.noteId,
          patch: {
            text: patch.note,
            followUp: patch.followUp,
            resolved: !patch.followUp,
          },
        });
      } else {
        createdNoteId = await addNote({
          businessId: currentVisit.businessId || '',
          dayId,
          visitId: currentVisit.id,
          date,
          text: patch.note,
          followUp: patch.followUp || false,
          author: currentVisit.noteAuthor || '',
        });
      }
    } else if (currentVisit.noteId) {
      await syncNotesForVisit({
        visitId: currentVisit.id,
        noteId: currentVisit.noteId,
        patch: {
          followUp: patch.followUp,
          resolved: !patch.followUp,
        },
      });
    }

    const clearedFollowUp = Boolean(currentVisit.followUp) && !patch.followUp;
    const visitPatch: Partial<Visit> = {
      amount: patch.amount,
      payment: patch.payment,
      status: patch.status,
      notDoneReason: patch.notDoneReason,
      note: patch.note,
      paid: patch.paid,
      unpaid: patch.unpaid,
      paidAt: resolvedPaidAt,
      followUp: patch.followUp,
      ...(patch.followUp
        ? { solvedAt: undefined }
        : clearedFollowUp
          ? { solvedAt: now }
          : {}),
      ...(createdNoteId ? { noteId: createdNoteId } : {}),
      ...(!currentVisit.noteAuthor && patch.note ? { noteAuthor: actor } : {}),
    };

    if (
      currentVisit.status !== 'pending' ||
      Boolean(currentVisit.note) ||
      currentVisit.amount !== currentVisit.price
    ) {
      const changes = describeVisitChanges(currentVisit, visitPatch);
      if (changes.length > 0) {
        visitPatch.lastModifiedBy = actor;
        visitPatch.lastModifiedAt = now;
        visitPatch.editHistory = appendEditHistory(currentVisit.editHistory, {
          at: now,
          by: actor,
          source: 'run',
          changes,
        });
      }
    }

    const isTransitioningToDone = currentVisit.status !== 'done' && patch.status === 'done';
    const isRevertingFromDone = currentVisit.status === 'done' && patch.status !== 'done';
    const resolvedEntry = resolveEntryForVisit(currentVisit);
    await updateVisit(dayId, currentVisit.id, visitPatch, {
      existingVisit: currentVisit,
      dayDate: date,
      currentLastDoneDate: resolvedEntry?.lastDoneDate ?? '',
      backgroundSync: true,
      onBackgroundError: (err: unknown) => {
        console.error('Background save detail sync error:', err);
      },
      syncLastDoneDate: currentVisit.isExtra
        ? isRevertingFromDone
          ? Boolean(currentVisit.reboundUpdated)
          : false
        : true,
    });

    if (patch.saveToPermanentNotes && patch.note?.trim() && currentVisit.businessId) {
      const bus = businessMap.get(currentVisit.businessId);
      if (bus) {
        const nextPermanentNotes = appendUniqueNoteLine(bus.permanentNotes, patch.note);
        if (nextPermanentNotes !== (bus.permanentNotes || '').trim()) {
          await saveBusiness({
            id: bus.id,
            name: bus.name,
            permanentNotes: nextPermanentNotes,
          });
        }
      }
    }

    if (patch.status === 'done') {
      const updatedVisit: Visit = {
        ...currentVisit,
        amount: patch.amount,
        payment: patch.payment,
        status: patch.status,
        notDoneReason: patch.notDoneReason,
        note: patch.note,
        paid: patch.paid,
        unpaid: patch.unpaid,
        followUp: patch.followUp,
        paidAt: resolvedPaidAt,
        ...(createdNoteId ? { noteId: createdNoteId } : {}),
      };
      handleAutoSendEmail(updatedVisit);
      if (currentVisit.isExtra && isTransitioningToDone) {
        maybePromptReboundUpdate(updatedVisit);
      }
    }
  };

  const handleAddExtraJob = async (job: {
    name: string;
    price: number;
    payment: Visit['payment'];
    jobDescription?: string;
    businessId?: string;
    roundEntryId?: string;
    jobId?: string;
    frequency?: string;
  }) => {
    let targetDayId = dayId;
    if (!targetDayId) {
      targetDayId = await startDay(date, roundId, contractorContext);
      setDayId(targetDayId);
    }
    await addExtraVisit(targetDayId, {
      name: job.name,
      price: job.price,
      amount: job.price,
      payment: job.payment,
      group: 'Extra Jobs',
      status: 'pending',
      ...(job.businessId ? { businessId: job.businessId } : {}),
      ...(job.roundEntryId ? { roundEntryId: job.roundEntryId } : {}),
      ...(job.jobId ? { jobId: job.jobId } : {}),
      ...(job.frequency ? { frequency: job.frequency } : {}),
      ...(job.roundEntryId && job.jobDescription ? { jobDescription: job.jobDescription } : {}),
      note: !job.roundEntryId && job.jobDescription ? job.jobDescription : undefined,
      ...(contractorContext?.email
        ? { contractorEmail: contractorContext.email }
        : email
          ? { contractorEmail: email }
          : {}),
    });
  };

  const handleAddOnRequest = async (businessId: string, jobSelection?: OnRequestJobSelection) => {
    let targetDayId = dayId;
    if (!targetDayId) {
      targetDayId = await startDay(date, roundId, contractorContext);
      setDayId(targetDayId);
    }
    await addOnRequestVisit(targetDayId, businessId, {
      ...jobSelection,
      ...(contractorContext?.email
        ? { contractorEmail: contractorContext.email }
        : email
          ? { contractorEmail: email }
          : {}),
    });
  };

  const handleQuickUpdateEmail = async (v: Visit, business?: Business | null) => {
    const bizId = v.businessId || business?.id;
    const liveVisit = visits.find((item) => item.id === v.id) || v;
    if (!bizId) {
      if (!dayId) return;
      const previousEmail = liveVisit.emailTo || '';
      const input = window.prompt(
        `Enter email address for extra job "${v.name}":`,
        liveVisit.emailTo || ''
      );
      if (input === null) return;
      const trimmed = input.trim();
      if (trimmed && parseEmails(trimmed).length === 0) {
        alert('Please enter a valid email address.');
        return;
      }
      try {
        await updateVisit(dayId, v.id, { emailTo: trimmed });
        const updatedVisit: Visit = { ...liveVisit, emailTo: trimmed };
        if (
          shouldPromptSendReceiptAfterEmailAdded({
            dayClosed: Boolean(day?.closed),
            previousEmail,
            newEmail: trimmed,
            visit: updatedVisit,
          })
        ) {
          setSendReceiptPrompt({
            visit: updatedVisit,
            recipientEmail: trimmed,
          });
        }
      } catch (err: unknown) {
        console.error('Failed to update email:', err);
        const message = err instanceof Error ? err.message : String(err);
        alert(`Error updating email: ${message || err}`);
      }
      return;
    }

    const existingBiz = business || businessMap.get(bizId);
    const previousEmail = existingBiz?.email || '';
    const input = window.prompt(
      `Enter email address for "${v.name}" (for receipts & invoices):\n(Separate multiple emails with commas)`,
      previousEmail
    );
    if (input === null) return;
    const trimmed = input.trim();
    if (trimmed && parseEmails(trimmed).length === 0) {
      alert('Please enter a valid email address.');
      return;
    }

    try {
      await saveBusiness({
        id: bizId,
        name: existingBiz?.name || v.name,
        email: trimmed,
      });
      if (
        shouldPromptSendReceiptAfterEmailAdded({
          dayClosed: Boolean(day?.closed),
          previousEmail,
          newEmail: trimmed,
          visit: liveVisit,
        })
      ) {
        const updatedBus: Business = existingBiz
          ? { ...existingBiz, email: trimmed }
          : {
              id: bizId,
              name: v.name,
              suburb: '',
              email: trimmed,
              defaultPayment: liveVisit.payment || 'cash',
              status: 'active',
              updatedAt: Date.now(),
              updatedBy: email || 'system',
            };
        setSendReceiptPrompt({
          visit: liveVisit,
          business: updatedBus,
          recipientEmail: trimmed,
        });
      }
    } catch (err: unknown) {
      console.error('Failed to update email:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating email: ${message || err}`);
    }
  };

  const handleRetryLoadingRun = () => {
    setLoadError(null);
    if (dayId) {
      setReloadToken((t) => t + 1);
    } else if (isAdmin) {
      setReloadToken((t) => t + 1);
    } else {
      handleStartDay(date, roundId, contractorContext);
    }
  };

  const suggestedForDate = suggestRounds(date);

  return (
    <div className="run-container">
      {/* Selector Card */}
      <div className="run-selector-card">
        <div className="run-selector-grid">
          <div className="run-field">
            <label htmlFor="run-date">Date</label>
            <input
              id="run-date"
              type="date"
              className="run-input"
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
            />
          </div>
          <div className="run-field">
            <label htmlFor="run-round">Round</label>
            <select
              id="run-round"
              className="run-select"
              value={allowedRounds.includes(roundId) ? roundId : allowedRounds[0] || ''}
              disabled={allowedRounds.length === 0}
              onChange={(e) => handleRoundChange(e.target.value as RoundId)}
            >
              {allowedRounds.length === 0 ? (
                <option value="">
                  {isUserOnLeave(getUserProfile(effectiveEmail, settings), date)
                    ? `On leave on ${date}`
                    : `No rounds assigned for ${date}`}
                </option>
              ) : (
                allowedRounds.map((id) => {
                  const isSug = suggestedForDate.includes(id);
                  return (
                    <option key={id} value={id}>
                      {ROUND_NAMES[id]} {isSug ? '★ (Suggested)' : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>

        {isAdmin && contractorOptions.length > 0 && (
          <div className="run-field" style={{ marginBottom: '0.65rem' }}>
            <label htmlFor="run-contractor">Contractor</label>
            <select
              id="run-contractor"
              className="run-select"
              value={effectiveEmail}
              onChange={(e) => handleContractorChange(e.target.value)}
            >
              {contractorOptions.map((opt) => (
                <option key={opt.email} value={opt.email}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-block"
            style={{ minHeight: '44px', flex: 1 }}
            onClick={() => {
              if (isAdmin) adminManualSelectRef.current = true;
              handleStartDay(date, roundId);
            }}
            disabled={isWaitingForRun || allowedRounds.length === 0 || !contractorContext}
          >
            {isWaitingForRun ? 'Loading Run...' : 'Start / Load Day Run'}
          </button>

          {visits.length > 0 && (
            <>
              {day?.closed ? (
                <button
                  type="button"
                  className="btn btn-success"
                  style={{
                    minHeight: '44px',
                    whiteSpace: 'nowrap',
                    backgroundColor: '#16a34a',
                    borderColor: '#15803d',
                    fontWeight: 600,
                  }}
                  onClick={handleReopenRun}
                  disabled={isWaitingForRun}
                  title="Run is finished and logged to Monthly reports. Click to re-open."
                >
                  ✓ Run Finished
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{
                    minHeight: '44px',
                    whiteSpace: 'nowrap',
                    backgroundColor: '#16a34a',
                    borderColor: '#15803d',
                    fontWeight: 600,
                  }}
                  onClick={handleFinishRun}
                  disabled={isWaitingForRun}
                  title="Click when you finish your day so it is added to the Monthly tab"
                >
                  🏁 Run finished
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '44px', whiteSpace: 'nowrap' }}
                title="Reset today's route from clean active round entries"
                onClick={handleReloadRoute}
                disabled={isWaitingForRun}
              >
                ↻ Reload Route
              </button>
            </>
          )}
        </div>
      </div>

      {/* Admin quick switcher for runs logged on selected date */}
      {isAdmin && daysForDate.length > 0 && (
        <div
          className="card"
          style={{
            marginBottom: '0.75rem',
            padding: '0.65rem 0.85rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <span
            style={{
              fontSize: '0.8rem',
              fontWeight: 700,
              color: '#475569',
              marginRight: '0.2rem',
            }}
          >
            Runs on {date}:
          </span>
          {daysForDate.map((d) => {
            const isActive = d.id === dayId;
            const cName = resolveDayContractorName(d, settings);
            const rLabel = ROUND_NAMES[d.roundId] || d.roundId;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => handleSelectExistingDay(d)}
                style={{
                  padding: '0.3rem 0.65rem',
                  borderRadius: '999px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  border: isActive
                    ? '1.5px solid #1976d2'
                    : d.closed
                      ? '1px solid #86efac'
                      : '1px solid #fde68a',
                  backgroundColor: isActive ? '#1976d2' : d.closed ? '#dcfce7' : '#fffbeb',
                  color: isActive ? '#ffffff' : d.closed ? '#166534' : '#92400e',
                  cursor: 'pointer',
                }}
              >
                {d.closed ? '✓' : '⏳'} {cName} · {rLabel} ({d.closed ? 'Finished' : 'In Progress'})
              </button>
            );
          })}
        </div>
      )}

      {/* Finished Banner */}
      {day?.closed && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.55rem 0.9rem',
            backgroundColor: '#dcfce7',
            border: '1px solid #86efac',
            borderRadius: '8px',
            color: '#166534',
            marginBottom: '0.75rem',
            fontSize: '0.88rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.1rem' }}>✓</span>
            <div>
              <strong>Run Finished</strong> — Logged to Monthly tab &amp; totals registry
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: '28px', padding: '0.15rem 0.5rem', fontSize: '0.78rem' }}
            onClick={handleReopenRun}
            title="Re-open this run"
          >
            Re-open
          </button>
        </div>
      )}

      {/* Sticky Live Totals Banner */}
      <TotalsBanner
        completedCount={completedCount}
        totalCount={visits.length}
        cash={totals.cash}
        total={totals.total}
      />

      {/* Checklist Content */}
      {allowedRounds.length === 0 ? (
        <div className="card summary-empty-state">
          <strong>
            {isUserOnLeave(getUserProfile(effectiveEmail, settings), date)
              ? `🏖 Marked On Leave for ${date}.`
              : `No rounds assigned for ${date}.`}
          </strong>
          <div style={{ marginTop: '0.45rem', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            {(() => {
              const u = getUserProfile(effectiveEmail, settings);
              const desc = describeRoundAssignment(u?.roundAssignment, date, u?.leavePeriod);
              if (desc.status === 'onLeave' && u?.leavePeriod) {
                return `${isAdmin ? `${u.name} is` : 'You are'} on leave (${u.leavePeriod.startDate} → ${u.leavePeriod.endDate}). Assigned rounds are paused automatically and resume after ${u.leavePeriod.endDate}.`;
              }
              if (desc.status === 'expired') {
                return `Your round assignment ended (${desc.durationLabel}). Contact the Admin if it needs to be extended.`;
              }
              if (desc.status === 'scheduled') {
                return `Your round assignment starts later (${desc.durationLabel}).`;
              }
              return 'Contact the Admin to assign rounds to your account in Settings.';
            })()}
          </div>
        </div>
      ) : loadError ? (
        <div
          className="card"
          style={{
            backgroundColor: '#fef2f2',
            borderColor: '#fecaca',
            color: '#991b1b',
            textAlign: 'center',
            padding: '1.25rem',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Could not load this run</div>
          <div style={{ fontSize: '0.88rem', marginBottom: '0.75rem' }}>{loadError}</div>
          <button type="button" className="btn btn-primary" onClick={handleRetryLoadingRun}>
            ↻ Retry Loading Run
          </button>
        </div>
      ) : isWaitingForRun ? (
        <div className="summary-empty-state">Loading day&apos;s schedule...</div>
      ) : isAdmin && !dayId && daysForDateReady ? (
        <div className="card summary-empty-state">
          <strong>
            No run started yet for {contractorContext?.name || effectiveEmail} on {date} (
            {ROUND_NAMES[roundId]}).
          </strong>
          <div style={{ marginTop: '0.45rem', fontSize: '0.85rem' }}>
            Click <strong>Start / Load Day Run</strong> above to create this run, or select an existing run above.
          </div>
        </div>
      ) : visits.length === 0 ? (
        <div className="card summary-empty-state">
          No scheduled visits for {ROUND_NAMES[roundId]} on {date}.
          <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
            Tap <strong>+ Extra Job</strong> or <strong>+ From On-Request</strong> below to add jobs.
          </div>
        </div>
      ) : (
        groupedVisits.map((section) => (
          <div key={section.groupName} className="run-group-section">
            <div className="run-group-header">
              <span>{section.groupName}</span>
              <span className="run-group-badge">
                {section.visits.filter((v) => v.status === 'done').length} / {section.visits.length}
              </span>
            </div>
            {section.visits.map((visit) => (
              <VisitRow
                key={visit.id}
                visit={visit}
                business={visit.businessId ? businessMap.get(visit.businessId) : undefined}
                frequency={getFrequencyForVisit(visit)}
                jobDescription={getJobDescriptionForVisit(visit)}
                sendingEmail={sendingEmailIds.has(visit.id)}
                toggling={togglingVisitIds.has(visit.id)}
                onToggleDone={handleToggleDone}
                onOpenDetail={(v) => setEditingVisit(v)}
                onRetryEmail={(v) => void handleAutoSendEmail(v)}
                onViewPdf={handleViewPdf}
                onQuickUpdateEmail={handleQuickUpdateEmail}
              />
            ))}
          </div>
        ))
      )}

      {/* Sticky Bottom Actions Bar */}
      {dayId && (
        <div className="run-bottom-bar">
          <button
            type="button"
            className="run-bottom-btn secondary"
            onClick={() => setShowExtraModal(true)}
          >
            + Extra Job
          </button>
          <button
            type="button"
            className="run-bottom-btn secondary"
            onClick={() => setShowOnRequestModal(true)}
          >
            + On-Request
          </button>
          {day?.closed ? (
            <button
              type="button"
              className="run-bottom-btn"
              style={{
                backgroundColor: '#dcfce7',
                color: '#166534',
                border: '1px solid #86efac',
                fontWeight: 600,
              }}
              onClick={handleReopenRun}
              title="Run is finished and logged to Monthly reports. Click to re-open."
            >
              ✓ Finished
            </button>
          ) : (
            <button
              type="button"
              className="run-bottom-btn"
              style={{
                backgroundColor: '#16a34a',
                color: '#ffffff',
                border: 'none',
                fontWeight: 600,
              }}
              onClick={handleFinishRun}
              title="Click when you finish your day so it is added to the Monthly tab"
            >
              🏁 Run finished
            </button>
          )}
          <button
            type="button"
            className="run-bottom-btn summary"
            onClick={() => navigate(`/day/${dayId}`)}
          >
            View Summary →
          </button>
        </div>
      )}

      {/* Modals */}
      {editingVisit &&
        (() => {
          const liveVisit = visits.find((v) => v.id === editingVisit.id) || editingVisit;
          return (
            <VisitDetailModal
              visit={liveVisit}
              business={businessMap.get(liveVisit.businessId || '')}
              frequency={getFrequencyForVisit(liveVisit)}
              jobDescription={getJobDescriptionForVisit(liveVisit)}
              isSendingEmail={sendingEmailIds.has(liveVisit.id)}
              onClose={() => setEditingVisit(null)}
              onViewPdf={handleViewPdf}
              onEditEmail={handleQuickUpdateEmail}
              onResendEmail={handleResendEmail}
              onSave={handleSaveVisitDetail}
            />
          );
        })()}

      {showExtraModal && (
        <ExtraJobModal
          businesses={businesses}
          roundEntries={allEntries}
          onClose={() => setShowExtraModal(false)}
          onSubmit={handleAddExtraJob}
        />
      )}

      {showOnRequestModal && (
        <OnRequestModal
          businesses={businesses}
          roundEntries={allEntries}
          onSelect={handleAddOnRequest}
          onClose={() => setShowOnRequestModal(false)}
        />
      )}

      {reboundPrompt && (
        <ReboundUpdateModal
          visitName={reboundPrompt.visit.name}
          visitDate={date}
          matches={reboundPrompt.matches}
          onConfirmUpdate={handleConfirmReboundUpdate}
          onSkip={() => setReboundPrompt(null)}
        />
      )}

      {sendReceiptPrompt && (
        <SendReceiptPromptModal
          visit={sendReceiptPrompt.visit}
          recipientEmail={sendReceiptPrompt.recipientEmail}
          onConfirmSend={async () => {
            await handleAutoSendEmail(sendReceiptPrompt.visit, sendReceiptPrompt.business);
            setSendReceiptPrompt(null);
          }}
          onSkip={() => setSendReceiptPrompt(null)}
        />
      )}
    </div>
  );
};
