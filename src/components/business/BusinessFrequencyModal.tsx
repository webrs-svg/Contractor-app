import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Business, RoundEntry } from '../../types';
import { listRoundEntries } from '../../data/rounds';
import { BusinessJobGroup, groupEntriesByJob } from '../../lib/rounds';
import { JobScheduleForm } from './JobScheduleForm';

interface Props {
  business: Business;
  onClose: () => void;
}

/**
 * Edits a business's job(s) and scheduled rounds/frequencies using the same
 * FrequencyRoundSelect control and updateBusinessRounds save routine as the
 * Rounds tab, supporting multiple distinct jobs per business.
 */
export const BusinessFrequencyModal: React.FC<Props> = ({ business, onClose }) => {
  const [entries, setEntries] = useState<RoundEntry[]>([]);
  const [selectedJobKey, setSelectedJobKey] = useState<string>('new');
  const [loading, setLoading] = useState(true);

  const jobs = useMemo<BusinessJobGroup[]>(() => groupEntriesByJob(entries), [entries]);

  const loadEntries = useCallback(async (preferredKey?: string) => {
    setLoading(true);
    try {
      const list = await listRoundEntries(undefined, business.id);
      setEntries(list);
      const grouped = groupEntriesByJob(list);
      if (grouped.length === 0) {
        setSelectedJobKey('new');
      } else if (preferredKey && grouped.some((j) => j.jobKey === preferredKey)) {
        setSelectedJobKey(preferredKey);
      } else {
        setSelectedJobKey(grouped[0].jobKey);
      }
    } catch (err) {
      console.error('Failed to load business rounds:', err);
    } finally {
      setLoading(false);
    }
  }, [business.id]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const activeJob = useMemo(
    () => (selectedJobKey === 'new' ? null : jobs.find((j) => j.jobKey === selectedJobKey) || null),
    [jobs, selectedJobKey]
  );

  const handleDeleted = async () => {
    const list = await listRoundEntries(undefined, business.id);
    const remaining = groupEntriesByJob(list);
    if (remaining.length === 0) {
      onClose();
    } else {
      setEntries(list);
      setSelectedJobKey(remaining[0].jobKey);
    }
  };

  const defaultGroup = jobs[0]?.group || business.suburb || '';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0,0,0,0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'white',
          borderRadius: '10px',
          padding: '1.25rem',
          width: '100%',
          maxWidth: '520px',
          maxHeight: '90vh',
          overflowY: 'auto',
          margin: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Jobs &amp; Frequency – {business.name}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: '#f1f5f9',
              border: 'none',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontSize: '1rem',
              color: '#475569',
            }}
          >
            ✕
          </button>
        </div>

        {loading ? (
          <div style={{ color: 'var(--text-muted)', padding: '1rem 0' }}>Loading schedule...</div>
        ) : (
          <>
            {/* Job Selector Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
              {jobs.map((job, idx) => {
                const isSelected = selectedJobKey === job.jobKey;
                const label = job.jobDescription || (jobs.length > 1 ? `Job ${idx + 1}` : 'Standard Clean');
                return (
                  <button
                    key={job.jobKey}
                    type="button"
                    onClick={() => setSelectedJobKey(job.jobKey)}
                    style={{
                      padding: '0.4rem 0.7rem',
                      borderRadius: '6px',
                      border: isSelected ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                      backgroundColor: isSelected ? '#eff6ff' : '#f8fafc',
                      color: isSelected ? '#1d4ed8' : '#334155',
                      fontSize: '0.82rem',
                      fontWeight: isSelected ? 700 : 500,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    <span>{label}</span>
                    <span style={{ color: '#15803d', fontWeight: 700 }}>${job.price}</span>
                    {!job.active && (
                      <span style={{ fontSize: '0.7rem', color: '#64748b' }}>(Inactive)</span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setSelectedJobKey('new')}
                style={{
                  padding: '0.4rem 0.7rem',
                  borderRadius: '6px',
                  border: selectedJobKey === 'new' ? '1.5px solid #047857' : '1px dashed #94a3b8',
                  backgroundColor: selectedJobKey === 'new' ? '#ecfdf5' : 'white',
                  color: selectedJobKey === 'new' ? '#047857' : '#475569',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                + Add Job
              </button>
            </div>

            {selectedJobKey === 'new' && jobs.length > 0 && (
              <div
                style={{
                  fontSize: '0.8rem',
                  color: '#0369a1',
                  backgroundColor: '#f0f9ff',
                  border: '1px solid #bae6fd',
                  borderRadius: '6px',
                  padding: '0.45rem 0.65rem',
                }}
              >
                Adding a separate scheduled job for <strong>{business.name}</strong> (existing jobs will stay intact).
              </div>
            )}

            <JobScheduleForm
              key={selectedJobKey}
              businessId={business.id}
              initialJob={activeJob}
              defaultGroup={defaultGroup}
              onSaved={onClose}
              onCancel={onClose}
              onDeleted={activeJob ? () => void handleDeleted() : undefined}
            />
          </>
        )}
      </div>
    </div>
  );
};
