import React from 'react';
import { Visit } from '../../types';

interface VisitRowProps {
  visit: Visit;
  onToggleDone: (visit: Visit) => void;
  onOpenDetail: (visit: Visit) => void;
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
  onToggleDone,
  onOpenDetail,
}) => {
  const isDone = visit.status === 'done';
  const isNotDone = visit.status === 'notDone';
  const displayPrice = typeof visit.amount === 'number' ? visit.amount : visit.price;

  const handleTickClick = (e: React.MouseEvent) => {
    e.stopPropagation();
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

        <div className="run-visit-meta">
          {visit.isExtra && <span className="badge badge-extra">Extra</span>}

          {visit.payment !== 'cash' && (
            <span className={`badge badge-${visit.payment}`}>
              {visit.payment.toUpperCase()}
            </span>
          )}

          {isNotDone && visit.notDoneReason && (
            <span className="badge badge-reason">
              ✕ {REASON_LABELS[visit.notDoneReason] || visit.notDoneReason}
            </span>
          )}

          {isDone && <span className="badge badge-cash">✓ DONE</span>}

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
        aria-label={isDone ? 'Mark as not done' : 'Mark as done'}
        title={isDone ? 'Completed (Tap to undo)' : 'Tap to mark completed'}
      >
        {isDone ? '✓' : isNotDone ? '✕' : '✓'}
      </button>
    </div>
  );
};
