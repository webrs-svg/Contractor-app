import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Day, Visit, Settings, Note, NotDoneReason, Business, InvoiceProfile } from '../types';
import {
  watchDay,
  watchVisits,
  setBanked,
  setDayClosed,
  deleteDay,
  listNotes,
  getSettings,
  listBusinesses,
  planDayEmails,
  resendVisitEmail,
  viewVisitPdf,
  DEFAULT_INVOICE_PROFILE,
} from '../data/api';
import { dayTotals, round2 } from '../lib/totals';
import { exportDayToExcel } from '../lib/export';
import { ROUND_NAMES } from '../lib/rounds';
import { SendEmailsModal } from '../components/run/SendEmailsModal';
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
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showSendModal, setShowSendModal] = useState<boolean>(false);
  const [resendingVisitId, setResendingVisitId] = useState<string | null>(null);

  // Banked cash form state
  const [bankedInput, setBankedInput] = useState<string>('');
  const [bankedNoteInput, setBankedNoteInput] = useState<string>('');
  const [savingBanked, setSavingBanked] = useState<boolean>(false);
  const [bankedFeedback, setBankedFeedback] = useState<string | null>(null);

  // Load settings and businesses on mount
  useEffect(() => {
    getSettings().then(setSettings).catch(console.error);
    listBusinesses().then(setBusinesses).catch(console.error);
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

  // Business map
  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  // Compute totals
  const share = settings?.contractorShare ?? 0.7;
  const totals = useMemo(() => {
    return dayTotals(visits, share, day?.bankedAmount);
  }, [visits, share, day?.bankedAmount]);

  const invoiceProfile: InvoiceProfile = useMemo(() => {
    return settings?.invoiceProfile
      ? { ...DEFAULT_INVOICE_PROFILE, ...settings.invoiceProfile }
      : DEFAULT_INVOICE_PROFILE;
  }, [settings]);

  // Compute email plan for today
  const emailPlan = useMemo(() => {
    return planDayEmails(visits, businessMap);
  }, [visits, businessMap]);

  // Completed visits for the email delivery breakdown
  const doneVisits = useMemo(() => {
    return visits.filter((v) => v.status === 'done' && (typeof v.amount === 'number' ? v.amount : v.price) > 0);
  }, [visits]);

  // View PDF receipt or invoice for a visit
  const handleViewVisitPdf = async (visit: Visit) => {
    if (!day) return;
    try {
      const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
      await viewVisitPdf(day.date, visit, bus, invoiceProfile);
    } catch (err: any) {
      console.error('Failed to open PDF:', err);
      alert(`Error opening PDF: ${err?.message || err}`);
    }
  };

  // Resend an individual visit email
  const handleResendVisit = async (visit: Visit) => {
    if (!day) return;
    const storedBus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
    const fallbackEmail = visit.emailTo?.trim();
    const bus: Business | undefined = storedBus
      ? storedBus.email?.trim()
        ? storedBus
        : fallbackEmail
        ? { ...storedBus, email: fallbackEmail }
        : storedBus
      : fallbackEmail
      ? ({
          id: visit.businessId || 'extra',
          name: visit.name,
          suburb: '',
          email: fallbackEmail,
          defaultPayment: visit.payment || 'cash',
          status: 'active',
          updatedAt: visit.updatedAt || 0,
          updatedBy: visit.updatedBy || 'system',
        } as Business)
      : undefined;

    if (!bus) {
      alert(
        visit.businessId
          ? 'Business record not found for this visit.'
          : `Please add an email address for "${visit.name}" before sending.`
      );
      return;
    }
    if (!bus.email || !bus.email.trim()) {
      alert(`Please add an email address for ${bus.name} before sending.`);
      if (visit.businessId) {
        navigate(`/businesses/${bus.id}`);
      }
      return;
    }

    setResendingVisitId(visit.id);
    try {
      const result = await resendVisitEmail(day.id, day.date, visit, bus, invoiceProfile);
      if (result?.status === 'sent') {
        alert(`Successfully resent to ${result.recipient || bus.email}!`);
      } else {
        alert(`Failed to send email: ${result?.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      console.error('Failed to resend email:', err);
      alert(`Error resending email: ${err?.message || err}`);
    } finally {
      setResendingVisitId(null);
    }
  };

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

  // Toggle run finished / closed state
  const handleToggleClosed = async () => {
    if (!day) return;
    const isCurrentlyClosed = !!day.closed;
    const confirmMsg = isCurrentlyClosed
      ? `Re-open run for ${day.roundId ? ROUND_NAMES[day.roundId] : ''} on ${day.date}?\n\nThis will temporarily remove it from Monthly totals until marked finished again.`
      : `Mark run for ${day.roundId ? ROUND_NAMES[day.roundId] : ''} on ${day.date} as finished?\n\nThis will log the run to your Monthly tab and totals registry.`;

    if (!window.confirm(confirmMsg)) return;

    try {
      await setDayClosed(day.id, !isCurrentlyClosed);
      if (!isCurrentlyClosed) {
        alert('Run marked as finished and logged to the Monthly tab and totals registry.');
      }
    } catch (err: any) {
      console.error('Failed to update run status:', err);
      alert(`Error updating run status: ${err?.message || err}`);
    }
  };

  // Delete entire day run
  const handleDeleteDay = async () => {
    if (!day) return;
    const confirmMsg = `Are you sure you want to delete the run for ${day.roundId ? ROUND_NAMES[day.roundId] : ''} on ${day.date}?\n\nThis will permanently delete this day run and all its visit records.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setLoading(true);
      await deleteDay(day.id);
      alert('Day run deleted successfully.');
      navigate('/');
    } catch (err: any) {
      console.error('Failed to delete run:', err);
      alert(`Error deleting run: ${err?.message || err}`);
      setLoading(false);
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
  const linkedVisitIds = new Set(notes.map((n) => n.visitId).filter(Boolean));
  const noteKeys = new Set(
    notes.map((n) => `${n.businessId || ''}|${(n.text || '').trim()}`)
  );
  const allNotesToday = [
    ...notes.map((n) => ({
      id: n.id,
      title: n.businessId ? businessMap.get(n.businessId)?.name || 'Business Note' : 'General Note',
      text: n.text,
      followUp: n.followUp,
      author: n.author || 'User',
    })),
    ...visits
      .filter(
        (v) =>
          v.note &&
          !linkedVisitIds.has(v.id) &&
          !noteKeys.has(`${v.businessId || ''}|${(v.note || '').trim()}`)
      )
      .map((v) => ({
        id: `v-${v.id}`,
        title: v.name,
        text: v.note || '',
        followUp: Boolean(v.followUp),
        author: v.updatedBy || 'Field',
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

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {day?.closed ? (
            <button
              type="button"
              className="btn btn-success"
              style={{
                minHeight: '40px',
                padding: '0.4rem 0.9rem',
                fontSize: '0.9rem',
                fontWeight: 600,
                backgroundColor: '#16a34a',
                borderColor: '#15803d',
              }}
              onClick={handleToggleClosed}
              title="Click to re-open run"
            >
              ✓ Run Finished
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{
                minHeight: '40px',
                padding: '0.4rem 0.9rem',
                fontSize: '0.9rem',
                fontWeight: 600,
                backgroundColor: '#16a34a',
                borderColor: '#15803d',
                color: '#ffffff',
              }}
              onClick={handleToggleClosed}
              title="Click when you finish your day so it is added to the Monthly tab"
            >
              🏁 Run finished
            </button>
          )}

          {emailPlan.toSend.length > 0 && (
            <button
              type="button"
              className="btn"
              style={{
                minHeight: '40px',
                padding: '0.4rem 0.9rem',
                fontSize: '0.9rem',
                background: '#0284c7',
                borderColor: '#0284c7',
              }}
              onClick={() => setShowSendModal(true)}
            >
              ✉ Send Unsent ({emailPlan.toSend.length})
            </button>
          )}

          <button
            type="button"
            className="btn btn-success"
            onClick={handleExportExcel}
            style={{ minHeight: '40px', padding: '0.4rem 0.8rem', fontSize: '0.9rem' }}
          >
            📊 Export to Excel
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={handleDeleteDay}
            style={{
              minHeight: '40px',
              padding: '0.4rem 0.8rem',
              fontSize: '0.9rem',
              backgroundColor: '#ef4444',
              borderColor: '#dc2626',
              color: '#ffffff',
            }}
            title="Permanently remove this day run and all its visits"
          >
            🗑 Delete Run
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.25rem' }}>Day Summary</h2>
        <div
          style={{
            color: '#6c757d',
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            flexWrap: 'wrap',
            marginTop: '0.25rem',
          }}
        >
          <span>
            <strong>{day?.date}</strong> • {day?.roundId ? ROUND_NAMES[day.roundId] : ''}
          </span>
          <span
            style={{
              display: 'inline-block',
              padding: '0.2rem 0.6rem',
              borderRadius: '999px',
              fontSize: '0.78rem',
              fontWeight: 600,
              backgroundColor: day?.closed ? '#dcfce7' : '#fef3c7',
              color: day?.closed ? '#166534' : '#92400e',
              border: `1px solid ${day?.closed ? '#bbf7d0' : '#fde68a'}`,
            }}
          >
            {day?.closed ? '✓ Run Finished (Logged to Monthly)' : '⏳ In Progress (Not logged to Monthly yet)'}
          </span>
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

      {/* Email Receipts & Invoices Action Card */}
      <div
        className="card"
        style={{
          marginBottom: '1rem',
          borderLeft: '4px solid #0284c7',
          background: '#f0f9ff',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ fontSize: '1.15rem', color: '#0369a1', margin: 0 }}>
              ✉ Email Receipts & Invoices
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#475569', margin: '0.25rem 0 0' }}>
              Emails are automatically sent as each shop is marked done from <strong>{invoiceProfile.senderEmail}</strong>. You can also review or send any remaining emails here.
            </p>
          </div>

          <button
            type="button"
            className="btn"
            style={{
              minHeight: '44px',
              padding: '0.5rem 1.25rem',
              fontSize: '0.95rem',
              fontWeight: 700,
              background: '#0284c7',
              borderColor: '#0284c7',
              whiteSpace: 'nowrap',
            }}
            onClick={() => setShowSendModal(true)}
          >
            ✉ {emailPlan.toSend.length > 0 ? `Send Unsent (${emailPlan.toSend.length})` : 'Review Email Status'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
          <span
            style={{
              padding: '0.25rem 0.6rem',
              borderRadius: '999px',
              background: emailPlan.toSend.length > 0 ? '#bae6fd' : '#e2e8f0',
              color: emailPlan.toSend.length > 0 ? '#0369a1' : '#64748b',
              fontWeight: 600,
            }}
          >
            ● {emailPlan.toSend.length} Ready to Send
          </span>

          <span
            style={{
              padding: '0.25rem 0.6rem',
              borderRadius: '999px',
              background: emailPlan.alreadySent.length > 0 ? '#dcfce7' : '#e2e8f0',
              color: emailPlan.alreadySent.length > 0 ? '#15803d' : '#64748b',
              fontWeight: 600,
            }}
          >
            ✓ {emailPlan.alreadySent.length} Already Sent
          </span>

          {emailPlan.missingEmail.length > 0 && (
            <span
              style={{
                padding: '0.25rem 0.6rem',
                borderRadius: '999px',
                background: '#fee2e2',
                color: '#b91c1c',
                fontWeight: 600,
              }}
            >
              ⚠ {emailPlan.missingEmail.length} Missing Email
            </span>
          )}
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

      {/* Completed Jobs & Email Status List */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', margin: 0 }}>Completed Jobs & Email Status ({doneVisits.length})</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.2rem 0 0' }}>
              Tracking receipt and invoice delivery for completed visits today.
            </p>
          </div>
          {emailPlan.toSend.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: '0.85rem', padding: '0.35rem 0.75rem', minHeight: '34px' }}
              onClick={() => setShowSendModal(true)}
            >
              ✉ Send Unsent ({emailPlan.toSend.length})
            </button>
          )}
        </div>

        {doneVisits.length === 0 ? (
          <div className="summary-empty-state">No completed visits recorded today.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="summary-table">
              <thead>
                <tr>
                  <th>Job / Business</th>
                  <th>Payment</th>
                  <th>Doc #</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th>Email Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {doneVisits.map((v) => {
                  const bus = v.businessId ? businessMap.get(v.businessId) : undefined;
                  const hasEmail = Boolean(
                    (bus?.email && bus.email.trim()) || (v.emailTo && v.emailTo.trim())
                  );
                  const isSent = v.emailStatus === 'sent';
                  const isError = v.emailStatus === 'error';
                  const isResending = resendingVisitId === v.id;

                  return (
                    <tr key={v.id}>
                      <td style={{ fontWeight: 600 }}>
                        {v.name}
                        {bus?.suburb && (
                          <span style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '0.4rem', fontWeight: 400 }}>
                            ({bus.suburb})
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={`badge badge-${v.payment || 'cash'}`}>
                          {(v.payment || 'cash').toUpperCase()}
                        </span>
                        {(v.unpaid || (v.paid === false && v.status === 'done')) && (
                          <span
                            className="badge"
                            style={{
                              marginLeft: '0.3rem',
                              background: '#fef3c7',
                              color: '#92400e',
                              border: '1px solid #fde68a',
                              fontWeight: 700,
                            }}
                            title="Unpaid (in Pending tab)"
                          >
                            ⚠️ UNPAID
                          </span>
                        )}
                        {v.paid && (
                          <span
                            className="badge"
                            style={{
                              marginLeft: '0.3rem',
                              background: '#dcfce7',
                              color: '#15803d',
                              border: '1px solid #86efac',
                            }}
                            title="Paid"
                          >
                            ✓ PAID
                          </span>
                        )}
                      </td>
                      <td>
                        {v.docNumber ? (
                          <button
                            type="button"
                            onClick={() => handleViewVisitPdf(v)}
                            title="Click to view PDF"
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              fontWeight: 600,
                              fontSize: '0.85rem',
                              color: '#0284c7',
                              textDecoration: 'underline',
                              cursor: 'pointer',
                            }}
                          >
                            {v.docNumber} 📄
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>
                        ${(v.amount ?? v.price).toFixed(2)}
                      </td>
                      <td>
                        {isSent ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              background: '#dcfce7',
                              color: '#15803d',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                            }}
                            title={`Sent to: ${v.emailTo || bus?.email}`}
                          >
                            ✓ Sent
                          </span>
                        ) : isError ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              background: '#fee2e2',
                              color: '#b91c1c',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                            }}
                            title={v.emailError}
                          >
                            ❌ Error
                          </span>
                        ) : !hasEmail ? (
                          <span
                            style={{
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              background: '#fffbeb',
                              color: '#b45309',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                            }}
                          >
                            ⚠ No Email
                          </span>
                        ) : (
                          <span
                            style={{
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              background: '#f1f5f9',
                              color: '#475569',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                            }}
                          >
                            ⏳ Pending
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem', justifyContent: 'flex-end' }}>
                          {v.docNumber && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '0.2rem 0.5rem',
                                fontSize: '0.75rem',
                                minHeight: '28px',
                              }}
                              onClick={() => handleViewVisitPdf(v)}
                              title="View PDF receipt/invoice"
                            >
                              📄 PDF
                            </button>
                          )}
                          {hasEmail ? (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '0.2rem 0.5rem',
                                fontSize: '0.75rem',
                                minHeight: '28px',
                              }}
                              onClick={() => handleResendVisit(v)}
                              disabled={isResending}
                              title="Resend email with receipt or invoice PDF"
                            >
                              {isResending ? 'Sending...' : isSent ? 'Resend' : 'Send'}
                            </button>
                          ) : v.businessId ? (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '0.2rem 0.5rem',
                                fontSize: '0.75rem',
                                minHeight: '28px',
                              }}
                              onClick={() => navigate(`/businesses/${v.businessId}`)}
                            >
                              + Email
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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

      {/* Send Emails Modal */}
      {showSendModal && day && (
        <SendEmailsModal
          dayId={day.id}
          date={day.date}
          visits={visits}
          businesses={businesses}
          profile={invoiceProfile}
          onClose={() => setShowSendModal(false)}
          onSuccess={() => {
            // Visits will update automatically via real-time watcher
          }}
        />
      )}
    </div>
  );
};
