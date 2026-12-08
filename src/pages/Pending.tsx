import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Day, Visit, Business, InvoiceProfile, Note } from '../types';
import {
  listPendingVisits,
  listSolvedVisits,
  markVisitSolved,
  markVisitUnpaid,
  listBusinesses,
  getSettings,
  viewVisitPdf,
  DEFAULT_INVOICE_PROFILE,
  PendingVisitItem,
  listNotes,
  resolveNote,
  updateNote,
} from '../data/api';
import { ROUND_NAMES } from '../lib/rounds';
import { round2 } from '../lib/totals';
import { exportPendingToExcel, PendingExportItem } from '../lib/export';
import '../components/run/run.css';

export const Pending: React.FC = () => {
  const navigate = useNavigate();

  const [tab, setTab] = useState<'pending' | 'solved'>('pending');
  const [pendingItems, setPendingItems] = useState<PendingVisitItem[]>([]);
  const [solvedItems, setSolvedItems] = useState<PendingVisitItem[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filters
  const [search, setSearch] = useState<string>('');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'dateDesc' | 'dateAsc' | 'amountDesc' | 'name'>('dateDesc');

  // Feedback notification state
  const [toast, setToast] = useState<{
    message: string;
    dayId?: string;
    visitId?: string;
    noteId?: string;
  } | null>(null);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const invoiceProfile: InvoiceProfile = useMemo(() => {
    return settings?.invoiceProfile
      ? { ...DEFAULT_INVOICE_PROFILE, ...settings.invoiceProfile }
      : DEFAULT_INVOICE_PROFILE;
  }, [settings]);

  // Load pending and solved jobs + follow-up notes
  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pending, solved, biz, set, followUpNotes] = await Promise.all([
        listPendingVisits(),
        listSolvedVisits(),
        listBusinesses(),
        getSettings(),
        listNotes({ followUpOnly: true }),
      ]);
      setPendingItems(pending);
      setSolvedItems(solved);
      setBusinesses(biz);
      setSettings(set);
      setNotes(followUpNotes);
    } catch (err: any) {
      console.error('Failed to load pending items:', err);
      setError(err?.message || 'Failed to load pending items');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Split standalone follow-up notes (excluding notes already linked to a visit in pending/solved jobs)
  const linkedVisitIds = useMemo(() => {
    const ids = new Set<string>();
    pendingItems.forEach((i) => ids.add(i.visit.id));
    solvedItems.forEach((i) => ids.add(i.visit.id));
    return ids;
  }, [pendingItems, solvedItems]);

  const linkedNoteIds = useMemo(() => {
    const ids = new Set<string>();
    pendingItems.forEach((i) => {
      if (i.visit.noteId) ids.add(i.visit.noteId);
    });
    solvedItems.forEach((i) => {
      if (i.visit.noteId) ids.add(i.visit.noteId);
    });
    return ids;
  }, [pendingItems, solvedItems]);

  const standaloneFollowUpNotes = useMemo(() => {
    return notes.filter((n) => {
      if (!n.followUp) return false;
      if (n.visitId && linkedVisitIds.has(n.visitId)) return false;
      if (linkedNoteIds.has(n.id)) return false;
      return true;
    });
  }, [notes, linkedVisitIds, linkedNoteIds]);

  const pendingNotes = useMemo(
    () => standaloneFollowUpNotes.filter((n) => !n.resolved),
    [standaloneFollowUpNotes]
  );

  const solvedNotes = useMemo(
    () => standaloneFollowUpNotes.filter((n) => n.resolved),
    [standaloneFollowUpNotes]
  );

  // Mark as solved with optimistic update & undo toast
  const handleSolve = async (item: PendingVisitItem) => {
    const { day, visit } = item;
    const now = Date.now();
    const updatedVisit: Visit = {
      ...visit,
      followUp: false,
      unpaid: false,
      paid: true,
      paidAt: now,
      solvedAt: now,
    };

    // Optimistically update lists (and linked follow-up note if present)
    setPendingItems((prev) => prev.filter((i) => !(i.day.id === day.id && i.visit.id === visit.id)));
    setSolvedItems((prev) => [{ day, visit: updatedVisit }, ...prev]);
    if (visit.noteId) {
      setNotes((prev) =>
        prev.map((n) => (n.id === visit.noteId ? { ...n, resolved: true } : n))
      );
    }

    setToast({
      message: `✓ Marked ${visit.name} ($${(typeof visit.amount === 'number' ? visit.amount : visit.price).toFixed(2)}) as Solved!`,
      dayId: day.id,
      visitId: visit.id,
    });

    try {
      await markVisitSolved(day.id, visit.id);
      if (visit.noteId) {
        await resolveNote(visit.noteId);
      }
    } catch (err: any) {
      console.error('Failed to mark visit as solved:', err);
      alert(`Error saving solved status: ${err?.message || err}`);
      loadData();
    }
  };

  // Undo / Reopen solved job
  const handleReopen = async (item: PendingVisitItem) => {
    const { day, visit } = item;
    const updatedVisit: Visit = {
      ...visit,
      followUp: true,
      solvedAt: undefined,
    };

    // Optimistically update lists (and linked follow-up note if present)
    setSolvedItems((prev) => prev.filter((i) => !(i.day.id === day.id && i.visit.id === visit.id)));
    setPendingItems((prev) => [{ day, visit: updatedVisit }, ...prev]);
    if (visit.noteId) {
      setNotes((prev) =>
        prev.map((n) => (n.id === visit.noteId ? { ...n, resolved: false } : n))
      );
    }
    setToast(null);

    try {
      await markVisitUnpaid(day.id, visit.id);
      if (visit.noteId) {
        await updateNote(visit.noteId, { resolved: false });
      }
    } catch (err: any) {
      console.error('Failed to reopen visit:', err);
      alert(`Error updating status: ${err?.message || err}`);
      loadData();
    }
  };

  // Mark standalone follow-up note as resolved with optimistic update & undo toast
  const handleResolveNote = async (note: Note) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, resolved: true } : n))
    );

    const busName = note.businessId ? businessMap.get(note.businessId)?.name : undefined;
    setToast({
      message: `✓ Resolved follow-up note${busName ? ` for ${busName}` : ''}!`,
      noteId: note.id,
    });

    try {
      await resolveNote(note.id);
    } catch (err: any) {
      console.error('Failed to resolve note:', err);
      alert(`Error resolving note: ${err?.message || err}`);
      loadData();
    }
  };

  // Reopen resolved follow-up note with optimistic update
  const handleReopenNote = async (note: Note) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, resolved: false } : n))
    );
    setToast(null);

    try {
      await updateNote(note.id, { resolved: false });
    } catch (err: any) {
      console.error('Failed to reopen note:', err);
      alert(`Error reopening note: ${err?.message || err}`);
      loadData();
    }
  };

  // View PDF Invoice/Receipt
  const handleViewPdf = async (item: PendingVisitItem) => {
    const bus = item.visit.businessId ? businessMap.get(item.visit.businessId) : undefined;
    try {
      await viewVisitPdf(item.day.date, item.visit, bus, invoiceProfile);
    } catch (err: any) {
      console.error('Failed to view PDF:', err);
      alert(`Could not open PDF: ${err?.message || err}`);
    }
  };

  // Filter & Sort items for the active sub-tab
  const currentList = tab === 'pending' ? pendingItems : solvedItems;

  const filteredItems = useMemo(() => {
    let result = [...currentList];

    // Method filter
    if (methodFilter !== 'all') {
      result = result.filter((i) => i.visit.payment === methodFilter);
    }

    // Search query
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((i) => {
        const name = (i.visit.name || '').toLowerCase();
        const bus = i.visit.businessId ? businessMap.get(i.visit.businessId) : undefined;
        const suburb = (bus?.suburb || '').toLowerCase();
        const note = (i.visit.note || '').toLowerCase();
        const doc = (i.visit.docNumber || '').toLowerCase();
        return name.includes(q) || suburb.includes(q) || note.includes(q) || doc.includes(q);
      });
    }

    // Sorting
    result.sort((a, b) => {
      if (sortBy === 'dateDesc') {
        return b.day.date.localeCompare(a.day.date);
      }
      if (sortBy === 'dateAsc') {
        return a.day.date.localeCompare(b.day.date);
      }
      if (sortBy === 'amountDesc') {
        const amtA = typeof a.visit.amount === 'number' ? a.visit.amount : a.visit.price;
        const amtB = typeof b.visit.amount === 'number' ? b.visit.amount : b.visit.price;
        return amtB - amtA;
      }
      if (sortBy === 'name') {
        return a.visit.name.localeCompare(b.visit.name);
      }
      return 0;
    });

    return result;
  }, [currentList, methodFilter, search, sortBy, businessMap]);

  // Filter & Sort follow-up notes for the active sub-tab
  const filteredNotes = useMemo(() => {
    const currentNotes = tab === 'pending' ? pendingNotes : solvedNotes;
    let result = [...currentNotes];

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((n) => {
        const bus = n.businessId ? businessMap.get(n.businessId) : undefined;
        const busName = (bus?.name || '').toLowerCase();
        const suburb = (bus?.suburb || '').toLowerCase();
        const text = (n.text || '').toLowerCase();
        const author = (n.author || '').toLowerCase();
        const date = (n.date || '').toLowerCase();
        return (
          busName.includes(q) ||
          suburb.includes(q) ||
          text.includes(q) ||
          author.includes(q) ||
          date.includes(q)
        );
      });
    }

    result.sort((a, b) => {
      if (sortBy === 'dateAsc') {
        return (a.date || '').localeCompare(b.date || '');
      }
      if (sortBy === 'name') {
        const nameA = (a.businessId ? businessMap.get(a.businessId)?.name : '') || '';
        const nameB = (b.businessId ? businessMap.get(b.businessId)?.name : '') || '';
        return nameA.localeCompare(nameB);
      }
      return (b.date || '').localeCompare(a.date || '');
    });

    return result;
  }, [tab, pendingNotes, solvedNotes, search, sortBy, businessMap]);

  const isVisitUnpaid = (v: Visit) =>
    v.unpaid === true || (v.paid === false && v.status === 'done');

  // Overall metric totals for pending unpaid jobs
  const pendingTotal = useMemo(() => {
    let total = 0;
    pendingItems.forEach((i) => {
      if (isVisitUnpaid(i.visit)) {
        total += typeof i.visit.amount === 'number' ? i.visit.amount : i.visit.price;
      }
    });
    return round2(total);
  }, [pendingItems]);

  const solvedTotal = useMemo(() => {
    let total = 0;
    solvedItems.forEach((i) => {
      total += typeof i.visit.amount === 'number' ? i.visit.amount : i.visit.price;
    });
    return round2(total);
  }, [solvedItems]);

  // Excel Export
  const handleExport = () => {
    try {
      const exportRows: PendingExportItem[] = filteredItems.map(({ day, visit }) => {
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

      const filename = tab === 'pending' ? 'pending-unpaid-jobs.xlsx' : 'solved-jobs.xlsx';
      exportPendingToExcel(exportRows, filename);
    } catch (err: any) {
      console.error('Export failed:', err);
      alert(`Export failed: ${err?.message || err}`);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '950px', paddingBottom: '4rem' }}>
      {/* Top Header */}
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
          <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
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
            disabled={filteredItems.length === 0}
            style={{ padding: '0.45rem 0.9rem', fontSize: '0.9rem' }}
          >
            📥 Export Jobs ({filteredItems.length})
          </button>
        </div>
      </div>

      {/* Undo Toast Notification */}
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
            {((toast.dayId && toast.visitId) || toast.noteId) && (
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
                    const target = solvedItems.find(
                      (i) => i.day.id === toast.dayId && i.visit.id === toast.visitId
                    );
                    if (target) handleReopen(target);
                  } else if (toast.noteId) {
                    const targetNote = notes.find((n) => n.id === toast.noteId);
                    if (targetNote) handleReopenNote(targetNote);
                  }
                }}
              >
                ↩ Undo
              </button>
            )}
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
        {/* Total Outstanding */}
        <div
          className="summary-card"
          style={{
            borderLeft: '4px solid #f59e0b',
            background:
              pendingTotal > 0 || pendingItems.length > 0 || pendingNotes.length > 0
                ? '#fffbeb'
                : '#ffffff',
          }}
        >
          <div className="summary-metric-title">Pending Follow-ups (Unpaid $)</div>
          <div
            className="summary-metric-value"
            style={{
              color:
                pendingTotal > 0 || pendingItems.length > 0 || pendingNotes.length > 0
                  ? '#b45309'
                  : '#15803d',
            }}
          >
            ${pendingTotal.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {pendingItems.length} {pendingItems.length === 1 ? 'job' : 'jobs'} •{' '}
            {pendingNotes.length}{' '}
            {pendingNotes.length === 1 ? 'follow-up note' : 'follow-up notes'} awaiting action
          </div>
        </div>

        {/* Recently Solved */}
        <div className="summary-card highlight-cash">
          <div className="summary-metric-title">✓ Solved / Resolved</div>
          <div className="summary-metric-value" style={{ color: 'var(--success, #2e7d32)' }}>
            ${solvedTotal.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {solvedItems.length} {solvedItems.length === 1 ? 'job' : 'jobs'} •{' '}
            {solvedNotes.length}{' '}
            {solvedNotes.length === 1 ? 'follow-up note' : 'follow-up notes'} completed
          </div>
        </div>
      </div>

      {/* Sub-tabs: Pending vs Solved */}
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
            {pendingItems.length + pendingNotes.length}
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
            {solvedItems.length + solvedNotes.length}
          </span>
        </button>
      </div>

      {/* Search and Filters Card */}
      <div className="card" style={{ marginBottom: '1rem', padding: '0.85rem 1rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
          {/* Search Box */}
          <div>
            <label
              htmlFor="pending-search"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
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

          {/* Payment Method Filter */}
          <div>
            <label
              htmlFor="pending-method-filter"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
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

          {/* Sort By */}
          <div>
            <label
              htmlFor="pending-sort-by"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
            >
              Sort By
            </label>
            <select
              id="pending-sort-by"
              className="run-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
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

      {/* Main Content List / Table */}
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
      ) : filteredItems.length === 0 && filteredNotes.length === 0 ? (
        <div className="card summary-empty-state" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
            {tab === 'pending' ? '🎉' : '📂'}
          </div>
          <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>
            {tab === 'pending'
              ? 'All caught up! No pending jobs or follow-up notes.'
              : 'No solved jobs or resolved follow-up notes yet.'}
          </h3>
          <p style={{ color: '#64748b', fontSize: '0.9rem', maxWidth: '460px', margin: '0 auto' }}>
            {tab === 'pending'
              ? 'Unpaid jobs, follow-up jobs, and follow-up notes from Today\'s Run, Day Summary, or Notes will appear here until marked solved or resolved.'
              : 'Jobs marked as solved and follow-up notes marked as resolved will be listed here for your records.'}
          </p>
        </div>
      ) : (
        <>
          {filteredItems.length > 0 && (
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
                  💼 {filteredItems.length} {filteredItems.length === 1 ? 'Follow-up / Unpaid Job' : 'Follow-up / Unpaid Jobs'}{' '}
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
                      <th>Date & Round</th>
                      <th>Customer / Business</th>
                      <th>Method</th>
                      <th>Doc #</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      {tab === 'solved' && <th>Solved Date</th>}
                      <th style={{ textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item) => {
                      const { day, visit } = item;
                      const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
                      const displayAmount =
                        typeof visit.amount === 'number' ? visit.amount : visit.price;

                      return (
                        <tr
                          key={`${day.id}_${visit.id}`}
                          style={{
                            backgroundColor: tab === 'solved' ? '#f0fdf4' : '#fffbeb',
                            transition: 'background-color 0.2s',
                          }}
                        >
                          {/* Date & Round Link */}
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              onClick={() => navigate(`/day/${day.id}`)}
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
                          </td>

                          {/* Customer / Business */}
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
                              <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 400, marginTop: '0.15rem' }}>
                                💬 {visit.note}
                              </div>
                            )}
                          </td>

                          {/* Payment Method Badge */}
                          <td>
                            <span className={`badge badge-${visit.payment || 'cash'}`}>
                              {(visit.payment || 'cash').toUpperCase()}
                            </span>
                          </td>

                          {/* Doc # / PDF */}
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

                          {/* Amount */}
                          <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '0.98rem' }}>
                            ${displayAmount.toFixed(2)}
                          </td>

                          {/* Solved Date if in Solved Tab */}
                          {tab === 'solved' && (
                            <td style={{ fontSize: '0.82rem', color: '#166534', fontWeight: 600 }}>
                              {visit.solvedAt
                                ? new Date(visit.solvedAt).toLocaleDateString()
                                : visit.paidAt
                                ? new Date(visit.paidAt).toLocaleDateString()
                                : 'Settled'}
                            </td>
                          )}

                          {/* Action Button: Solved vs Reopen */}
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
                                onClick={() => handleSolve(item)}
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
                                onClick={() => handleReopen(item)}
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
                {filteredNotes.map((note, idx) => {
                  const bus = note.businessId ? businessMap.get(note.businessId) : undefined;
                  const isLast = idx === filteredNotes.length - 1;

                  return (
                    <div
                      key={note.id}
                      style={{
                        padding: '0.9rem 1rem',
                        backgroundColor: tab === 'solved' ? '#f0fdf4' : '#fffbeb',
                        borderLeft: tab === 'solved' ? '4px solid #16a34a' : '4px solid #f59e0b',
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
                          {note.dayId ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/day/${note.dayId}`)}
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
                              {note.date}
                            </button>
                          ) : (
                            <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                              {note.date}
                            </span>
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

                          {note.author && (
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              by {note.author}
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
                          {note.text}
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
                            onClick={() => handleResolveNote(note)}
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
                            onClick={() => handleReopenNote(note)}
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
