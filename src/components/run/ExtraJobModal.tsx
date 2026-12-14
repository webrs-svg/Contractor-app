import React, { useMemo, useState } from 'react';
import { Business, PaymentType, RoundEntry } from '../../types';
import { groupEntriesByJob, parseIntervalFrequency } from '../../lib/rounds';

interface ExtraJobModalProps {
  businesses?: Business[];
  roundEntries?: RoundEntry[];
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    price: number;
    payment: PaymentType;
    jobDescription: string;
    businessId?: string;
    roundEntryId?: string;
    jobId?: string;
    frequency?: string;
  }) => Promise<void>;
}

interface ExtraJobSuggestion {
  key: string;
  business: Business;
  roundEntryId?: string;
  jobId?: string;
  jobDescription: string;
  price?: number;
  frequency?: string;
  isRebounding: boolean;
}

const PAYMENT_OPTIONS: { id: PaymentType; label: string }[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'account', label: 'Account' },
  { id: 'prepaid', label: 'Prepaid' },
  { id: 'cheque', label: 'Cheque' },
];

export const ExtraJobModal: React.FC<ExtraJobModalProps> = ({
  businesses,
  roundEntries,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [price, setPrice] = useState<string>('');
  const [payment, setPayment] = useState<PaymentType>('cash');
  const [jobDescription, setJobDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [linkedMeta, setLinkedMeta] = useState<{
    businessId: string;
    roundEntryId?: string;
    jobId?: string;
    frequency?: string;
    label: string;
  } | null>(null);

  const catalog = useMemo<ExtraJobSuggestion[]>(() => {
    if (!businesses || businesses.length === 0) return [];
    const activeBiz = businesses.filter((b) => b.status !== 'removed');
    const entriesByBiz = new Map<string, RoundEntry[]>();
    for (const e of roundEntries || []) {
      if (e.active === false || !e.businessId) continue;
      const list = entriesByBiz.get(e.businessId) || [];
      list.push(e);
      entriesByBiz.set(e.businessId, list);
    }

    const list: ExtraJobSuggestion[] = [];
    for (const b of activeBiz) {
      const entries = entriesByBiz.get(b.id) || [];
      const jobs = groupEntriesByJob(entries).filter((j) => j.active !== false);
      if (jobs.length === 0) {
        list.push({
          key: `biz:${b.id}`,
          business: b,
          jobDescription: '',
          isRebounding: false,
        });
      } else {
        for (const job of jobs) {
          const rep = job.entries.find((e) => e.active !== false) || job.entries[0];
          const isRebounding = Boolean(
            parseIntervalFrequency(job.customInterval) ??
              parseIntervalFrequency(job.frequency) ??
              parseIntervalFrequency(job.extraInfo)
          );
          list.push({
            key: `job:${job.jobKey}`,
            business: b,
            roundEntryId: rep?.id,
            ...(job.jobId ? { jobId: job.jobId } : {}),
            jobDescription: job.jobDescription,
            price: job.price,
            frequency: job.customInterval || job.frequency,
            isRebounding,
          });
        }
      }
    }
    return list;
  }, [businesses, roundEntries]);

  const suggestions = useMemo(() => {
    if (linkedMeta) return [];
    const q = name.trim().toLowerCase();
    if (q.length < 2) return [];
    const terms = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    if (terms.length === 0) return [];

    return catalog
      .filter((item) => {
        const hay = `${item.business.name} ${item.business.suburb || ''} ${item.jobDescription}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .sort((a, b) => {
        if (a.isRebounding !== b.isRebounding) return a.isRebounding ? -1 : 1;
        return a.business.name.localeCompare(b.business.name);
      })
      .slice(0, 5);
  }, [catalog, name, linkedMeta]);

  const handleSelectSuggestion = (s: ExtraJobSuggestion) => {
    setName(s.business.name);
    if (typeof s.price === 'number') {
      setPrice(String(s.price));
    }
    setPayment(s.business.defaultPayment || 'cash');
    setJobDescription(s.jobDescription || '');
    setLinkedMeta({
      businessId: s.business.id,
      ...(s.roundEntryId ? { roundEntryId: s.roundEntryId } : {}),
      ...(s.jobId ? { jobId: s.jobId } : {}),
      ...(s.frequency ? { frequency: s.frequency } : {}),
      label: s.jobDescription ? `${s.business.name} — ${s.jobDescription}` : s.business.name,
    });
  };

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
        ...(linkedMeta
          ? {
              businessId: linkedMeta.businessId,
              ...(linkedMeta.roundEntryId ? { roundEntryId: linkedMeta.roundEntryId } : {}),
              ...(linkedMeta.jobId ? { jobId: linkedMeta.jobId } : {}),
              ...(linkedMeta.frequency ? { frequency: linkedMeta.frequency } : {}),
            }
          : {}),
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

            {linkedMeta && (
              <div
                style={{
                  marginTop: '0.4rem',
                  padding: '0.35rem 0.6rem',
                  borderRadius: '6px',
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  color: '#166534',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <span>Linked to existing shop: <strong>{linkedMeta.label}</strong></span>
                <button
                  type="button"
                  onClick={() => setLinkedMeta(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#15803d',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    fontSize: '0.78rem',
                  }}
                >
                  Clear
                </button>
              </div>
            )}

            {suggestions.length > 0 && (
              <div
                style={{
                  marginTop: '0.4rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                  padding: '0.45rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>
                  Existing shop/job matches (tap to link, or keep typing for one-off):
                </div>
                {suggestions.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => handleSelectSuggestion(s)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.45rem 0.6rem',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#0f172a' }}>
                        {s.business.name}
                        {s.jobDescription ? ` — ${s.jobDescription}` : ''}
                      </div>
                      {s.isRebounding && s.frequency && (
                        <div style={{ fontSize: '0.74rem', color: '#5b21b6' }}>
                          ⏱ {s.frequency}
                        </div>
                      )}
                    </div>
                    {typeof s.price === 'number' && (
                      <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>
                        ${s.price.toFixed(2)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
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
