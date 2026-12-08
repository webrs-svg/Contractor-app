import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Day, Visit, Business, PaymentType } from '../types';
import {
  listDaysInMonth,
  listAllOutstandingNonCashVisits,
  toggleVisitPaid,
  listBusinesses,
} from '../data/api';
import { round2 } from '../lib/totals';
import { exportNonCashPaymentsToExcel, NonCashExportItem } from '../lib/export';
import { ROUND_NAMES } from '../lib/rounds';
import { MonthPicker } from '../components/reports/MonthPicker';
import '../components/run/run.css';

interface NonCashItem {
  day: Day;
  visit: Visit;
}

export const Payments: React.FC = () => {
  const navigate = useNavigate();

  // Current month default in YYYY-MM
  const defaultMonth = useMemo(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${yyyy}-${mm}`;
  }, []);

  const [month, setMonth] = useState<string>(defaultMonth);
  const [viewMode, setViewMode] = useState<'month' | 'allUnpaid'>('month');
  const [items, setItems] = useState<NonCashItem[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters and search
  const [search, setSearch] = useState<string>('');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [sortBy, setSortBy] = useState<'dateDesc' | 'dateAsc' | 'amountDesc' | 'name'>('dateDesc');

  // Load businesses lookup
  useEffect(() => {
    listBusinesses().then(setBusinesses).catch(console.error);
  }, []);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  // Load items based on view mode (selected month or all unpaid across time)
  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      if (viewMode === 'allUnpaid') {
        const unpaid = await listAllOutstandingNonCashVisits();
        setItems(unpaid);
      } else {
        const monthDays = await listDaysInMonth(month);
        const collected: NonCashItem[] = [];
        for (const { day, visits } of monthDays) {
          for (const v of visits) {
            // Track visits that are non-cash (and completed or extra)
            if (v.payment !== 'cash') {
              collected.push({ day, visit: v });
            }
          }
        }
        setItems(collected);
      }
    } catch (err: any) {
      console.error('Failed to load non-cash payments:', err);
      setError(err?.message || 'Failed to load payments data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, viewMode]);

  // Toggle paid handler with optimistic update
  const handleTogglePaid = async (item: NonCashItem) => {
    const nextPaid = !item.visit.paid;
    const now = Date.now();

    // Optimistically update local state for immediate UI response
    setItems((prev) =>
      prev.map((i) => {
        if (i.day.id === item.day.id && i.visit.id === item.visit.id) {
          return {
            ...i,
            visit: {
              ...i.visit,
              paid: nextPaid,
              paidAt: nextPaid ? now : undefined,
            },
          };
        }
        return i;
      })
    );

    try {
      await toggleVisitPaid(item.day.id, item.visit.id, nextPaid);
    } catch (err: any) {
      console.error('Error updating paid status in Firestore:', err);
      alert(`Error updating payment status: ${err?.message || err}`);
      // Revert on error
      loadData();
    }
  };

  // Filtered and sorted items
  const filteredItems = useMemo(() => {
    let result = [...items];

    // Method filter
    if (methodFilter !== 'all') {
      result = result.filter((i) => i.visit.payment === methodFilter);
    }

    // Status filter
    if (statusFilter === 'unpaid') {
      result = result.filter((i) => !i.visit.paid);
    } else if (statusFilter === 'paid') {
      result = result.filter((i) => Boolean(i.visit.paid));
    }

    // Search query
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((i) => {
        const name = (i.visit.name || '').toLowerCase();
        const bus = i.visit.businessId ? businessMap.get(i.visit.businessId) : undefined;
        const suburb = (bus?.suburb || '').toLowerCase();
        const docNum = (i.visit.docNumber || '').toLowerCase();
        const note = (i.visit.note || '').toLowerCase();
        return name.includes(q) || suburb.includes(q) || docNum.includes(q) || note.includes(q);
      });
    }

    // Sorting
    result.sort((a, b) => {
      if (sortBy === 'dateDesc') {
        const d = b.day.date.localeCompare(a.day.date);
        return d !== 0 ? d : (a.visit.order ?? 0) - (b.visit.order ?? 0);
      }
      if (sortBy === 'dateAsc') {
        const d = a.day.date.localeCompare(b.day.date);
        return d !== 0 ? d : (a.visit.order ?? 0) - (b.visit.order ?? 0);
      }
      if (sortBy === 'amountDesc') {
        const amtA = typeof a.visit.amount === 'number' ? a.visit.amount : a.visit.price;
        const amtB = typeof b.visit.amount === 'number' ? b.visit.amount : b.visit.price;
        return amtB - amtA;
      }
      if (sortBy === 'name') {
        return a.visit.name.localeCompare(b.visit.name);
      }
      return 0;
    });

    return result;
  }, [items, methodFilter, statusFilter, search, sortBy, businessMap]);

  // Overall metric totals across current dataset
  const metrics = useMemo(() => {
    let totalAmt = 0;
    let paidAmt = 0;
    let unpaidAmt = 0;
    let paidCount = 0;
    let unpaidCount = 0;

    const breakdown: Record<PaymentType, { total: number; paid: number; unpaid: number }> = {
      cash: { total: 0, paid: 0, unpaid: 0 },
      transfer: { total: 0, paid: 0, unpaid: 0 },
      account: { total: 0, paid: 0, unpaid: 0 },
      prepaid: { total: 0, paid: 0, unpaid: 0 },
      cheque: { total: 0, paid: 0, unpaid: 0 },
    };

    items.forEach(({ visit }) => {
      const amt = typeof visit.amount === 'number' ? visit.amount : visit.price;
      totalAmt += amt;
      const p = visit.payment;
      if (breakdown[p]) {
        breakdown[p].total += amt;
      }

      if (visit.paid) {
        paidAmt += amt;
        paidCount++;
        if (breakdown[p]) breakdown[p].paid += amt;
      } else {
        unpaidAmt += amt;
        unpaidCount++;
        if (breakdown[p]) breakdown[p].unpaid += amt;
      }
    });

    const percent = totalAmt > 0 ? Math.round((paidAmt / totalAmt) * 100) : 0;

    return {
      total: round2(totalAmt),
      paid: round2(paidAmt),
      unpaid: round2(unpaidAmt),
      paidCount,
      unpaidCount,
      totalCount: items.length,
      percent,
      breakdown,
    };
  }, [items]);

  // Export to Excel handler
  const handleExport = () => {
    try {
      const exportRows: NonCashExportItem[] = filteredItems.map(({ day, visit }) => {
        const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
        const amt = typeof visit.amount === 'number' ? visit.amount : visit.price;
        return {
          date: day.date,
          roundId: day.roundId ? ROUND_NAMES[day.roundId] || day.roundId : '',
          customer: visit.name,
          suburb: bus?.suburb || '',
          method: visit.payment,
          docNumber: visit.docNumber || '',
          amount: amt,
          paid: Boolean(visit.paid),
          paidAt: visit.paidAt ? new Date(visit.paidAt).toLocaleDateString() : '',
          note: visit.note || '',
        };
      });

      const filename = viewMode === 'allUnpaid'
        ? 'all-outstanding-payments.xlsx'
        : `non-cash-payments-${month}.xlsx`;

      exportNonCashPaymentsToExcel(exportRows, filename);
    } catch (err: any) {
      console.error('Export failed:', err);
      alert(`Export failed: ${err?.message || err}`);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '1000px', paddingBottom: '4rem' }}>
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
          <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>
            💳 Non-Cash Payments
          </h2>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Track direct transfers, invoices, accounts, and cheques received in your bank
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-success"
            onClick={handleExport}
            disabled={filteredItems.length === 0}
            style={{ padding: '0.45rem 0.9rem', fontSize: '0.9rem', gap: '0.4rem' }}
          >
            <span>📥</span> Export ({filteredItems.length})
          </button>
        </div>
      </div>

      {/* View Mode & Period Selection Card */}
      <div className="card" style={{ marginBottom: '1rem', padding: '0.85rem 1rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          {/* Mode Switch Pills */}
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              className={`btn ${viewMode === 'month' ? '' : 'btn-secondary'}`}
              style={{ padding: '0.4rem 0.9rem', fontSize: '0.9rem' }}
              onClick={() => setViewMode('month')}
            >
              📅 Month View
            </button>
            <button
              type="button"
              className={`btn ${viewMode === 'allUnpaid' ? '' : 'btn-secondary'}`}
              style={{
                padding: '0.4rem 0.9rem',
                fontSize: '0.9rem',
                background: viewMode === 'allUnpaid' ? '#d97706' : undefined,
                borderColor: viewMode === 'allUnpaid' ? '#d97706' : undefined,
                color: viewMode === 'allUnpaid' ? '#fff' : undefined,
              }}
              onClick={() => {
                setViewMode('allUnpaid');
                setStatusFilter('unpaid');
              }}
            >
              ⚠️ All Outstanding (All-Time)
            </button>
          </div>

          {/* Month selector if in month view */}
          {viewMode === 'month' && (
            <MonthPicker value={month} onChange={setMonth} />
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          className="card"
          style={{
            backgroundColor: '#fee2e2',
            borderColor: '#fca5a5',
            color: '#b91c1c',
            marginBottom: '1rem',
          }}
        >
          <strong>Error: </strong> {error}
        </div>
      )}

      {/* Metrics Summary Cards */}
      <div className="summary-grid" style={{ marginBottom: '1.25rem' }}>
        {/* Total Non-Cash */}
        <div className="summary-card highlight-total">
          <div className="summary-metric-title">Total Non-Cash</div>
          <div className="summary-metric-value" style={{ color: 'var(--primary, #1976d2)' }}>
            ${metrics.total.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {metrics.totalCount} non-cash {metrics.totalCount === 1 ? 'job' : 'jobs'}
          </div>
        </div>

        {/* Received / Paid */}
        <div className="summary-card highlight-cash">
          <div className="summary-metric-title">✓ Received (Paid)</div>
          <div className="summary-metric-value" style={{ color: 'var(--success, #2e7d32)' }}>
            ${metrics.paid.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {metrics.paidCount} of {metrics.totalCount} paid ({metrics.percent}%)
          </div>
        </div>

        {/* Outstanding / Unpaid */}
        <div
          className="summary-card"
          style={{
            borderLeft: '4px solid #f59e0b',
            background: metrics.unpaid > 0 ? '#fffbeb' : '#ffffff',
          }}
        >
          <div className="summary-metric-title">⏳ Outstanding (Unpaid)</div>
          <div
            className="summary-metric-value"
            style={{ color: metrics.unpaid > 0 ? '#b45309' : '#15803d' }}
          >
            ${metrics.unpaid.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            {metrics.unpaidCount} awaiting bank payment
          </div>
        </div>

        {/* Payment Methods Breakdown */}
        <div className="summary-card highlight-bank">
          <div className="summary-metric-title">Methods Breakdown</div>
          <div className="summary-breakdown-list" style={{ marginTop: '0.4rem' }}>
            <div className="summary-breakdown-item">
              <span>Transfer:</span>
              <strong>${metrics.breakdown.transfer.total.toFixed(2)}</strong>
            </div>
            <div className="summary-breakdown-item">
              <span>Account:</span>
              <strong>${metrics.breakdown.account.total.toFixed(2)}</strong>
            </div>
            <div className="summary-breakdown-item">
              <span>Prepaid:</span>
              <strong>${metrics.breakdown.prepaid.total.toFixed(2)}</strong>
            </div>
            <div className="summary-breakdown-item">
              <span>Cheque:</span>
              <strong>${metrics.breakdown.cheque.total.toFixed(2)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      {metrics.total > 0 && (
        <div style={{ marginBottom: '1.25rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.82rem',
              color: '#64748b',
              marginBottom: '0.25rem',
            }}
          >
            <span>Payment Collection Rate</span>
            <span>
              <strong>{metrics.percent}%</strong> (${metrics.paid.toFixed(2)} / ${metrics.total.toFixed(2)})
            </span>
          </div>
          <div
            style={{
              width: '100%',
              height: '8px',
              backgroundColor: '#e2e8f0',
              borderRadius: '999px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${metrics.percent}%`,
                height: '100%',
                backgroundColor: metrics.percent === 100 ? '#16a34a' : '#0284c7',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>
      )}

      {/* Search and Filters Card */}
      <div className="card" style={{ marginBottom: '1rem', padding: '0.85rem 1rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
          {/* Search Box */}
          <div>
            <label
              htmlFor="payments-search"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
            >
              Search Customer / Suburb / Doc #
            </label>
            <input
              id="payments-search"
              type="text"
              className="run-input"
              placeholder="e.g. Bakery, Bondi, INV-001..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
            />
          </div>

          {/* Payment Method Filter */}
          <div>
            <label
              htmlFor="method-filter"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
            >
              Payment Method
            </label>
            <select
              id="method-filter"
              className="run-select"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
            >
              <option value="all">All Non-Cash Methods</option>
              <option value="transfer">Bank Transfer</option>
              <option value="account">Account (Invoiced)</option>
              <option value="prepaid">Prepaid</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>

          {/* Payment Status Filter */}
          <div>
            <label
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
            >
              Status Filter
            </label>
            <div style={{ display: 'flex', gap: '0.3rem' }}>
              <button
                type="button"
                className={`btn ${statusFilter === 'all' ? '' : 'btn-secondary'}`}
                style={{ flex: 1, padding: '0.3rem 0.5rem', fontSize: '0.85rem', minHeight: '38px' }}
                onClick={() => setStatusFilter('all')}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                className={`btn ${statusFilter === 'unpaid' ? '' : 'btn-secondary'}`}
                style={{
                  flex: 1,
                  padding: '0.3rem 0.5rem',
                  fontSize: '0.85rem',
                  minHeight: '38px',
                  background: statusFilter === 'unpaid' ? '#d97706' : undefined,
                  borderColor: statusFilter === 'unpaid' ? '#d97706' : undefined,
                  color: statusFilter === 'unpaid' ? '#fff' : undefined,
                }}
                onClick={() => setStatusFilter('unpaid')}
              >
                ⏳ Unpaid ({metrics.unpaidCount})
              </button>
              <button
                type="button"
                className={`btn ${statusFilter === 'paid' ? '' : 'btn-secondary'}`}
                style={{
                  flex: 1,
                  padding: '0.3rem 0.5rem',
                  fontSize: '0.85rem',
                  minHeight: '38px',
                  background: statusFilter === 'paid' ? '#16a34a' : undefined,
                  borderColor: statusFilter === 'paid' ? '#16a34a' : undefined,
                  color: statusFilter === 'paid' ? '#fff' : undefined,
                }}
                onClick={() => setStatusFilter('paid')}
              >
                ✓ Paid ({metrics.paidCount})
              </button>
            </div>
          </div>

          {/* Sort By */}
          <div>
            <label
              htmlFor="sort-by"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#64748b', marginBottom: '0.25rem' }}
            >
              Sort By
            </label>
            <select
              id="sort-by"
              className="run-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              style={{ height: '38px', minHeight: '38px', fontSize: '0.9rem' }}
            >
              <option value="dateDesc">Date (Newest first)</option>
              <option value="dateAsc">Date (Oldest first)</option>
              <option value="amountDesc">Amount (Highest first)</option>
              <option value="name">Customer Name (A-Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Table */}
      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ fontSize: '1.1rem' }}>Loading non-cash payments...</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="card summary-empty-state" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>
            {statusFilter === 'unpaid' && metrics.totalCount > 0 ? '🎉' : '🔍'}
          </div>
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>
            {statusFilter === 'unpaid' && metrics.totalCount > 0
              ? 'All non-cash payments are fully settled!'
              : 'No matching payments found'}
          </h3>
          <p style={{ color: '#64748b', fontSize: '0.9rem', maxWidth: '400px', margin: '0 auto' }}>
            {statusFilter === 'unpaid' && metrics.totalCount > 0
              ? 'Great work! There are no outstanding or unpaid invoices in this view.'
              : search || methodFilter !== 'all' || statusFilter !== 'all'
              ? 'Try adjusting your search query or filter options above.'
              : viewMode === 'month'
              ? `No non-cash jobs were recorded in ${month}. All jobs were cash or no rounds recorded.`
              : 'No outstanding payments found.'}
          </p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
              Showing {filteredItems.length} {filteredItems.length === 1 ? 'payment' : 'payments'}
            </div>
            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
              Tap the <strong>tick box</strong> or <strong>status</strong> to mark payments as received
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="summary-table" style={{ margin: 0 }}>
              <thead>
                <tr>
                  <th style={{ width: '45px', textAlign: 'center' }}>Paid</th>
                  <th>Date & Round</th>
                  <th>Customer / Business</th>
                  <th>Method</th>
                  <th>Doc #</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(({ day, visit }) => {
                  const bus = visit.businessId ? businessMap.get(visit.businessId) : undefined;
                  const isPaid = Boolean(visit.paid);
                  const displayAmount = typeof visit.amount === 'number' ? visit.amount : visit.price;

                  return (
                    <tr
                      key={`${day.id}_${visit.id}`}
                      style={{
                        backgroundColor: isPaid ? '#f0fdf4' : 'transparent',
                        transition: 'background-color 0.2s',
                      }}
                    >
                      {/* Checkbox Tick Box */}
                      <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                        <input
                          type="checkbox"
                          checked={isPaid}
                          onChange={() => handleTogglePaid({ day, visit })}
                          title={isPaid ? 'Payment received! Click to mark unpaid' : 'Click to tick as received'}
                          style={{
                            width: '22px',
                            height: '22px',
                            cursor: 'pointer',
                            accentColor: '#16a34a',
                          }}
                        />
                      </td>

                      {/* Date & Round Link */}
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={() => navigate(`/day/${day.id}`)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: 'var(--primary)',
                            fontWeight: 600,
                            fontSize: '0.9rem',
                            textAlign: 'left',
                            cursor: 'pointer',
                            textDecoration: 'underline',
                          }}
                          title="Open Day Summary"
                        >
                          {day.date}
                        </button>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {day.roundId ? ROUND_NAMES[day.roundId] || day.roundId : ''}
                        </div>
                      </td>

                      {/* Customer / Business */}
                      <td style={{ fontWeight: 600 }}>
                        {visit.name}
                        {bus?.suburb && (
                          <span
                            style={{
                              fontSize: '0.75rem',
                              color: '#64748b',
                              marginLeft: '0.4rem',
                              fontWeight: 400,
                            }}
                          >
                            ({bus.suburb})
                          </span>
                        )}
                        {visit.note && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 400, marginTop: '0.1rem' }}>
                            💬 {visit.note}
                          </div>
                        )}
                      </td>

                      {/* Payment Method Badge */}
                      <td>
                        <span className={`badge badge-${visit.payment || 'transfer'}`}>
                          {(visit.payment || 'transfer').toUpperCase()}
                        </span>
                      </td>

                      {/* Doc # / Email Status */}
                      <td>
                        {visit.docNumber ? (
                          <span style={{ fontWeight: 600, fontSize: '0.85rem', color: '#334155' }}>
                            {visit.docNumber}
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>—</span>
                        )}
                        {visit.emailStatus === 'sent' && (
                          <span
                            style={{
                              marginLeft: '0.3rem',
                              fontSize: '0.75rem',
                              color: '#15803d',
                            }}
                            title="Invoice/Receipt was emailed"
                          >
                            ✉ Sent
                          </span>
                        )}
                      </td>

                      {/* Amount */}
                      <td style={{ textAlign: 'right', fontWeight: 700, fontSize: '0.95rem' }}>
                        ${displayAmount.toFixed(2)}
                      </td>

                      {/* Status */}
                      <td>
                        {isPaid ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              padding: '0.25rem 0.55rem',
                              borderRadius: '4px',
                              background: '#dcfce7',
                              color: '#15803d',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                            onClick={() => handleTogglePaid({ day, visit })}
                            title="Click to toggle payment status"
                          >
                            ✓ PAID {visit.paidAt ? `(${new Date(visit.paidAt).toLocaleDateString()})` : ''}
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              padding: '0.25rem 0.55rem',
                              borderRadius: '4px',
                              background: '#fef3c7',
                              color: '#92400e',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                            onClick={() => handleTogglePaid({ day, visit })}
                            title="Click to mark as paid"
                          >
                            ⏳ AWAITING
                          </span>
                        )}
                      </td>

                      {/* Action Button */}
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className={`btn ${isPaid ? 'btn-secondary' : 'btn-success'}`}
                          style={{
                            padding: '0.25rem 0.6rem',
                            fontSize: '0.8rem',
                            minHeight: '32px',
                            whiteSpace: 'nowrap',
                          }}
                          onClick={() => handleTogglePaid({ day, visit })}
                        >
                          {isPaid ? 'Mark Unpaid' : '✓ Mark Paid'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
