import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Day,
  Visit,
  RoundId,
  RoundEntry,
  Business,
  PaymentType,
  NotDoneReason,
  Settings,
  InvoiceProfile,
} from '../types';
import {
  startDay,
  resetDayVisits,
  watchDay,
  watchVisits,
  updateVisit,
  addExtraVisit,
  addOnRequestVisit,
  listBusinesses,
  watchBusinesses,
  watchRoundEntries,
  watchAllRoundEntries,
  saveBusiness,
  addNote,
  updateNote,
  getSettings,
  setDayClosed,
  sendVisitEmailIfEligible,
  resendVisitEmail,
  viewVisitPdf,
  DEFAULT_INVOICE_PROFILE,
} from '../data/api';
import { parseEmails } from '../lib/documents';
import { dayTotals } from '../lib/totals';
import {
  suggestRounds,
  ROUND_NAMES,
  ALL_ROUND_IDS,
  assignJobKeys,
  selectDueEntries,
  sortVisitsByRoundOrder,
} from '../lib/rounds';
import { TotalsBanner } from '../components/run/TotalsBanner';
import { VisitRow } from '../components/run/VisitRow';
import { VisitDetailModal } from '../components/run/VisitDetailModal';
import { ExtraJobModal } from '../components/run/ExtraJobModal';
import { OnRequestModal } from '../components/run/OnRequestModal';
import '../components/run/run.css';

