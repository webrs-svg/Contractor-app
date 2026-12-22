import React, { useState } from 'react';
import { RoundId } from '../../types';
import { deleteBusinessJob, updateBusinessRounds } from '../../data/rounds';
import { FrequencyRoundSelect } from '../run/FrequencyRoundSelect';
import {
  BusinessJobGroup,
  formatFrequencyFromRounds,
  parseIntervalFrequency,
} from '../../lib/rounds';

export interface JobScheduleFormProps {
  businessId: string;
  initialJob?: BusinessJobGroup | null;
  defaultGroup?: string;
  defaultJobDescription?: string;
  defaultPrice?: number;
  defaultRoundIds?: RoundId[];
  currentRoundId?: RoundId;
  onSaved: () => void;
  onCancel: () => void;
  onDeleted?: () => void;
}

/**
 * Shared form for creating or editing a logical job's description, price, group,
 * extra info, and scheduled rounds/frequency using the same FrequencyRoundSelect
 * control and updateBusinessRounds save routine as the Rounds tab.
 */
export const JobScheduleForm: React.FC<JobScheduleFormProps> = ({
  businessId,
  initialJob,
  defaultGroup = '',
  defaultJobDescription = '',
  defaultPrice,
  defaultRoundIds,
  currentRoundId,
  onSaved,
  onCancel,
  onDeleted,
}) => {
  const [jobDescription, setJobDescription] = useState(
    initialJob?.jobDescription || defaultJobDescription || ''
  );
  const [price, setPrice] = useState(
    initialJob
      ? String(initialJob.price ?? 0)
      : defaultPrice !== undefined
      ? String(defaultPrice)
      : '0'
  );
  const [group, setGroup] = useState(initialJob?.group || defaultGroup || '');
  const [selectedRounds, setSelectedRounds] = useState<RoundId[]>(
    initialJob?.roundIds?.length ? initialJob.roundIds : defaultRoundIds || []
  );
  const [customInterval, setCustomInterval] = useState(initialJob?.customInterval || '');
  const [lastDoneDate, setLastDoneDate] = useState(initialJob?.lastDoneDate || '');
  const [extraInfo, setExtraInfo] = useState(initialJob?.extraInfo || '');
  const [active, setActive] = useState(initialJob ? initialJob.active : true);
  const [irregular, setIrregular] = useState(initialJob ? initialJob.irregular : false);
  const [schedulingMode, setSchedulingMode] = useState<'fixed' | 'interval'>(
    initialJob?.customInterval &&
      (parseIntervalFrequency(initialJob.customInterval) ||
        /^every\s+\d+/i.test(initialJob.customInterval.trim()))
      ? 'interval'
      : 'fixed'
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const busy = saving || deleting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRounds.length === 0) {
      alert('Please select at least one round/week for this job.');
      return;
    }
    if (schedulingMode === 'interval' && !parseIntervalFrequency(customInterval)) {
      alert('Please enter a valid interval number (1 or greater).');
      return;
    }

    try {
      setSaving(true);
      const frequencyDisplay = customInterval.trim()
        ? customInterval.trim()
        : formatFrequencyFromRounds(selectedRounds);

      await updateBusinessRounds({
        businessId,
        jobId: initialJob?.jobId,
        existingEntryIds: initialJob?.entries.map((ent) => ent.id),
        isNewJob: !initialJob,
        targetRoundIds: selectedRounds,
        entryTemplate: {
          price: Number(price) || 0,
          group: group.trim(),
          jobDescription: jobDescription.trim(),
          extraInfo: extraInfo.trim(),
          irregular,
          active,
          lastDoneDate,
        },
        frequencyDisplay,
      });
      onSaved();
    } catch (err) {
      console.error('Failed to save job schedule:', err);
      alert('Error saving job schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialJob) return;
    const label = initialJob.jobDescription || 'this job';
    if (!window.confirm(`Are you sure you want to delete "${label}" from all its scheduled rounds?`)) {
      return;
    }
    try {
      setDeleting(true);
      await deleteBusinessJob({
        businessId,
        jobId: initialJob.jobId,
        entryIds: initialJob.entries.map((ent) => ent.id),
      });
      onDeleted?.();
    } catch (err) {
      console.error('Failed to delete job:', err);
      alert('Error deleting job.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
            Job Description
          </label>
          <input
            type="text"
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="e.g. Outside/door, Office partitions in/out"
            disabled={busy}
            style={{
              width: '100%',
              padding: '0.6rem 0.8rem',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              fontSize: '0.95rem',
              minHeight: '44px',
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Price ($) *
            </label>
            <input
              type="number"
              step="any"
              min="0"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              disabled={busy}
              style={{
                width: '100%',
                padding: '0.6rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
                minHeight: '44px',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Group / Street Section
            </label>
            <input
              type="text"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              placeholder="e.g. Ropes Crossing"
              disabled={busy}
              style={{
                width: '100%',
                padding: '0.6rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
                minHeight: '44px',
              }}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
            Frequency / Scheduled Runs *
          </label>
          <FrequencyRoundSelect
            selectedRounds={selectedRounds}
            onChange={setSelectedRounds}
            disabled={busy}
            currentRoundId={currentRoundId}
            customInterval={customInterval}
            onCustomIntervalChange={setCustomInterval}
            lastDoneDate={lastDoneDate}
            onLastDoneDateChange={setLastDoneDate}
            onModeChange={setSchedulingMode}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
            Extra Info / Notes
          </label>
          <input
            type="text"
            value={extraInfo}
            onChange={(e) => setExtraInfo(e.target.value)}
            placeholder="e.g. Ask for manager, ladder needed"
            disabled={busy}
            style={{
              width: '100%',
              padding: '0.6rem 0.8rem',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              fontSize: '0.95rem',
              minHeight: '44px',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.15rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              disabled={busy}
            />
            Active on round(s)
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={irregular}
              onChange={(e) => setIrregular(e.target.checked)}
              disabled={busy}
            />
            Irregular clean
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
          {initialJob && onDeleted && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              style={{
                minHeight: '42px',
                padding: '0.5rem 0.85rem',
                background: 'transparent',
                color: '#dc2626',
                border: '1px solid #dc2626',
                borderRadius: '6px',
                cursor: 'pointer',
                marginRight: 'auto',
                fontWeight: 600,
                fontSize: '0.88rem',
              }}
            >
              {deleting ? 'Deleting...' : 'Delete Job'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={busy}
            style={{ minHeight: '42px' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-success"
            disabled={busy}
            style={{ minHeight: '42px', minWidth: '100px' }}
          >
            {saving ? 'Saving...' : initialJob ? 'Save Job' : 'Add Job'}
          </button>
        </div>
      </div>
    </form>
  );
};
