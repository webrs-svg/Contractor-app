import React from 'react';
import { Visit, Business } from '../../types';
import { describeFrequency } from '../../lib/rounds';
import { isEmailSendingActive } from '../../data/api';

interface VisitRowProps {
  visit: Visit;
  business?: Business | null;
  frequency?: string;
  jobDescription?: string;
  sendingEmail?: boolean;
  toggling?: boolean;
  onToggleDone: (visit: Visit) => void;
  onOpenDetail: (visit: Visit) => void;
  onRetryEmail?: (visit: Visit) => void;
  onViewPdf?: (visit: Visit) => void;
  onQuickUpdateEmail?: (visit: Visit, business?: Business | null) => void;
}

const REASON_LABELS: Record<string, string> = {
  closed: 'Closed',
  askedNot: 'Asked Not',
  notDue: 'Not Due',
  noTime: 'No Time',
  other: 'Other',
};

export const VisitRow: React.FC<VisitRowProps> = ({
  visit,
  business,
  frequency,
  jobDescription,
  sendingEmail,
  toggling,
  onToggleDone,
  onOpenDetail,
  onRetryEmail,
  onViewPdf,
  onQuickUpdateEmail,
}) => {
  const isDone = visit.status === 'done';
  const isNotDone = visit.status === 'notDone';
  const displayPrice = typeof visit.amount === 'number' ? visit.amount : visit.price;

  const rawFrequency = visit.frequency || frequency || '';
  const freqDescription = describeFrequency(rawFrequency);
  const resolvedJobDesc = (visit.jobDescription || jobDescription || '').trim();

  const registeredEmail = (business?.email?.trim() || visit.emailTo?.trim()) || '';
  const hasEmail = Boolean(registeredEmail);
  const isEmailActiveSending = Boolean(sendingEmail || isEmailSendingActive(visit));
  const isEmailStaleSending = !isEmailActiveSending && visit.emailStatus === 'sending';

  const handleTickClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (toggling) return;
    onToggleDone(visit);
  };

  return (
    <div
      className={`run-visit-row ${isDone ? 'done' : ''} ${isNotDone ? 'not-done' : ''}`}
    >
      <div className="run-visit-info" onClick={() => onOpenDetail(visit)}>
        <div
          className="run-visit-title"
          style={{
            textDecoration: isNotDone ? 'line-through' : 'none',
          }}
        >
          {visit.name}
          <span style={{ fontSize: '0.8rem', color: '#888', marginLeft: 'auto', marginRight: '0.5rem' }}>
            ${displayPrice.toFixed(2)}
          </span>
        </div>

        {(freqDescription || resolvedJobDesc) && (
          <div className="run-visit-frequency">
            {freqDescription && <span>↻ {freqDescription}</span>}
            {freqDescription && resolvedJobDesc && <span className="run-visit-freq-sep">•</span>}
            {resolvedJobDesc && <span className="run-visit-job-desc">{resolvedJobDesc}</span>}
          </div>
        )}

        <div className="run-visit-meta">
          {visit.isExtra && <span className="badge badge-extra">Extra</span>}

          {(visit.unpaid || (visit.paid === false && isDone)) && (
            <span
              className="badge"
              style={{
                background: '#fef3c7',
                color: '#92400e',
                border: '1px solid #fde68a',
                fontWeight: 700,
              }}
              title="Marked as Unpaid (shown in Pending tab)"
            >
              ⚠️ UNPAID
            </span>
          )}

          {visit.payment !== 'cash' && (
            <span className={`badge badge-${visit.payment}`}>
              {visit.payment.toUpperCase()}
            </span>
          )}

          {visit.payment !== 'cash' && visit.paid && (
            <span
              className="badge"
              style={{ background: '#dcfce7', color: '#15803d', border: '1px solid #86efac' }}
              title={visit.paidAt ? `Paid on ${new Date(visit.paidAt).toLocaleDateString()}` : 'Payment Received'}
            >
              ✓ PAID
            </span>
          )}

          {/* Email light check: green if email registered, red if not */}
          <span
            className={`badge badge-email-light ${hasEmail ? 'green' : 'red'}`}
            title={
              hasEmail
                ? `Email registered: ${registeredEmail}${onQuickUpdateEmail ? ' (Tap to edit)' : ''}`
                : `No email registered${onQuickUpdateEmail ? ' (Tap to add)' : ''}`
            }
            onClick={
              onQuickUpdateEmail && (visit.businessId || business?.id)
                ? (e) => {
                    e.stopPropagation();
                    onQuickUpdateEmail(visit, business);
                  }
                : undefined
            }
            style={onQuickUpdateEmail && (visit.businessId || business?.id) ? { cursor: 'pointer' } : undefined}
          >
            <span className={`email-light-bulb ${hasEmail ? 'green' : 'red'}`} />
            {hasEmail ? 'Email' : 'No Email'}
          </span>

          {isNotDone && visit.notDoneReason && (
            <span className="badge badge-reason">
              ✕ {REASON_LABELS[visit.notDoneReason] || visit.notDoneReason}
            </span>
          )}

          {isDone && <span className="badge badge-cash">✓ DONE</span>}

          {isEmailActiveSending && (
            <span
              className="badge"
              style={{ background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd' }}
              title="Sending email receipt/invoice..."
            >
              ⏳ Sending Email...
            </span>
          )}

          {!isEmailActiveSending && visit.emailStatus === 'sent' && (
            <span
              className="badge"
              style={{
                background: '#dcfce7',
                color: '#15803d',
                border: '1px solid #bbf7d0',
                cursor: onViewPdf ? 'pointer' : 'default',
              }}
              title={`Emailed (${visit.docNumber || 'Sent'}${visit.emailTo ? ` to ${visit.emailTo}` : ''})${onViewPdf ? ' — Tap to view PDF' : ''}`}
              onClick={(e) => {
                if (onViewPdf) {
                  e.stopPropagation();
                  onViewPdf(visit);
                }
              }}
            >
              ✉ {visit.docNumber || 'EMAILED'} {onViewPdf ? '📄' : ''}
            </span>
          )}

          {!isEmailActiveSending && (visit.emailStatus === 'error' || isEmailStaleSending) && (
            <span
              className="badge"
              style={{
                background: isEmailStaleSending ? '#fffbeb' : '#fee2e2',
                color: isEmailStaleSending ? '#b45309' : '#b91c1c',
                border: isEmailStaleSending ? '1px solid #fde68a' : '1px solid #fecaca',
                cursor: onRetryEmail ? 'pointer' : 'default',
              }}
              title={
                isEmailStaleSending
                  ? 'Email sending was interrupted (Tap to retry)'
                  : visit.emailError
                    ? `Email error: ${visit.emailError} (Tap to retry)`
                    : 'Email failed (Tap to retry)'
              }
              onClick={(e) => {
                if (onRetryEmail) {
                  e.stopPropagation();
                  onRetryEmail(visit);
                }
              }}
            >
              {isEmailStaleSending ? '⚠ Email Interrupted' : '❌ Email Failed'}{' '}
              {onRetryEmail ? '↻' : ''}
            </span>
          )}

          {visit.note && (
            <span className="badge badge-note" title={visit.note}>
              💬 Note
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        className={`run-tick-btn ${isDone ? 'active' : ''} ${isNotDone ? 'not-done' : ''}`}
        onClick={handleTickClick}
        disabled={toggling}
        aria-busy={toggling}
        style={toggling ? { opacity: 0.6, cursor: 'wait' } : undefined}
        aria-label={isDone ? 'Mark as not done' : 'Mark as done'}
        title={isDone ? 'Completed (Tap to undo)' : 'Tap to mark completed'}
      >
        {isDone ? '✓' : isNotDone ? '✕' : '✓'}
      </button>
    </div>
  );
};
