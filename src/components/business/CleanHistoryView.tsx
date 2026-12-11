import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser } from '../../context/UserContext';
import { listBusinessCleanHistory, setVisitPaidWithSync } from '../../data/api';
import { ROUND_NAMES } from '../../lib/rounds';
import {
  formatUserDisplayName,
  isSoloAdminMode,
  normalizeEmail,
  resolveDayContractorEmail,
  resolveDayContractorName,
} from '../../lib/users';
import { BusinessCleanRecord, NotDoneReason } from '../../types';

export interface CleanHistoryViewProps {
  businessId: string;
  businessName?: string;
  showTitle?: boolean;
  compact?: boolean;
  onViewDay?: (dayId: string) => void;
}

const NOT_DONE_REASON_LABELS: Record<NotDoneReason, string> = {
  closed: 'Shop Closed',
  askedNot: 'Asked Not To Clean',
  notDue: 'Not Due Yet',
  noTime: 'Ran Out Of Time',
  other: 'Other Reason',
};

const isUnpaid = (record: BusinessCleanRecord): boolean =>
  record.unpaid === true ||
  (record.payment !== 'cash' && record.payment !== 'prepaid' && !record.paid);

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return 'Unknown Date';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-AU', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function formatRelativeTime(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return '';
    const dt = new Date(y, m - 1, d);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    dt.setHours(0, 0, 0, 0);
    const diffDays = Math.round((now.getTime() - dt.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 0) return `In ${Math.abs(diffDays)} days`;
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 14) return '1 week ago';
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    if (diffDays < 60) return '1 month ago';
    if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
    const years = Math.floor(diffDays / 365);
    return `${years} year${years > 1 ? 's' : ''} ago`;
  } catch {
    return '';
  }
}

