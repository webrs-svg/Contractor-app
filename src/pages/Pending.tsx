import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser } from '../context/UserContext';
import {
  DEFAULT_INVOICE_PROFILE,
  listBusinesses,
  listNotes,
  listPendingAndSolvedVisits,
  markVisitSolvedWithSync,
  reopenNoteWithSync,
  reopenVisitWithSync,
  resolveNoteWithSync,
} from '../data/api';
import { viewVisitPdf } from '../data/email';
import { exportPendingToExcel, PendingExportItem } from '../lib/export';
import { ROUND_NAMES } from '../lib/rounds';
import { round2 } from '../lib/totals';
import {
  canUserAccessDay,
  canUserAccessNote,
  formatUserDisplayName,
  getEffectiveUsers,
  isSoloAdminMode,
  resolveDayContractorEmail,
  resolveDayContractorName,
} from '../lib/users';
import { isVisitUnpaid } from '../lib/visitSummary';
import { Business, Day, Note, Visit } from '../types';

export interface PendingItem {
  day: Day;
  visit: Visit;
}

interface PendingToast {
  message: string;
  dayId?: string;
  visitId?: string;
  noteId?: string;
}

export const Pending: React.FC = () => {
  const navigate = useNavigate();
  const { email, isAdmin, settings } = useCurrentUser();
  const soloMode = useMemo(() => isSoloAdminMode(settings), [settings]);

  const [tab, setTab] = useState<'pending' | 'solved'>('pending');
  const [pendingRaw, setPendingRaw] = useState<PendingItem[]>([]);
  const [solvedRaw, setSolvedRaw] = useState<PendingItem[]>([]);
  const [followUpNotesRaw, setFollowUpNotesRaw] = useState<Note[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState<string>('');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [contractorFilter, setContractorFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'dateDesc' | 'dateAsc' | 'amountDesc' | 'name'>('dateDesc');
  const [toast, setToast] = useState<PendingToast | null>(null);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const invoiceProfile = useMemo(() => {
    if (settings?.invoiceProfile) {
      return { ...DEFAULT_INVOICE_PROFILE, ...settings.invoiceProfile };
    }
    return DEFAULT_INVOICE_PROFILE;
  }, [settings]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ pending, solved }, busList, notesList] = await Promise.all([
        listPendingAndSolvedVisits(),
        listBusinesses(),
        listNotes({ followUpOnly: true }),
      ]);
      setPendingRaw(pending);
      setSolvedRaw(solved);
      setBusinesses(busList);
      setFollowUpNotesRaw(notesList);
    } catch (err: any) {
      console.error('Failed to load pending items:', err);
      setError(err?.message || 'Failed to load pending items');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleFocus = () => {
      loadData();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const dayContractorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of [...pendingRaw, ...solvedRaw]) {
      map.set(item.day.id, resolveDayContractorEmail(item.day, settings));
    }
    return map;
  }, [pendingRaw, solvedRaw, settings]);

  const visiblePendingVisits = useMemo(() => {
    const accessible = pendingRaw.filter((item) => canUserAccessDay(email, item.day, settings));
    if (!isAdmin || contractorFilter === 'all') return accessible;
    return accessible.filter(
      (item) => resolveDayContractorEmail(item.day, settings) === contractorFilter
    );
  }, [pendingRaw, email, settings, isAdmin, contractorFilter]);

  const visibleSolvedVisits = useMemo(() => {
    const accessible = solvedRaw.filter((item) => canUserAccessDay(email, item.day, settings));
    if (!isAdmin || contractorFilter === 'all') return accessible;
    return accessible.filter(
      (item) => resolveDayContractorEmail(item.day, settings) === contractorFilter
    );
  }, [solvedRaw, email, settings, isAdmin, contractorFilter]);

  const visibleFollowUpNotes = useMemo(() => {
    const accessible = followUpNotesRaw.filter((n) =>
      canUserAccessNote(email, n, settings, dayContractorMap)
    );
    if (!isAdmin || contractorFilter === 'all') return accessible;
    return accessible.filter((n) => {
      if (n.dayId && dayContractorMap.has(n.dayId)) {
        return dayContractorMap.get(n.dayId) === contractorFilter;
      }
      return (n.author || '').toLowerCase() === contractorFilter;
    });
  }, [followUpNotesRaw, email, settings, dayContractorMap, isAdmin, contractorFilter]);

  const contractorOptions = useMemo(() => {
    if (!isAdmin) return [];
    const map = new Map<string, string>();
    for (const u of getEffectiveUsers(settings)) {
      if (u.role === 'contractor') map.set(u.email, u.name);
    }
    for (const item of [...pendingRaw, ...solvedRaw]) {
      const cEmail = resolveDayContractorEmail(item.day, settings);
      if (!map.has(cEmail)) {
        map.set(cEmail, resolveDayContractorName(item.day, settings));
      }
    }
    return Array.from(map.entries()).map(([optEmail, name]) => ({
      email: optEmail,
      name,
    }));
  }, [isAdmin, settings, pendingRaw, solvedRaw]);

  const visitIdsInTab = useMemo(() => {
    const ids = new Set<string>();
    visiblePendingVisits.forEach((p) => ids.add(p.visit.id));
    visibleSolvedVisits.forEach((p) => ids.add(p.visit.id));
    return ids;
  }, [visiblePendingVisits, visibleSolvedVisits]);

  const noteIdsLinkedToVisits = useMemo(() => {
    const ids = new Set<string>();
    visiblePendingVisits.forEach((p) => {
      if (p.visit.noteId) ids.add(p.visit.noteId);
    });
    visibleSolvedVisits.forEach((p) => {
      if (p.visit.noteId) ids.add(p.visit.noteId);
    });
    return ids;
  }, [visiblePendingVisits, visibleSolvedVisits]);

  const standaloneFollowUpNotes = useMemo(
    () =>
      visibleFollowUpNotes.filter(
        (n) => !(!n.followUp || (n.visitId && visitIdsInTab.has(n.visitId)) || noteIdsLinkedToVisits.has(n.id))
      ),
    [visibleFollowUpNotes, visitIdsInTab, noteIdsLinkedToVisits]
  );

  const pendingStandaloneNotes = useMemo(
    () => standaloneFollowUpNotes.filter((n) => !n.resolved),
    [standaloneFollowUpNotes]
  );

  const solvedStandaloneNotes = useMemo(
    () => standaloneFollowUpNotes.filter((n) => n.resolved),
    [standaloneFollowUpNotes]
  );

  const handleMarkVisitSolved = async (item: PendingItem) => {
    const { day, visit } = item;
    const now = Date.now();
    const wasUnpaid = isVisitUnpaid(visit);
    const updatedVisit: Visit = {
      ...visit,
      followUp: false,
      unpaid: false,
      paid: true,
      paidAt: now,
      solvedAt: now,
      solvedFromUnpaid: wasUnpaid,
    };

    setPendingRaw((prev) =>
      prev.filter((p) => !(p.day.id === day.id && p.visit.id === visit.id))
    );
    setSolvedRaw((prev) => [{ day, visit: updatedVisit }, ...prev]);
    setFollowUpNotesRaw((prev) =>
      prev.map((n) =>
        n.id === visit.noteId || n.visitId === visit.id ? { ...n, resolved: true } : n
      )
    );

    const amt = typeof visit.amount === 'number' ? visit.amount : visit.price;
    setToast({
      message: `✓ Marked ${visit.name} ($${amt.toFixed(2)}) as Solved!`,
      dayId: day.id,
      visitId: visit.id,
    });

    try {
      await markVisitSolvedWithSync(day.id, visit, 'pending');
    } catch (err: any) {
      console.error('Failed to mark visit as solved:', err);
      alert(`Error saving solved status: ${err?.message || err}`);
      loadData();
    }
  };

  const handleReopenVisit = async (item: PendingItem) => {
    const { day, visit } = item;
    const restoreUnpaid =
      visit.solvedFromUnpaid === true ||
      (visit.solvedFromUnpaid === undefined &&
        visit.payment !== 'cash' &&
        visit.payment !== 'prepaid');
    const reopenedVisit: Visit = {
      ...visit,
      followUp: true,
      solvedAt: undefined,
      ...(restoreUnpaid ? { unpaid: true, paid: false, paidAt: undefined } : {}),
    };

    setSolvedRaw((prev) =>
      prev.filter((p) => !(p.day.id === day.id && p.visit.id === visit.id))
    );
    setPendingRaw((prev) => [{ day, visit: reopenedVisit }, ...prev]);
    setFollowUpNotesRaw((prev) =>
      prev.map((n) =>
        n.id === visit.noteId || n.visitId === visit.id
          ? { ...n, followUp: true, resolved: false }
          : n
      )
    );
    setToast(null);

    try {
      await reopenVisitWithSync(day.id, visit, 'pending');
    } catch (err: any) {
      console.error('Failed to reopen visit:', err);
      alert(`Error updating status: ${err?.message || err}`);
      loadData();
    }
  };

  const handleResolveNote = async (n: Note) => {
    setFollowUpNotesRaw((prev) =>
      prev.map((item) => (item.id === n.id ? { ...item, resolved: true } : item))
    );
    const bizName = n.businessId ? businessMap.get(n.businessId)?.name : undefined;
    setToast({
      message: `✓ Resolved follow-up note${bizName ? ` for ${bizName}` : ''}!`,
      noteId: n.id,
    });

    try {
      await resolveNoteWithSync(n, 'pending');
    } catch (err: any) {
      console.error('Failed to resolve note:', err);
      alert(`Error resolving note: ${err?.message || err}`);
      loadData();
    }
  };

  const handleReopenNote = async (n: Note) => {
    setFollowUpNotesRaw((prev) =>
      prev.map((item) =>
        item.id === n.id ? { ...item, followUp: true, resolved: false } : item
      )
    );
    setToast(null);

    try {
      await reopenNoteWithSync(n, 'pending');
    } catch (err: any) {
      console.error('Failed to reopen note:', err);
      alert(`Error reopening note: ${err?.message || err}`);
      loadData();
    }
  };

  const handleViewPdf = async (item: PendingItem) => {
    const bus = item.visit.businessId ? businessMap.get(item.visit.businessId) : undefined;
    try {
      await viewVisitPdf(item.day.date, item.visit, bus, invoiceProfile);
    } catch (err: any) {
      console.error('Failed to view PDF:', err);
      alert(`Could not open PDF: ${err?.message || err}`);
    }
  };

  const activeVisits = tab === 'pending' ? visiblePendingVisits : visibleSolvedVisits;

  const filteredVisits = useMemo(() => {
    let items = [...activeVisits];
    if (methodFilter !== 'all') {
      items = items.filter((p) => p.visit.payment === methodFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter((p) => {
        const name = (p.visit.name || '').toLowerCase();
        const bus = p.visit.businessId ? businessMap.get(p.visit.businessId) : undefined;
        const suburb = (bus?.suburb || '').toLowerCase();
        const note = (p.visit.note || '').toLowerCase();
        const docNum = (p.visit.docNumber || '').toLowerCase();
        return name.includes(q) || suburb.includes(q) || note.includes(q) || docNum.includes(q);
      });
    }

    items.sort((a, b) => {
      if (sortBy === 'dateDesc') return b.day.date.localeCompare(a.day.date);
      if (sortBy === 'dateAsc') return a.day.date.localeCompare(b.day.date);
      if (sortBy === 'amountDesc') {
        const amtA = typeof a.visit.amount === 'number' ? a.visit.amount : a.visit.price;
        const amtB = typeof b.visit.amount === 'number' ? b.visit.amount : b.visit.price;
        return amtB - amtA;
      }
      if (sortBy === 'name') return a.visit.name.localeCompare(b.visit.name);
      return 0;
    });

    return items;
  }, [activeVisits, methodFilter, search, sortBy, businessMap]);

  const filteredNotes = useMemo(() => {
    let notes = [...(tab === 'pending' ? pendingStandaloneNotes : solvedStandaloneNotes)];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      notes = notes.filter((n) => {
        const bus = n.businessId ? businessMap.get(n.businessId) : undefined;
        const bizName = (bus?.name || '').toLowerCase();
        const suburb = (bus?.suburb || '').toLowerCase();
        const text = (n.text || '').toLowerCase();
        const author = (n.author || '').toLowerCase();
        const dt = (n.date || '').toLowerCase();
        return (
          bizName.includes(q) ||
          suburb.includes(q) ||
          text.includes(q) ||
          author.includes(q) ||
          dt.includes(q)
        );
      });
    }

    notes.sort((a, b) => {
      if (sortBy === 'dateAsc') return (a.date || '').localeCompare(b.date || '');
      if (sortBy === 'name') {
        const nameA = (a.businessId ? businessMap.get(a.businessId)?.name : '') || '';
        const nameB = (b.businessId ? businessMap.get(b.businessId)?.name : '') || '';
        return nameA.localeCompare(nameB);
      }
      return (b.date || '').localeCompare(a.date || '');
    });

    return notes;
  }, [tab, pendingStandaloneNotes, solvedStandaloneNotes, search, sortBy, businessMap]);

  const pendingUnpaidTotal = useMemo(() => {
    let sum = 0;
    visiblePendingVisits.forEach((p) => {
      if (isVisitUnpaid(p.visit)) {
        sum += typeof p.visit.amount === 'number' ? p.visit.amount : p.visit.price;
      }
    });
    return round2(sum);
  }, [visiblePendingVisits]);

  const solvedTotal = useMemo(() => {
    let sum = 0;
    visibleSolvedVisits.forEach((p) => {
      sum += typeof p.visit.amount === 'number' ? p.visit.amount : p.visit.price;
    });
    return round2(sum);
  }, [visibleSolvedVisits]);

  const handleExport = () => {
    try {
      const exportRows: PendingExportItem[] = filteredVisits.map(({ day, visit }) => {
        const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
        const amt = typeof visit.amount === 'number' ? visit.amount : visit.price;
        return {
          date: day.date,
          round: day.roundId ? ROUND_NAMES[day.roundId] || day.roundId : '',
          customer: visit.name,
          suburb: bus?.suburb || '',
          amount: amt,
          paymentMethod: visit.payment || 'cash',
          docNumber: visit.docNumber || '',
          note: visit.note || '',
          status: tab === 'pending' ? 'Pending' : 'Solved',
          solvedAt: visit.solvedAt ? new Date(visit.solvedAt).toLocaleDateString() : '',
        };
      });
      exportPendingToExcel(
        exportRows,
        tab === 'pending' ? 'pending-unpaid-jobs.xlsx' : 'solved-jobs.xlsx'
      );
    } catch (err: any) {
      console.error('Export failed:', err);
      alert(`Export failed: ${err?.message || err}`);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '950px', paddingBottom: '4rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <h2
            style={{
              fontSize: '1.75rem',
              fontWeight: 700,
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>⏳</span> Pending Jobs &amp; Follow-ups
          </h2>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Jobs and notes flagged for follow-up. Click &quot;Mark as Solved&quot; when handled.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadData}
            disabled={loading}
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.9rem' }}
            title="Refresh list"
          >
            ↻ Refresh
          </button>
          <button
            type="button"
            className="btn btn-success"
            onClick={handleExport}
            disabled={filteredVisits.length === 0}
            style={{ padding: '0.45rem 0.9rem', fontSize: '0.9rem' }}
          >
            📥 Export Jobs ({filteredVisits.length})
          </button>
        </div>
      </div>

      {/* Undo Toast */}
      {toast && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            background: '#ecfdf5',
            border: '1.5px solid #a7f3d0',
            color: '#065f46',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>{toast.message}</span>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {(toast.dayId && toast.visitId) || toast.noteId ? (
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  padding: '0.25rem 0.6rem',
                  fontSize: '0.8rem',
                  minHeight: '30px',
                  background: '#ffffff',
                }}
                onClick={() => {
                  if (toast.dayId && toast.visitId) {
                    const match = visibleSolvedVisits.find(
                      (p) => p.day.id === toast.dayId && p.visit.id === toast.visitId
                    );
                    if (match) handleReopenVisit(match);
                  } else if (toast.noteId) {
                    const matchNote = visibleFollowUpNotes.find((n) => n.id === toast.noteId);
                    if (matchNote) handleReopenNote(matchNote);
                  }
                }}
              >
                ↩ Undo
              </button>
            ) : null}
            <button
              type="button"
              style={{
                background: 'none',
                border: 'none',
                color: '#065f46',
                cursor: 'pointer',
                fontSize: '1.1rem',
                lineHeight: 1,
              }}
              onClick={() => setToast(null)}
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="summary-grid" style={{ marginBottom: '1.25rem' }}>
        <div
          className="summary-card"
          style={{
            borderLeft: '4px solid #f59e0b',
            background:
              pendingUnpaidTotal > 0 ||
              visiblePendingVisits.length > 0 ||
              pendingStandaloneNotes.length > 0
                ? '#fffbeb'
                : '#ffffff',
          }}
        >
          <div className="summary-metric-title">Pending Follow-ups (Unpaid $)</div>
          <div
            className="summary-metric-value"
            style={{
              color:
                pendingUnpaidTotal > 0 ||
                visiblePendingVisits.length > 0 ||
                pendingStandaloneNotes.length > 0
                  ? '#b45309'
                  : '#15803d',
            }}
          >
            ${pendingUnpaidTotal.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {visiblePendingVisits.length}{' '}
            {visiblePendingVisits.length === 1 ? 'job' : 'jobs'} •{' '}
            {pendingStandaloneNotes.length}{' '}
            {pendingStandaloneNotes.length === 1 ? 'follow-up note' : 'follow-up notes'} awaiting
            action
          </div>
        </div>

        <div className="summary-card highlight-cash">
          <div className="summary-metric-title">✓ Solved / Resolved</div>
          <div className="summary-metric-value" style={{ color: 'var(--success, #2e7d32)' }}>
            ${solvedTotal.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {visibleSolvedVisits.length}{' '}
            {visibleSolvedVisits.length === 1 ? 'job' : 'jobs'} • {solvedStandaloneNotes.length}{' '}
            {solvedStandaloneNotes.length === 1 ? 'follow-up note' : 'follow-up notes'} completed
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          borderBottom: '2px solid var(--border)',
          marginBottom: '1rem',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => setTab('pending')}
          style={{
            padding: '0.6rem 1.2rem',
            fontWeight: 700,
            fontSize: '0.95rem',
            background: 'none',
            border: 'none',
            borderBottom: tab === 'pending' ? '3px solid #d97706' : '3px solid transparent',
            color: tab === 'pending' ? '#b45309' : 'var(--text-muted)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            marginBottom: '-2px',
          }}
        >
          <span>⏳ Awaiting Action</span>
          <span
            style={{
              padding: '0.15rem 0.5rem',
              borderRadius: '999px',
              fontSize: '0.78rem',
              background: tab === 'pending' ? '#fef3c7' : '#f1f5f9',
              color: tab === 'pending' ? '#92400e' : '#64748b',
              fontWeight: 700,
            }}
          >
            {visiblePendingVisits.length + pendingStandaloneNotes.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('solved')}
          style={{
            padding: '0.6rem 1.2rem',
            fontWeight: 700,
            fontSize: '0.95rem',
            background: 'none',
            border: 'none',
            borderBottom: tab === 'solved' ? '3px solid #16a34a' : '3px solid transparent',
            color: tab === 'solved' ? '#15803d' : 'var(--text-muted)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            marginBottom: '-2px',
          }}
        >
          <span>✓ Solved History</span>
          <span
            style={{
              padding: '0.15rem 0.5rem',
              borderRadius: '999px',
              fontSize: '0.78rem',
              background: tab === 'solved' ? '#dcfce7' : '#f1f5f9',
              color: tab === 'solved' ? '#15803d' : '#64748b',
              fontWeight: 700,
            }}
          >
            {visibleSolvedVisits.length + solvedStandaloneNotes.length}
          </span>
        </button>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginBottom: '1rem', padding: '0.85rem 1rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div>
            <label
              htmlFor="pending-search"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#64748b',
                marginBottom: '0.25rem',
              }}
            >
              Search Customer / Suburb / Note / Doc #
            </label>
            <input
              id="pending-search"
              type="text"
              className="run-input"
              placeholder="e.g. Bakery, Bondi, INV-001..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
            />
          </div>

          <div>
            <label
              htmlFor="pending-method-filter"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#64748b',
                marginBottom: '0.25rem',
              }}
            >
              Payment Method
            </label>
            <select
              id="pending-method-filter"
              className="run-select"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
            >
              <option value="all">All Payment Methods</option>
              <option value="cash">Cash</option>
              <option value="transfer">Bank Transfer</option>
              <option value="account">Account (Invoiced)</option>
              <option value="prepaid">Prepaid</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>

          {isAdmin && !soloMode && contractorOptions.length > 0 && (
            <div>
              <label
                htmlFor="pending-contractor-filter"
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#64748b',
                  marginBottom: '0.25rem',
                }}
              >
                Contractor
              </label>
              <select
                id="pending-contractor-filter"
                className="run-select"
                value={contractorFilter}
                onChange={(e) => setContractorFilter(e.target.value)}
                style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
              >
                <option value="all">All Contractors</option>
                {contractorOptions.map((opt) => (
                  <option key={opt.email} value={opt.email}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="pending-sort-by"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#64748b',
                marginBottom: '0.25rem',
              }}
            >
              Sort By
            </label>
            <select
              id="pending-sort-by"
              className="run-select"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'dateDesc' | 'dateAsc' | 'amountDesc' | 'name')
              }
              style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
            >
              <option value="dateDesc">Date (Newest first)</option>
              <option value="dateAsc">Date (Oldest first)</option>
              <option value="amountDesc">Amount (Highest first)</option>
              <option value="name">Customer Name (A-Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ fontSize: '1.1rem' }}>Loading pending jobs &amp; follow-up notes...</p>
        </div>
      ) : error ? (
        <div
          className="card"
          style={{
            backgroundColor: '#fee2e2',
            borderColor: '#fca5a5',
            color: '#b91c1c',
            marginBottom: '1rem',
          }}
        >
          <strong>Error: </strong> {error}
        </div>
      ) : filteredVisits.length === 0 && filteredNotes.length === 0 ? (
        <div className="card summary-empty-state" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
            {tab === 'pending' ? '🎉' : '📂'}
          </div>
          <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>
            {tab === 'pending'
              ? 'All caught up! No pending jobs or follow-up notes.'
              : 'No solved jobs or resolved follow-up notes yet.'}
          </h3>
          <p
            style={{
              color: '#64748b',
              fontSize: '0.9rem',
              maxWidth: '460px',
              margin: '0 auto',
            }}
          >
            {tab === 'pending'
              ? "Unpaid jobs, follow-up jobs, and follow-up notes from Today's Run, Day Summary, or Notes will appear here until marked solved or resolved."
              : 'Jobs marked as solved and follow-up notes marked as resolved will be listed here for your records.'}
          </p>
        </div>
      ) : (
        <>
          {filteredVisits.length > 0 && (
            <div
              className="card"
              style={{
                padding: 0,
                overflow: 'hidden',
                marginBottom: filteredNotes.length > 0 ? '1.25rem' : 0,
              }}
            >
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                  💼 {filteredVisits.length}{' '}
                  {filteredVisits.length === 1
                    ? 'Follow-up / Unpaid Job'
                    : 'Follow-up / Unpaid Jobs'}{' '}
                  {tab === 'pending' ? 'awaiting action' : 'solved'}
                </div>
                <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  {tab === 'pending'
                    ? 'Click "Mark as Solved" when the job/payment is completed.'
                    : 'Click "Reopen" if a job was solved by mistake.'}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="summary-table" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th>Date &amp; Round</th>
                      <th>Customer / Business</th>
                      <th>Method</th>
                      <th>Doc #</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      {tab === 'solved' && <th>Solved Date</th>}
                      <th style={{ textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVisits.map((item) => {
                      const { day, visit } = item;
                      const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
                      const amt = typeof visit.amount === 'number' ? visit.amount : visit.price;

                      return (
                        <tr
                          key={`${day.id}_${visit.id}`}
                          style={{
                            backgroundColor: tab === 'solved' ? '#f0fdf4' : '#fffbeb',
                            transition: 'background-color 0.2s',
                          }}
                        >
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              onClick={() => navigate(`/day/${day.id}`, { state: { from: 'pending' } })}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                color: 'var(--primary)',
                                fontWeight: 600,
                                fontSize: '0.9rem',
                                textAlign: 'left',
                                cursor: 'pointer',
                                textDecoration: 'underline',
                              }}
                              title="Open Day Summary"
                            >
                              {day.date}
                            </button>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                              {day.roundId ? ROUND_NAMES[day.roundId] || day.roundId : ''}
                            </div>
                            {isAdmin && !soloMode && (
                              <span
                                style={{
                                  display: 'inline-block',
                                  marginTop: '0.2rem',
                                  padding: '0.1rem 0.45rem',
                                  borderRadius: '999px',
                                  backgroundColor: '#ede9fe',
                                  color: '#5b21b6',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                }}
                              >
                                👷 {resolveDayContractorName(day, settings)}
                              </span>
                            )}
                          </td>

                          <td style={{ fontWeight: 600 }}>
                            {visit.name}
                            {bus?.suburb && (
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  color: '#64748b',
                                  marginLeft: '0.4rem',
                                  fontWeight: 400,
                                }}
                              >
                                ({bus.suburb})
                              </span>
                            )}
                            {visit.followUp && (
                              <span
                                style={{
                                  display: 'inline-block',
                                  marginLeft: '0.45rem',
                                  padding: '0.1rem 0.45rem',
                                  borderRadius: '999px',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  background: '#fef2f2',
                                  color: '#b91c1c',
                                  border: '1px solid #fecaca',
                                  verticalAlign: 'middle',
                                }}
                              >
                                🚩 Follow-up
                              </span>
                            )}
                            {visit.note && (
                              <div
                                style={{
                                  fontSize: '0.78rem',
                                  color: '#64748b',
                                  fontWeight: 400,
                                  marginTop: '0.15rem',
                                }}
                              >
                                💬 {visit.note}
                              </div>
                            )}
                          </td>

                          <td>
                            <span className={`badge badge-${visit.payment || 'cash'}`}>
                              {(visit.payment || 'cash').toUpperCase()}
                            </span>
                            {isVisitUnpaid(visit) ? (
                              <span
                                className="badge"
                                style={{
                                  marginLeft: '0.3rem',
                                  background: '#fef3c7',
                                  color: '#92400e',
                                  border: '1px solid #fde68a',
                                  fontWeight: 700,
                                }}
                              >
                                ⚠️ UNPAID
                              </span>
                            ) : visit.paid ? (
                              <span
                                className="badge"
                                style={{
                                  marginLeft: '0.3rem',
                                  background: '#dcfce7',
                                  color: '#15803d',
                                  border: '1px solid #86efac',
                                }}
                              >
                                ✓ PAID
                              </span>
                            ) : null}
                          </td>

                          <td>
                            {visit.docNumber ? (
                              <button
                                type="button"
                                onClick={() => handleViewPdf(item)}
                                title="Click to view PDF invoice/receipt"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  fontWeight: 600,
                                  fontSize: '0.85rem',
                                  color: '#0284c7',
                                  textDecoration: 'underline',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.2rem',
                                }}
                              >
                                <span>{visit.docNumber}</span>
                                <span>📄</span>
                              </button>
                            ) : (
                              <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>—</span>
                            )}
                          </td>

                          <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '0.98rem' }}>
                            ${amt.toFixed(2)}
                          </td>

                          {tab === 'solved' && (
                            <td style={{ fontSize: '0.82rem', color: '#166534', fontWeight: 600 }}>
                              {visit.solvedAt
                                ? new Date(visit.solvedAt).toLocaleDateString()
                                : visit.paidAt
                                  ? new Date(visit.paidAt).toLocaleDateString()
                                  : 'Settled'}
                            </td>
                          )}

                          <td style={{ textAlign: 'center' }}>
                            {tab === 'pending' ? (
                              <button
                                type="button"
                                className="btn btn-success"
                                style={{
                                  padding: '0.4rem 0.85rem',
                                  fontSize: '0.85rem',
                                  minHeight: '36px',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                  background: '#16a34a',
                                  borderColor: '#16a34a',
                                }}
                                onClick={() => handleMarkVisitSolved(item)}
                                title="Click to mark this job as solved"
                              >
                                ✓ Mark as Solved
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.35rem 0.7rem',
                                  fontSize: '0.8rem',
                                  minHeight: '32px',
                                  whiteSpace: 'nowrap',
                                }}
                                onClick={() => handleReopenVisit(item)}
                                title="Click to reopen as pending"
                              >
                                ↩ Reopen
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {filteredNotes.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                  🚩 Follow-up Notes ({filteredNotes.length})
                </div>
                <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  {tab === 'pending'
                    ? 'Click "Mark as Resolved" once the follow-up is completed.'
                    : 'Click "Reopen" if a follow-up note needs attention again.'}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {filteredNotes.map((n, idx) => {
                  const bus = n.businessId ? businessMap.get(n.businessId) : undefined;
                  const isLast = idx === filteredNotes.length - 1;
                  return (
                    <div
                      key={n.id}
                      style={{
                        padding: '0.9rem 1rem',
                        backgroundColor: tab === 'solved' ? '#f0fdf4' : '#fffbeb',
                        borderLeft:
                          tab === 'solved' ? '4px solid #16a34a' : '4px solid #f59e0b',
                        borderBottom: isLast ? 'none' : '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                      }}
                    >
                      <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            flexWrap: 'wrap',
                            marginBottom: '0.35rem',
                          }}
                        >
                          {n.dayId ? (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/day/${n.dayId}`, { state: { from: 'pending' } })
                              }
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                color: 'var(--primary)',
                                fontWeight: 700,
                                fontSize: '0.88rem',
                                cursor: 'pointer',
                                textDecoration: 'underline',
                              }}
                              title="Open Day Summary"
                            >
                              {n.date}
                            </button>
                          ) : (
                            <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>{n.date}</span>
                          )}
                          {bus ? (
                            <span
                              style={{
                                backgroundColor: '#e3f2fd',
                                color: 'var(--primary-dark)',
                                padding: '0.15rem 0.5rem',
                                borderRadius: '4px',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                              }}
                            >
                              📍 {bus.name}
                              {bus.suburb ? ` (${bus.suburb})` : ''}
                            </span>
                          ) : (
                            <span
                              style={{
                                backgroundColor: '#f1f5f9',
                                color: '#475569',
                                padding: '0.15rem 0.5rem',
                                borderRadius: '4px',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                              }}
                            >
                              General Follow-up
                            </span>
                          )}
                          {n.author && (
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              by {formatUserDisplayName(n.author, settings)}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: '0.93rem',
                            lineHeight: 1.5,
                            whiteSpace: 'pre-wrap',
                            color: tab === 'solved' ? '#475569' : 'var(--text)',
                          }}
                        >
                          {n.text}
                        </div>
                      </div>

                      <div style={{ flexShrink: 0 }}>
                        {tab === 'pending' ? (
                          <button
                            type="button"
                            className="btn btn-success"
                            style={{
                              padding: '0.4rem 0.85rem',
                              fontSize: '0.85rem',
                              minHeight: '36px',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                              background: '#16a34a',
                              borderColor: '#16a34a',
                            }}
                            onClick={() => handleResolveNote(n)}
                            title="Mark this follow-up note as resolved"
                          >
                            ✓ Mark as Resolved
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.35rem 0.7rem',
                              fontSize: '0.8rem',
                              minHeight: '32px',
                              whiteSpace: 'nowrap',
                            }}
                            onClick={() => handleReopenNote(n)}
                            title="Reopen this follow-up note"
                          >
                            ↩ Reopen
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
