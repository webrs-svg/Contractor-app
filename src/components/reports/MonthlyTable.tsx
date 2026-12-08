import React from 'react';
import { Link } from 'react-router-dom';
import { Day, Visit } from '../../types';
import { DayTotals } from '../../lib/totals';

export interface DayRowData {
  day: Day;
  visits: Visit[];
  totals: DayTotals;
}

interface MonthlyTableProps {
  rows: DayRowData[];
  contractorSharePercent?: number;
  totalCash: number;
  totalBank: number;
  grandTotal: number;
  totalContractorShare: number;
  onDeleteDay?: (dayId: string, dayDate: string, roundId: string) => void;
}

export const MonthlyTable: React.FC<MonthlyTableProps> = ({
  rows,
  contractorSharePercent = 70,
  totalCash,
  totalBank,
  grandTotal,
  totalContractorShare,
  onDeleteDay,
}) => {
  const formatCurrency = (val: number) => {
    return `$${val.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  if (rows.length === 0) {
    return (
      <div
        className="card"
        style={{
          padding: '2.5rem',
          textAlign: 'center',
          color: 'var(--text-muted)',
        }}
      >
        <p style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>No runs recorded for this month.</p>
        <p style={{ fontSize: '0.9rem' }}>Days will appear here once activity is recorded in Today's Run.</p>
      </div>
    );
  }

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            textAlign: 'left',
            fontSize: '0.925rem',
          }}
        >
          <thead>
            <tr
              style={{
                backgroundColor: '#f1f3f5',
                borderBottom: '2px solid var(--border)',
                color: 'var(--text)',
              }}
            >
              <th style={{ padding: '0.75rem 1rem' }}>Date</th>
              <th style={{ padding: '0.75rem 1rem' }}>Round</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Cash</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Bank</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Total</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                {contractorSharePercent}% Contractor Share
              </th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Status</th>
              {onDeleteDay && <th style={{ padding: '0.75rem 0.5rem', textAlign: 'center', width: '40px' }}></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ day, visits, totals }) => {
              const completedVisits = visits.filter((v) => v.status === 'done').length;

              return (
                <tr
                  key={day.id}
                  style={{
                    borderBottom: '1px solid var(--border)',
                    transition: 'background-color 0.15s ease',
                  }}
                >
                  <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                    <Link
                      to={`/day/${day.id}`}
                      style={{
                        color: 'var(--primary)',
                        fontWeight: 600,
                        textDecoration: 'underline',
                      }}
                      title="View Day Summary"
                    >
                      {day.date}
                    </Link>
                  </td>
                  <td style={{ padding: '0.75rem 1rem', fontWeight: 500 }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '0.15rem 0.45rem',
                        borderRadius: '4px',
                        backgroundColor: '#e9ecef',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                      }}
                    >
                      {day.roundId}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      color: totals.cash > 0 ? 'var(--success)' : 'inherit',
                      fontWeight: totals.cash > 0 ? 600 : 400,
                    }}
                  >
                    {formatCurrency(totals.cash)}
                  </td>
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      color: totals.bank > 0 ? 'var(--primary)' : 'inherit',
                      fontWeight: totals.bank > 0 ? 600 : 400,
                    }}
                  >
                    {formatCurrency(totals.bank)}
                  </td>
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 700,
                    }}
                  >
                    {formatCurrency(totals.total)}
                  </td>
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 600,
                      color: '#6a1b9a',
                    }}
                  >
                    {formatCurrency(totals.contractorShare)}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '0.2rem 0.5rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        backgroundColor: day.closed ? '#e8f5e9' : '#fff3e0',
                        color: day.closed ? 'var(--success)' : 'var(--warning)',
                        border: `1px solid ${day.closed ? '#c8e6c9' : '#ffe0b2'}`,
                      }}
                    >
                      {day.closed ? '✓ Finished' : 'Open'}
                    </span>
                    <span
                      style={{
                        display: 'block',
                        fontSize: '0.7rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.15rem',
                      }}
                    >
                      {completedVisits}/{visits.length} jobs
                    </span>
                  </td>
                  {onDeleteDay && (
                    <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => onDeleteDay(day.id, day.date, day.roundId)}
                        title={`Delete run for ${day.roundId} on ${day.date}`}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#dc2626',
                          cursor: 'pointer',
                          fontSize: '1rem',
                          padding: '0.25rem',
                          lineHeight: 1,
                        }}
                      >
                        🗑
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr
              style={{
                backgroundColor: '#f8f9fa',
                fontWeight: 700,
                borderTop: '2px solid var(--border)',
              }}
            >
              <td style={{ padding: '0.9rem 1rem' }} colSpan={2}>
                MONTH TOTALS ({rows.length} {rows.length === 1 ? 'run' : 'runs'})
              </td>
              <td
                style={{
                  padding: '0.9rem 1rem',
                  textAlign: 'right',
                  color: 'var(--success)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatCurrency(totalCash)}
              </td>
              <td
                style={{
                  padding: '0.9rem 1rem',
                  textAlign: 'right',
                  color: 'var(--primary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatCurrency(totalBank)}
              </td>
              <td
                style={{
                  padding: '0.9rem 1rem',
                  textAlign: 'right',
                  fontSize: '1rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatCurrency(grandTotal)}
              </td>
              <td
                style={{
                  padding: '0.9rem 1rem',
                  textAlign: 'right',
                  color: '#6a1b9a',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatCurrency(totalContractorShare)}
              </td>
              <td style={{ padding: '0.9rem 1rem' }}></td>
              {onDeleteDay && <td style={{ padding: '0.9rem 0.5rem' }}></td>}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
