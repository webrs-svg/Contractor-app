import React from 'react';
import { Link } from 'react-router-dom';
import { Day, Visit } from '../../types';
import { DayTotals } from '../../lib/totals';

export interface MonthlyTableRow {
  day: Day;
  visits: Visit[];
  totals: DayTotals;
  contractorName?: string;
  sharePercent?: number;
  isOwnerRun?: boolean;
}

export interface MonthlyTableProps {
  rows: MonthlyTableRow[];
  contractorSharePercent?: number;
  showContractorColumn?: boolean;
  showContractorShare?: boolean;
  hasMixedShares?: boolean;
  totalCash: number;
  totalBank: number;
  grandTotal: number;
  totalContractorShare: number;
  onDeleteDay?: (dayId: string, date: string, roundId: string) => void;
}

export const MonthlyTable: React.FC<MonthlyTableProps> = ({
  rows,
  contractorSharePercent = 70,
  showContractorColumn = false,
  showContractorShare = true,
  hasMixedShares = false,
  totalCash,
  totalBank,
  grandTotal,
  totalContractorShare,
  onDeleteDay,
}) => {
  const fmt = (val: number) =>
    `$${val.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  if (rows.length === 0) {
    return (
      <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        <p style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>No runs recorded for this month.</p>
        <p style={{ fontSize: '0.9rem' }}>Days will appear here once activity is recorded in Today&apos;s Run.</p>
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
              {showContractorColumn && <th style={{ padding: '0.75rem 1rem' }}>Contractor</th>}
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Cash</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Bank</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Total</th>
              {showContractorShare && (
                <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                  {hasMixedShares ? 'Contractor Share' : `${contractorSharePercent}% Contractor Share`}
                </th>
              )}
              <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Status</th>
              {onDeleteDay && (
                <th style={{ padding: '0.75rem 0.5rem', textAlign: 'center', width: '40px' }} />
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ day, visits, totals, contractorName, sharePercent, isOwnerRun }) => {
              const doneCount = visits.filter((v) => v.status === 'done').length;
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
                      state={{ from: 'monthly' }}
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
                  {showContractorColumn && (
                    <td style={{ padding: '0.75rem 1rem', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '999px',
                          backgroundColor: isOwnerRun ? '#e0f2fe' : '#ede9fe',
                          color: isOwnerRun ? '#0369a1' : '#5b21b6',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                        }}
                      >
                        {isOwnerRun ? `👑 ${contractorName || 'Owner'}` : contractorName || 'Default'}
                      </span>
                    </td>
                  )}
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      color: totals.cash > 0 ? 'var(--success)' : 'inherit',
                      fontWeight: totals.cash > 0 ? 600 : 400,
                    }}
                  >
                    {fmt(totals.cash)}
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
                    {fmt(totals.bank)}
                  </td>
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 700,
                    }}
                  >
                    {fmt(totals.total)}
                  </td>
                  {showContractorShare && (
                    <td
                      style={{
                        padding: '0.75rem 1rem',
                        textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                        fontWeight: 600,
                        color: isOwnerRun && sharePercent === 0 ? '#0369a1' : '#6a1b9a',
                      }}
                    >
                      {fmt(totals.contractorShare)}
                      {(hasMixedShares || showContractorColumn) && sharePercent !== undefined && (
                        <span
                          style={{
                            display: 'block',
                            fontSize: '0.72rem',
                            color: 'var(--text-muted)',
                            fontWeight: 500,
                          }}
                        >
                          {isOwnerRun && sharePercent === 0 ? '100% Business' : `${sharePercent}%`}
                        </span>
                      )}
                    </td>
                  )}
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
                      {doneCount}/{visits.length} jobs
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
              <td style={{ padding: '0.9rem 1rem' }} colSpan={showContractorColumn ? 3 : 2}>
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
                {fmt(totalCash)}
              </td>
              <td
                style={{
                  padding: '0.9rem 1rem',
                  textAlign: 'right',
                  color: 'var(--primary)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmt(totalBank)}
              </td>
              <td
                style={{
                  padding: '0.9rem 1rem',
                  textAlign: 'right',
                  fontSize: '1rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmt(grandTotal)}
              </td>
              {showContractorShare && (
                <td
                  style={{
                    padding: '0.9rem 1rem',
                    textAlign: 'right',
                    color: '#6a1b9a',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {fmt(totalContractorShare)}
                </td>
              )}
              <td style={{ padding: '0.9rem 1rem' }} />
              {onDeleteDay && <td style={{ padding: '0.9rem 0.5rem' }} />}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
