import React, { useState } from 'react';
import { Visit, Business, PaymentType, NotDoneReason } from '../../types';
import { describeFrequency } from '../../lib/rounds';
import { isEmailSendingActive } from '../../data/api';

export interface VisitDetailModalProps {
  visit: Visit;
  business?: Business;
  frequency?: string;
  jobDescription?: string;
  isSendingEmail?: boolean;
  onClose: () => void;
  onViewPdf?: (visit: Visit) => Promise<void> | void;
  onEditEmail?: (visit: Visit, business?: Business) => Promise<void> | void;
  onResendEmail?: (visit: Visit) => Promise<void> | void;
  onSave: (patch: {
    amount: number;
    payment: PaymentType;
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: NotDoneReason;
    note?: string;
    followUp?: boolean;
    saveToPermanentNotes?: boolean;
    paid?: boolean;
    unpaid?: boolean;
  }) => Promise<void>;
}

const PAYMENT_OPTIONS: { id: PaymentType; label: string }[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'account', label: 'Account' },
  { id: 'prepaid', label: 'Prepaid' },
  { id: 'cheque', label: 'Cheque' },
];

const REASON_OPTIONS: { id: NotDoneReason; label: string }[] = [
  { id: 'closed', label: 'Shop Closed' },
  { id: 'askedNot', label: 'Asked Not To Clean' },
  { id: 'notDue', label: 'Not Due Yet' },
  { id: 'noTime', label: 'Ran Out Of Time' },
  { id: 'other', label: 'Other Reason' },
];

