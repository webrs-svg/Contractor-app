import React, { useState, useMemo } from 'react';
import { Business, RoundEntry } from '../../types';
import { BusinessJobGroup, groupEntriesByJob, parseIntervalFrequency } from '../../lib/rounds';

export interface OnRequestJobSelection {
  roundEntryId?: string;
  jobId?: string;
  jobDescription?: string;
  price?: number;
  frequency?: string;
  group?: string;
}

interface OnRequestModalProps {
  businesses: Business[];
  roundEntries?: RoundEntry[];
  onSelect: (businessId: string, jobSelection?: OnRequestJobSelection) => Promise<void>;
  onClose: () => void;
}

export const OnRequestModal: React.FC<OnRequestModalProps> = ({
  businesses,
  roundEntries,
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'onRequest' | 'all'>('onRequest');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [expandedBizId, setExpandedBizId] = useState<string | null>(null);

  const jobsByBusinessId = useMemo(() => {
    const map = new Map<string, BusinessJobGroup[]>();
    if (!roundEntries || roundEntries.length === 0) return map;

    const entriesByBiz = new Map<string, RoundEntry[]>();
    for (const e of roundEntries) {
      if (e.active === false || !e.businessId) continue;
      const list = entriesByBiz.get(e.businessId) || [];
      list.push(e);
      entriesByBiz.set(e.businessId, list);
    }

    for (const [bizId, entries] of entriesByBiz.entries()) {
      const jobs = groupEntriesByJob(entries).filter((j) => j.active !== false);
      if (jobs.length > 0) {
        map.set(bizId, jobs);
      }
    }
    return map;
  }, [roundEntries]);

  const onRequestBusinesses = useMemo(
    () => businesses.filter((b) => b.status === 'onRequest'),
    [businesses]
  );

  const activeBusinesses = useMemo(
    () => businesses.filter((b) => b.status === 'active'),
    [businesses]
  );

  const filteredBusinesses = useMemo(() => {
    const term = search.toLowerCase().trim();
    const source =
      tab === 'onRequest'
        ? onRequestBusinesses
        : [...onRequestBusinesses, ...activeBusinesses];

    let list = source;
    if (term) {
      list = source.filter((b) => {
        const name = (b.name || '').toLowerCase();
        const suburb = (b.suburb || '').toLowerCase();
        const street = (b.street || '').toLowerCase();
        const note = (b.statusNote || b.permanentNotes || '').toLowerCase();
        return (
          name.includes(term) ||
          suburb.includes(term) ||
          street.includes(term) ||
          note.includes(term)
        );
      });
    }

    // Sort: On-Request first, then alphabetically by name
    return list.slice().sort((a, b) => {
      if (a.status === 'onRequest' && b.status !== 'onRequest') return -1;
      if (a.status !== 'onRequest' && b.status === 'onRequest') return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [search, tab, onRequestBusinesses, activeBusinesses]);

  const handlePick = async (id: string, jobSelection?: OnRequestJobSelection) => {
    setAddingId(id);
    try {
      await onSelect(id, jobSelection);
      onClose();
    } catch (err: any) {
      console.error('Failed to add on-request visit:', err);
      alert(`Error adding visit from on-request list: ${err?.message || err}`);
    } finally {
      setAddingId(null);
    }
  };

  const toSelection = (job: BusinessJobGroup): OnRequestJobSelection => {
    const rep = job.entries.find((e) => e.active !== false) || job.entries[0];
    return {
      roundEntryId: rep?.id,
      ...(job.jobId ? { jobId: job.jobId } : {}),
      jobDescription: job.jobDescription,
      price: job.price,
      frequency: job.customInterval || job.frequency,
      ...(job.group ? { group: job.group } : {}),
    };
  };

  const handleRowClick = (b: Business) => {
    if (addingId) return;
    const jobs = jobsByBusinessId.get(b.id) || [];
    if (jobs.length >= 2) {
      setExpandedBizId((prev) => (prev === b.id ? null : b.id));
      return;
    }
    if (jobs.length === 1) {
      void handlePick(b.id, toSelection(jobs[0]));
      return;
    }
    void handlePick(b.id);
  };

  return (
    <div className="run-modal-overlay" onClick={onClose}>
      <div className="run-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="run-modal-header">
          <div>
            <h3 className="run-modal-title">Pick From On-Request List</h3>
            <div style={{ fontSize: '0.85rem', color: '#6c757d' }}>
              Select a business to add to today&apos;s run
            </div>
          </div>
          <button
            type="button"
            className="run-modal-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Tab switcher: On-Request vs All */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            marginBottom: '0.75rem',
          }}
        >
          <button
            type="button"
            className={`btn ${tab === 'onRequest' ? '' : 'btn-secondary'}`}
            style={{
              flex: 1,
              padding: '0.4rem 0.6rem',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
            onClick={() => setTab('onRequest')}
          >
            On-Request ({onRequestBusinesses.length})
          </button>
          <button
            type="button"
            className={`btn ${tab === 'all' ? '' : 'btn-secondary'}`}
            style={{
              flex: 1,
              padding: '0.4rem 0.6rem',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
            onClick={() => setTab('all')}
          >
            All Businesses ({onRequestBusinesses.length + activeBusinesses.length})
          </button>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <input
            type="text"
            className="run-input"
            placeholder="🔍 Search by name, suburb, or street..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>

        <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
          {filteredBusinesses.length === 0 ? (
            <div className="summary-empty-state">
              {tab === 'onRequest' && onRequestBusinesses.length === 0
                ? 'No on-request businesses found in database.'
                : 'No matching businesses found.'}
            </div>
          ) : (
            filteredBusinesses.map((b) => {
              const jobs = jobsByBusinessId.get(b.id) || [];
              const hasMultiJobs = jobs.length >= 2;
              const isExpanded = expandedBizId === b.id;

              return (
                <div key={b.id} style={{ borderBottom: '1px solid #edf2f7' }}>
                  <div
                    onClick={() => handleRowClick(b)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem',
                      cursor: addingId ? 'default' : 'pointer',
                      backgroundColor: addingId === b.id ? '#e8f5e9' : 'transparent',
                    }}
                  >
                    <div style={{ flex: 1, marginRight: '0.5rem' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.98rem', color: '#212529' }}>
                        {b.name}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#6c757d' }}>
                        {b.suburb || ''} {b.street ? `• ${b.street}` : ''}
                      </div>
                      {(b.statusNote || b.permanentNotes) && (
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: '#d97706',
                            marginTop: '0.15rem',
                            fontWeight: 500,
                          }}
                        >
                          📝 {b.statusNote || b.permanentNotes}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                      <span
                        className="badge"
                        style={{
                          background: b.status === 'onRequest' ? '#fff3e0' : '#e8f5e9',
                          color: b.status === 'onRequest' ? '#e65100' : '#2e7d32',
                        }}
                      >
                        {b.status === 'onRequest' ? 'On Request' : 'Active'}
                      </span>
                      <span className={`badge badge-${b.defaultPayment || 'cash'}`}>
                        {(b.defaultPayment || 'cash').toUpperCase()}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', marginLeft: '0.25rem' }}
                        disabled={addingId === b.id}
                      >
                        {addingId === b.id
                          ? 'Adding...'
                          : hasMultiJobs
                            ? isExpanded
                              ? '▲ Jobs'
                              : `▼ ${jobs.length} Jobs`
                            : '+ Add'}
                      </button>
                    </div>
                  </div>

                  {hasMultiJobs && isExpanded && (
                    <div
                      style={{
                        padding: '0 0.75rem 0.75rem 1.25rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                      }}
                    >
                      {jobs.map((job) => {
                        const isRebounding = Boolean(
                          parseIntervalFrequency(job.customInterval) ??
                            parseIntervalFrequency(job.frequency) ??
                            parseIntervalFrequency(job.extraInfo)
                        );
                        return (
                          <button
                            key={job.jobKey}
                            type="button"
                            onClick={() => void handlePick(b.id, toSelection(job))}
                            disabled={Boolean(addingId)}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.5rem 0.75rem',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              backgroundColor: '#f8fafc',
                              cursor: addingId ? 'default' : 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <div style={{ flex: 1 }}>
                              <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#0f172a' }}>
                                {job.jobDescription || 'Standard clean'}
                              </div>
                              <div style={{ fontSize: '0.76rem', color: isRebounding ? '#5b21b6' : '#475569' }}>
                                {isRebounding ? `⏱ ${job.customInterval || job.frequency}` : job.frequency || 'Scheduled'}
                                {job.lastDoneDate ? ` • Last: ${job.lastDoneDate}` : ''}
                              </div>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                              ${job.price.toFixed(2)}
                            </div>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          void handlePick(b.id, {
                            jobDescription: '',
                            price: 0,
                            frequency: 'On Request',
                          })
                        }
                        disabled={Boolean(addingId)}
                        style={{
                          padding: '0.45rem 0.75rem',
                          borderRadius: '8px',
                          border: '1px dashed #94a3b8',
                          backgroundColor: '#ffffff',
                          color: '#475569',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          textAlign: 'left',
                          cursor: addingId ? 'default' : 'pointer',
                        }}
                      >
                        + General / Other clean (not listed above)
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div style={{ marginTop: '1rem', textAlign: 'right' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: '44px', width: '100%' }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
