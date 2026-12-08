import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { listDaysInMonth, getSettings, deleteDay } from '../data/api';
import { Day, Visit } from '../types';
import { dayTotals, round2, hasDayActivity } from '../lib/totals';
import { exportMonthlyToExcel } from '../lib/export';
import { MonthPicker } from '../components/reports/MonthPicker';
import { MonthlySummaryCards } from '../components/reports/MonthlySummaryCards';
import { MonthlyTable, DayRowData } from '../components/reports/MonthlyTable';

export const Monthly: React.FC = () => {
  // Current month default in YYYY-MM
  const defaultMonth = useMemo(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${yyyy}-${mm}`;
  }, []);

  const [month, setMonth] = useState<string>(defaultMonth);
  const [contractorShare, setContractorShare] = useState<number>(0.7); // defaults to 70%
  const [daysData, setDaysData] = useState<{ day: Day; visits: Visit[] }[]>([]);
  const [inProgressDays, setInProgressDays] = useState<{ day: Day; visits: Visit[] }[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);

  // Load contractor share settings
  useEffect(() => {
    let isMounted = true;
    getSettings()
      .then((s) => {
        if (isMounted && typeof s.contractorShare === 'number') {
          // If contractor share is > 0, set it
          setContractorShare(s.contractorShare);
        }
      })
      .catch((err) => {
        console.error('Failed to load settings:', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Load days and visits in month
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(null);

    listDaysInMonth(month)
      .then((data) => {
        if (isMounted) {
          // Only runs marked as finished (day.closed === true) are included in the Monthly tab & totals
          const finishedDays = data.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
          // Runs currently in progress that have not been finished yet
          const pendingDays = data.filter(({ day, visits }) => !day.closed && hasDayActivity(day, visits));
          setDaysData(finishedDays);
          setInProgressDays(pendingDays);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.error(`Error loading month ${month}:`, err);
          setError(err?.message || 'Failed to load month data');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [month]);

  // Compute row data and aggregations
  const { rows, totalCash, totalBank, grandTotal, totalContractorShare, completedJobsCount } =
    useMemo(() => {
      let sumCash = 0;
      let sumBank = 0;
      let sumTotal = 0;
      let sumShare = 0;
      let jobsDone = 0;

      const computedRows: DayRowData[] = daysData.map(({ day, visits }) => {
        const totals = dayTotals(visits, contractorShare, day.bankedAmount);
        sumCash += totals.cash;
        sumBank += totals.bank;
        sumTotal += totals.total;
        sumShare += totals.contractorShare;

        visits.forEach((v) => {
          if (v.status === 'done') jobsDone++;
        });

        return { day, visits, totals };
      });

      return {
        rows: computedRows,
        totalCash: round2(sumCash),
        totalBank: round2(sumBank),
        grandTotal: round2(sumTotal),
        totalContractorShare: round2(sumShare),
        completedJobsCount: jobsDone,
      };
    }, [daysData, contractorShare]);

  const handleExport = () => {
    try {
      setExporting(true);
      const filename = `monthly-${month}.xlsx`;
      exportMonthlyToExcel(daysData, filename, contractorShare);
    } catch (err: any) {
      console.error('Export failed:', err);
      alert(`Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteDay = async (dayId: string, dayDate: string, roundId: string) => {
    const confirmPrompt = `Are you sure you want to delete the run for ${roundId} on ${dayDate}?\n\nThis will permanently remove this day run and all its visits from the database.`;
    if (!window.confirm(confirmPrompt)) return;

    try {
      setLoading(true);
      await deleteDay(dayId);
      const data = await listDaysInMonth(month);
      const finishedDays = data.filter(({ day, visits }) => day.closed && hasDayActivity(day, visits));
      const pendingDays = data.filter(({ day, visits }) => !day.closed && hasDayActivity(day, visits));
      setDaysData(finishedDays);
      setInProgressDays(pendingDays);
    } catch (err: any) {
      console.error('Failed to delete day:', err);
      alert(`Error deleting day run: ${err?.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  const sharePercent = Math.round(contractorShare * 100);

  return (
    <div className="container" style={{ maxWidth: '1000px', paddingBottom: '3rem' }}>
      {/* Top Header */}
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
            Overview of daily rounds, revenue, and contractor earnings
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <MonthPicker value={month} onChange={setMonth} />

          <button
            type="button"
            className="btn btn-success"
            onClick={handleExport}
            disabled={exporting || daysData.length === 0}
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.925rem',
              gap: '0.4rem',
              opacity: daysData.length === 0 ? 0.6 : 1,
            }}
          >
            <span>📥</span> {exporting ? 'Exporting...' : 'Export to Excel'}
          </button>
        </div>
      </div>

      {/* Error notification */}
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

      {/* Loading state */}
      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ fontSize: '1.1rem' }}>Loading monthly reports for {month}...</p>
        </div>
      ) : (
        <>
          {/* Informational banner for runs in progress */}
          {inProgressDays.length > 0 && (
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
                  <strong>{inProgressDays.length} run{inProgressDays.length > 1 ? 's' : ''} currently in progress</strong>:{' '}
                  {inProgressDays.map((d, idx) => (
                    <span key={d.day.id}>
                      {idx > 0 && ', '}
                      <Link
                        to={`/day/${d.day.id}`}
                        style={{ color: '#1d4ed8', fontWeight: 600, textDecoration: 'underline' }}
                        title="View run summary"
                      >
                        {d.day.date} ({d.day.roundId})
                      </Link>
                    </span>
                  ))}
                  . Click <strong>"Run finished"</strong> when your day is complete to add {inProgressDays.length > 1 ? 'them' : 'it'} to the monthly totals.
                </span>
              </div>
            </div>
          )}

          {/* Summary Cards */}
          <MonthlySummaryCards
            totalCash={totalCash}
            totalBank={totalBank}
            grandTotal={grandTotal}
            contractorShare={totalContractorShare}
            contractorSharePercent={sharePercent}
            completedJobsCount={completedJobsCount}
            daysCount={daysData.length}
          />

          {/* Aggregate Table */}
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
              contractorSharePercent={sharePercent}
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
