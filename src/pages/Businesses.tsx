import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Business, BusinessStatus, ClientType, RoundEntry } from '../types';
import {
  watchBusinesses,
  watchAllRoundEntries,
  saveBusiness,
  syncOpenDaysForBusinessStatus,
} from '../data/api';
import { StatusBadge } from '../components/admin/StatusBadge';
import { parseEmails } from '../lib/documents';
import { buildGoogleMapsUrl, getCurrentPosition, normalizeMapsUrl } from '../lib/maps';
import { BusinessJobGroup, groupEntriesByJob, parseIntervalFrequency } from '../lib/rounds';
import { CleanHistoryModal } from '../components/business/CleanHistoryModal';
import { BusinessFrequencyModal } from '../components/business/BusinessFrequencyModal';

export interface BusinessesProps {
  clientType?: ClientType;
}

export const Businesses: React.FC<BusinessesProps> = ({ clientType = 'business' }) => {
  const navigate = useNavigate();
  const isHouse = clientType === 'house';
  const basePath = isHouse ? 'houses' : 'businesses';
  const singularLower = isHouse ? 'house' : 'business';
  const pluralLower = isHouse ? 'houses' : 'businesses';
  const singularTitle = isHouse ? 'House' : 'Business';
  const pluralTitle = isHouse ? 'Houses' : 'Businesses';

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [allEntries, setAllEntries] = useState<RoundEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BusinessStatus>('all');
  const [emailFilter, setEmailFilter] = useState<'all' | 'hasEmail' | 'missingEmail'>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [selectedHistoryBusiness, setSelectedHistoryBusiness] = useState<Business | null>(null);
  const [frequencyBusiness, setFrequencyBusiness] = useState<Business | null>(null);

  useEffect(() => {
    const unsubscribe = watchBusinesses((list) => {
      setBusinesses(list);
      setLoading(false);
    });
    const unsubEntries = watchAllRoundEntries((entries) => {
      setAllEntries(entries);
    });
    return () => {
      unsubscribe();
      unsubEntries();
    };
  }, []);

  // Reset filters and open modals when switching between Businesses and Houses
  useEffect(() => {
    setSearch('');
    setStatusFilter('all');
    setEmailFilter('all');
    setSelectedHistoryBusiness(null);
    setFrequencyBusiness(null);
  }, [clientType]);

  const typedClients = useMemo(
    () => businesses.filter((b) => (b.clientType || 'business') === clientType),
    [businesses, clientType]
  );

  const jobsByBusinessId = useMemo(() => {
    const map = new Map<string, BusinessJobGroup[]>();
    const jobs = groupEntriesByJob(allEntries);
    for (const job of jobs) {
      const list = map.get(job.businessId) || [];
      list.push(job);
      map.set(job.businessId, list);
    }
    return map;
  }, [allEntries]);

  const handleTogglePause = async (b: Business, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setUpdatingId(b.id);
      const newStatus: BusinessStatus = b.status === 'paused' ? 'active' : 'paused';
      await saveBusiness({
        ...b,
        status: newStatus,
      });
      await syncOpenDaysForBusinessStatus(b.id, newStatus);
    } catch (err) {
      console.error('Failed to toggle status:', err);
      alert(`Error updating ${singularLower} status`);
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
      await syncOpenDaysForBusinessStatus(b.id, newStatus);
    } catch (err) {
      console.error('Failed to change remove status:', err);
      alert(`Error updating ${singularLower} status`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickEditEmail = async (b: Business, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentEmail = b.email || '';
    const input = window.prompt(
      `Enter email address for "${b.name}" (for receipts & invoices):\n(Separate multiple emails with commas)`,
      currentEmail
    );
    if (input === null) return; // user cancelled

    const trimmed = input.trim();
    if (trimmed) {
      const parsed = parseEmails(trimmed);
      if (parsed.length === 0) {
        alert('Invalid email address format. Please enter a valid email address.');
        return;
      }
    }

    try {
      setUpdatingId(b.id);
      await saveBusiness({
        ...b,
        email: trimmed,
      });
    } catch (err) {
      console.error('Failed to update email:', err);
      alert('Error saving email address');
    } finally {
      setUpdatingId(null);
    }
  };

  const handlePinLocation = async (b: Business, e: React.MouseEvent) => {
    e.stopPropagation();
    if (pinningId === b.id) return;

    try {
      setPinningId(b.id);
      const pos = await getCurrentPosition();
      const mapsUrl = buildGoogleMapsUrl(pos.lat, pos.lng);
      await saveBusiness({
        ...b,
        mapsUrl,
        location: pos,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not get your current location.';
      const pasted = window.prompt(
        `${msg}\n\nPaste a Google Maps link or "lat, lng" coordinates for "${b.name}" (or cancel):`,
        ''
      );
      if (pasted !== null && pasted.trim()) {
        const normalized = normalizeMapsUrl(pasted);
        if (!normalized) {
          alert('Please enter a valid http(s) Google Maps link or "lat, lng" coordinates.');
        } else {
          try {
            await saveBusiness({
              ...b,
              mapsUrl: normalized,
              location: null,
            });
          } catch (saveErr) {
            console.error('Failed to save maps link:', saveErr);
            alert('Error saving Google Maps link');
          }
        }
      }
    } finally {
      setPinningId(null);
    }
  };

  const filteredBusinesses = typedClients.filter((b) => {
    if (statusFilter !== 'all' && b.status !== statusFilter) {
      return false;
    }
    if (emailFilter === 'hasEmail' && (!b.email || !b.email.trim())) {
      return false;
    }
    if (emailFilter === 'missingEmail' && b.email && b.email.trim()) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = (b.name || '').toLowerCase().includes(q);
      const matchSuburb = (b.suburb || '').toLowerCase().includes(q);
      const matchStreet = (b.street || '').toLowerCase().includes(q);
      const matchEmail = (b.email || '').toLowerCase().includes(q);
      if (!matchName && !matchSuburb && !matchStreet && !matchEmail) {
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
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>{pluralTitle}</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
            {isHouse
              ? 'Manage residential clients, status, and round configurations.'
              : 'Manage client businesses, status, and round configurations.'}
          </p>
        </div>
        <button
          className="btn"
          style={{ minHeight: '44px', padding: '0.6rem 1.2rem', gap: '0.4rem' }}
          onClick={() => navigate(`/${basePath}/new`)}
        >
          <span>+</span> New {singularTitle}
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
              placeholder={isHouse ? 'e.g. Smith, Richmond...' : 'e.g. Cafe, Richmond...'}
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
              <option value="all">All Statuses ({typedClients.length})</option>
              <option value="active">
                Active ({typedClients.filter((b) => b.status === 'active').length})
              </option>
              <option value="paused">
                Paused ({typedClients.filter((b) => b.status === 'paused').length})
              </option>
              <option value="onRequest">
                On Request ({typedClients.filter((b) => b.status === 'onRequest').length})
              </option>
              <option value="removed">
                Removed ({typedClients.filter((b) => b.status === 'removed').length})
              </option>
            </select>
          </div>

          <div style={{ flex: '0 1 180px', minWidth: '160px' }}>
            <label
              htmlFor="biz-email-filter"
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--text-muted)',
                marginBottom: '0.25rem',
              }}
            >
              EMAIL STATUS
            </label>
            <select
              id="biz-email-filter"
              value={emailFilter}
              onChange={(e) => setEmailFilter(e.target.value as any)}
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
              <option value="all">All ({typedClients.length})</option>
              <option value="hasEmail">
                Has Email ({typedClients.filter((b) => b.email && b.email.trim()).length})
              </option>
              <option value="missingEmail">
                ⚠ Missing Email ({typedClients.filter((b) => !b.email || !b.email.trim()).length})
              </option>
            </select>
          </div>
        </div>

        {(search || statusFilter !== 'all' || emailFilter !== 'all') && (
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
            <span>
              Showing {filteredBusinesses.length} of {typedClients.length} {pluralLower}
            </span>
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
                setEmailFilter('all');
              }}
            >
              Reset filters
            </button>
          </div>
        )}
      </div>

      {/* Client List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
          Loading {pluralLower}...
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
            No {pluralLower} found
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {typedClients.length === 0
              ? `No ${pluralLower} have been added yet.`
              : 'Try adjusting your search query or status filter.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredBusinesses.map((b) => {
            const isUpdating = updatingId === b.id;
            const isPinning = pinningId === b.id;
            const safeMapsUrl = normalizeMapsUrl(b.mapsUrl || '');
            return (
              <div
                key={b.id}
                className="card"
                onClick={() => navigate(`/${basePath}/${b.id}`)}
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
                      {b.email && b.email.trim() ? (
                        <span
                          style={{
                            background: '#e0f2fe',
                            color: '#0369a1',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                          }}
                          title={`Email: ${b.email}`}
                        >
                          ✉ {b.email.split(',')[0].trim()}{b.email.includes(',') ? ' +' : ''}
                        </span>
                      ) : (
                        <span
                          style={{
                            background: '#fee2e2',
                            color: '#b91c1c',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                          }}
                          title="No email configured - invoices and receipts cannot be auto-sent"
                        >
                          ⚠ No Email
                        </span>
                      )}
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
                      <span>
                        <strong>Email:</strong>{' '}
                        {b.email && b.email.trim() ? (
                          <span style={{ color: '#0369a1', fontWeight: 500 }}>{b.email}</span>
                        ) : (
                          <span style={{ color: '#b91c1c', fontStyle: 'italic' }}>Not set</span>
                        )}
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

                    {/* Scheduled Jobs & Frequency Summary */}
                    {(() => {
                      const bizJobs = jobsByBusinessId.get(b.id) || [];
                      if (bizJobs.length === 0) return null;
                      return (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.4rem',
                            marginTop: '0.45rem',
                          }}
                        >
                          {bizJobs.map((job) => {
                            const isInterval = Boolean(
                              parseIntervalFrequency(job.frequency) || parseIntervalFrequency(job.customInterval)
                            );
                            const freqLabel = job.frequency || job.roundIds.join(', ') || 'Unscheduled';
                            return (
                              <span
                                key={job.jobKey}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  flexWrap: 'wrap',
                                  fontSize: '0.78rem',
                                  padding: '0.2rem 0.55rem',
                                  borderRadius: '5px',
                                  backgroundColor: !job.active
                                    ? '#f1f5f9'
                                    : isInterval
                                    ? '#ecfdf5'
                                    : '#f0f9ff',
                                  border: !job.active
                                    ? '1px solid #cbd5e1'
                                    : isInterval
                                    ? '1px solid #a7f3d0'
                                    : '1px solid #bae6fd',
                                  color: !job.active
                                    ? '#64748b'
                                    : isInterval
                                    ? '#065f46'
                                    : '#0369a1',
                                  opacity: job.active ? 1 : 0.8,
                                }}
                              >
                                <strong style={{ color: '#0f172a' }}>
                                  {job.jobDescription || 'Standard Clean'}
                                </strong>
                                <span style={{ color: '#15803d', fontWeight: 700 }}>${job.price}</span>
                                <span>•</span>
                                <span style={{ fontWeight: 600 }}>
                                  {isInterval ? `⏱ Rebounding (${freqLabel})` : freqLabel}
                                </span>
                                {!job.active && (
                                  <span
                                    style={{
                                      fontSize: '0.7rem',
                                      backgroundColor: '#e2e8f0',
                                      color: '#475569',
                                      padding: '0.05rem 0.35rem',
                                      borderRadius: '4px',
                                      fontWeight: 600,
                                    }}
                                  >
                                    Inactive
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      );
                    })()}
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
                  {safeMapsUrl ? (
                    <a
                      href={safeMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary"
                      style={{
                        minHeight: '38px',
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.85rem',
                        color: '#0369a1',
                        backgroundColor: '#e0f2fe',
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title={`Open location in Google Maps: ${safeMapsUrl}`}
                    >
                      📍 Maps
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        minHeight: '38px',
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.85rem',
                      }}
                      onClick={(e) => handlePinLocation(b, e)}
                      disabled={isPinning}
                      title="Save current GPS location as a Google Maps link"
                    >
                      {isPinning ? '📍 Locating...' : '📍 Pin Location'}
                    </button>
                  )}

                  <button
                    className="btn btn-secondary"
                    style={{
                      minHeight: '38px',
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.85rem',
                    }}
                    onClick={(e) => handleQuickEditEmail(b, e)}
                    disabled={isUpdating}
                    title={b.email && b.email.trim() ? 'Edit email address' : 'Add email address'}
                  >
                    ✉ {b.email && b.email.trim() ? 'Edit Email' : '+ Add Email'}
                  </button>

                  <button
                    className="btn btn-secondary"
                    style={{
                      minHeight: '38px',
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.85rem',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedHistoryBusiness(b);
                    }}
                    title={`View clean history for this ${singularLower}`}
                  >
                    📋 History
                  </button>

                  <button
                    className="btn btn-secondary"
                    style={{
                      minHeight: '38px',
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.85rem',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setFrequencyBusiness(b);
                    }}
                    title="Edit jobs, frequency, and scheduled rounds"
                  >
                    🔁 Frequency / Jobs
                  </button>

                  <button
                    className="btn btn-secondary"
                    style={{
                      minHeight: '38px',
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.85rem',
                    }}
                    onClick={() => navigate(`/${basePath}/${b.id}`)}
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

      {frequencyBusiness && (
        <BusinessFrequencyModal
          business={frequencyBusiness}
          onClose={() => setFrequencyBusiness(null)}
        />
      )}

      {/* Clean History Modal */}
      {selectedHistoryBusiness && (
        <CleanHistoryModal
          business={selectedHistoryBusiness}
          onClose={() => setSelectedHistoryBusiness(null)}
        />
      )}
    </div>
  );
};
