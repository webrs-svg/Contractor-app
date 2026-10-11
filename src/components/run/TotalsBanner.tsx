import React from 'react';

interface TotalsBannerProps {
  completedCount: number;
  totalCount: number;
  cash: number;
  total: number;
}

export const TotalsBanner: React.FC<TotalsBannerProps> = ({
  completedCount,
  totalCount,
  cash,
  total,
}) => {
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="run-totals-banner">
      <div className="run-totals-row">
        <div className="run-total-item">
          <span className="run-total-label">Jobs Done</span>
          <span className="run-total-value">
            {completedCount} / {totalCount} <small style={{ fontSize: '0.8rem', fontWeight: 500 }}>({percent}%)</small>
          </span>
        </div>
        <div className="run-total-item" style={{ textAlign: 'right' }}>
          <span className="run-total-label">Cash</span>
          <span className="run-total-value cash">${cash.toFixed(2)}</span>
        </div>
        <div className="run-total-item" style={{ textAlign: 'right' }}>
          <span className="run-total-label">Total</span>
          <span className="run-total-value total">${total.toFixed(2)}</span>
        </div>
      </div>
      <div className="run-progress-bar-bg">
        <div
          className="run-progress-bar-fill"
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
    </div>
  );
};
