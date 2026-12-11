import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '../context/UserContext';
import { deleteDay, listDaysInMonth } from '../data/api';
import { exportMonthlyToExcel } from '../lib/export';
import { aggregateContractorTotals, dayTotals, hasDayActivity, round2 } from '../lib/totals';
import {
  canUserAccessDay,
  getEffectiveUsers,
  isSoloAdminMode,
  isUserAdmin,
  resolveDayContractorEmail,
  resolveDayContractorName,
  resolveDayShare,
  resolveUserShare,
} from '../lib/users';
import { Day, Visit } from '../types';
import { MonthPicker } from '../components/reports/MonthPicker';
import { MonthlySummaryCards } from '../components/reports/MonthlySummaryCards';
import { MonthlyTable, MonthlyTableRow } from '../components/reports/MonthlyTable';

export const Monthly: React.FC = () => {
  const { email, isAdmin, settings } = useCurrentUser();
  const soloMode = useMemo(() => isSoloAdminMode(settings), [settings]);

  const defaultMonth = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }, []);

  const [yyyyMm, setYyyyMm] = useState<string>(defaultMonth);
  const [contractorFilter, setContractorFilter] = useState<string>('all');
  const [finishedDays, setFinishedDays] = useState<{ day: Day; visits: Visit[] }[]>([]);
  const [inProgressDays, setInProgressDays] = useState<{ day: Day; visits: Visit[] }[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    listDaysInMonth(yyyyMm)
      .then((res) => {
        if (active) {
          const finished = res.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
          const inProgress = res.filter(
            ({ day, visits }) => !day.closed && hasDayActivity(day, visits)
          );
          setFinishedDays(finished);
          setInProgressDays(inProgress);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          console.error(`Error loading month ${yyyyMm}:`, err);
          setError(err?.message || 'Failed to load month data');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [yyyyMm]);

  const allowedFinished = useMemo(
    () => finishedDays.filter(({ day }) => canUserAccessDay(email, day, settings)),
    [finishedDays, email, settings]
  );

  const allowedInProgress = useMemo(
    () => inProgressDays.filter(({ day }) => canUserAccessDay(email, day, settings)),
    [inProgressDays, email, settings]
  );

  const contractorOptions = useMemo(() => {
    if (!isAdmin) return [];
    const map = new Map<string, string>();
    for (const u of getEffectiveUsers(settings)) {
      if (
        u.role === 'contractor' ||
        allowedFinished.some(({ day }) => resolveDayContractorEmail(day, settings) === u.email)
      ) {
        map.set(u.email, u.name);
      }
    }
    for (const { day } of [...allowedFinished, ...allowedInProgress]) {
      const cEmail = resolveDayContractorEmail(day, settings);
      if (!map.has(cEmail)) {
        map.set(cEmail, resolveDayContractorName(day, settings));
      }
    }
    return Array.from(map.entries()).map(([optEmail, name]) => ({
      email: optEmail,
      name,
    }));
  }, [isAdmin, settings, allowedFinished, allowedInProgress]);

  const filteredFinished = useMemo(() => {
    if (!isAdmin || contractorFilter === 'all') return allowedFinished;
    return allowedFinished.filter(
      ({ day }) => resolveDayContractorEmail(day, settings) === contractorFilter
    );
  }, [allowedFinished, isAdmin, contractorFilter, settings]);

  const filteredInProgress = useMemo(() => {
    if (!isAdmin || contractorFilter === 'all') return allowedInProgress;
    return allowedInProgress.filter(
      ({ day }) => resolveDayContractorEmail(day, settings) === contractorFilter
    );
  }, [allowedInProgress, isAdmin, contractorFilter, settings]);

  const contractorAggregates = useMemo(() => {
    return isAdmin ? aggregateContractorTotals(allowedFinished, settings) : [];
  }, [isAdmin, allowedFinished, settings]);

  const {
    rows,
    totalCash,
    totalBank,
    grandTotal,
    totalContractorShare,
    completedJobsCount,
    uniformSharePercent,
    hasMixedShares,
  } = useMemo(() => {
    let cashRaw = 0;
    let bankRaw = 0;
    let totalRaw = 0;
    let shareRaw = 0;
    let jobsDone = 0;
    const sharePctSet = new Set<number>();

    const computedRows: MonthlyTableRow[] = filteredFinished.map(({ day, visits }) => {
      const dayShare = resolveDayShare(day, settings);
      const pct = Math.round(dayShare * 100);
      sharePctSet.add(pct);
      const totals = dayTotals(visits, dayShare, day.bankedAmount);
      cashRaw += totals.cash;
      bankRaw += totals.bank;
      totalRaw += totals.total;
      shareRaw += totals.contractorShare;
      visits.forEach((v) => {
        if (v.status === 'done') jobsDone++;
      });

      return {
        day,
        visits,
        totals,
        contractorName: resolveDayContractorName(day, settings),
        sharePercent: pct,
        isOwnerRun: isUserAdmin(resolveDayContractorEmail(day, settings), settings),
      };
    });

    const fallbackSharePct = Math.round(resolveUserShare(email, settings) * 100);
    const pctCount = sharePctSet.size;

    return {
      rows: computedRows,
      totalCash: round2(cashRaw),
      totalBank: round2(bankRaw),
      grandTotal: round2(totalRaw),
      totalContractorShare: round2(shareRaw),
      completedJobsCount: jobsDone,
      uniformSharePercent: pctCount === 1 ? Array.from(sharePctSet)[0] : fallbackSharePct,
      hasMixedShares: pctCount > 1,
    };
  }, [filteredFinished, settings, email]);

  const handleExport = () => {
    try {
      setExporting(true);
      const suffix =
        isAdmin && contractorFilter !== 'all' ? `-${contractorFilter.split('@')[0]}` : '';
      const filename = `monthly-${yyyyMm}${suffix}.xlsx`;
      exportMonthlyToExcel(
        filteredFinished,
        filename,
        (day) => resolveDayShare(day, settings),
        { getContractorName: (day) => resolveDayContractorName(day, settings) }
      );
    } catch (err: any) {
      console.error('Export failed:', err);
      alert(`Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteDay = async (dayId: string, date: string, roundId: string) => {
    const msg = `Are you sure you want to delete the run for ${roundId} on ${date}?\n\nThis will permanently remove this day run and all its visits from the database.`;
    if (!window.confirm(msg)) return;

    try {
      setLoading(true);
      await deleteDay(dayId);
      const fresh = await listDaysInMonth(yyyyMm);
      const finished = fresh.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
      const inProgress = fresh.filter(
        ({ day, visits }) => !day.closed && hasDayActivity(day, visits)
      );
      setFinishedDays(finished);
      setInProgressDays(inProgress);
    } catch (err: any) {
      console.error('Failed to delete day:', err);
      alert(`Error deleting day run: ${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  const fmt = (val: number) =>
    `$${val.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="container" style={{ maxWidth: '1000px', paddingBottom: '3rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Monthly Reports</h2>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            {soloMode
              ? 'Overview of your completed rounds and business revenue'
              : isAdmin
                ? 'Overview of daily rounds, revenue, and per-contractor payouts'
                : 'Overview of your completed rounds, revenue, and earnings'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <MonthPicker value={yyyyMm} onChange={setYyyyMm} />
          {isAdmin && !soloMode && contractorOptions.length > 0 && (
            <select
              aria-label="Filter by contractor"
              value={contractorFilter}
              onChange={(e) => setContractorFilter(e.target.value)}
              style={{
                padding: '0.45rem 0.75rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--surface)',
                fontSize: '0.9rem',
                fontWeight: 600,
                minHeight: '38px',
              }}
            >
              <option value="all">All Contractors</option>
              {contractorOptions.map((opt) => (
                <option key={opt.email} value={opt.email}>
                  {opt.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-success"
            onClick={handleExport}
            disabled={exporting || filteredFinished.length === 0}
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.925rem',
              gap: '0.4rem',
              opacity: filteredFinished.length === 0 ? 0.6 : 1,
            }}
          >
            <span>📥</span> {exporting ? 'Exporting...' : 'Export to Excel'}
          </button>
        </div>
      </div>

      {error && (
        <div
          className="card"
          style={{
            backgroundColor: '#ffebee',
            borderColor: '#ffcdd2',
            color: 'var(--danger)',
            marginBottom: '1rem',
          }}
        >
          <strong>Error: </strong> {error}
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ fontSize: '1.1rem' }}>Loading monthly reports for {yyyyMm}...</p>
        </div>
      ) : (
        <>
          {filteredInProgress.length > 0 && (
            <div
              className="card"
              style={{
                backgroundColor: '#eff6ff',
                borderColor: '#bfdbfe',
                color: '#1e40af',
                marginBottom: '1.25rem',
                fontSize: '0.92rem',
                padding: '0.85rem 1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '1.1rem' }}>ℹ️</span>
                <span>
                  <strong>
                    {filteredInProgress.length} run{filteredInProgress.length > 1 ? 's' : ''} currently
                    in progress
                  </strong>
                  :{' '}
                  {filteredInProgress.map(({ day }, idx) => (
                    <span key={day.id}>
                      {idx > 0 && ', '}
                      <Link
                        to={`/day/${day.id}`}
                        state={{ from: 'monthly' }}
                        style={{
                          color: '#1d4ed8',
                          fontWeight: 600,
                          textDecoration: 'underline',
                        }}
                        title="View run summary"
                      >
                        {day.date} ({day.roundId})
                        {isAdmin && !soloMode ? ` — ${resolveDayContractorName(day, settings)}` : ''}
                      </Link>
                    </span>
                  ))}
                  . Click <strong>&quot;Run finished&quot;</strong> when your day is complete to add{' '}
                  {filteredInProgress.length > 1 ? 'them' : 'it'} to the monthly totals.
                </span>
              </div>
            </div>
          )}

          <MonthlySummaryCards
            totalCash={totalCash}
            totalBank={totalBank}
            grandTotal={grandTotal}
            contractorShare={totalContractorShare}
            contractorSharePercent={uniformSharePercent}
            contractorShareLabel={hasMixedShares ? 'Contractor Payouts (Mixed %)' : undefined}
            showContractorShare={!soloMode}
            completedJobsCount={completedJobsCount}
            daysCount={filteredFinished.length}
          />

          {isAdmin && !soloMode && contractorFilter === 'all' && contractorAggregates.length > 0 && (
            <div style={{ marginTop: '1.5rem', marginBottom: '1.5rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  marginBottom: '0.5rem',
                }}
              >
                <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: 0 }}>
                  Contractor Payout Breakdown
                </h3>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  {contractorAggregates.length}{' '}
                  {contractorAggregates.length === 1 ? 'contractor' : 'contractors'}
                </span>
              </div>
              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      textAlign: 'left',
                      fontSize: '0.9rem',
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          backgroundColor: '#f1f3f5',
                          borderBottom: '2px solid var(--border)',
                        }}
                      >
                        <th style={{ padding: '0.7rem 1rem' }}>Contractor</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>Runs</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>Jobs</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>Cash</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>Bank</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>Gross Total</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>Rate</th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>
                          Contractor Payout
                        </th>
                        <th style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>
                          Business Share
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {contractorAggregates.map((agg) => {
                        const isOwnerZero =
                          isUserAdmin(agg.contractorEmail, settings) && agg.contractorShare === 0;
                        return (
                          <tr
                            key={agg.contractorEmail}
                            style={{ borderBottom: '1px solid var(--border)' }}
                          >
                            <td style={{ padding: '0.7rem 1rem' }}>
                              <button
                                type="button"
                                onClick={() => setContractorFilter(agg.contractorEmail)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: 'var(--primary)',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  textDecoration: 'underline',
                                  fontSize: '0.92rem',
                                }}
                                title={`Filter daily breakdown to ${agg.contractorName}`}
                              >
                                {isOwnerZero ? `👑 ${agg.contractorName} (Owner)` : agg.contractorName}
                              </button>
                            </td>
                            <td style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>
                              {agg.daysCount}
                            </td>
                            <td style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>
                              {agg.completedVisitsCount}
                            </td>
                            <td
                              style={{
                                padding: '0.7rem 1rem',
                                textAlign: 'right',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {fmt(agg.cash)}
                            </td>
                            <td
                              style={{
                                padding: '0.7rem 1rem',
                                textAlign: 'right',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {fmt(agg.bank)}
                            </td>
                            <td
                              style={{
                                padding: '0.7rem 1rem',
                                textAlign: 'right',
                                fontWeight: 700,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {fmt(agg.total)}
                            </td>
                            <td style={{ padding: '0.7rem 1rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '0.12rem 0.45rem',
                                  borderRadius: '999px',
                                  backgroundColor: isOwnerZero ? '#e0f2fe' : '#ede9fe',
                                  color: isOwnerZero ? '#0369a1' : '#5b21b6',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                }}
                              >
                                {isOwnerZero
                                  ? '100% Business'
                                  : agg.sharePercents.map((p) => `${p}%`).join(' / ')}
                              </span>
                            </td>
                            <td
                              style={{
                                padding: '0.7rem 1rem',
                                textAlign: 'right',
                                fontWeight: 700,
                                color: isOwnerZero ? '#0369a1' : '#6a1b9a',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {fmt(agg.contractorShare)}
                            </td>
                            <td
                              style={{
                                padding: '0.7rem 1rem',
                                textAlign: 'right',
                                fontWeight: 600,
                                color: '#334155',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {fmt(agg.businessShare)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          <div style={{ marginTop: '1.5rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: '0.5rem',
              }}
            >
              <h3 style={{ fontSize: '1.15rem', fontWeight: 600 }}>Daily Breakdown</h3>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {rows.length} {rows.length === 1 ? 'day recorded' : 'days recorded'}
              </span>
            </div>

            <MonthlyTable
              rows={rows}
              contractorSharePercent={uniformSharePercent}
              showContractorColumn={isAdmin && !soloMode}
              showContractorShare={!soloMode}
              hasMixedShares={hasMixedShares}
              totalCash={totalCash}
              totalBank={totalBank}
              grandTotal={grandTotal}
              totalContractorShare={totalContractorShare}
              onDeleteDay={handleDeleteDay}
            />
          </div>
        </>
      )}
    </div>
  );
};