export const VisitDetailModal: React.FC<VisitDetailModalProps> = ({
  visit,
  business,
  frequency,
  jobDescription,
  isSendingEmail = false,
  onClose,
  onViewPdf,
  onEditEmail,
  onResendEmail,
  onSave,
}) => {
  const effectiveEmail = business?.email?.trim() || visit.emailTo?.trim() || '';
  const hasEmail = Boolean(effectiveEmail);
  const rawFreq = visit.frequency || frequency || '';
  const freqLabel = describeFrequency(rawFreq);
  const jobDescLabel = (visit.jobDescription || jobDescription || '').trim();

  const [amount, setAmount] = useState<string>(
    String(typeof visit.amount === 'number' ? visit.amount : visit.price)
  );
  const [payment, setPayment] = useState<PaymentType>(visit.payment || 'cash');
  const [status, setStatus] = useState<'pending' | 'done' | 'notDone'>(visit.status || 'pending');
  const [notDoneReason, setNotDoneReason] = useState<NotDoneReason>(visit.notDoneReason || 'closed');
  const [note, setNote] = useState<string>(visit.note || '');
  const [followUp, setFollowUp] = useState<boolean>(Boolean(visit.followUp));
  const [saveToPermanentNotes, setSaveToPermanentNotes] = useState<boolean>(false);

  const isInitiallyUnpaid =
    visit.unpaid === true ||
    visit.paid === false ||
    (visit.payment === 'account' && visit.paid !== true);
  const [unpaid, setUnpaid] = useState<boolean>(isInitiallyUnpaid);
  const [saving, setSaving] = useState<boolean>(false);
  const isCurrentlySending = Boolean(isSendingEmail || isEmailSendingActive(visit));

  const handleResendClick = async () => {
    if (!onResendEmail || isCurrentlySending) return;
    if (!hasEmail) {
      if (onEditEmail) {
        onEditEmail(visit, business);
      } else {
        alert(`Please add an email address for "${visit.name}" before sending.`);
      }
      return;
    }

    if (visit.emailStatus === 'sent') {
      const ok = window.confirm(
        `A receipt/invoice (${visit.docNumber || 'already sent'}) was already sent to ${visit.emailTo || effectiveEmail}. Send it again?`
      );
      if (!ok) return;
    }

    await onResendEmail({
      ...visit,
      amount: Number(amount) || 0,
      payment,
      status,
      notDoneReason: status === 'notDone' ? notDoneReason : undefined,
      note: note.trim() || undefined,
      unpaid,
      paid: !unpaid,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        amount: Number(amount) || 0,
        payment,
        status,
        notDoneReason: status === 'notDone' ? notDoneReason : undefined,
        note: note.trim() || undefined,
        followUp,
        saveToPermanentNotes: Boolean(business && note.trim() && saveToPermanentNotes),
        unpaid,
        paid: !unpaid,
      });
      onClose();
    } catch (err) {
      console.error('Failed to save visit detail:', err);
      alert('Error saving changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="run-modal-overlay" onClick={onClose}>
      <div className="run-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="run-modal-header">
          <div>
            <h3 className="run-modal-title">{visit.name}</h3>
            <div style={{ fontSize: '0.85rem', color: '#6c757d', marginTop: '0.2rem' }}>
              Base Price: ${visit.price.toFixed(2)}
              {business?.suburb && ` • ${business.suburb}`}
              {freqLabel && ` • ↻ ${freqLabel}`}
              {jobDescLabel && ` • ${jobDescLabel}`}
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

        {/* Receipt / Document info bar */}
        {(visit.emailStatus === 'sent' || visit.docNumber) && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: '180px' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#15803d' }}>
                ✉ {visit.docNumber || 'Receipt / Invoice Sent'}
              </div>
              {visit.emailTo && (
                <div style={{ fontSize: '0.78rem', color: '#166534' }}>
                  Sent to {visit.emailTo}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              {onViewPdf && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    padding: '0.35rem 0.7rem',
                    fontSize: '0.82rem',
                    minHeight: '34px',
                    whiteSpace: 'nowrap',
                  }}
                  onClick={() => onViewPdf(visit)}
                >
                  📄 View PDF
                </button>
              )}
              {onResendEmail && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    padding: '0.35rem 0.7rem',
                    fontSize: '0.82rem',
                    minHeight: '34px',
                    whiteSpace: 'nowrap',
                    fontWeight: 600,
                  }}
                  onClick={handleResendClick}
                  disabled={isCurrentlySending}
                  title="Resend email receipt or invoice"
                >
                  {isCurrentlySending ? '⏳ Sending...' : '↻ Resend Email'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Email send error bar */}
        {visit.emailStatus === 'error' && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: '180px' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#b91c1c' }}>
                ❌ Email Failed to Send
              </div>
              {visit.emailError && (
                <div style={{ fontSize: '0.78rem', color: '#991b1b' }}>{visit.emailError}</div>
              )}
            </div>
            {onResendEmail && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  padding: '0.35rem 0.7rem',
                  fontSize: '0.82rem',
                  minHeight: '34px',
                  whiteSpace: 'nowrap',
                  fontWeight: 600,
                }}
                onClick={handleResendClick}
                disabled={isCurrentlySending}
                title="Retry sending email receipt or invoice"
              >
                {isCurrentlySending ? '⏳ Sending...' : '↻ Resend Email'}
              </button>
            )}
          </div>
        )}

        {/* Customer Email status + Send Receipt / Update Email */}
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.65rem 0.85rem',
            borderRadius: '8px',
            background: hasEmail ? '#f0fdf4' : '#fef2f2',
            border: hasEmail ? '1px solid #bbf7d0' : '1px solid #fecaca',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1, minWidth: '180px' }}>
            <span
              className={`email-light-bulb ${hasEmail ? 'green' : 'red'}`}
              style={{ width: '10px', height: '10px' }}
            />
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: hasEmail ? '#166534' : '#991b1b' }}>
                {hasEmail ? 'Customer Email' : 'No Email Address'}
              </div>
              <div style={{ fontSize: '0.78rem', color: hasEmail ? '#15803d' : '#b91c1c', wordBreak: 'break-all' }}>
                {hasEmail ? effectiveEmail : 'Add email to send receipt/invoice'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            {hasEmail &&
              onResendEmail &&
              visit.emailStatus !== 'sent' &&
              visit.emailStatus !== 'error' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    padding: '0.35rem 0.7rem',
                    fontSize: '0.82rem',
                    minHeight: '34px',
                    whiteSpace: 'nowrap',
                    background: '#166534',
                    color: '#fff',
                    borderColor: '#166534',
                  }}
                  onClick={handleResendClick}
                  disabled={isCurrentlySending}
                >
                  {isCurrentlySending ? '⏳ Sending...' : '✉ Send Receipt'}
                </button>
              )}
            {onEditEmail && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  padding: '0.35rem 0.7rem',
                  fontSize: '0.82rem',
                  minHeight: '34px',
                  whiteSpace: 'nowrap',
                }}
                onClick={() => onEditEmail(visit, business)}
              >
                {hasEmail ? '✎ Edit Email' : '+ Add Email'}
              </button>
            )}
          </div>
        </div>

        {(business?.permanentNotes || business?.accessInfo) && (
          <div className="business-info-box">
            {business.permanentNotes && (
              <div style={{ marginBottom: business.accessInfo ? '0.35rem' : 0 }}>
                <strong>Permanent Notes:</strong> {business.permanentNotes}
              </div>
            )}
            {business.accessInfo && (
              <div>
                <strong>Access:</strong> {business.accessInfo}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="run-field" style={{ marginBottom: '1rem' }}>
            <label htmlFor="visit-amount">Amount Charged ($)</label>
            <input
              id="visit-amount"
              type="number"
              step="0.01"
              min="0"
              className="run-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          <div className="run-field" style={{ marginBottom: '1rem' }}>
            <label>Payment Type</label>
            <div className="payment-picker">
              {PAYMENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`payment-pill ${payment === opt.id ? 'selected' : ''}`}
                  onClick={() => setPayment(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Received Status */}
          <div className="run-field" style={{ marginBottom: '1rem' }}>
            <label>Payment Received Status</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              <button
                type="button"
                className={`payment-pill ${!unpaid ? 'selected' : ''}`}
                style={{
                  background: !unpaid ? '#16a34a' : '#f8f9fa',
                  color: !unpaid ? '#fff' : '#334155',
                  borderColor: !unpaid ? '#16a34a' : '#cbd5e1',
                  fontWeight: 600,
                  minHeight: '44px',
                }}
                onClick={() => setUnpaid(false)}
              >
                ✓ Paid
              </button>
              <button
                type="button"
                className={`payment-pill ${unpaid ? 'selected' : ''}`}
                style={{
                  background: unpaid ? '#d97706' : '#f8f9fa',
                  color: unpaid ? '#fff' : '#334155',
                  borderColor: unpaid ? '#d97706' : '#cbd5e1',
                  fontWeight: 600,
                  minHeight: '44px',
                }}
                onClick={() => setUnpaid(true)}
              >
                ⚠️ Mark as Unpaid
              </button>
            </div>
            {unpaid && (
              <div
                style={{
                  marginTop: '0.5rem',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '6px',
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <span>⚠️</span>
                <span>
                  Marked as unpaid (no cash receipt will be sent). Tick &quot;Flag for Follow-up&quot; below if you want this job in the Pending tab.
                </span>
              </div>
            )}
          </div>

          <div className="run-field" style={{ marginBottom: '1rem' }}>
            <label>Job Status</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
              <button
                type="button"
                className={`payment-pill ${status === 'done' ? 'selected' : ''}`}
                style={{
                  background: status === 'done' ? 'var(--success, #2e7d32)' : '#f8f9fa',
                  borderColor: status === 'done' ? 'var(--success, #2e7d32)' : '#cfd8dc',
                  color: status === 'done' ? '#fff' : '#37474f',
                }}
                onClick={() => setStatus('done')}
              >
                ✓ Done
              </button>
              <button
                type="button"
                className={`payment-pill ${status === 'pending' ? 'selected' : ''}`}
                onClick={() => setStatus('pending')}
              >
                ⏳ Pending
              </button>
              <button
                type="button"
                className={`payment-pill ${status === 'notDone' ? 'selected' : ''}`}
                style={{
                  background: status === 'notDone' ? 'var(--danger, #d32f2f)' : '#f8f9fa',
                  borderColor: status === 'notDone' ? 'var(--danger, #d32f2f)' : '#cfd8dc',
                  color: status === 'notDone' ? '#fff' : '#37474f',
                }}
                onClick={() => setStatus('notDone')}
              >
                ✕ Not Done
              </button>
            </div>
          </div>

          {status === 'notDone' && (
            <div className="run-field" style={{ marginBottom: '1rem' }}>
              <label>Reason Not Done</label>
              <div className="reason-picker">
                {REASON_OPTIONS.map((r) => (
                  <label
                    key={r.id}
                    className={`reason-option ${notDoneReason === r.id ? 'selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="notDoneReason"
                      value={r.id}
                      checked={notDoneReason === r.id}
                      onChange={() => setNotDoneReason(r.id)}
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="run-field" style={{ marginBottom: '1rem' }}>
            <label htmlFor="visit-note">Job Note</label>
            <textarea
              id="visit-note"
              className="run-input"
              rows={3}
              placeholder="e.g. Cleaned extra side windows, key placed under mat..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              style={{ minHeight: '80px', resize: 'vertical' }}
            />
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginTop: '0.5rem',
                cursor: 'pointer',
                fontSize: '0.9rem',
                fontWeight: 600,
                color: '#d32f2f',
                textTransform: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={followUp}
                onChange={(e) => setFollowUp(e.target.checked)}
                style={{ width: '18px', height: '18px' }}
              />
              🚩 Flag for Follow-up (adds to Pending tab)
            </label>
            {business && note.trim().length > 0 && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginTop: '0.45rem',
                  cursor: 'pointer',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  color: '#0369a1',
                  textTransform: 'none',
                }}
              >
                <input
                  type="checkbox"
                  checked={saveToPermanentNotes}
                  onChange={(e) => setSaveToPermanentNotes(e.target.checked)}
                  style={{ width: '18px', height: '18px' }}
                />
                📌 Also save note to shop Permanent Notes (shared with team)
              </label>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1, minHeight: '46px' }}
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-success"
              style={{ flex: 2, minHeight: '46px' }}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
