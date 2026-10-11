import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Day, Visit, Settings, Note, NotDoneReason } from '../types';
import {
  watchDay,
  watchVisits,
  setBanked,
  listNotes,
  getSettings,
} from '../data/api';
import { dayTotals } from '../lib/totals';
import { exportDayToExcel } from '../lib/export';
import { ROUND_NAMES } from '../lib/rounds';
import '../components/run/run.css';

const REASON_LABELS: Record<NotDoneReason, string> = {
  closed: 'Shop Closed',
  askedNot: 'Asked Not To Clean',
  notDue: 'Not Due Yet',
  noTime: 'Ran Out Of Time',
  other: 'Other Reason',
};

export const DaySummary: React.FC = () => {
  const { dayId } = useParams<{ dayId: string }>();
  const navigate = useNavigate();

  const [day, setDay] = useState<Day | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Banked cash form state
  const [bankedInput, setBankedInput] = useState<string>('');
  const [bankedNoteInput, setBankedNoteInput] = useState<string>('');
  const [savingBanked, setSavingBanked] = useState<boolean>(false);
  const [bankedFeedback, setBankedFeedback] = useState<string | null>(null);

  // Load settings on mount
  useEffect(() => {
    getSettings().then(setSettings).catch(console.error);
  }, []);

  // Watch day and visits
  useEffect(() => {
    if (!dayId) return;

    setLoading(true);
    const unsubDay = watchDay(dayId, (d) => {
      setDay(d);
      if (d?.bankedAmount !== undefined) {
        setBankedInput(String(d.bankedAmount));
      }
      if (d?.bankedNote) {
        setBankedNoteInput(d.bankedNote);
      }
      setLoading(false);
    });

    const unsubVisits = watchVisits(dayId, (v) => {
      setVisits(v);
    });

    // Also fetch notes logged today
    listNotes().then((allNotes) => {
      setNotes(allNotes.filter((n) => n.dayId === dayId));
    }).catch(console.error);

    return () => {
      unsubDay();
      unsubVisits();
    };
  }, [dayId]);

  // Compute totals
  const share = settings?.contractorShare ?? 0.7;
  const totals = useMemo(() => {
    return dayTotals(visits, share, day?.bankedAmount);
  }, [visits, share, day?.bankedAmount]);

  // Save banked cash
  const handleSaveBanked = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayId) return;

    const amountNum = parseFloat(bankedInput);
    if (isNaN(amountNum) || amountNum < 0) {
      alert('Please enter a valid banked cash amount.');
      return;
    }

    setSavingBanked(true);
    try {
      await setBanked(dayId, amountNum, bankedNoteInput.trim() || undefined);
      setBankedFeedback('Banked amount saved successfully!');
      setTimeout(() => setBankedFeedback(null), 3000);
    } catch (err) {
      console.error('Failed to set banked amount:', err);
      alert('Error saving banked amount.');
    } finally {
      setSavingBanked(false);
    }
  };

  // Export to Excel handler
  const handleExportExcel = () => {
    if (!day) return;
    try {
      exportDayToExcel(day, visits, undefined, share);
    } catch (err) {
      console.error('Failed to export to Excel:', err);
      alert('Error exporting day to Excel.');
    }
  };

  if (!dayId) {
    return (
      <div className="run-container">
        <div className="card">
          <p>No day ID provided.</p>
          <button className="btn" onClick={() => navigate('/')}>
            Back to Today's Run
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="run-container">
        <div className="summary-empty-state">Loading day summary...</div>
      </div>
    );
  }

  // Combined notes logged today (from visits + notes collection)
  const allNotesToday = [
    ...visits
      .filter((v) => v.note)
      .map((v) => ({
        id: `v-${v.id}`,
        title: v.name,
        text: v.note || '',
        followUp: false,
        author: v.updatedBy || 'Field',
      })),
    ...notes.map((n) => ({
      id: n.id,
      title: n.businessId ? 'Business Note' : 'General Note',
      text: n.text,
      followUp: n.followUp,
      author: n.author || 'User',
    })),
  ];

  return (
    <div className="run-container">
      {/* Header with Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => navigate('/')}
          style={{ minHeight: '40px', padding: '0.4rem 0.8rem', fontSize: '0.9rem' }}
        >
          ← Back to Run
        </button>

        <button
          type="button"
          className="btn btn-success"
          onClick={handleExportExcel}
          style={{ minHeight: '40px', padding: '0.4rem 0.8rem', fontSize: '0.9rem' }}
        >
          📊 Export to Excel
        </button>
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.25rem' }}>Day Summary</h2>
        <div style={{ color: '#6c757d', fontSize: '0.9rem' }}>
          <strong>{day?.date}</strong> • {day?.roundId ? ROUND_NAMES[day.roundId] : ''}
          {day?.closed ? ' (Closed)' : ' (Active)'}
        </div>
      </div>

      {/* Summary Metrics Grid */}
      <div className="summary-grid">
        {/* Cash to deposit */}
        <div className="summary-card highlight-cash">
          <div className="summary-metric-title">Cash to Deposit</div>
          <div className="summary-metric-value" style={{ color: 'var(--success, #2e7d32)' }}>
            ${totals.cash.toFixed(2)}
          </div>
        </div>

        {/* Total Day Revenue */}
        <div className="summary-card highlight-total">
          <div className="summary-metric-title">Total Day Revenue</div>
          <div className="summary-metric-value" style={{ color: 'var(--primary, #1976d2)' }}>
            ${totals.total.toFixed(2)}
          </div>
        </div>

        {/* Contractor Share */}
        <div className="summary-card highlight-contractor">
          <div className="summary-metric-title">
            Contractor {Math.round(share * 100)}% Share
          </div>
          <div className="summary-metric-value" style={{ color: '#8e24aa' }}>
            ${totals.contractorShare.toFixed(2)}
          </div>
        </div>

        {/* Bank Total and Breakdown */}
        <div className="summary-card highlight-bank">
          <div className="summary-metric-title">Bank Transfer Total</div>
          <div className="summary-metric-value" style={{ color: '#0288d1' }}>
            ${totals.bank.toFixed(2)}
          </div>
          <div className="summary-breakdown-list">
            <div className="summary-breakdown-item">
              <span>Transfer:</span>
              <strong>${totals.bankBreakdown.transfer.toFixed(2)}</strong>
            </div>
            <div className="summary-breakdown-item">
              <span>Account:</span>
              <strong>${totals.bankBreakdown.account.toFixed(2)}</strong>
            </div>
            <div className="summary-breakdown-item">
              <span>Prepaid:</span>
              <strong>${totals.bankBreakdown.prepaid.toFixed(2)}</strong>
            </div>
            <div className="summary-breakdown-item">
              <span>Cheque:</span>
              <strong>${totals.bankBreakdown.cheque.toFixed(2)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Banked Cash Section */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <h3 style={{ fontSize: '1.1rem', marginBottom: '0.75rem' }}>Banked Cash Reconciliation</h3>

        {/* Banked Difference Alert */}
        {day?.bankedAmount != null && (
          <div>
            {totals.bankedDifference === 0 ? (
              <div className="summary-alert match">
                ✓ Banked cash matches collected cash exactly ($0.00 difference)
              </div>
            ) : (
              <div className="summary-alert mismatch">
                ⚠️ Banked Cash Mismatch: Banked ${day.bankedAmount.toFixed(2)} vs Cash To Deposit ${totals.cash.toFixed(2)}
                <br />
                Difference: {totals.bankedDifference != null && totals.bankedDifference > 0 ? '+' : ''}
                ${totals.bankedDifference?.toFixed(2)}
              </div>
            )}
          </div>
        )}

        {bankedFeedback && (
          <div className="summary-alert match" style={{ marginBottom: '0.75rem' }}>
            {bankedFeedback}
          </div>
        )}

        <form onSubmit={handleSaveBanked}>
          <div className="run-selector-grid">
            <div className="run-field">
              <label htmlFor="banked-amount">Banked Cash Amount ($)</label>
              <input
                id="banked-amount"
                type="number"
                step="0.01"
                min="0"
                className="run-input"
                placeholder="Enter amount banked"
                value={bankedInput}
                onChange={(e) => setBankedInput(e.target.value)}
                required
              />
            </div>

            <div className="run-field">
              <label htmlFor="banked-note">Deposit Note / Receipt No.</label>
              <input
                id="banked-note"
                type="text"
                className="run-input"
                placeholder="e.g. Deposited at CBA ATM #12"
                value={bankedNoteInput}
                onChange={(e) => setBankedNoteInput(e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginTop: '0.75rem' }}>
            <button
              type="submit"
              className="btn btn-block"
              style={{ minHeight: '44px' }}
              disabled={savingBanked}
            >
              {savingBanked ? 'Saving...' : 'Save Banked Cash'}
            </button>
          </div>
        </form>
      </div>

      {/* Jobs On Account List */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h3 style={{ fontSize: '1.1rem' }}>Jobs On Account ({totals.onAccountList.length})</h3>
          <span className="badge badge-account">INVOICED</span>
        </div>

        {totals.onAccountList.length === 0 ? (
          <div className="summary-empty-state">No jobs placed on account today.</div>
        ) : (
          <table className="summary-table">
            <thead>
              <tr>
                <th>Business Name</th>
                <th>Group</th>
                <th>Note</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {totals.onAccountList.map((v) => (
                <tr key={v.id}>
                  <td style={{ fontWeight: 600 }}>{v.name}</td>
                  <td style={{ color: '#6c757d' }}>{v.group || '—'}</td>
                  <td style={{ color: '#6c757d', fontSize: '0.85rem' }}>{v.note || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>
                    ${(v.amount ?? v.price).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Jobs Not Done List */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h3 style={{ fontSize: '1.1rem' }}>Jobs Not Done ({totals.notDoneList.length})</h3>
          <span className="badge badge-reason">MISSED / SKIPPED</span>
        </div>

        {totals.notDoneList.length === 0 ? (
          <div className="summary-empty-state">All scheduled jobs were completed!</div>
        ) : (
          <table className="summary-table">
            <thead>
              <tr>
                <th>Business Name</th>
                <th>Reason</th>
                <th>Note</th>
                <th style={{ textAlign: 'right' }}>Price</th>
              </tr>
            </thead>
            <tbody>
              {totals.notDoneList.map((v) => (
                <tr key={v.id}>
                  <td style={{ fontWeight: 600 }}>{v.name}</td>
                  <td>
                    <span className="badge badge-reason">
                      {v.notDoneReason ? REASON_LABELS[v.notDoneReason] : 'Not Done'}
                    </span>
                  </td>
                  <td style={{ color: '#6c757d', fontSize: '0.85rem' }}>{v.note || '—'}</td>
                  <td style={{ textAlign: 'right', color: '#6c757d' }}>
                    ${v.price.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Summary of Notes Logged Today */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h3 style={{ fontSize: '1.1rem' }}>Notes Logged Today ({allNotesToday.length})</h3>
          <span className="badge badge-note">FIELD NOTES</span>
        </div>

        {allNotesToday.length === 0 ? (
          <div className="summary-empty-state">No notes recorded today.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {allNotesToday.map((n) => (
              <div
                key={n.id}
                style={{
                  background: '#f8f9fa',
                  padding: '0.75rem',
                  borderRadius: '6px',
                  borderLeft: '4px solid #f57f17',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{n.title}</span>
                  {n.followUp && <span className="badge badge-reason">🚩 Follow-up</span>}
                </div>
                <div style={{ fontSize: '0.88rem', color: '#333' }}>{n.text}</div>
                <div style={{ fontSize: '0.75rem', color: '#888', marginTop: '0.25rem' }}>
                  By: {n.author}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
