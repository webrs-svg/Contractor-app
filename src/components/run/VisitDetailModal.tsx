import React, { useState } from 'react';
import { Visit, Business, PaymentType, NotDoneReason } from '../../types';

interface VisitDetailModalProps {
  visit: Visit;
  business?: Business | null;
  onClose: () => void;
  onSave: (data: {
    amount: number;
    payment: PaymentType;
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: NotDoneReason;
    note?: string;
    followUp: boolean;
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
  onClose,
  onSave,
}) => {
  const [amount, setAmount] = useState<number>(
    typeof visit.amount === 'number' ? visit.amount : visit.price
  );
  const [payment, setPayment] = useState<PaymentType>(visit.payment || 'cash');
  const [status, setStatus] = useState<'pending' | 'done' | 'notDone'>(visit.status || 'pending');
  const [notDoneReason, setNotDoneReason] = useState<NotDoneReason>(
    visit.notDoneReason || 'closed'
  );
  const [note, setNote] = useState<string>(visit.note || '');
  const [followUp, setFollowUp] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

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

          {/* Payment Type */}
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
              🚩 Flag for Follow-up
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
