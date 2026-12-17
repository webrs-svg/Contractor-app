import React, { useState } from 'react';
import { Visit } from '../../types';
import { docTypeFor } from '../../lib/documents';

interface SendReceiptPromptModalProps {
  visit: Visit;
  recipientEmail: string;
  onConfirmSend: () => Promise<void>;
  onSkip: () => void;
}

export const SendReceiptPromptModal: React.FC<SendReceiptPromptModalProps> = ({
  visit,
  recipientEmail,
  onConfirmSend,
  onSkip,
}) => {
  const [sending, setSending] = useState<boolean>(false);

  const docType = docTypeFor(visit.payment);
  const docLabel = docType === 'invoice' ? 'invoice' : 'receipt';
  const docTitle = docType === 'invoice' ? 'Invoice' : 'Receipt';
  const amount = typeof visit.amount === 'number' ? visit.amount : visit.price;

  const handleConfirm = async () => {
    setSending(true);
    try {
      await onConfirmSend();
    } catch (err: unknown) {
      console.error('Failed to send receipt after adding email:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error sending ${docLabel}: ${message || err}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="run-modal-overlay" onClick={() => !sending && onSkip()}>
      <div className="run-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="run-modal-header">
          <div>
            <h3 className="run-modal-title">✉ Send Today&apos;s {docTitle}?</h3>
            <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.2rem' }}>
              Email address added for <strong>{visit.name}</strong> after marking it done.
            </div>
          </div>
          <button
            type="button"
            className="run-modal-close-btn"
            onClick={onSkip}
            disabled={sending}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div
          style={{
            padding: '0.85rem',
            borderRadius: '8px',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            marginBottom: '1rem',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#14532d' }}>
            {visit.name}
          </div>
          <div style={{ fontSize: '0.86rem', color: '#166534', marginTop: '0.25rem' }}>
            Amount: <strong>${amount.toFixed(2)}</strong> • Payment:{' '}
            <strong>{(visit.payment || 'cash').toUpperCase()}</strong>
          </div>
          <div
            style={{
              fontSize: '0.84rem',
              color: '#15803d',
              marginTop: '0.25rem',
              wordBreak: 'break-all',
            }}
          >
            Send {docLabel} to: <strong>{recipientEmail}</strong>
          </div>
        </div>

        <p style={{ fontSize: '0.9rem', color: '#334155', margin: '0 0 1.15rem' }}>
          Would you like to send today&apos;s {docLabel} now?
        </p>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1, minHeight: '46px' }}
            onClick={onSkip}
            disabled={sending}
          >
            Not Now
          </button>
          <button
            type="button"
            className="btn btn-success"
            style={{ flex: 1.3, minHeight: '46px' }}
            onClick={handleConfirm}
            disabled={sending}
          >
            {sending ? '⏳ Sending...' : `✉ Send ${docTitle}`}
          </button>
        </div>
      </div>
    </div>
  );
};
