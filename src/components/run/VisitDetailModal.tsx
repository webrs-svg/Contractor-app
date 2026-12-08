import React, { useState } from 'react';
import { Visit, Business, PaymentType, NotDoneReason } from '../../types';
import { describeFrequency } from '../../lib/rounds';

interface VisitDetailModalProps {
  visit: Visit;
  business?: Business | null;
  frequency?: string;
  jobDescription?: string;
  isSendingEmail?: boolean;
  onClose: () => void;
  onViewPdf?: (visit: Visit) => void;
  onEditEmail?: (visit: Visit, business?: Business | null) => void;
  onResendEmail?: (visit: Visit) => Promise<void> | void;
  onSave: (data: {
    amount: number;
    payment: PaymentType;
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: NotDoneReason;
    note?: string;
    followUp: boolean;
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

const NOT_DONE_REASONS: { id: NotDoneReason; label: string }[] = [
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
  isSendingEmail,
  onClose,
  onViewPdf,
  onEditEmail,
  onResendEmail,
  onSave,
}) => {
  const registeredEmail = (business?.email?.trim() || visit.emailTo?.trim()) || '';
  const hasEmail = Boolean(registeredEmail);
  const rawFrequency = visit.frequency || frequency || '';
  const freqDescription = describeFrequency(rawFrequency);
  const resolvedJobDesc = (visit.jobDescription || jobDescription || '').trim();
  const [amount, setAmount] = useState<number>(
    typeof visit.amount === 'number' ? visit.amount : visit.price
  );
  const [payment, setPayment] = useState<PaymentType>(visit.payment || 'cash');
  const [status, setStatus] = useState<'pending' | 'done' | 'notDone'>(visit.status || 'pending');
  const [notDoneReason, setNotDoneReason] = useState<NotDoneReason>(
    visit.notDoneReason || 'closed'
  );
  const [note, setNote] = useState<string>(visit.note || '');
  const [followUp, setFollowUp] = useState<boolean>(Boolean(visit.followUp));
  const isInitiallyUnpaid =
    visit.unpaid === true || (visit.paid === false && visit.status === 'done');
  const [unpaid, setUnpaid] = useState<boolean>(isInitiallyUnpaid);
  const [saving, setSaving] = useState<boolean>(false);

  const handleResend = async () => {
    if (!onResendEmail) return;
    if (!hasEmail) {
      if (onEditEmail) {
        onEditEmail(visit, business);
      } else {
        alert(`Please add an email address for "${visit.name}" before sending.`);
      }
      return;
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

  const handleSave = async (e: React.FormEvent) => {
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
              {freqDescription && ` • ↻ ${freqDescription}`}
              {resolvedJobDesc && ` • ${resolvedJobDesc}`}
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

        {/* Emailed Receipt / Invoice PDF Card */}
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
                  onClick={handleResend}
                  disabled={isSendingEmail}
                  title="Resend email receipt or invoice"
                >
                  {isSendingEmail ? '⏳ Sending...' : '↻ Resend Email'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Email Failed Error Card */}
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
                <div style={{ fontSize: '0.78rem', color: '#991b1b' }}>
                  {visit.emailError}
                </div>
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
                onClick={handleResend}
                disabled={isSendingEmail}
                title="Retry sending email receipt or invoice"
              >
                {isSendingEmail ? '⏳ Sending...' : '↻ Resend Email'}
              </button>
            )}
          </div>
        )}

        {/* Email Registration Light Check */}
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
              <div
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: hasEmail ? '#15803d' : '#b91c1c',
                }}
              >
                {hasEmail ? 'Email Registered' : 'No Email Registered'}
              </div>
              <div style={{ fontSize: '0.78rem', color: hasEmail ? '#166534' : '#991b1b' }}>
                {hasEmail
                  ? registeredEmail
                  : 'Invoices & receipts cannot be sent automatically'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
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
                {hasEmail ? 'Edit' : '+ Add Email'}
              </button>
            )}
            {onResendEmail && visit.emailStatus !== 'sent' && !visit.docNumber && visit.emailStatus !== 'error' && (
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
                onClick={handleResend}
                disabled={isSendingEmail}
                title="Send email receipt or invoice"
              >
                {isSendingEmail ? '⏳ Sending...' : '↻ Resend Email'}
              </button>
            )}
          </div>
        </div>

        {/* Access info, Contacts, and Permanent Notes */}
        {(business?.accessInfo || business?.contacts || business?.permanentNotes) && (
          <div style={{ marginBottom: '1rem' }}>
            {business.accessInfo && (
              <div className="run-info-card warning">
                <div className="run-info-section-title">🔑 Access Info (Lockbox / Alarm)</div>
                <div>{business.accessInfo}</div>
              </div>
            )}

            {business.contacts && (
              <div className="run-info-card">
                <div className="run-info-section-title">📞 Contacts</div>
                <div>{business.contacts}</div>
              </div>
            )}

            {business.permanentNotes && (
              <div className="run-info-card">
                <div className="run-info-section-title">📌 Permanent Notes</div>
                <div>{business.permanentNotes}</div>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSave}>
          {/* Amount to charge */}
          <div className="run-field" style={{ marginBottom: '0.9rem' }}>
            <label htmlFor="visit-amount">Charged Amount ($)</label>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input
                id="visit-amount"
                type="number"
                step="0.01"
                min="0"
                className="run-input"
                value={amount}
                onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                required
              />
              {amount !== visit.price && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: '44px', whiteSpace: 'nowrap', fontSize: '0.85rem' }}
                  onClick={() => setAmount(visit.price)}
                >
                  Reset (${visit.price})
                </button>
              )}
            </div>
          </div>

          {/* Payment Method */}
          <div className="run-field" style={{ marginBottom: '1rem' }}>
            <label>Payment Method</label>
            <div className="payment-type-pills">
              {PAYMENT_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`payment-pill ${payment === p.id ? 'selected' : ''}`}
                  onClick={() => setPayment(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Status: Paid vs Unpaid (Pending) */}
          <div className="run-field" style={{ marginBottom: '1.1rem' }}>
            <label>Payment Status</label>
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
                  Marked as unpaid (no cash receipt will be sent). Tick "Flag for Follow-up" below if you want this job in the Pending tab.
                </span>
              </div>
            )}
          </div>

          {/* Job Status Selection */}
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

          {/* Reason picker (if status is notDone) */}
          {status === 'notDone' && (
            <div className="run-field" style={{ marginBottom: '1rem' }}>
              <label>Reason Not Done</label>
              <div className="reason-picker">
                {NOT_DONE_REASONS.map((r) => (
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

          {/* Notes and Follow up */}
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
          </div>

          {/* Modal Actions */}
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
