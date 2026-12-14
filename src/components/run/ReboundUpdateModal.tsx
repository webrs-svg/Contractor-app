import React, { useState } from 'react';
import { ReboundingJobMatch } from '../../lib/rounds';

interface ReboundUpdateModalProps {
  visitName: string;
  visitDate: string;
  matches: ReboundingJobMatch[];
  onConfirmUpdate: (match: ReboundingJobMatch) => Promise<void>;
  onSkip: () => void;
}

export const ReboundUpdateModal: React.FC<ReboundUpdateModalProps> = ({
  visitName,
  visitDate,
  matches,
  onConfirmUpdate,
  onSkip,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [saving, setSaving] = useState<boolean>(false);

  const selected = matches[selectedIndex] || matches[0];
  if (!selected) return null;

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await onConfirmUpdate(selected);
    } catch (err: unknown) {
      console.error('Failed to update rebound date:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating rebound date: ${message || err}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="run-modal-overlay" onClick={() => !saving && onSkip()}>
      <div className="run-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="run-modal-header">
          <div>
            <h3 className="run-modal-title">⏱ Update Next Rebound Date?</h3>
            <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.2rem' }}>
              &quot;{visitName}&quot; was completed out of schedule on <strong>{visitDate}</strong>.
            </div>
          </div>
          <button
            type="button"
            className="run-modal-close-btn"
            onClick={onSkip}
            disabled={saving}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {matches.length > 1 && (
          <div style={{ marginBottom: '0.9rem' }}>
            <div
              style={{
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#475569',
                marginBottom: '0.4rem',
              }}
            >
              Multiple rebounding jobs matched — choose which one to update:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {matches.map((m, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <button
                    key={m.representativeEntryId}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    style={{
                      textAlign: 'left',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '8px',
                      border: isSelected ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
                      {m.business.name}
                      {m.job.jobDescription ? ` — ${m.job.jobDescription}` : ''}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '0.1rem' }}>
                      ⏱ {m.frequency}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          style={{
            padding: '0.85rem',
            borderRadius: '8px',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            marginBottom: '0.9rem',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#0f172a' }}>
            {selected.business.name}
          </div>
          {selected.job.jobDescription && (
            <div style={{ fontSize: '0.86rem', color: '#334155', marginTop: '0.15rem' }}>
              {selected.job.jobDescription}
            </div>
          )}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.4rem',
              alignItems: 'center',
              marginTop: '0.45rem',
            }}
          >
            <span
              className="badge"
              style={{
                background: '#ede9fe',
                color: '#5b21b6',
                border: '1px solid #ddd6fe',
                fontWeight: 600,
              }}
            >
              ⏱ {selected.frequency}
            </span>
            {selected.pinnedScheduleLabel && (
              <span style={{ fontSize: '0.78rem', color: '#475569' }}>
                📅 Schedule stays pinned to {selected.pinnedScheduleLabel}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '1.15rem' }}>
          <div
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '8px',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#92400e' }}>
              If kept as-is (No)
            </div>
            <div style={{ fontSize: '0.85rem', color: '#78350f', marginTop: '0.2rem' }}>
              Last done: <strong>{selected.currentLastDoneDate || 'Not set'}</strong> → Next due:{' '}
              <strong>
                {selected.currentNextDue
                  ? `${selected.currentNextDue.label} (${selected.currentNextDue.date})`
                  : 'Current schedule'}
              </strong>
            </div>
          </div>

          <div
            style={{
              padding: '0.7rem 0.85rem',
              borderRadius: '8px',
              backgroundColor: '#f0fdf4',
              border: '1px solid #bbf7d0',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#166534' }}>
              If updated to {visitDate} (Yes)
            </div>
            <div style={{ fontSize: '0.85rem', color: '#14532d', marginTop: '0.2rem' }}>
              Last done: <strong>{visitDate}</strong> → Next due:{' '}
              <strong>
                {selected.updatedNextDue
                  ? `${selected.updatedNextDue.label} (${selected.updatedNextDue.date})`
                  : 'Calculated from today'}
              </strong>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1, minHeight: '46px' }}
            onClick={onSkip}
            disabled={saving}
          >
            No, Keep Current
          </button>
          <button
            type="button"
            className="btn btn-success"
            style={{ flex: 1.3, minHeight: '46px' }}
            onClick={handleConfirm}
            disabled={saving}
          >
            {saving ? 'Updating...' : 'Yes, Update Rebound Date'}
          </button>
        </div>
      </div>
    </div>
  );
};
