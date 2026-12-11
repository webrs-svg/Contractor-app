import React, { useState } from 'react';
import { ALL_ROUND_IDS, ROUND_NAMES } from '../../lib/rounds';
import { computeDurationEndDate, getTodayIsoDate } from '../../lib/users';
import { LeavePeriod, RoundAssignment, RoundId } from '../../types';

export const DEFAULT_ROUND_ASSIGNMENT: RoundAssignment = {
  allRounds: true,
  roundIds: [...ALL_ROUND_IDS],
};

export interface RoundAssignmentEditorProps {
  value?: RoundAssignment;
  onChange: (next: RoundAssignment) => void;
  overlapsByRound?: Map<RoundId, string[]>;
  leavePeriod?: LeavePeriod;
  onLeavePeriodChange?: (next: LeavePeriod | undefined) => void;
  compact?: boolean;
}

type DurationPreset = 'undefined' | '1w' | '2w' | '4w' | '1m' | 'custom';

export const RoundAssignmentEditor: React.FC<RoundAssignmentEditorProps> = ({
  value,
  onChange,
  overlapsByRound,
  leavePeriod,
  onLeavePeriodChange,
  compact = false,
}) => {
  const effective = value || DEFAULT_ROUND_ASSIGNMENT;
  const today = getTodayIsoDate();
  const [preset, setPreset] = useState<DurationPreset>(effective.endDate ? 'custom' : 'undefined');

  const assignedSet = new Set<RoundId>(
    effective.allRounds ? ALL_ROUND_IDS : effective.roundIds
  );

  const handleAssignAll = () => {
    onChange({
      ...effective,
      allRounds: true,
      roundIds: [...ALL_ROUND_IDS],
    });
  };

  const handleAssignPrefix = (prefix: 'MON' | 'FRI') => {
    const ids = ALL_ROUND_IDS.filter((r) => r.startsWith(prefix));
    onChange({
      ...effective,
      allRounds: false,
      roundIds: ids,
    });
  };

  const handleClear = () => {
    onChange({
      ...effective,
      allRounds: false,
      roundIds: [],
    });
  };

  const handleToggleRound = (rid: RoundId) => {
    const nextSet = new Set(assignedSet);
    if (nextSet.has(rid)) nextSet.delete(rid);
    else nextSet.add(rid);
    const roundIds = ALL_ROUND_IDS.filter((r) => nextSet.has(r));
    onChange({
      ...effective,
      allRounds: roundIds.length === ALL_ROUND_IDS.length,
      roundIds,
    });
  };

  const handlePresetChange = (nextPreset: DurationPreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'undefined') {
      const { endDate: _omitted, ...rest } = effective;
      onChange({ ...rest });
      return;
    }
    if (nextPreset === 'custom') {
      onChange({
        ...effective,
        endDate: effective.endDate || computeDurationEndDate(effective.startDate || today, '1w'),
      });
      return;
    }
    const baseStart = effective.startDate || today;
    onChange({
      ...effective,
      endDate: computeDurationEndDate(baseStart, nextPreset),
    });
  };

  const handleStartDateChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed) {
      onChange({ ...effective, startDate: trimmed });
    } else {
      const { startDate: _omitted, ...rest } = effective;
      onChange({ ...rest });
    }
  };

  const handleEndDateChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed) {
      setPreset('custom');
      onChange({ ...effective, endDate: trimmed });
    } else {
      setPreset('undefined');
      const { endDate: _omitted, ...rest } = effective;
      onChange({ ...rest });
    }
  };

  const selectValue: DurationPreset = effective.endDate
    ? preset === 'undefined'
      ? 'custom'
      : preset
    : 'undefined';

  const activeOverlaps: [RoundId, string[]][] = [];
  if (overlapsByRound) {
    for (const rid of ALL_ROUND_IDS) {
      if (!assignedSet.has(rid)) continue;
      const others = overlapsByRound.get(rid);
      if (others && others.length > 0) {
        activeOverlaps.push([rid, others]);
      }
    }
  }

  const onLeaveNow = Boolean(
    leavePeriod && today >= leavePeriod.startDate && today <= leavePeriod.endDate
  );

  const handleLeaveDateChange = (field: 'startDate' | 'endDate', raw: string) => {
    if (!onLeavePeriodChange) return;
    const trimmed = raw.trim();
    if (!trimmed) {
      onLeavePeriodChange(undefined);
      return;
    }
    if (field === 'startDate') {
      const end =
        leavePeriod?.endDate && leavePeriod.endDate >= trimmed ? leavePeriod.endDate : trimmed;
      onLeavePeriodChange({ startDate: trimmed, endDate: end });
    } else {
      const start =
        leavePeriod?.startDate && leavePeriod.startDate <= trimmed
          ? leavePeriod.startDate
          : today <= trimmed
            ? today
            : trimmed;
      onLeavePeriodChange({ startDate: start, endDate: trimmed });
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? '0.6rem' : '0.75rem',
        padding: compact ? '0.65rem' : '0.85rem',
        borderRadius: '8px',
        backgroundColor: '#f8fafc',
        border: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.45rem',
        }}
      >
        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
          Assigned Rounds
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={handleAssignAll}
            style={{
              padding: '0.25rem 0.6rem',
              borderRadius: '999px',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: effective.allRounds ? '1px solid #1d4ed8' : '1px solid var(--border)',
              backgroundColor: effective.allRounds ? '#2563eb' : 'white',
              color: effective.allRounds ? 'white' : '#1e293b',
            }}
          >
            {effective.allRounds ? '✓ All Rounds Assigned' : 'Assign All Rounds'}
          </button>
          <button
            type="button"
            onClick={() => handleAssignPrefix('MON')}
            style={{
              padding: '0.25rem 0.55rem',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid var(--border)',
              backgroundColor: 'white',
              color: '#334155',
            }}
          >
            All Mondays
          </button>
          <button
            type="button"
            onClick={() => handleAssignPrefix('FRI')}
            style={{
              padding: '0.25rem 0.55rem',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid var(--border)',
              backgroundColor: 'white',
              color: '#334155',
            }}
          >
            All Fridays
          </button>
          <button
            type="button"
            onClick={handleClear}
            style={{
              padding: '0.25rem 0.55rem',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid var(--border)',
              backgroundColor: 'white',
              color: '#64748b',
            }}
          >
            Clear
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
        {ALL_ROUND_IDS.map((rid) => {
          const isSelected = assignedSet.has(rid);
          const others = isSelected ? overlapsByRound?.get(rid) : undefined;
          const hasOverlap = Boolean(others && others.length > 0);
          return (
            <button
              key={rid}
              type="button"
              onClick={() => handleToggleRound(rid)}
              title={
                hasOverlap
                  ? `${ROUND_NAMES[rid]} • Also assigned to: ${others!.join(', ')}`
                  : ROUND_NAMES[rid]
              }
              style={{
                padding: '0.28rem 0.55rem',
                borderRadius: '6px',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: hasOverlap
                  ? '1px solid #d97706'
                  : isSelected
                    ? '1px solid #0284c7'
                    : '1px solid var(--border)',
                backgroundColor: hasOverlap ? '#fef3c7' : isSelected ? '#e0f2fe' : 'white',
                color: hasOverlap ? '#92400e' : isSelected ? '#0369a1' : '#64748b',
              }}
            >
              {isSelected ? '✓ ' : ''}
              {rid}
              {hasOverlap ? ' ⚠' : ''}
            </button>
          );
        })}
      </div>

      {activeOverlaps.length > 0 && (
        <div
          style={{
            padding: '0.45rem 0.65rem',
            borderRadius: '6px',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '0.76rem',
            lineHeight: 1.4,
          }}
        >
          <strong>⚠ Round Overlap Notice:</strong>{' '}
          {activeOverlaps.map(([rid, names]) => `${rid} (also ${names.join(', ')})`).join(' · ')}.
          Overlapping assignments are allowed if multiple contractors split a round.
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.5rem',
          paddingTop: '0.45rem',
          borderTop: '1px solid #e2e8f0',
          alignItems: 'end',
        }}
      >
        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.74rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginBottom: '0.2rem',
            }}
          >
            Assignment Duration
          </label>
          <select
            value={selectValue}
            onChange={(e) => handlePresetChange(e.target.value as DurationPreset)}
            style={{
              width: '100%',
              padding: '0.4rem 0.55rem',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              fontSize: '0.84rem',
              backgroundColor: 'white',
              fontWeight: 600,
            }}
          >
            <option value="undefined">Undefined (No end date)</option>
            <option value="1w">1 Week</option>
            <option value="2w">2 Weeks</option>
            <option value="4w">4 Weeks</option>
            <option value="1m">1 Month</option>
            <option value="custom">Custom End Date</option>
          </select>
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.74rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginBottom: '0.2rem',
            }}
          >
            Start Date (Optional)
          </label>
          <input
            type="date"
            value={effective.startDate || ''}
            onChange={(e) => handleStartDateChange(e.target.value)}
            style={{
              width: '100%',
              padding: '0.38rem 0.55rem',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              fontSize: '0.84rem',
              backgroundColor: 'white',
            }}
          />
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.74rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginBottom: '0.2rem',
            }}
          >
            End Date
          </label>
          {effective.endDate ? (
            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
              <input
                type="date"
                value={effective.endDate}
                onChange={(e) => handleEndDateChange(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '0.38rem 0.55rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.84rem',
                  backgroundColor: 'white',
                }}
              />
              <button
                type="button"
                onClick={() => handlePresetChange('undefined')}
                style={{
                  padding: '0.38rem 0.55rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'white',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  color: '#475569',
                }}
                title="Clear end date and set duration to Undefined"
              >
                Undefined
              </button>
            </div>
          ) : (
            <div
              style={{
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: '1px dashed #cbd5e1',
                backgroundColor: 'white',
                fontSize: '0.82rem',
                color: '#475569',
                fontWeight: 600,
              }}
            >
              ∞ Undefined (Ongoing)
            </div>
          )}
        </div>
      </div>

      {onLeavePeriodChange && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.4rem',
            }}
          >
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
              🏖 Holiday / On Leave Pause (Optional)
            </span>
            {leavePeriod && (
              <button
                type="button"
                onClick={() => onLeavePeriodChange(undefined)}
                style={{
                  padding: '0.2rem 0.5rem',
                  borderRadius: '6px',
                  border: '1px solid #fecaca',
                  backgroundColor: '#fef2f2',
                  color: '#991b1b',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Clear Leave
              </button>
            )}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
              gap: '0.5rem',
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.73rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: '0.2rem',
                }}
              >
                Leave From
              </label>
              <input
                type="date"
                value={leavePeriod?.startDate || ''}
                onChange={(e) => handleLeaveDateChange('startDate', e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.35rem 0.5rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.82rem',
                  backgroundColor: 'white',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.73rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: '0.2rem',
                }}
              >
                Leave Until
              </label>
              <input
                type="date"
                value={leavePeriod?.endDate || ''}
                onChange={(e) => handleLeaveDateChange('endDate', e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.35rem 0.5rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.82rem',
                  backgroundColor: 'white',
                }}
              />
            </div>
          </div>
          <div style={{ fontSize: '0.75rem', color: onLeaveNow ? '#92400e' : 'var(--text-muted)' }}>
            {onLeaveNow && leavePeriod
              ? `🏖 On leave now (${leavePeriod.startDate} → ${leavePeriod.endDate}) — assigned rounds are temporarily paused and resume automatically after ${leavePeriod.endDate}.`
              : leavePeriod
                ? `Scheduled leave: ${leavePeriod.startDate} → ${leavePeriod.endDate}. Assigned rounds stay saved and pause during this window.`
                : 'Pause all assigned rounds during a holiday without clearing the saved round assignment.'}
          </div>
        </div>
      )}
    </div>
  );
};