function getLocalDateString(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const TodayRun: React.FC = () => {
  const navigate = useNavigate();

  // Date and Round selection state
  const [date, setDate] = useState<string>(getLocalDateString());
  const initialSuggestions = useMemo(() => suggestRounds(new Date()), []);
  const [roundId, setRoundId] = useState<RoundId>(
    initialSuggestions[0] || 'MON1'
  );

  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  // Reference data
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [roundEntries, setRoundEntries] = useState<RoundEntry[]>([]);
  const [allRoundEntries, setAllRoundEntries] = useState<RoundEntry[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);

  // Modals state
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [showExtraModal, setShowExtraModal] = useState<boolean>(false);
  const [showOnRequestModal, setShowOnRequestModal] = useState<boolean>(false);
  const [sendingEmailIds, setSendingEmailIds] = useState<Set<string>>(new Set());

  // Load reference businesses, all round entries, and settings on mount
  useEffect(() => {
    const unsub = watchBusinesses((list) => {
      setBusinesses(list);
    });
    const unsubAllEntries = watchAllRoundEntries(setAllRoundEntries);
    getSettings().then(setSettings).catch(console.error);
    return () => {
      unsub();
      unsubAllEntries();
    };
  }, []);

  // Watch round entries for currently selected round
  useEffect(() => {
    const unsub = watchRoundEntries(roundId, (entries) => {
      setRoundEntries(entries);
    });
    return () => unsub();
  }, [roundId]);

  // Start or Load the Day
  const handleStartDay = async (targetDate: string = date, targetRound: RoundId = roundId) => {
    setLoading(true);
    setVisits([]);
    setDay(null);
    try {
      const id = await startDay(targetDate, targetRound);
      setActiveDayId(id);
    } catch (err: any) {
      console.error('Failed to start day:', err);
      alert(`Error loading/starting day run: ${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // When date changes, update suggested round if matching and immediately load the run
  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    setVisits([]);
    const suggestions = suggestRounds(newDate);
    const nextRound = suggestions.length > 0 ? suggestions[0] : roundId;
    if (suggestions.length > 0) {
      setRoundId(nextRound);
    }
    handleStartDay(newDate, nextRound);
  };

  // When round dropdown changes, immediately load the selected round for the current date
  const handleRoundChange = (newRound: RoundId) => {
    setRoundId(newRound);
    setVisits([]);
    handleStartDay(date, newRound);
  };

  // Reset or reload the route for the day
  const handleResetDay = async () => {
    if (
      !confirm(
        `Reload route for ${ROUND_NAMES[roundId]} on ${date}? This will reset today's checklist to match the clean active round entries.`
      )
    ) {
      return;
    }
    setLoading(true);
    setVisits([]);
    setDay(null);
    try {
      const id = await resetDayVisits(date, roundId);
      setActiveDayId(id);
    } catch (err: any) {
      console.error('Failed to reload route:', err);
      alert(`Error reloading route: ${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Finish run handler - marks day as closed so it appears in Monthly tab and totals
  const handleFinishRun = async () => {
    if (!activeDayId) return;
    const roundName = ROUND_NAMES[roundId] || roundId;
    const confirmMsg = `Finish your run for ${roundName} on ${date}?\n\nThis will mark the run as finished and log it to your Monthly tab and totals registry.`;
    if (!window.confirm(confirmMsg)) return;

    setLoading(true);
    try {
      await setDayClosed(activeDayId, true);
      alert('Run finished! Logged to the Monthly tab and totals registry.');
    } catch (err: any) {
      console.error('Failed to finish run:', err);
      alert(`Error finishing run: ${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Re-open run handler - reverts closed state
  const handleReopenRun = async () => {
    if (!activeDayId) return;
    const roundName = ROUND_NAMES[roundId] || roundId;
    const confirmMsg = `Re-open run for ${roundName} on ${date}?\n\nThis will return the run to in-progress status and temporarily remove it from Monthly totals until marked finished again.`;
    if (!window.confirm(confirmMsg)) return;

    setLoading(true);
    try {
      await setDayClosed(activeDayId, false);
    } catch (err: any) {
      console.error('Failed to reopen run:', err);
      alert(`Error reopening run: ${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  // Auto-load today's run on initial render
  useEffect(() => {
    handleStartDay(date, roundId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Real-time watchers for active day
  useEffect(() => {
    if (!activeDayId) {
      setDay(null);
      setVisits([]);
      return;
    }

    setVisits([]);
    const unsubDay = watchDay(activeDayId, (d) => {
      setDay(d);
    });

    const unsubVisits = watchVisits(activeDayId, (v) => {
      setVisits(v);
      setLoading(false);
    });

    return () => {
      unsubDay();
      unsubVisits();
    };
  }, [activeDayId]);

  // Business lookup map for fast details access
  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  // Round entry lookup map by roundEntryId, jobId, and single-job businessId fallback
  const roundEntryLookup = useMemo(() => {
    const byId = new Map<string, RoundEntry>();
    const byJobId = new Map<string, RoundEntry>();
    const singleByBiz = new Map<string, RoundEntry>();

    const uniqueMap = new Map<string, RoundEntry>();
    allRoundEntries.forEach((re) => uniqueMap.set(re.id, re));
    roundEntries.forEach((re) => uniqueMap.set(re.id, re));
    const merged = Array.from(uniqueMap.values());

    const jobKeyById = assignJobKeys(merged);
    const jobKeysByBiz = new Map<string, Set<string>>();

    merged.forEach((re) => {
      byId.set(re.id, re);
      if (re.businessId && re.jobId?.trim()) {
        const key = `${re.businessId}::id::${re.jobId.trim()}`;
        if (!byJobId.has(key)) byJobId.set(key, re);
      }
      if (re.businessId) {
        const set = jobKeysByBiz.get(re.businessId) || new Set<string>();
        set.add(jobKeyById.get(re.id) || re.id);
        jobKeysByBiz.set(re.businessId, set);
      }
    });

    const ordered = [...roundEntries, ...allRoundEntries];
    ordered.forEach((re) => {
      if (
        re.businessId &&
        !singleByBiz.has(re.businessId) &&
        (jobKeysByBiz.get(re.businessId)?.size ?? 0) === 1
      ) {
        singleByBiz.set(re.businessId, re);
      }
    });

    return { byId, byJobId, singleByBiz };
  }, [allRoundEntries, roundEntries]);

  const resolveVisitEntry = (visit: Visit): RoundEntry | undefined => {
    if (visit.roundEntryId && roundEntryLookup.byId.has(visit.roundEntryId)) {
      return roundEntryLookup.byId.get(visit.roundEntryId);
    }
    if (visit.businessId && visit.jobId?.trim()) {
      const hit = roundEntryLookup.byJobId.get(`${visit.businessId}::id::${visit.jobId.trim()}`);
      if (hit) return hit;
    }
    if (visit.businessId && !visit.jobId?.trim() && roundEntryLookup.singleByBiz.has(visit.businessId)) {
      return roundEntryLookup.singleByBiz.get(visit.businessId);
    }
    return undefined;
  };

  // Resolves the frequency string for a visit
  const getVisitFrequency = (visit: Visit): string => {
    if (visit.frequency) return visit.frequency;
    const resolved = resolveVisitEntry(visit);
    if (resolved?.frequency) return resolved.frequency;
    if (visit.isExtra) {
      return 'On Request';
    }
    return '';
  };

  // Resolves the job description for a visit
  const getVisitJobDescription = (visit: Visit): string => {
    if (visit.jobDescription && visit.jobDescription.trim()) {
      return visit.jobDescription.trim();
    }
    const resolved = resolveVisitEntry(visit);
    if (resolved?.jobDescription && resolved.jobDescription.trim()) {
      return resolved.jobDescription.trim();
    }
    return '';
  };

  const invoiceProfile: InvoiceProfile = useMemo(() => {
    return settings?.invoiceProfile
      ? { ...DEFAULT_INVOICE_PROFILE, ...settings.invoiceProfile }
      : DEFAULT_INVOICE_PROFILE;
  }, [settings]);

  // Helper to automatically dispatch receipt/invoice email when a shop is marked done
  const triggerVisitEmail = async (visit: Visit) => {
    if (!activeDayId) return;
    const bus =
      (visit.businessId ? businessMap.get(visit.businessId) : undefined) ||
      (visit.emailTo?.trim()
        ? ({
            id: 'extra',
            name: visit.name,
            suburb: '',
            email: visit.emailTo.trim(),
            defaultPayment: visit.payment || 'cash',
            status: 'active',
            updatedAt: visit.updatedAt || 0,
            updatedBy: visit.updatedBy || 'system',
          } as Business)
        : undefined);
    if (!bus || !bus.email || !bus.email.trim() || visit.emailStatus === 'sent') return;

    setSendingEmailIds((prev) => {
      const next = new Set(prev);
      next.add(visit.id);
      return next;
    });

    try {
      await sendVisitEmailIfEligible(activeDayId, date, visit, bus, invoiceProfile);
    } catch (err) {
      console.error(`Error sending email for visit ${visit.id}:`, err);
    } finally {
      setSendingEmailIds((prev) => {
        const next = new Set(prev);
        next.delete(visit.id);
        return next;
      });
    }
  };

  // Resend receipt/invoice email for a visit
  const handleResendEmail = async (visit: Visit) => {
    if (!activeDayId) return;
    const bus = (visit.businessId ? businessMap.get(visit.businessId) : undefined) ||
      (visit.emailTo ? ({
        id: visit.businessId || 'extra',
        name: visit.name,
        email: visit.emailTo,
        suburb: '',
        price: visit.price,
        payment: visit.payment,
        defaultPayment: visit.payment || 'cash',
        status: 'active',
        rounds: [],
      } as unknown as Business) : undefined);

    if (!bus || !bus.email || !bus.email.trim()) {
      alert(`Please add an email address for "${visit.name}" before sending.`);
      return;
    }

    let visitToSend = visit;
    if (visit.status !== 'done') {
      const confirmDone = window.confirm(
        `"${visit.name}" is currently marked as "${visit.status}". Would you like to mark it as Done and send the email?`
      );
      if (!confirmDone) return;
      visitToSend = {
        ...visit,
        status: 'done',
        amount: typeof visit.amount === 'number' ? visit.amount : visit.price,
      };
      await updateVisit(activeDayId, visit.id, {
        status: 'done',
        amount: visitToSend.amount,
        payment: visitToSend.payment,
      });
    } else if (typeof visit.amount === 'number' || visit.payment) {
      await updateVisit(activeDayId, visit.id, {
        amount: typeof visit.amount === 'number' ? visit.amount : visit.price,
        payment: visit.payment,
      });
    }

    setSendingEmailIds((prev) => {
      const next = new Set(prev);
      next.add(visit.id);
      return next;
    });

    try {
      const result = await resendVisitEmail(activeDayId, date, visitToSend, bus, invoiceProfile);
      if (result.status === 'sent') {
        alert(`Successfully sent receipt/invoice to ${result.recipient}!`);
      } else {
        alert(`Failed to send email: ${result.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      console.error('Failed to resend email:', err);
      alert(`Error sending email: ${err?.message || err}`);
    } finally {
      setSendingEmailIds((prev) => {
        const next = new Set(prev);
        next.delete(visit.id);
        return next;
      });
    }
  };

  // Running totals
  const totals = useMemo(() => {
    const share = settings?.contractorShare ?? 0.7;
    return dayTotals(visits, share, day?.bankedAmount);
  }, [visits, settings, day]);

  const completedCount = useMemo(
    () => visits.filter((v) => v.status === 'done').length,
    [visits]
  );

  const dueEntriesForRun = useMemo(
    () =>
      selectDueEntries(allRoundEntries, roundId, date, true).sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0)
      ),
    [allRoundEntries, roundId, date]
  );

  const orderedVisits = useMemo(
    () =>
      sortVisitsByRoundOrder(
        visits,
        dueEntriesForRun.length > 0 ? dueEntriesForRun : roundEntries,
        allRoundEntries
      ),
    [visits, dueEntriesForRun, roundEntries, allRoundEntries]
  );

  // Group contiguous visits by group
  const groupedVisits = useMemo(() => {
    const groups: { groupName: string; visits: Visit[] }[] = [];
    for (const v of orderedVisits) {
      const g = v.group?.trim() || 'General Route';
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.groupName === g) {
        lastGroup.visits.push(v);
      } else {
        groups.push({ groupName: g, visits: [v] });
      }
    }
    return groups;
  }, [orderedVisits]);

  // Open or download PDF receipt/invoice for a visit
  const handleViewVisitPdf = async (visit: Visit) => {
    try {
      const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
      await viewVisitPdf(date, visit, bus, invoiceProfile);
    } catch (err: any) {
      console.error('Failed to open PDF:', err);
      alert(`Error opening PDF: ${err?.message || err}`);
    }
  };

  // Tick toggle handler
  const handleToggleDone = async (visit: Visit) => {
    if (!activeDayId) return;
    try {
      if (visit.status === 'done') {
        await updateVisit(activeDayId, visit.id, {
          status: 'pending',
        });
      } else {
        const nextAmount = typeof visit.amount === 'number' ? visit.amount : visit.price;
        const nextPayment = visit.payment || 'cash';
        const paidAt = Date.now();
        await updateVisit(activeDayId, visit.id, {
          status: 'done',
          amount: nextAmount,
          payment: nextPayment,
          paid: true,
          unpaid: false,
          paidAt,
        });
        const updatedVisit: Visit = {
          ...visit,
          status: 'done',
          amount: nextAmount,
          payment: nextPayment,
          paid: true,
          unpaid: false,
          paidAt,
        };
        void triggerVisitEmail(updatedVisit);
      }
    } catch (err) {
      console.error('Failed to toggle visit:', err);
      alert('Error updating visit status');
    }
  };

  // Save visit details from modal
  const handleSaveVisitDetail = async (data: {
    amount: number;
    payment: PaymentType;
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: NotDoneReason;
    note?: string;
    followUp: boolean;
    paid?: boolean;
    unpaid?: boolean;
  }) => {
    if (!activeDayId || !selectedVisit) return;

    const currentVisit = visits.find((v) => v.id === selectedVisit.id) || selectedVisit;
    const paidAtVal = data.paid ? (currentVisit.paidAt || Date.now()) : undefined;

    let noteId: string | undefined;
    if (data.note) {
      if (currentVisit.noteId) {
        await updateNote(currentVisit.noteId, {
          text: data.note,
          followUp: data.followUp,
          ...(data.followUp ? { resolved: false } : {}),
        });
      } else {
        noteId = await addNote({
          businessId: currentVisit.businessId || '',
          dayId: activeDayId,
          visitId: currentVisit.id,
          date,
          text: data.note,
          followUp: data.followUp || false,
          author: '',
        });
      }
    } else if (currentVisit.noteId) {
      await updateNote(currentVisit.noteId, {
        followUp: data.followUp,
        ...(data.followUp ? { resolved: false } : {}),
      });
    }

    await updateVisit(activeDayId, currentVisit.id, {
      amount: data.amount,
      payment: data.payment,
      status: data.status,
      notDoneReason: data.notDoneReason,
      note: data.note,
      paid: data.paid,
      unpaid: data.unpaid,
      paidAt: paidAtVal,
      followUp: data.followUp,
      ...(data.followUp ? { solvedAt: undefined } : {}),
      ...(noteId ? { noteId } : {}),
    });

    if (data.status === 'done') {
      const updatedVisit: Visit = {
        ...currentVisit,
        amount: data.amount,
        payment: data.payment,
        status: data.status,
        notDoneReason: data.notDoneReason,
        note: data.note,
        paid: data.paid,
        unpaid: data.unpaid,
        followUp: data.followUp,
        paidAt: paidAtVal,
        ...(noteId ? { noteId } : {}),
      };
      void triggerVisitEmail(updatedVisit);
    }
  };

  // Add extra visit handler
  const handleAddExtraVisit = async (data: {
    name: string;
    price: number;
    payment: PaymentType;
    jobDescription: string;
  }) => {
    let targetDayId = activeDayId;
    if (!targetDayId) {
      targetDayId = await startDay(date, roundId);
      setActiveDayId(targetDayId);
    }
    await addExtraVisit(targetDayId, {
      name: data.name,
      price: data.price,
      amount: data.price,
      payment: data.payment,
      group: 'Extra Jobs',
      status: 'pending',
      note: data.jobDescription || undefined,
    });
  };

  // Add on-request visit handler
  const handleAddOnRequestVisit = async (businessId: string) => {
    let targetDayId = activeDayId;
    if (!targetDayId) {
      targetDayId = await startDay(date, roundId);
      setActiveDayId(targetDayId);
    }
    await addOnRequestVisit(targetDayId, businessId);
  };

  // Quick add / edit email handler
  const handleQuickEditEmail = async (visit: Visit, bus?: Business | null) => {
    const businessId = visit.businessId || bus?.id;
    if (!businessId) {
      if (!activeDayId) return;
      const input = window.prompt(
        `Enter email address for extra job "${visit.name}":`,
        visit.emailTo || ''
      );
      if (input === null) return;
      const trimmed = input.trim();
      if (trimmed) {
        const parsed = parseEmails(trimmed);
        if (parsed.length === 0) {
          alert('Please enter a valid email address.');
          return;
        }
      }
      try {
        await updateVisit(activeDayId, visit.id, { emailTo: trimmed });
      } catch (err: any) {
        console.error('Failed to update email:', err);
        alert(`Error updating email: ${err?.message || err}`);
      }
      return;
    }
    const currentBusiness = bus || businessMap.get(businessId);
    const currentEmail = currentBusiness?.email || '';
    const input = window.prompt(
      `Enter email address for "${visit.name}" (for receipts & invoices):\n(Separate multiple emails with commas)`,
      currentEmail
    );
    if (input === null) return; // user cancelled

    const trimmed = input.trim();
    if (trimmed) {
      const parsed = parseEmails(trimmed);
      if (parsed.length === 0) {
        alert('Please enter a valid email address.');
        return;
      }
    }

    try {
      await saveBusiness({
        id: businessId,
        name: currentBusiness?.name || visit.name,
        email: trimmed,
      });
    } catch (err: any) {
      console.error('Failed to update email:', err);
      alert(`Error updating email: ${err?.message || err}`);
    }
  };

  const currentSuggestions = suggestRounds(date);

  return (
    <div className="run-container">
      {/* Date and Round Selector Header */}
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
              value={roundId}
              onChange={(e) => handleRoundChange(e.target.value as RoundId)}
            >
              {ALL_ROUND_IDS.map((rId) => {
                const isSuggested = currentSuggestions.includes(rId);
                return (
                  <option key={rId} value={rId}>
                    {ROUND_NAMES[rId]} {isSuggested ? '★ (Suggested)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-block"
            style={{ minHeight: '44px', flex: 1 }}
            onClick={() => handleStartDay(date, roundId)}
            disabled={loading}
          >
            {loading ? 'Loading Run...' : 'Start / Load Day Run'}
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
                  disabled={loading}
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
                  disabled={loading}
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
                onClick={handleResetDay}
                disabled={loading}
              >
                ↻ Reload Route
              </button>
            </>
          )}
        </div>
      </div>

      {/* Finished Run Banner */}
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
              <strong>Run Finished</strong> — Logged to Monthly tab & totals registry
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

      {/* Running Totals Banner */}
      <TotalsBanner
        completedCount={completedCount}
        totalCount={visits.length}
        cash={totals.cash}
        total={totals.total}
      />

      {/* Route List grouped by header */}
      {loading ? (
        <div className="summary-empty-state">Loading day's schedule...</div>
      ) : visits.length === 0 ? (
        <div className="card summary-empty-state">
          No scheduled visits for {ROUND_NAMES[roundId]} on {date}.
          <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
            Tap <strong>+ Extra Job</strong> or <strong>+ From On-Request</strong> below to add jobs.
          </div>
        </div>
      ) : (
        groupedVisits.map((group) => (
          <div key={group.groupName} className="run-group-section">
            <div className="run-group-header">
              <span>{group.groupName}</span>
              <span className="run-group-badge">
                {group.visits.filter((v) => v.status === 'done').length} / {group.visits.length}
              </span>
            </div>

            {group.visits.map((visit) => (
              <VisitRow
                key={visit.id}
                visit={visit}
                business={visit.businessId ? businessMap.get(visit.businessId) : undefined}
                frequency={getVisitFrequency(visit)}
                jobDescription={getVisitJobDescription(visit)}
                sendingEmail={sendingEmailIds.has(visit.id)}
                onToggleDone={handleToggleDone}
                onOpenDetail={(v) => setSelectedVisit(v)}
                onRetryEmail={(v) => void triggerVisitEmail(v)}
                onViewPdf={handleViewVisitPdf}
                onQuickUpdateEmail={handleQuickEditEmail}
              />
            ))}
          </div>
        ))
      )}

      {/* Bottom Action Buttons */}
      {activeDayId && (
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
            onClick={() => navigate(`/day/${activeDayId}`)}
          >
            View Summary →
          </button>
        </div>
      )}

      {/* Visit Detail Modal */}
      {selectedVisit && (() => {
        const activeSelectedVisit = visits.find((v) => v.id === selectedVisit.id) || selectedVisit;
        return (
          <VisitDetailModal
            visit={activeSelectedVisit}
            business={businessMap.get(activeSelectedVisit.businessId || '')}
            frequency={getVisitFrequency(activeSelectedVisit)}
            jobDescription={getVisitJobDescription(activeSelectedVisit)}
            isSendingEmail={sendingEmailIds.has(activeSelectedVisit.id)}
            onClose={() => setSelectedVisit(null)}
            onViewPdf={handleViewVisitPdf}
            onEditEmail={handleQuickEditEmail}
            onResendEmail={handleResendEmail}
            onSave={handleSaveVisitDetail}
          />
        );
      })()}

      {/* Extra Job Modal */}
      {showExtraModal && (
        <ExtraJobModal
          onClose={() => setShowExtraModal(false)}
          onSubmit={handleAddExtraVisit}
        />
      )}

      {/* On-Request List Modal */}
      {showOnRequestModal && (
        <OnRequestModal
          businesses={businesses}
          onSelect={handleAddOnRequestVisit}
          onClose={() => setShowOnRequestModal(false)}
        />
      )}
    </div>
  );
};
