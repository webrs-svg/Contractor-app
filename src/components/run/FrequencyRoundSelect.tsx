import React, { useState, useRef, useEffect, useMemo } from 'react';
import { RoundId } from '../../types';
import {
  ROUND_OPTIONS,
  ROUND_SHORT_LABELS,
  formatFrequencyFromRounds,
  parseIntervalFrequency,
  formatIntervalFrequency,
  getUpcomingDueDates,
} from '../../lib/rounds';

export interface FrequencyRoundSelectProps {
  selectedRounds: RoundId[];
  onChange: (rounds: RoundId[]) => void;
  disabled?: boolean;
  currentRoundId?: RoundId;
  customInterval?: string;
  onCustomIntervalChange?: (interval: string) => void;
  lastDoneDate?: string;
  onLastDoneDateChange?: (date: string) => void;
  onModeChange?: (mode: 'fixed' | 'interval') => void;
}

type SchedulingMode = 'fixed' | 'interval';

const MON_ROUNDS: RoundId[] = ['MON1', 'MON2', 'MON3', 'MON4', 'MON5'];
const FRI_ROUNDS: RoundId[] = ['FRI1', 'FRI2', 'FRI3', 'FRI4', 'FRI5'];

function computeRoundsForInterval(
  unit: 'days' | 'weeks' | 'months',
  day: string,
  week: string,
  fallbackRounds: RoundId[]
): RoundId[] {
  const lower = (day || '').toLowerCase();
  const prefix: 'FRI' | 'MON' | null = lower.startsWith('fri')
    ? 'FRI'
    : lower.startsWith('mon')
    ? 'MON'
    : null;

  if (unit === 'months' && /^[1-5]$/.test(week)) {
    if (prefix) return [`${prefix}${week}` as RoundId];
    if (week === '1' && (lower.startsWith('tue') || lower.startsWith('wed'))) {
      return ['MONTHLY1'];
    }
  }

  if (unit === 'days') {
    return fallbackRounds.length > 0 ? fallbackRounds : MON_ROUNDS;
  }
  if (prefix === 'FRI') return FRI_ROUNDS;
  if (prefix === 'MON') return MON_ROUNDS;
  if (lower.startsWith('tue') || lower.startsWith('wed')) return ['MONTHLY1'];
  return fallbackRounds.length > 0 ? fallbackRounds : MON_ROUNDS;
}

