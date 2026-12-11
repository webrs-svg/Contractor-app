import React from 'react';

export interface MonthlySummaryCardsProps {
  totalCash: number;
  totalBank: number;
  grandTotal: number;
  contractorShare: number;
  contractorSharePercent?: number;
  contractorShareLabel?: string;
  showContractorShare?: boolean;
  completedJobsCount?: number;
  daysCount?: number;
}

export const MonthlySummaryCards: React.FC<MonthlySummaryCardsProps> = ({
  totalCash,
  totalBank,
  grandTotal,
  contractorShare,
  contractorSharePercent = 70,
  contractorShareLabel,
  showContractorShare = true,
  completedJobsCount,
  daysCount,
}) => {
  const fmt = (val: number) =>
    `$${val.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const cards = [
    {
      title: 'Total Cash',
      value: fmt(totalCash),
      color: 'var(--success, #2e7d32)',
      bg: '#e8f5e9',
      borderColor: '#c8e6c9',
      icon: '💵',
    },
    {
      title: 'Total Bank',
      value: fmt(totalBank),
      color: 'var(--primary, #1976d2)',
      bg: '#e3f2fd',
      borderColor: '#bbdefb',
      icon: '🏦',
    },
    {
      title: 'Grand Total',
      value: fmt(grandTotal),
      color: '#424242',
      bg: '#f5f5f5',
      borderColor: '#e0e0e0',
      icon: '📊',
    },
    ...(showContractorShare
      ? [
          {
            title: contractorShareLabel || `Contractor Share (${contractorSharePercent}%)`,
            value: fmt(contractorShare),
            color: '#7b1fa2',
            bg: '#f3e5f5',
            borderColor: '#e1bee7',
            icon: '🤝',
          },
        ]
      : []),
  ];

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
        }}
      >
        {cards.map((c, idx) => (
          <div
            key={idx}
            className="card"
            style={{
              margin: 0,
              backgroundColor: 'var(--surface)',
              borderTop: `4px solid ${c.color}`,
              padding: '1.1rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.5rem',
              }}
            >
              <span
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                {c.title}
              </span>
              <span style={{ fontSize: '1.25rem' }}>{c.icon}</span>
            </div>
            <div
              style={{
                fontSize: '1.55rem',
                fontWeight: 700,
                color: c.color,
                letterSpacing: '-0.02em',
              }}
            >
              {c.value}
            </div>
          </div>
        ))}
      </div>

      {(daysCount !== undefined || completedJobsCount !== undefined) && (
        <div
          style={{
            marginTop: '0.75rem',
            display: 'flex',
            gap: '1.5rem',
            fontSize: '0.875rem',
            color: 'var(--text-muted)',
          }}
        >
          {daysCount !== undefined && (
            <span>
              <strong>{daysCount}</strong> {daysCount === 1 ? 'day run' : 'day runs'}
            </span>
          )}
          {completedJobsCount !== undefined && (
            <span>
              <strong>{completedJobsCount}</strong> completed visits
            </span>
          )}
        </div>
      )}
    </div>
  );
};
