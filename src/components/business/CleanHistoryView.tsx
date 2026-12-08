import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { BusinessCleanRecord, NotDoneReason } from '../../types';
import { listBusinessCleanHistory } from '../../data/api';
import { ROUND_NAMES } from '../../lib/rounds';

interface CleanHistoryViewProps {
  businessId: string;
  businessName?: string;
  showTitle?: boolean;
  compact?: boolean;
  onViewDay?: (dayId: string) => void;
}

const REASON_LABELS: Record<NotDoneReason, string> = {
  closed: 'Shop Closed',
  askedNot: 'Asked Not To Clean',
  notDue: 'Not Due Yet',
  noTime: 'Ran Out Of Time',
  other: 'Other Reason',
};

const isRecordUnpaid = (r: BusinessCleanRecord) =>
  r.unpaid === true || (r.payment !== 'cash' && r.payment !== 'prepaid' && !r.paid);

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return 'Unknown Date';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-AU', {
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
    const dateObj = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    dateObj.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today.getTime() - dateObj.getTime()) / (1000 * 60 * 60 * 24));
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
  const [history, setHistory] = useState<BusinessCleanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'notDone'>('all');
  const [search, setSearch] = useState('');

  const loadHistory = async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const records = await listBusinessCleanHistory(businessId);
      setHistory(records);
    } catch (err) {
      console.error('Failed to load clean history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [businessId]);

  const handleDayClick = (dayId: string) => {
    if (onViewDay) {
      onViewDay(dayId);
    } else {
      navigate(`/day/${dayId}`);
    }
  };

  // Metrics
  const metrics = useMemo(() => {
    const doneList = history.filter((r) => r.status === 'done');
    const totalCleans = doneList.length;
    const lastDone = doneList.length > 0 ? doneList[0] : null;
    const totalBilled = doneList.reduce((sum, r) => sum + (r.amount || 0), 0);
    const unpaidList = doneList.filter(isRecordUnpaid);
    const totalUnpaid = unpaidList.reduce((sum, r) => sum + (r.amount || 0), 0);

    return {
      totalCleans,
      lastDoneDate: lastDone?.date || null,
      totalBilled,
      totalUnpaid,
    };
  }, [history]);

  // Filtered records
  const filteredRecords = useMemo(() => {
    return history.filter((r) => {
      if (statusFilter === 'done' && r.status !== 'done') return false;
      if (statusFilter === 'notDone' && r.status !== 'notDone') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchRound = (r.roundId || '').toLowerCase().includes(q);
        const matchGroup = (r.group || '').toLowerCase().includes(q);
        const matchNote = (r.note || '').toLowerCase().includes(q);
        const matchDoc = (r.docNumber || '').toLowerCase().includes(q);
        const matchPayment = (r.payment || '').toLowerCase().includes(q);
        const matchDate = (r.date || '').toLowerCase().includes(q);
        if (!matchRound && !matchGroup && !matchNote && !matchDoc && !matchPayment && !matchDate) {
          return false;
        }
      }
      return true;
    });
  }, [history, statusFilter, search]);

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
              {businessName ? `All cleans and visits recorded for ${businessName}.` : 'All cleans and visits recorded for this business.'}
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadHistory}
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

      {/* Summary KPI Cards */}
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
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Completed Cleans
          </span>
          <span style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text)', marginTop: '0.2rem' }}>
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
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Last Cleaned
          </span>
          <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text)', marginTop: '0.2rem' }}>
            {metrics.lastDoneDate ? formatDateDisplay(metrics.lastDoneDate) : 'Never'}
          </span>
          {metrics.lastDoneDate && (
            <span style={{ fontSize: '0.75rem', color: '#0369a1', fontWeight: 500, marginTop: '0.1rem' }}>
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
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Total Billed
          </span>
          <span style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--success)', marginTop: '0.2rem' }}>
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
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: metrics.totalUnpaid > 0 ? '#b45309' : 'var(--text-muted)', textTransform: 'uppercase' }}>
            Outstanding Unpaid
          </span>
          <span style={{ fontSize: '1.4rem', fontWeight: 700, color: metrics.totalUnpaid > 0 ? '#d97706' : 'var(--text-muted)', marginTop: '0.2rem' }}>
            ${metrics.totalUnpaid.toFixed(2)}
          </span>
          <span style={{ fontSize: '0.75rem', color: metrics.totalUnpaid > 0 ? '#b45309' : 'var(--text-muted)', marginTop: '0.1rem' }}>
            {metrics.totalUnpaid > 0 ? 'Pending payment' : 'All accounts settled'}
          </span>
        </div>
      </div>

      {/* Filters and Search Bar */}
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
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: statusFilter === 'all' ? 'var(--primary)' : 'white',
              color: statusFilter === 'all' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            All Visits ({history.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('done')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: statusFilter === 'done' ? 'var(--success)' : 'white',
              color: statusFilter === 'done' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            ✓ Done ({history.filter((r) => r.status === 'done').length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('notDone')}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '4px',
              fontSize: '0.8rem',
              fontWeight: 600,
              border: '1px solid var(--border)',
              backgroundColor: statusFilter === 'notDone' ? 'var(--warning)' : 'white',
              color: statusFilter === 'notDone' ? 'white' : 'var(--text)',
              cursor: 'pointer',
            }}
          >
            ✕ Skipped ({history.filter((r) => r.status === 'notDone').length})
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

      {/* History Items List */}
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
            {history.length === 0 ? 'No clean history recorded yet' : 'No matching records found'}
          </div>
          <p style={{ margin: 0, fontSize: '0.85rem' }}>
            {history.length === 0
              ? 'When this business is cleaned or visited during a daily run (Today\'s Run), the visit records will appear here.'
              : 'Try selecting a different filter or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {filteredRecords.map((record) => {
            const isDone = record.status === 'done';
            const isNotDone = record.status === 'notDone';
            const roundLabel = record.roundId && ROUND_NAMES[record.roundId] ? ROUND_NAMES[record.roundId] : record.roundId;

            return (
              <div
                key={record.id}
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
                {/* Header row: Date, Round, Status, Amount */}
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
                        {formatDateDisplay(record.date)}
                      </span>
                      {record.date && (
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)',
                            backgroundColor: '#f1f5f9',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '4px',
                          }}
                        >
                          {formatRelativeTime(record.date)}
                        </span>
                      )}

                      {record.roundId && (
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
                          {record.roundId}
                        </span>
                      )}

                      {record.isExtra && (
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
                    </div>

                    {record.group && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Group: <strong>{record.group}</strong>
                      </div>
                    )}
                  </div>

                  <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.2rem' }}>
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

                      <span style={{ fontSize: '1.15rem', fontWeight: 700, color: isDone ? 'var(--success)' : 'var(--text)' }}>
                        ${record.amount.toFixed(2)}
                      </span>
                    </div>

                    {isNotDone && record.notDoneReason && (
                      <span style={{ fontSize: '0.78rem', color: '#c2410c', fontWeight: 500 }}>
                        Reason: {REASON_LABELS[record.notDoneReason] || record.notDoneReason}
                      </span>
                    )}
                  </div>
                </div>

                {/* Badges row: Payment, Paid status, Doc number */}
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
                    💳 {record.payment}
                  </span>

                  {isDone && (
                    record.paid && !record.unpaid ? (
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
                    ) : isRecordUnpaid(record) ? (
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
                    ) : null
                  )}

                  {record.docNumber && (
                    <span
                      style={{
                        backgroundColor: '#e0f2fe',
                        color: '#0369a1',
                        padding: '0.15rem 0.45rem',
                        borderRadius: '4px',
                        fontWeight: 600,
                      }}
                      title={`${record.docType || 'Document'}: ${record.docNumber}`}
                    >
                      📄 {record.docNumber}
                      {record.emailStatus === 'sent' && ' (✉ Sent)'}
                      {record.emailStatus === 'error' && ' (✉ Error)'}
                    </span>
                  )}

                  {(record.frequency || record.jobDescription) && (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                      {record.frequency && (
                        <>
                          Freq: <strong>{record.frequency}</strong>
                        </>
                      )}
                      {record.frequency && record.jobDescription && ' • '}
                      {record.jobDescription && <strong>{record.jobDescription}</strong>}
                    </span>
                  )}
                </div>

                {/* Notes row if present */}
                {record.note && (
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
                    <strong>Note:</strong> {record.note}
                  </div>
                )}

                {/* Footer action row */}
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
                    {record.updatedBy ? `Updated by ${record.updatedBy}` : ''}
                  </span>

                  {record.dayId && (
                    <button
                      type="button"
                      onClick={() => handleDayClick(record.dayId)}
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
                      View Day Run ({record.dayId}) →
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