export const FrequencyRoundSelect: React.FC<FrequencyRoundSelectProps> = ({
  selectedRounds,
  onChange,
  disabled = false,
  currentRoundId,
  customInterval = '',
  onCustomIntervalChange,
  lastDoneDate = '',
  onLastDoneDateChange,
  onModeChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse existing custom interval if present
  const parsedInterval = useMemo(() => {
    return parseIntervalFrequency(customInterval);
  }, [customInterval]);

  // Determine weekday with smart fallback checking existing assigned rounds
  const detectedWeekday = useMemo(() => {
    if (parsedInterval?.day) return parsedInterval.day;
    if (selectedRounds.some((r) => r.startsWith('FRI'))) return 'Friday';
    if (selectedRounds.some((r) => r.startsWith('MON'))) return 'Monday';
    return currentRoundId?.startsWith('FRI') ? 'Friday' : 'Monday';
  }, [parsedInterval, selectedRounds, currentRoundId]);

  const [mode, setMode] = useState<SchedulingMode>(
    parsedInterval || (customInterval && /^every\s+\d+/i.test(customInterval.trim()))
      ? 'interval'
      : 'fixed'
  );

  // Interval state
  const [intervalVal, setIntervalVal] = useState<string>(
    parsedInterval ? String(parsedInterval.value) : ''
  );
  const [intervalUnit, setIntervalUnit] = useState<'days' | 'weeks' | 'months'>(
    parsedInterval ? parsedInterval.unit : 'weeks'
  );
  const [intervalDay, setIntervalDay] = useState<string>(
    parsedInterval?.day || detectedWeekday
  );
  const [intervalWeek, setIntervalWeek] = useState<string>(
    parsedInterval?.week ? String(parsedInterval.week) : ''
  );
  const fmtFreq = (n: number, u: 'days' | 'weeks' | 'months', d?: string, w: string = intervalWeek) =>
    formatIntervalFrequency(n, u, d, w ? parseInt(w, 10) : undefined);
  const [anchorDate, setAnchorDate] = useState<string>(lastDoneDate || '');
  const suppressFixedFlipRef = useRef(false);

  // Keep state in sync with props
  useEffect(() => {
    if (customInterval && customInterval.trim()) {
      const parsed = parseIntervalFrequency(customInterval);
      if (parsed) {
        setIntervalVal(String(parsed.value));
        setIntervalUnit(parsed.unit);
        setIntervalDay(parsed.day || detectedWeekday);
        setIntervalWeek(parsed.week ? String(parsed.week) : '');
        setMode('interval');
        onModeChange?.('interval');
      }
    } else {
      if (suppressFixedFlipRef.current) {
        suppressFixedFlipRef.current = false;
        return;
      }
      setIntervalVal('');
      setIntervalWeek('');
      setMode('fixed');
      onModeChange?.('fixed');
    }
  }, [customInterval, detectedWeekday]);

  useEffect(() => {
    if (lastDoneDate !== undefined) {
      setAnchorDate(lastDoneDate);
    }
  }, [lastDoneDate]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Mode switching
  const handleSwitchMode = (newMode: SchedulingMode) => {
    setMode(newMode);
    onModeChange?.(newMode);
    if (newMode === 'fixed') {
      suppressFixedFlipRef.current = false;
      onCustomIntervalChange?.('');
      // If no rounds selected, keep current round or default
      if (selectedRounds.length === 0 && currentRoundId) {
        onChange([currentRoundId]);
      }
    } else {
      // Switch to interval mode
      const defaultVal = intervalVal && parseInt(intervalVal, 10) > 0 ? intervalVal : '3';
      setIntervalVal(defaultVal);
      const valNum = parseInt(defaultVal, 10);
      const dayToUse = intervalDay || detectedWeekday;
      setIntervalDay(dayToUse);
      const weekParam = intervalUnit === 'months' ? intervalWeek : '';
      const dayParam = intervalUnit === 'days' ? '' : dayToUse;

      const formatted = fmtFreq(valNum, intervalUnit, dayParam, weekParam);
      onCustomIntervalChange?.(formatted);
      onChange(computeRoundsForInterval(intervalUnit, dayToUse, weekParam, selectedRounds));
    }
  };

  // Handle changes in interval form
  const handleIntervalValChange = (valStr: string) => {
    setIntervalVal(valStr);
    const num = parseInt(valStr, 10);
    if (!isNaN(num) && num > 0) {
      const weekParam = intervalUnit === 'months' ? intervalWeek : '';
      const dayParam = intervalUnit === 'days' ? '' : intervalDay;
      const formatted = fmtFreq(num, intervalUnit, dayParam, weekParam);
      onCustomIntervalChange?.(formatted);
      onChange(computeRoundsForInterval(intervalUnit, intervalDay, weekParam, selectedRounds));
    } else {
      suppressFixedFlipRef.current = true;
      onCustomIntervalChange?.('');
    }
  };

  const handleIntervalUnitChange = (u: 'days' | 'weeks' | 'months') => {
    setIntervalUnit(u);
    const nextWeek = u === 'months' ? intervalWeek : '';
    if (u !== 'months') {
      setIntervalWeek('');
    }
    const num = parseInt(intervalVal, 10);
    if (!isNaN(num) && num > 0) {
      const dayParam = u === 'days' ? '' : intervalDay;
      const formatted = fmtFreq(num, u, dayParam, nextWeek);
      onCustomIntervalChange?.(formatted);
    }
    onChange(computeRoundsForInterval(u, intervalDay, nextWeek, selectedRounds));
  };

  const handleIntervalDayChange = (dayStr: string) => {
    setIntervalDay(dayStr);
    const weekParam = intervalUnit === 'months' ? intervalWeek : '';
    const num = parseInt(intervalVal, 10);
    if (!isNaN(num) && num > 0) {
      const formatted = fmtFreq(num, intervalUnit, dayStr, weekParam);
      onCustomIntervalChange?.(formatted);
    }
    onChange(computeRoundsForInterval(intervalUnit, dayStr, weekParam, selectedRounds));
  };

  const handleIntervalWeekChange = (w: string) => {
    setIntervalWeek(w);
    const num = parseInt(intervalVal, 10);
    if (!isNaN(num) && num > 0) {
      onCustomIntervalChange?.(fmtFreq(num, intervalUnit, intervalDay, w));
    }
    onChange(computeRoundsForInterval(intervalUnit, intervalDay, w, selectedRounds));
  };

  const handleAnchorDateChange = (dStr: string) => {
    setAnchorDate(dStr);
    onLastDoneDateChange?.(dStr);
  };

  // Fixed mode handlers
  const toggleRound = (id: RoundId) => {
    if (selectedRounds.includes(id)) {
      onChange(selectedRounds.filter((r) => r !== id));
    } else {
      onChange([...selectedRounds, id]);
    }
  };

  const handleQuickPreset = (prefix: 'MON' | 'FRI', weeks: number[]) => {
    // When applying a preset for a weekday run, configure that weekday exclusively
    // to prevent accidental retention of opposite-day rounds (e.g. Monday rounds on a Friday job)
    const newRounds = weeks.map((w) => `${prefix}${w}` as RoundId);
    onChange(newRounds);
  };

  // Calculate upcoming due dates for preview
  const upcomingSchedule = useMemo(() => {
    if (mode !== 'interval') return [];
    const num = parseInt(intervalVal, 10);
    if (isNaN(num) || num <= 0) return [];
    const weekParam = intervalUnit === 'months' ? intervalWeek : '';
    const dayParam = intervalUnit === 'days' ? '' : intervalDay;
    const freq = fmtFreq(num, intervalUnit, dayParam, weekParam);
    return getUpcomingDueDates({
      frequency: freq,
      lastDoneDate: anchorDate || undefined,
      count: 4,
    });
  }, [mode, intervalVal, intervalUnit, intervalDay, intervalWeek, anchorDate]);

  const activeIntervalDisplay =
    mode === 'interval' && intervalVal && parseInt(intervalVal, 10) > 0
      ? fmtFreq(
          parseInt(intervalVal, 10),
          intervalUnit,
          intervalUnit === 'days' ? '' : intervalDay,
          intervalUnit === 'months' ? intervalWeek : ''
        )
      : '';

  const fixedSummary = formatFrequencyFromRounds(selectedRounds);
  const displaySummary = mode === 'interval' ? activeIntervalDisplay : fixedSummary;

  const isCurrentRoundUnchecked =
    mode === 'fixed' && currentRoundId && !selectedRounds.includes(currentRoundId);

  const mondayOptions = ROUND_OPTIONS.filter((o) => o.category === 'monday');
  const fridayOptions = ROUND_OPTIONS.filter((o) => o.category === 'friday');
  const monthlyOptions = ROUND_OPTIONS.filter((o) => o.category === 'monthly');

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      {/* Trigger Button */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setIsOpen(!isOpen);
          }
        }}
        style={{
          width: '100%',
          minHeight: '44px',
          padding: '0.45rem 0.75rem',
          borderRadius: '6px',
          border: isOpen ? '1px solid var(--primary)' : '1px solid var(--border)',
          backgroundColor: disabled ? '#f5f5f5' : 'white',
          cursor: disabled ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          boxShadow: isOpen ? '0 0 0 2px rgba(25, 118, 210, 0.2)' : 'none',
          transition: 'border 0.15s ease, box-shadow 0.15s ease',
        }}
        title="Click to configure frequency & schedule"
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', flex: 1 }}>
          {mode === 'interval' && activeIntervalDisplay ? (
            <span
              style={{
                backgroundColor: '#ecfdf5',
                color: '#065f46',
                border: '1px solid #a7f3d0',
                borderRadius: '4px',
                padding: '0.2rem 0.55rem',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              ⏱ {activeIntervalDisplay}
              <span style={{ fontSize: '0.75rem', fontWeight: 500, color: '#047857' }}>
                (Continuous Rebound)
              </span>
            </span>
          ) : selectedRounds.length === 0 ? (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Select schedule / frequency...
            </span>
          ) : (
            selectedRounds.map((r) => (
              <span
                key={r}
                style={{
                  backgroundColor: r === currentRoundId ? '#e3f2fd' : '#f0f4f8',
                  color: r === currentRoundId ? '#0d47a1' : '#334155',
                  border: r === currentRoundId ? '1px solid #90caf9' : '1px solid #cbd5e1',
                  borderRadius: '4px',
                  padding: '0.15rem 0.45rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                {ROUND_SHORT_LABELS[r] || r}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleRound(r);
                  }}
                  style={{
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    margin: 0,
                    color: '#64748b',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    lineHeight: 1,
                  }}
                  title={`Remove ${ROUND_SHORT_LABELS[r] || r}`}
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
          {mode === 'fixed' && selectedRounds.length > 0 && (
            <span
              style={{
                fontSize: '0.75rem',
                backgroundColor: '#e2e8f0',
                color: '#475569',
                borderRadius: '10px',
                padding: '0.1rem 0.45rem',
                fontWeight: 600,
              }}
            >
              {selectedRounds.length} {selectedRounds.length === 1 ? 'run' : 'runs'}
            </span>
          )}
          <span style={{ fontSize: '0.75rem', color: '#64748b', userSelect: 'none' }}>
            {isOpen ? '▲' : '▼'}
          </span>
        </div>
      </div>

      {/* Selected frequency description readout */}
      {displaySummary && (
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
          <strong>Frequency:</strong>{' '}
          <span style={{ color: mode === 'interval' ? '#047857' : 'inherit', fontWeight: 600 }}>
            {displaySummary}
          </span>
          {mode === 'interval' && (
            <span style={{ color: '#059669', fontSize: '0.75rem', marginLeft: '0.35rem' }}>
              {intervalUnit === 'months' && intervalWeek
                ? `• Repeats every ${intervalVal || '3'} months on ${intervalDay} Wk ${intervalWeek}`
                : `• Rebounds continuously every ${intervalVal || '3'} ${
                    intervalUnit === 'days' ? 'days' : intervalUnit === 'months' ? 'months' : 'weeks'
                  }`}
            </span>
          )}
        </div>
      )}

      {/* Warning if current round was unchecked in fixed mode */}
      {isCurrentRoundUnchecked && (
        <div
          style={{
            marginTop: '0.35rem',
            padding: '0.4rem 0.6rem',
            backgroundColor: '#fff3e0',
            border: '1px solid #ffe0b2',
            borderRadius: '4px',
            color: '#e65100',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <span>⚠️</span>
          <span>
            <strong>{ROUND_SHORT_LABELS[currentRoundId]}</strong> is unchecked. Upon saving, this business
            will disappear from this run and appear on the selected run(s).
          </span>
        </div>
      )}

      {/* Dropdown Menu Panel */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 1050,
            backgroundColor: 'white',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            boxShadow: '0 6px 20px rgba(0,0,0,0.15)',
            maxHeight: '440px',
            overflowY: 'auto',
            padding: '0.85rem',
          }}
        >
          {/* Scheduling Mode Switcher */}
          <div
            style={{
              display: 'flex',
              backgroundColor: '#f1f5f9',
              borderRadius: '6px',
              padding: '3px',
              marginBottom: '0.85rem',
              gap: '4px',
            }}
          >
            <button
              type="button"
              onClick={() => handleSwitchMode('fixed')}
              style={{
                flex: 1,
                padding: '0.45rem 0.5rem',
                fontSize: '0.82rem',
                fontWeight: mode === 'fixed' ? 700 : 500,
                backgroundColor: mode === 'fixed' ? 'white' : 'transparent',
                color: mode === 'fixed' ? '#1e293b' : '#64748b',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer',
                boxShadow: mode === 'fixed' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              📅 Fixed Week of Month
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('interval')}
              style={{
                flex: 1,
                padding: '0.45rem 0.5rem',
                fontSize: '0.82rem',
                fontWeight: mode === 'interval' ? 700 : 500,
                backgroundColor: mode === 'interval' ? '#047857' : 'transparent',
                color: mode === 'interval' ? 'white' : '#64748b',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer',
                boxShadow: mode === 'interval' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              ⏱ Rebound Every X Weeks
            </button>
          </div>

          {/* ========================================================= */}
          {/* MODE 1: REBOUNDING INTERVAL (Every X Weeks / Days)        */}
          {/* ========================================================= */}
          {mode === 'interval' && (
            <div>
              <div
                style={{
                  fontSize: '0.78rem',
                  color: '#475569',
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  padding: '0.55rem 0.7rem',
                  borderRadius: '6px',
                  marginBottom: '0.85rem',
                  lineHeight: 1.45,
                }}
              >
                <strong>Continuous Rebound:</strong> This business rebounds every X weeks continuously across calendar months, regardless of which week of the month it falls on.
              </div>

              {/* Form Controls */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  flexWrap: 'wrap',
                  marginBottom: '0.75rem',
                }}
              >
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: '#1e293b' }}>Every</span>
                <input
                  type="number"
                  min="1"
                  placeholder="3"
                  value={intervalVal}
                  onChange={(e) => handleIntervalValChange(e.target.value)}
                  style={{
                    width: '64px',
                    minHeight: '38px',
                    padding: '0.35rem 0.5rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    textAlign: 'center',
                    backgroundColor: 'white',
                  }}
                />
                <select
                  value={intervalUnit}
                  onChange={(e) => handleIntervalUnitChange(e.target.value as 'days' | 'weeks' | 'months')}
                  style={{
                    minHeight: '38px',
                    padding: '0.35rem 0.55rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    backgroundColor: 'white',
                    cursor: 'pointer',
                  }}
                >
                  <option value="weeks">Weeks</option>
                  <option value="days">Days</option>
                  <option value="months">Months</option>
                </select>

                {intervalUnit !== 'days' && (
                  <>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#64748b' }}>on</span>
                    <select
                      value={intervalDay}
                      onChange={(e) => handleIntervalDayChange(e.target.value)}
                      style={{
                        minHeight: '38px',
                        padding: '0.35rem 0.55rem',
                        borderRadius: '6px',
                        border: '1px solid #047857',
                        fontSize: '0.9rem',
                        fontWeight: 600,
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="Monday">Monday</option>
                      <option value="Friday">Friday</option>
                      <option value="Tuesday">Tuesday</option>
                      <option value="Wednesday">Wednesday</option>
                      <option value="Thursday">Thursday</option>
                    </select>
                    {intervalUnit === 'months' && (
                      <>
                        <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#64748b' }}>wk</span>
                        <select
                          value={intervalWeek}
                          onChange={(e) => handleIntervalWeekChange(e.target.value)}
                          title="Which week of the month it falls on"
                          style={{
                            minHeight: '38px',
                            padding: '0.35rem 0.55rem',
                            borderRadius: '6px',
                            border: '1px solid #047857',
                            fontSize: '0.9rem',
                            fontWeight: 600,
                            backgroundColor: '#eff6ff',
                            color: '#1d4ed8',
                            cursor: 'pointer',
                          }}
                        >
                          <option value="">Any week</option>
                          <option value="1">Week 1</option>
                          <option value="2">Week 2</option>
                          <option value="3">Week 3</option>
                          <option value="4">Week 4</option>
                          <option value="5">Week 5</option>
                        </select>
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Anchor / Last Clean Date */}
              <div
                style={{
                  marginBottom: '0.85rem',
                  padding: '0.55rem 0.7rem',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                }}
              >
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#475569',
                    marginBottom: '0.35rem',
                  }}
                >
                  Last Clean / Cycle Anchor Date (Optional):
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="date"
                    value={anchorDate}
                    onChange={(e) => handleAnchorDateChange(e.target.value)}
                    style={{
                      padding: '0.35rem 0.5rem',
                      borderRadius: '5px',
                      border: '1px solid var(--border)',
                      fontSize: '0.85rem',
                      backgroundColor: 'white',
                    }}
                  />
                  {anchorDate && (
                    <button
                      type="button"
                      onClick={() => handleAnchorDateChange('')}
                      style={{
                        fontSize: '0.75rem',
                        padding: '0.2rem 0.45rem',
                        borderRadius: '4px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#f1f5f9',
                        color: '#64748b',
                        cursor: 'pointer',
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.25rem' }}>
                  When marked done on Today's Run, this date automatically updates to advance the next clean.
                </div>
              </div>

              {/* Live Rebound Schedule Preview */}
              {upcomingSchedule.length > 0 && (
                <div
                  style={{
                    backgroundColor: '#f0fdf4',
                    border: '1px solid #a7f3d0',
                    borderRadius: '6px',
                    padding: '0.65rem 0.75rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: '#065f46',
                      marginBottom: '0.4rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                    }}
                  >
                    Upcoming Rebound Schedule:
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    {upcomingSchedule.map((item, idx) => (
                      <div
                        key={item.date}
                        style={{
                          fontSize: '0.82rem',
                          color: '#047857',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <span style={{ color: '#059669', minWidth: '18px' }}>{idx + 1}.</span>
                        <span>{item.label}</span>
                        <span style={{ fontSize: '0.75rem', color: '#6ee7b7', fontWeight: 400 }}>
                          ({item.date})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  fontSize: '0.75rem',
                  color: '#047857',
                  backgroundColor: '#f0fdf4',
                  padding: '0.45rem 0.6rem',
                  borderRadius: '5px',
                  border: '1px solid #bbf7d0',
                }}
              >
                {intervalUnit === 'months' && intervalWeek ? (
                  <>
                    ✓ Scheduled on {intervalDay || 'Monday'} Week {intervalWeek} every {intervalVal || '3'}{' '}
                    {intervalVal === '1' ? 'month' : 'months'}. On each date, the system checks whether the cycle has arrived and only shows the stop when due.
                  </>
                ) : intervalUnit === 'days' ? (
                  <>
                    ✓ Scheduled every {intervalVal || '3'} {intervalVal === '1' ? 'day' : 'days'} across the selected round(s). On each date, the system checks whether the cycle has arrived and only shows the stop when due.
                  </>
                ) : (
                  <>
                    ✓ Registered across all {intervalDay || 'Monday'} runs (Weeks 1 to 5). On each date, the system checks whether the {intervalVal || '3'}-
                    {intervalUnit === 'months' ? 'month' : 'week'} cycle has arrived and only shows the stop when due.
                  </>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* MODE 2: FIXED WEEK OF MONTH                               */}
          {/* ========================================================= */}
          {mode === 'fixed' && (
            <div>
              <div
                style={{
                  fontSize: '0.78rem',
                  color: '#475569',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  padding: '0.5rem 0.65rem',
                  borderRadius: '6px',
                  marginBottom: '0.75rem',
                  lineHeight: 1.4,
                }}
              >
                <strong>Fixed Week of Month:</strong> Cleans on the specific calendar weeks selected below (e.g. 2nd Monday, 2nd & 4th Friday), regardless of weeks between cleans.
              </div>

              {/* Group: Friday */}
              <div style={{ marginBottom: '0.85rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.35rem',
                  }}
                >
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e293b' }}>
                    FRIDAY RUNS
                  </span>
                  <div style={{ display: 'flex', gap: '0.25rem' }}>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('FRI', [1, 3])}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.12rem 0.35rem',
                        borderRadius: '3px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Wk 1 & 3
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('FRI', [2, 4])}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.12rem 0.35rem',
                        borderRadius: '3px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Wk 2 & 4
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('FRI', [1, 2, 3, 4, 5])}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.12rem 0.35rem',
                        borderRadius: '3px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Weekly (All)
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                  {fridayOptions.map((opt) => {
                    const checked = selectedRounds.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor: checked ? '#eff6ff' : 'white',
                          border: checked ? '1px solid #93c5fd' : '1px solid var(--border)',
                          cursor: 'pointer',
                          fontSize: '0.82rem',
                          fontWeight: checked ? 600 : 400,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRound(opt.id)}
                          style={{ cursor: 'pointer' }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Group: Monday */}
              <div style={{ marginBottom: '0.85rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.35rem',
                  }}
                >
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e293b' }}>
                    MONDAY RUNS
                  </span>
                  <div style={{ display: 'flex', gap: '0.25rem' }}>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('MON', [1, 3])}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.12rem 0.35rem',
                        borderRadius: '3px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Wk 1 & 3
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('MON', [2, 4])}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.12rem 0.35rem',
                        borderRadius: '3px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Wk 2 & 4
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('MON', [1, 2, 3, 4, 5])}
                      style={{
                        fontSize: '0.7rem',
                        padding: '0.12rem 0.35rem',
                        borderRadius: '3px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'white',
                        cursor: 'pointer',
                      }}
                    >
                      Weekly (All)
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                  {mondayOptions.map((opt) => {
                    const checked = selectedRounds.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor: checked ? '#eff6ff' : 'white',
                          border: checked ? '1px solid #93c5fd' : '1px solid var(--border)',
                          cursor: 'pointer',
                          fontSize: '0.82rem',
                          fontWeight: checked ? 600 : 400,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRound(opt.id)}
                          style={{ cursor: 'pointer' }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Group: Monthly */}
              {monthlyOptions.length > 0 && (
                <div style={{ marginBottom: '0.5rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.35rem' }}>
                    MONTHLY ROUND
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.35rem' }}>
                    {monthlyOptions.map((opt) => {
                      const checked = selectedRounds.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            padding: '0.35rem 0.5rem',
                            borderRadius: '4px',
                            backgroundColor: checked ? '#eff6ff' : 'white',
                            border: checked ? '1px solid #93c5fd' : '1px solid var(--border)',
                            cursor: 'pointer',
                            fontSize: '0.82rem',
                            fontWeight: checked ? 600 : 400,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRound(opt.id)}
                            style={{ cursor: 'pointer' }}
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Modal Footer / Done button */}
          <div
            style={{
              marginTop: '0.85rem',
              paddingTop: '0.65rem',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'flex-end',
            }}
          >
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              style={{
                padding: '0.4rem 0.9rem',
                backgroundColor: 'var(--primary)',
                color: 'white',
                border: 'none',
                borderRadius: '5px',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
