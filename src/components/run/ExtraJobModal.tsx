import React, { useState } from 'react';
import { PaymentType } from '../../types';

interface ExtraJobModalProps {
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    price: number;
    payment: PaymentType;
    jobDescription: string;
  }) => Promise<void>;
}

const PAYMENT_OPTIONS: { id: PaymentType; label: string }[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'account', label: 'Account' },
  { id: 'prepaid', label: 'Prepaid' },
  { id: 'cheque', label: 'Cheque' },
];

export const ExtraJobModal: React.FC<ExtraJobModalProps> = ({
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [price, setPrice] = useState<string>('');
  const [payment, setPayment] = useState<PaymentType>('cash');
  const [jobDescription, setJobDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Please enter a job/shop name');
      return;
    }
    const numPrice = parseFloat(price);
    if (isNaN(numPrice) || numPrice < 0) {
      alert('Please enter a valid price');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        price: numPrice,
        payment,
        jobDescription: jobDescription.trim(),
      });
      onClose();
    } catch (err) {
      console.error('Failed to add extra job:', err);
      alert('Error adding extra job. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="run-modal-overlay" onClick={onClose}>
      <div className="run-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="run-modal-header">
          <h3 className="run-modal-title">+ Add Extra Job</h3>
          <button
            type="button"
            className="run-modal-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="run-field" style={{ marginBottom: '0.9rem' }}>
            <label htmlFor="extra-name">Shop / Client Name *</label>
            <input
              id="extra-name"
              type="text"
              className="run-input"
              placeholder="e.g. Cafe Nero"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="run-field" style={{ marginBottom: '0.9rem' }}>
            <label htmlFor="extra-price">Price ($) *</label>
            <input
              id="extra-price"
              type="number"
              step="0.01"
              min="0"
              className="run-input"
              placeholder="0.00"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </div>

          <div className="run-field" style={{ marginBottom: '0.9rem' }}>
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

          <div className="run-field" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="extra-desc">Job Description / Note</label>
            <textarea
              id="extra-desc"
              className="run-input"
              rows={2}
              placeholder="e.g. Front windows & glass door only"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              style={{ minHeight: '60px', resize: 'vertical' }}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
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
              {saving ? 'Adding...' : 'Add Extra Job'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
