import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Business, BusinessStatus } from '../types';
import { watchBusinesses, saveBusiness } from '../data/api';
import { StatusBadge } from '../components/admin/StatusBadge';

export const Businesses: React.FC = () => {
  const navigate = useNavigate();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BusinessStatus>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = watchBusinesses((list) => {
      setBusinesses(list);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleTogglePause = async (b: Business, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setUpdatingId(b.id);
      const newStatus: BusinessStatus = b.status === 'paused' ? 'active' : 'paused';
      await saveBusiness({
        ...b,
        status: newStatus,
      });
    } catch (err) {
      console.error('Failed to toggle status:', err);
      alert('Error updating business status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleRemove = async (b: Business, e: React.MouseEvent) => {
    e.stopPropagation();
    const isRemoved = b.status === 'removed';
    const actionText = isRemoved ? 'restore' : 'remove (archive)';
    if (!window.confirm(`Are you sure you want to ${actionText} "${b.name}"?`)) {
      return;
    }

    try {
      setUpdatingId(b.id);
      const newStatus: BusinessStatus = isRemoved ? 'active' : 'removed';
      await saveBusiness({
        ...b,
        status: newStatus,
      });
    } catch (err) {
      console.error('Failed to change remove status:', err);
      alert('Error updating business status');
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredBusinesses = businesses.filter((b) => {
    if (statusFilter !== 'all' && b.status !== statusFilter) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = (b.name || '').toLowerCase().includes(q);
      const matchSuburb = (b.suburb || '').toLowerCase().includes(q);
      const matchStreet = (b.street || '').toLowerCase().includes(q);
      if (!matchName && !matchSuburb && !matchStreet) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="container" style={{ paddingBottom: '3rem' }}>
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
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>Businesses</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
            Manage client businesses, status, and round configurations.
          </p>
        </div>
        <button
          className="btn"
          style={{ minHeight: '44px', padding: '0.6rem 1.2rem', gap: '0.4rem' }}
          onClick={() => navigate('/businesses/new')}
        >
          <span>+</span> New Business
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          marginBottom: '1rem',
          padding: '1rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ flex: '1 1 240px', minWidth: '220px' }}>
            <label
              htmlFor="biz-search"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--text-muted)',
                marginBottom: '0.25rem',
              }}
            >
              SEARCH NAME / SUBURB
            </label>
            <input
              id="biz-search"
              type="text"
              placeholder="e.g. Cafe, Richmond..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
                minHeight: '44px',
              }}
            />
          </div>

          <div style={{ flex: '0 1 180px', minWidth: '160px' }}>
            <label
              htmlFor="biz-status"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--text-muted)',
                marginBottom: '0.25rem',
              }}
            >
              STATUS FILTER
            </label>
            <select
              id="biz-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
                backgroundColor: 'white',
                minHeight: '44px',
              }}
            >
              <option value="all">All Statuses ({businesses.length})</option>
              <option value="active">
                Active ({businesses.filter((b) => b.status === 'active').length})
              </option>
              <option value="paused">
                Paused ({businesses.filter((b) => b.status === 'paused').length})
              </option>
              <option value="onRequest">
                On Request ({businesses.filter((b) => b.status === 'onRequest').length})
              </option>
              <option value="removed">
                Removed ({businesses.filter((b) => b.status === 'removed').length})
              </option>
            </select>
          </div>
        </div>

        {(search || statusFilter !== 'all') && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              paddingTop: '0.25rem',
              borderTop: '1px solid var(--border)',
            }}
          >
            <span>Showing {filteredBusinesses.length} of {businesses.length} businesses</span>
            <button
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--primary)',
                fontWeight: 600,
                padding: '0.2rem 0.4rem',
              }}
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
            >
              Reset filters
            </button>
          </div>
        )}
      </div>

      {/* Business List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
          Loading businesses...
        </div>
      ) : filteredBusinesses.length === 0 ? (
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3rem 1.5rem',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            No businesses found
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {businesses.length === 0
              ? 'No businesses have been added yet.'
              : 'Try adjusting your search query or status filter.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredBusinesses.map((b) => {
            const isUpdating = updatingId === b.id;
            return (
              <div
                key={b.id}
                className="card"
                onClick={() => navigate(`/businesses/${b.id}`)}
                style={{
                  margin: 0,
                  cursor: 'pointer',
                  transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
                  opacity: b.status === 'removed' ? 0.75 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '1.1rem',
                          fontWeight: 700,
                          color: 'var(--text)',
                          wordBreak: 'break-word',
                        }}
                      >
                        {b.name}
                      </span>
                      <StatusBadge status={b.status} />
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.8rem',
                        marginTop: '0.35rem',
                        fontSize: '0.875rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {b.suburb && (
                        <span>
                          <strong>Suburb:</strong> {b.suburb}
                        </span>
                      )}
                      {b.street && (
                        <span>
                          <strong>Street:</strong> {b.street}
                        </span>
                      )}
                      <span>
                        <strong>Payment:</strong>{' '}
                        <span style={{ textTransform: 'capitalize' }}>{b.defaultPayment || 'cash'}</span>
                      </span>
                    </div>

                    {b.statusNote && (
                      <div
                        style={{
                          marginTop: '0.4rem',
                          fontSize: '0.8rem',
                          color: '#b71c1c',
                          backgroundColor: '#ffebee',
                          padding: '0.2rem 0.5rem',
                          borderRadius: '4px',
                          display: 'inline-block',
                        }}
                      >
                        Note: {b.statusNote}
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions row */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                    paddingTop: '0.4rem',
                    borderTop: '1px solid #f0f0f0',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    className="btn btn-secondary"
                    style={{
                      minHeight: '38px',
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.85rem',
                    }}
                    onClick={() => navigate(`/businesses/${b.id}`)}
                  >
                    Edit
                  </button>

                  {b.status !== 'removed' && (
                    <button
                      className="btn"
                      disabled={isUpdating}
                      style={{
                        minHeight: '38px',
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.85rem',
                        backgroundColor: b.status === 'paused' ? 'var(--success)' : '#f57c00',
                      }}
                      onClick={(e) => handleTogglePause(b, e)}
                    >
                      {b.status === 'paused' ? 'Activate' : 'Pause'}
                    </button>
                  )}

                  <button
                    className="btn"
                    disabled={isUpdating}
                    style={{
                      minHeight: '38px',
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.85rem',
                      backgroundColor: b.status === 'removed' ? '#455a64' : 'var(--danger)',
                    }}
                    onClick={(e) => handleToggleRemove(b, e)}
                  >
                    {b.status === 'removed' ? 'Restore' : 'Remove'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