export const CleanHistoryView: React.FC<CleanHistoryViewProps> = ({
  businessId,
  businessName,
  showTitle = true,
  compact = false,
  onViewDay,
}) => {
  const navigate = useNavigate();
  const { email, isAdmin, settings } = useCurrentUser();
  const soloMode = useMemo(() => isSoloAdminMode(settings), [settings]);
  const currentUserEmail = normalizeEmail(email);

  const [records, setRecords] = useState<BusinessCleanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'all' | 'done' | 'notDone' | 'unpaid'>('all');
  const [search, setSearch] = useState('');
  const [updatingIds, setUpdatingIds] = useState<Record<string, boolean>>({});
  const [markingAllPaid, setMarkingAllPaid] = useState(false);

  const fetchHistory = async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await listBusinessCleanHistory(businessId);
      setRecords(list);
    } catch (err) {
      console.error('Failed to load clean history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [businessId]);

  const handleOpenDay = (dayId: string) => {
    if (onViewDay) {
      onViewDay(dayId);
    } else {
      navigate(`/day/${dayId}`, { state: { from: 'business' } });
    }
  };

  const metrics = useMemo(() => {
    const doneRecords = records.filter((r) => r.status === 'done');
    const totalCleans = doneRecords.length;
    const latestDone = doneRecords.length > 0 ? doneRecords[0] : null;
    const totalBilled = doneRecords.reduce((sum, r) => sum + (r.amount || 0), 0);
    const unpaidRecords = doneRecords.filter(isUnpaid);
    const manageableUnpaidCount = unpaidRecords.filter((r) => {
      if (!r.dayId) return false;
      if (isAdmin) return true;
      const owner = resolveDayContractorEmail({ id: r.dayId, contractorEmail: r.contractorEmail }, settings);
      return Boolean(currentUserEmail && owner === currentUserEmail);
    }).length;
    const totalUnpaid = unpaidRecords.reduce((sum, r) => sum + (r.amount || 0), 0);
    return {
      totalCleans,
      lastDoneDate: latestDone?.date || null,
      totalBilled,
      totalUnpaid,
      unpaidCount: unpaidRecords.length,
      manageableUnpaidCount,
    };
  }, [records, isAdmin, currentUserEmail, settings]);

  const handleTogglePaid = async (record: BusinessCleanRecord, nextPaid: boolean) => {
    if (!record.dayId) return;
    const now = Date.now();
    setUpdatingIds((prev) => ({ ...prev, [record.id]: true }));
    setRecords((prev) =>
      prev.map((item) =>
        item.id === record.id && item.dayId === record.dayId
          ? {
              ...item,
              paid: nextPaid,
              unpaid: !nextPaid,
              paidAt: nextPaid ? now : undefined,
            }
          : item
      )
    );
    try {
      await setVisitPaidWithSync(record.dayId, record, nextPaid, 'history');
    } catch (err: unknown) {
      console.error('Failed to update paid status:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating payment status: ${message || err}`);
      await fetchHistory();
    } finally {
      setUpdatingIds((prev) => {
        const next = { ...prev };
        delete next[record.id];
        return next;
      });
    }
  };

  const handleMarkAllPaid = async () => {
    const targets = records.filter((r) => {
      if (!(r.status === 'done' && isUnpaid(r) && r.dayId)) return false;
      if (isAdmin) return true;
      const owner = resolveDayContractorEmail({ id: r.dayId, contractorEmail: r.contractorEmail }, settings);
      return Boolean(currentUserEmail && owner === currentUserEmail);
    });
    if (targets.length === 0) return;

    const total = targets.reduce((sum, r) => sum + (r.amount || 0), 0);
    if (
      !window.confirm(
        `Mark all ${targets.length} unpaid visit${targets.length === 1 ? '' : 's'} totaling $${total.toFixed(2)} as paid?`
      )
    ) {
      return;
    }

    const now = Date.now();
    const targetKeys = new Set(targets.map((t) => `${t.dayId}:${t.id}`));
    setMarkingAllPaid(true);
    setRecords((prev) =>
      prev.map((item) =>
        targetKeys.has(`${item.dayId}:${item.id}`)
          ? {
              ...item,
              paid: true,
              unpaid: false,
              paidAt: now,
            }
          : item
      )
    );
    try {
      await Promise.all(targets.map((r) => setVisitPaidWithSync(r.dayId, r, true, 'history')));
    } catch (err: unknown) {
      console.error('Failed to mark all unpaid visits as paid:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error marking visits as paid: ${message || err}`);
      await fetchHistory();
    } finally {
      setMarkingAllPaid(false);
    }
  };

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filterStatus === 'done' && r.status !== 'done') return false;
      if (filterStatus === 'unpaid' && !(r.status === 'done' && isUnpaid(r))) return false;
      if (filterStatus === 'notDone' && r.status !== 'notDone') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchRound = (r.roundId || '').toLowerCase().includes(q);
        const matchGroup = (r.group || '').toLowerCase().includes(q);
        const matchNote = (r.note || '').toLowerCase().includes(q);
        const matchDoc = (r.docNumber || '').toLowerCase().includes(q);
        const matchPay = (r.payment || '').toLowerCase().includes(q);
        const matchDate = (r.date || '').toLowerCase().includes(q);
        const owner = resolveDayContractorEmail({ id: r.dayId, contractorEmail: r.contractorEmail }, settings);
        const isOwn = Boolean(currentUserEmail && owner === currentUserEmail);
        const showContractor = isAdmin && !soloMode || !isOwn;
        const matchContractor = showContractor
          ? resolveDayContractorName(
              { id: r.dayId, contractorEmail: r.contractorEmail, contractorName: r.contractorName },
              settings
            )
              .toLowerCase()
              .includes(q)
          : false;
        if (!matchRound && !matchGroup && !matchNote && !matchDoc && !matchPay && !matchDate && !matchContractor) {
          return false;
        }
      }
      return true;
    });
  }, [records, filterStatus, search, isAdmin, currentUserEmail, soloMode, settings]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {showTitle && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
            borderBottom: '1px solid var(--border)',
            paddingBottom: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: '1.2rem', margin: 0 }}>History of Cleans</h3>
              <span
                style={{
                  backgroundColor: '#e3f2fd',
                  color: '#0d47a1',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '12px',
                }}
              >
                {metrics.totalCleans} clean{metrics.totalCleans === 1 ? '' : 's'}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {businessName
                ? `All cleans and visits recorded for ${businessName}.`
                : 'All cleans and visits recorded for this business.'}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchHistory}
            disabled={loading}
            style={{
              minHeight: '36px',
              padding: '0.35rem 0.75rem',
              fontSize: '0.85rem',
              gap: '0.35rem',
            }}
            title="Refresh history"
          >
            <span>🔄</span> {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      )}

      {/* Metrics Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
            }}
          >
            Completed Cleans
          </span>
          <span
            style={{
              fontSize: '1.4rem',
              fontWeight: 700,
              color: 'var(--text)',
              marginTop: '0.2rem',
            }}
          >
            {metrics.totalCleans}
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
            All-time done
          </span>
        </div>

        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
            }}
          >
            Last Cleaned
          </span>
          <span
            style={{
              fontSize: '1rem',
              fontWeight: 700,
              color: 'var(--text)',
              marginTop: '0.2rem',
            }}
          >
            {metrics.lastDoneDate ? formatDateDisplay(metrics.lastDoneDate) : 'Never'}
          </span>
          {metrics.lastDoneDate && (
            <span
              style={{
                fontSize: '0.75rem',
                color: '#0369a1',
                fontWeight: 500,
                marginTop: '0.1rem',
              }}
            >
              {formatRelativeTime(metrics.lastDoneDate)}
            </span>
          )}
        </div>

        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
            }}
          >
            Total Billed
          </span>
          <span
            style={{
              fontSize: '1.4rem',
              fontWeight: 700,
              color: 'var(--success)',
              marginTop: '0.2rem',
            }}
          >
            ${metrics.totalBilled.toFixed(2)}
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
            From completed cleans
          </span>
        </div>

        <div
          style={{
            backgroundColor: metrics.totalUnpaid > 0 ? '#fffbeb' : '#f8fafc',
            border: `1px solid ${metrics.totalUnpaid > 0 ? '#fde68a' : 'var(--border)'}`,
            borderRadius: '6px',
            padding: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: metrics.totalUnpaid > 0 ? '#b45309' : 'var(--text-muted)',
              textTransform: 'uppercase',
            }}
          >
            Outstanding Unpaid
          </span>
          <span
            style={{
              fontSize: '1.4rem',
              fontWeight: 700,
              color: metrics.totalUnpaid > 0 ? '#d97706' : 'var(--text-muted)',
              marginTop: '0.2rem',
            }}
          >
            ${metrics.totalUnpaid.toFixed(2)}
          </span>
          <span
            style={{
              fontSize: '0.75rem',
              color: metrics.totalUnpaid > 0 ? '#b45309' : 'var(--text-muted)',
              marginTop: '0.1rem',
            }}
          >
            {metrics.totalUnpaid > 0 ? 'Pending payment' : 'All accounts settled'}
          </span>
          {metrics.manageableUnpaidCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllPaid}
              disabled={markingAllPaid || loading}
              style={{
                marginTop: '0.45rem',
                alignSelf: 'flex-start',
                backgroundColor: '#16a34a',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                padding: '0.28rem 0.6rem',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: markingAllPaid || loading ? 'not-allowed' : 'pointer',
                opacity: markingAllPaid || loading ? 0.65 : 1,
              }}
            >
              {markingAllPaid ? 'Saving...' : '✓ Mark All Paid'}
            </button>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setFilterStatus('all')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: filterStatus === 'all' ? 'var(--primary)' : 'white',
              color: filterStatus === 'all' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            All ({records.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('done')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: filterStatus === 'done' ? 'var(--success)' : 'white',
              color: filterStatus === 'done' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            ✓ Done ({records.filter((r) => r.status === 'done').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('unpaid')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: filterStatus === 'unpaid' ? '#d97706' : 'white',
              color: filterStatus === 'unpaid' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            ⚠ Unpaid ({metrics.unpaidCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('notDone')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: filterStatus === 'notDone' ? 'var(--warning)' : 'white',
              color: filterStatus === 'notDone' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            ✕ Skipped ({records.filter((r) => r.status === 'notDone').length})
          </button>
        </div>
        <input
          type="text"
          placeholder="Search round, note, invoice..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            padding: '0.35rem 0.65rem',
            borderRadius: '4px',
            border: '1px solid var(--border)',
            fontSize: '0.8rem',
            minWidth: '180px',
            flex: '1 1 auto',
            maxWidth: '260px',
          }}
        />
      </div>

      {/* Records List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
          Loading clean history...
        </div>
      ) : filteredRecords.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '2.5rem 1rem',
            border: '1px dashed var(--border)',
            borderRadius: '8px',
            backgroundColor: '#fafafa',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text)' }}>
            {records.length === 0 ? 'No clean history recorded yet' : 'No matching records found'}
          </div>
          <p style={{ margin: 0, fontSize: '0.85rem' }}>
            {records.length === 0
              ? "When this business is cleaned or visited during a daily run (Today's Run), the visit records will appear here."
              : 'Try selecting a different filter or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {filteredRecords.map((rec) => {
            const isDone = rec.status === 'done';
            const isNotDone = rec.status === 'notDone';
            const roundLabel = rec.roundId && ROUND_NAMES[rec.roundId] ? ROUND_NAMES[rec.roundId] : rec.roundId;
            const ownerEmail = resolveDayContractorEmail(
              { id: rec.dayId, contractorEmail: rec.contractorEmail },
              settings
            );
            const isOwn = Boolean(currentUserEmail && ownerEmail === currentUserEmail);
            const canManage = isAdmin || isOwn;
            const contractorName = resolveDayContractorName(
              {
                id: rec.dayId,
                contractorEmail: rec.contractorEmail,
                contractorName: rec.contractorName,
              },
              settings
            );
            const showContractor = (isAdmin && !soloMode) || !isOwn;

            return (
              <div
                key={rec.id}
                style={{
                  border: '1px solid var(--border)',
                  borderLeft: `4px solid ${isDone ? 'var(--success)' : isNotDone ? 'var(--warning)' : '#9e9e9e'}`,
                  borderRadius: '6px',
                  padding: compact ? '0.6rem 0.75rem' : '0.85rem',
                  backgroundColor: 'white',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                }}
              >
                {/* Row Header */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text)' }}>
                        {formatDateDisplay(rec.date)}
                      </span>
                      {rec.date && (
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)',
                            backgroundColor: '#f1f5f9',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '4px',
                          }}
                        >
                          {formatRelativeTime(rec.date)}
                        </span>
                      )}
                      {rec.roundId && (
                        <span
                          style={{
                            backgroundColor: '#e3f2fd',
                            color: '#0d47a1',
                            fontWeight: 600,
                            fontSize: '0.75rem',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                          }}
                          title={roundLabel}
                        >
                          {rec.roundId}
                        </span>
                      )}
                      {rec.isExtra && (
                        <span
                          style={{
                            backgroundColor: '#fef3c7',
                            color: '#92400e',
                            fontWeight: 600,
                            fontSize: '0.72rem',
                            padding: '0.1rem 0.4rem',
                            borderRadius: '4px',
                          }}
                        >
                          Extra Job
                        </span>
                      )}
                      {showContractor && (
                        <span
                          style={{
                            backgroundColor: '#ede9fe',
                            color: '#5b21b6',
                            fontWeight: 600,
                            fontSize: '0.72rem',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '999px',
                          }}
                        >
                          {isAdmin ? `👷 ${contractorName}` : `👷 Done by ${contractorName}`}
                        </span>
                      )}
                    </div>
                    {rec.group && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Group: <strong>{rec.group}</strong>
                      </div>
                    )}
                  </div>

                  {/* Right Status & Price */}
                  <div
                    style={{
                      textAlign: 'right',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      gap: '0.2rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {isDone ? (
                        <span
                          style={{
                            backgroundColor: '#dcfce7',
                            color: '#15803d',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                          }}
                        >
                          ✓ Done
                        </span>
                      ) : isNotDone ? (
                        <span
                          style={{
                            backgroundColor: '#ffedd5',
                            color: '#c2410c',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                          }}
                        >
                          ✕ Not Done
                        </span>
                      ) : (
                        <span
                          style={{
                            backgroundColor: '#f3f4f6',
                            color: '#4b5563',
                            fontWeight: 600,
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                          }}
                        >
                          Pending
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: '1.15rem',
                          fontWeight: 700,
                          color: isDone ? 'var(--success)' : 'var(--text)',
                        }}
                      >
                        ${rec.amount.toFixed(2)}
                      </span>
                    </div>
                    {isNotDone && rec.notDoneReason && (
                      <span style={{ fontSize: '0.78rem', color: '#c2410c', fontWeight: 500 }}>
                        Reason: {NOT_DONE_REASON_LABELS[rec.notDoneReason] || rec.notDoneReason}
                      </span>
                    )}
                  </div>
                </div>

                {/* Metadata Badges */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.8rem',
                  }}
                >
                  <span
                    style={{
                      textTransform: 'capitalize',
                      backgroundColor: '#f3f4f6',
                      color: '#374151',
                      padding: '0.15rem 0.45rem',
                      borderRadius: '4px',
                      fontWeight: 500,
                    }}
                  >
                    💳 {rec.payment}
                  </span>

                  {isDone &&
                    (rec.paid && !rec.unpaid ? (
                      <>
                        <span
                          style={{
                            backgroundColor: '#dcfce7',
                            color: '#166534',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            fontWeight: 600,
                          }}
                        >
                          ✓ Paid
                        </span>
                        {rec.dayId && canManage && (
                          <button
                            type="button"
                            onClick={() => handleTogglePaid(rec, false)}
                            disabled={Boolean(updatingIds[rec.id]) || markingAllPaid}
                            style={{
                              backgroundColor: 'white',
                              color: '#475569',
                              border: '1px solid var(--border)',
                              borderRadius: '4px',
                              padding: '0.15rem 0.45rem',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: updatingIds[rec.id] || markingAllPaid ? 'not-allowed' : 'pointer',
                              opacity: updatingIds[rec.id] || markingAllPaid ? 0.6 : 1,
                            }}
                            title="Revert paid status back to unpaid"
                          >
                            Mark Unpaid
                          </button>
                        )}
                      </>
                    ) : isUnpaid(rec) ? (
                      <>
                        <span
                          style={{
                            backgroundColor: '#fef3c7',
                            color: '#92400e',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            fontWeight: 600,
                          }}
                        >
                          ⚠ Unpaid
                        </span>
                        {rec.dayId && canManage && (
                          <button
                            type="button"
                            onClick={() => handleTogglePaid(rec, true)}
                            disabled={Boolean(updatingIds[rec.id]) || markingAllPaid}
                            style={{
                              backgroundColor: '#16a34a',
                              color: 'white',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '0.15rem 0.5rem',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: updatingIds[rec.id] || markingAllPaid ? 'not-allowed' : 'pointer',
                              opacity: updatingIds[rec.id] || markingAllPaid ? 0.6 : 1,
                            }}
                            title="Mark this visit as paid"
                          >
                            ✓ Mark Paid
                          </button>
                        )}
                      </>
                    ) : null)}

                  {rec.docNumber && (
                    <span
                      style={{
                        backgroundColor: '#e0f2fe',
                        color: '#0369a1',
                        padding: '0.15rem 0.45rem',
                        borderRadius: '4px',
                        fontWeight: 600,
                      }}
                      title={`${rec.docType || 'Document'}: ${rec.docNumber}`}
                    >
                      📄 {rec.docNumber}
                      {rec.emailStatus === 'sent' && ' (✉ Sent)'}
                      {rec.emailStatus === 'error' && ' (✉ Error)'}
                    </span>
                  )}

                  {(rec.frequency || rec.jobDescription) && (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                      {rec.frequency && (
                        <>
                          Freq: <strong>{rec.frequency}</strong>
                        </>
                      )}
                      {rec.frequency && rec.jobDescription && ' • '}
                      {rec.jobDescription && <strong>{rec.jobDescription}</strong>}
                    </span>
                  )}
                </div>

                {/* Note Box */}
                {rec.note && (
                  <div
                    style={{
                      backgroundColor: '#f8fafc',
                      borderLeft: '3px solid #94a3b8',
                      padding: '0.35rem 0.6rem',
                      fontSize: '0.82rem',
                      color: '#334155',
                      borderRadius: '0 4px 4px 0',
                    }}
                  >
                    <strong>Note:</strong> {rec.note}
                  </div>
                )}

                {/* Footer & Deep-Link */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderTop: '1px solid #f1f5f9',
                    paddingTop: '0.4rem',
                    fontSize: '0.78rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>
                    {canManage && rec.updatedBy
                      ? `Updated by ${formatUserDisplayName(rec.updatedBy, settings)}`
                      : ''}
                  </span>
                  {rec.dayId && canManage && (
                    <button
                      type="button"
                      onClick={() => handleOpenDay(rec.dayId)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary)',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: '0.1rem 0.3rem',
                        fontSize: '0.8rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                      }}
                    >
                      View Day Run ({rec.dayId}) →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
