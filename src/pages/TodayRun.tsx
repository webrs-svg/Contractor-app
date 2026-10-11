import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Day,
  Visit,
  RoundId,
  Business,
  PaymentType,
  NotDoneReason,
  Settings,
} from '../types';
import {
  startDay,
  watchDay,
  watchVisits,
  updateVisit,
  addExtraVisit,
  addOnRequestVisit,
  listBusinesses,
  addNote,
  getSettings,
} from '../data/api';
import { dayTotals } from '../lib/totals';
import { suggestRounds, ROUND_NAMES, ALL_ROUND_IDS } from '../lib/rounds';
import { TotalsBanner } from '../components/run/TotalsBanner';
import { VisitRow } from '../components/run/VisitRow';
import { VisitDetailModal } from '../components/run/VisitDetailModal';
import { ExtraJobModal } from '../components/run/ExtraJobModal';
import { OnRequestModal } from '../components/run/OnRequestModal';
import '../components/run/run.css';

function getLocalDateString(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const TodayRun: React.FC = () => {
  const navigate = useNavigate();

  // Date and Round selection state
  const [date, setDate] = useState<string>(getLocalDateString());
  const initialSuggestions = useMemo(() => suggestRounds(new Date()), []);
  const [roundId, setRoundId] = useState<RoundId>(
    initialSuggestions[0] || 'MON1'
  );

  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  // Reference data
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);

  // Modals state
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [showExtraModal, setShowExtraModal] = useState<boolean>(false);
  const [showOnRequestModal, setShowOnRequestModal] = useState<boolean>(false);

  // Load reference businesses and settings on mount
  useEffect(() => {
    listBusinesses().then(setBusinesses).catch(console.error);
    getSettings().then(setSettings).catch(console.error);
  }, []);

  // When date changes, update suggested round if matching
  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    const suggestions = suggestRounds(newDate);
    if (suggestions.length > 0) {
      setRoundId(suggestions[0]);
    }
  };

  // Start or Load the Day
  const handleStartDay = async (targetDate: string = date, targetRound: RoundId = roundId) => {
    setLoading(true);
    try {
      const id = await startDay(targetDate, targetRound);
      setActiveDayId(id);
    } catch (err) {
      console.error('Failed to start day:', err);
      alert('Error loading/starting day run.');
    } finally {
      setLoading(false);
    }
  };

  // Auto-load today's run on initial render
  useEffect(() => {
    handleStartDay(date, roundId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Real-time watchers for active day
  useEffect(() => {
    if (!activeDayId) return;

    const unsubDay = watchDay(activeDayId, (d) => {
      setDay(d);
    });

    const unsubVisits = watchVisits(activeDayId, (v) => {
      setVisits(v);
    });

    return () => {
      unsubDay();
      unsubVisits();
    };
  }, [activeDayId]);

  // Business lookup map for fast details access
  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  // Running totals
  const totals = useMemo(() => {
    const share = settings?.contractorShare ?? 0.7;
    return dayTotals(visits, share, day?.bankedAmount);
  }, [visits, settings, day]);

  const completedCount = useMemo(
    () => visits.filter((v) => v.status === 'done').length,
    [visits]
  );

  // Group contiguous visits by group
  const groupedVisits = useMemo(() => {
    const groups: { groupName: string; visits: Visit[] }[] = [];
    for (const v of visits) {
      const g = v.group || 'General Route';
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.groupName === g) {
        lastGroup.visits.push(v);
      } else {
        groups.push({ groupName: g, visits: [v] });
      }
    }
    return groups;
  }, [visits]);

  // Tick toggle handler
  const handleToggleDone = async (visit: Visit) => {
    if (!activeDayId) return;
    try {
      if (visit.status === 'done') {
        await updateVisit(activeDayId, visit.id, {
          status: 'pending',
        });
      } else {
        await updateVisit(activeDayId, visit.id, {
          status: 'done',
          amount: typeof visit.amount === 'number' ? visit.amount : visit.price,
          payment: visit.payment || 'cash',
        });
      }
    } catch (err) {
      console.error('Failed to toggle visit:', err);
      alert('Error updating visit status');
    }
  };

  // Save visit details from modal
  const handleSaveVisitDetail = async (data: {
    amount: number;
    payment: PaymentType;
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: NotDoneReason;
    note?: string;
    followUp: boolean;
  }) => {
    if (!activeDayId || !selectedVisit) return;

    await updateVisit(activeDayId, selectedVisit.id, {
      amount: data.amount,
      payment: data.payment,
      status: data.status,
      notDoneReason: data.notDoneReason,
      note: data.note,
    });

    if (data.note) {
      await addNote({
        businessId: selectedVisit.businessId,
        dayId: activeDayId,
        date: date,
        text: data.note,
        followUp: data.followUp,
        author: '',
      });
    }
  };

  // Add extra visit handler
  const handleAddExtraVisit = async (data: {
    name: string;
    price: number;
    payment: PaymentType;
    jobDescription: string;
  }) => {
    if (!activeDayId) return;
    await addExtraVisit(activeDayId, {
      name: data.name,
      price: data.price,
      amount: data.price,
      payment: data.payment,
      group: 'Extra Jobs',
      status: 'pending',
      note: data.jobDescription || undefined,
    });
  };

  // Add on-request visit handler
  const handleAddOnRequestVisit = async (businessId: string) => {
    if (!activeDayId) return;
    await addOnRequestVisit(activeDayId, businessId);
  };

  const currentSuggestions = suggestRounds(date);

  return (
    <div className="run-container">
      {/* Date and Round Selector Header */}
      <div className="run-selector-card">
        <div className="run-selector-grid">
          <div className="run-field">
            <label htmlFor="run-date">Date</label>
            <input
              id="run-date"
              type="date"
              className="run-input"
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
            />
          </div>

          <div className="run-field">
            <label htmlFor="run-round">Round</label>
            <select
              id="run-round"
              className="run-select"
              value={roundId}
              onChange={(e) => setRoundId(e.target.value as RoundId)}
            >
              {ALL_ROUND_IDS.map((rId) => {
                const isSuggested = currentSuggestions.includes(rId);
                return (
                  <option key={rId} value={rId}>
                    {ROUND_NAMES[rId]} {isSuggested ? '★ (Suggested)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-block"
          style={{ minHeight: '44px' }}
          onClick={() => handleStartDay(date, roundId)}
          disabled={loading}
        >
          {loading ? 'Loading Run...' : 'Start / Load Day Run'}
        </button>
      </div>

      {/* Running Totals Banner */}
      <TotalsBanner
        completedCount={completedCount}
        totalCount={visits.length}
        cash={totals.cash}
        total={totals.total}
      />

      {/* Route List grouped by header */}
      {loading ? (
        <div className="summary-empty-state">Loading day's schedule...</div>
      ) : visits.length === 0 ? (
        <div className="card summary-empty-state">
          No scheduled visits for {ROUND_NAMES[roundId]} on {date}.
          <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
            Tap <strong>+ Extra Job</strong> or <strong>+ From On-Request</strong> below to add jobs.
          </div>
        </div>
      ) : (
        groupedVisits.map((group) => (
          <div key={group.groupName} className="run-group-section">
            <div className="run-group-header">
              <span>{group.groupName}</span>
              <span className="run-group-badge">
                {group.visits.filter((v) => v.status === 'done').length} / {group.visits.length}
              </span>
            </div>

            {group.visits.map((visit) => (
              <VisitRow
                key={visit.id}
                visit={visit}
                onToggleDone={handleToggleDone}
                onOpenDetail={(v) => setSelectedVisit(v)}
              />
            ))}
          </div>
        ))
      )}

      {/* Bottom Action Buttons */}
      {activeDayId && (
        <div className="run-bottom-bar">
          <button
            type="button"
            className="run-bottom-btn secondary"
            onClick={() => setShowExtraModal(true)}
          >
            + Extra Job
          </button>

          <button
            type="button"
            className="run-bottom-btn secondary"
            onClick={() => setShowOnRequestModal(true)}
          >
            + On-Request
          </button>

          <button
            type="button"
            className="run-bottom-btn summary"
            onClick={() => navigate(`/day/${activeDayId}`)}
          >
            View Summary →
          </button>
        </div>
      )}

      {/* Visit Detail Modal */}
      {selectedVisit && (
        <VisitDetailModal
          visit={selectedVisit}
          business={businessMap.get(selectedVisit.businessId || '')}
          onClose={() => setSelectedVisit(null)}
          onSave={handleSaveVisitDetail}
        />
      )}

      {/* Extra Job Modal */}
      {showExtraModal && (
        <ExtraJobModal
          onClose={() => setShowExtraModal(false)}
          onSubmit={handleAddExtraVisit}
        />
      )}

      {/* On-Request List Modal */}
      {showOnRequestModal && (
        <OnRequestModal
          businesses={businesses}
          onSelect={handleAddOnRequestVisit}
          onClose={() => setShowOnRequestModal(false)}
        />
      )}
    </div>
  );
};
