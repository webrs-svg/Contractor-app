import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser } from '../context/UserContext';
import {
  addNote,
  listBusinesses,
  listNotes,
  reopenNoteWithSync,
  resolveNoteWithSync,
  watchNotes,
} from '../data/api';
import {
  canUserAccessNote,
  formatUserDisplayName,
  getEffectiveUsers,
  isSoloAdminMode,
  normalizeEmail,
} from '../lib/users';
import { Business, Note } from '../types';

export const Notes: React.FC = () => {
  const navigate = useNavigate();
  const { email, isAdmin, settings } = useCurrentUser();
  const soloMode = useMemo(() => isSoloAdminMode(settings), [settings]);

  const [notes, setNotes] = useState<Note[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<'all' | 'followUp'>('all');
  const [hideResolved, setHideResolved] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [contractorFilter, setContractorFilter] = useState<string>('all');

  const today = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, []);

  const [newDate, setNewDate] = useState<string>(today);
  const [newText, setNewText] = useState<string>('');
  const [newFollowUp, setNewFollowUp] = useState<boolean>(false);
  const [newBusinessId, setNewBusinessId] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    listBusinesses()
      .then((list) => setBusinesses(list))
      .catch((err) => console.error('Failed to load businesses for notes:', err));
  }, []);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const refreshNotes = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listNotes();
      setNotes(list);
    } catch (err: any) {
      console.error('Failed to fetch notes:', err);
      setError(err?.message || 'Failed to fetch notes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    const unsub = watchNotes((list) => {
      setNotes(list);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const visibleNotes = useMemo(() => {
    const accessible = notes.filter((n) => canUserAccessNote(email, n, settings));
    if (!isAdmin || contractorFilter === 'all') return accessible;
    return accessible.filter((n) => normalizeEmail(n.author) === contractorFilter);
  }, [notes, email, settings, isAdmin, contractorFilter]);

  const contractorOptions = useMemo(() => {
    if (!isAdmin) return [];
    const map = new Map<string, string>();
    for (const u of getEffectiveUsers(settings)) {
      if (u.role === 'contractor') map.set(u.email, u.name);
    }
    for (const n of notes) {
      const norm = normalizeEmail(n.author);
      if (norm && norm.includes('@') && !map.has(norm)) {
        map.set(norm, formatUserDisplayName(norm, settings));
      }
    }
    return Array.from(map.entries()).map(([optEmail, name]) => ({
      email: optEmail,
      name,
    }));
  }, [isAdmin, settings, notes]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;

    try {
      setSubmitting(true);
      setSubmitMessage(null);
      await addNote({
        date: newDate || today,
        text: newText.trim(),
        followUp: newFollowUp,
        businessId: newBusinessId || undefined,
        author: '',
      });
      setNewText('');
      setNewFollowUp(false);
      setNewBusinessId('');
      setSubmitMessage('Note added successfully!');
      setTimeout(() => setSubmitMessage(null), 3000);
      await refreshNotes();
    } catch (err: any) {
      console.error('Failed to add note:', err);
      alert(`Failed to add note: ${err?.message || 'Unknown error'}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolve = async (n: Note) => {
    try {
      setUpdatingId(n.id);
      await resolveNoteWithSync(n, 'notes');
      setNotes((prev) => prev.map((item) => (item.id === n.id ? { ...item, resolved: true } : item)));
    } catch (err: any) {
      console.error('Failed to resolve note:', err);
      alert(`Failed to resolve note: ${err?.message || 'Unknown error'}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleReopen = async (n: Note) => {
    try {
      setUpdatingId(n.id);
      await reopenNoteWithSync(n, 'notes');
      setNotes((prev) =>
        prev.map((item) =>
          item.id === n.id ? { ...item, followUp: true, resolved: false } : item
        )
      );
    } catch (err: any) {
      console.error('Failed to reopen note:', err);
      alert(`Failed to reopen note: ${err?.message || 'Unknown error'}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredNotes = useMemo(() => {
    return visibleNotes.filter((n) => {
      if (filterMode === 'followUp' && !n.followUp) return false;
      if (hideResolved && n.resolved) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchText = n.text?.toLowerCase().includes(q);
        const matchAuthor = n.author?.toLowerCase().includes(q);
        const bizName = n.businessId ? businessMap.get(n.businessId)?.name?.toLowerCase() : '';
        const matchBiz = bizName?.includes(q);
        if (!matchText && !matchAuthor && !matchBiz) return false;
      }

      return true;
    });
  }, [visibleNotes, filterMode, hideResolved, search, businessMap]);

  const pendingFollowUpCount = useMemo(
    () => visibleNotes.filter((n) => n.followUp && !n.resolved).length,
    [visibleNotes]
  );

  return (
    <div className="container" style={{ maxWidth: '900px', paddingBottom: '3rem' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Notes &amp; Follow-ups</h2>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Log general observations, special instructions, and track pending follow-ups
        </p>
      </div>

      {/* Quick Add Form Card */}
      <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid var(--primary)' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 600, marginBottom: '0.75rem' }}>Add Quick Note</h3>
        {submitMessage && (
          <div
            style={{
              padding: '0.5rem 0.75rem',
              backgroundColor: '#e8f5e9',
              color: 'var(--success)',
              borderRadius: '6px',
              fontSize: '0.875rem',
              marginBottom: '0.75rem',
              fontWeight: 500,
            }}
          >
            ✓ {submitMessage}
          </div>
        )}
        <form onSubmit={handleAddNote}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.75rem',
              marginBottom: '0.75rem',
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  marginBottom: '0.25rem',
                  color: 'var(--text-muted)',
                }}
              >
                Date
              </label>
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
                style={{
                  width: '100%',
                  padding: '0.45rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                }}
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  marginBottom: '0.25rem',
                  color: 'var(--text-muted)',
                }}
              >
                Associated Business (Optional)
              </label>
              <select
                value={newBusinessId}
                onChange={(e) => setNewBusinessId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  backgroundColor: 'white',
                }}
              >
                <option value="">General (No Business)</option>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.suburb})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.825rem',
                fontWeight: 600,
                marginBottom: '0.25rem',
                color: 'var(--text-muted)',
              }}
            >
              Note Details
            </label>
            <textarea
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="e.g. Call owner about gate key next Monday, or customer wants exterior windows only next time..."
              rows={3}
              required
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
                fontFamily: 'inherit',
                resize: 'vertical',
              }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.925rem',
                fontWeight: 600,
                cursor: 'pointer',
                color: newFollowUp ? 'var(--warning)' : 'inherit',
              }}
            >
              <input
                type="checkbox"
                checked={newFollowUp}
                onChange={(e) => setNewFollowUp(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              Requires Follow-up
            </label>

            <button
              type="submit"
              className="btn btn-success"
              disabled={submitting || !newText.trim()}
              style={{ padding: '0.5rem 1.25rem', fontSize: '0.95rem' }}
            >
              {submitting ? 'Saving...' : '+ Add Note'}
            </button>
          </div>
        </form>
      </div>

      {/* Filters Bar */}
      <div
        className="card"
        style={{
          marginBottom: '1rem',
          padding: '0.75rem 1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            className={`btn ${filterMode === 'all' ? '' : 'btn-secondary'}`}
            onClick={() => setFilterMode('all')}
            style={{ padding: '0.4rem 0.85rem', fontSize: '0.9rem' }}
          >
            All Notes ({visibleNotes.length})
          </button>
          <button
            type="button"
            className={`btn ${filterMode === 'followUp' ? '' : 'btn-secondary'}`}
            onClick={() => setFilterMode('followUp')}
            style={{
              padding: '0.4rem 0.85rem',
              fontSize: '0.9rem',
              backgroundColor: filterMode === 'followUp' ? 'var(--warning)' : undefined,
              color: filterMode === 'followUp' ? 'white' : undefined,
            }}
          >
            Follow-up Only {pendingFollowUpCount > 0 ? `(${pendingFollowUpCount} pending)` : ''}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {isAdmin && !soloMode && contractorOptions.length > 0 && (
            <select
              aria-label="Filter notes by contractor"
              value={contractorFilter}
              onChange={(e) => setContractorFilter(e.target.value)}
              style={{
                padding: '0.35rem 0.65rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.875rem',
                backgroundColor: 'white',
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
          {filterMode === 'followUp' && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.85rem',
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={hideResolved}
                onChange={(e) => setHideResolved(e.target.checked)}
              />
              Hide Resolved
            </label>
          )}
          <input
            type="search"
            placeholder="Search notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              fontSize: '0.875rem',
              minWidth: '180px',
            }}
          />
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
          <p>Loading notes...</p>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ fontSize: '1.05rem', marginBottom: '0.25rem' }}>No notes found.</p>
          <p style={{ fontSize: '0.85rem' }}>
            {search
              ? 'Try adjusting your search criteria.'
              : filterMode === 'followUp'
                ? 'No follow-up notes pending!'
                : 'Add your first note using the form above.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredNotes.map((n) => {
            const biz = n.businessId ? businessMap.get(n.businessId) : undefined;
            const isFollowUpOpen = n.followUp && !n.resolved;

            return (
              <div
                key={n.id}
                className="card"
                style={{
                  margin: 0,
                  borderLeft: isFollowUpOpen
                    ? '4px solid var(--warning)'
                    : n.resolved
                      ? '4px solid var(--success)'
                      : '4px solid #9e9e9e',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {n.dayId ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/day/${n.dayId}`, { state: { from: 'notes' } })}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontWeight: 700,
                          fontSize: '0.95rem',
                          color: 'var(--primary)',
                          textDecoration: 'underline',
                          cursor: 'pointer',
                        }}
                        title="Open Day Summary"
                      >
                        {n.date}
                      </button>
                    ) : (
                      <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{n.date}</span>
                    )}
                    {biz && (
                      <span
                        style={{
                          backgroundColor: '#e3f2fd',
                          color: 'var(--primary-dark)',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                        }}
                      >
                        📍 {biz.name}
                      </span>
                    )}
                    {!soloMode && n.author && (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        by {formatUserDisplayName(n.author, settings)}
                      </span>
                    )}
                    {n.updatedBy && (
                      <span style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 500 }}>
                        (Edited by {formatUserDisplayName(n.updatedBy, settings)})
                      </span>
                    )}
                  </div>

                  <div>
                    {n.followUp ? (
                      n.resolved ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '999px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: '#e8f5e9',
                            color: 'var(--success)',
                            border: '1px solid #c8e6c9',
                          }}
                        >
                          ✓ Resolved
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '999px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: '#fff3e0',
                            color: '#e65100',
                            border: '1px solid #ffe0b2',
                          }}
                        >
                          ⚠ Follow-up Required
                        </span>
                      )
                    ) : (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '0.2rem 0.55rem',
                          borderRadius: '999px',
                          fontSize: '0.75rem',
                          fontWeight: 500,
                          backgroundColor: '#f5f5f5',
                          color: '#616161',
                          border: '1px solid #e0e0e0',
                        }}
                      >
                        General Note
                      </span>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    fontSize: '0.95rem',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                    color: n.resolved ? 'var(--text-muted)' : 'var(--text)',
                    margin: '0.5rem 0',
                  }}
                >
                  {n.text}
                </div>

                {n.followUp && (
                  <div
                    style={{
                      marginTop: '0.75rem',
                      paddingTop: '0.5rem',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'flex-end',
                    }}
                  >
                    {isFollowUpOpen ? (
                      <button
                        type="button"
                        className="btn btn-success"
                        onClick={() => handleResolve(n)}
                        disabled={updatingId === n.id}
                        style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                      >
                        {updatingId === n.id ? 'Resolving...' : '✓ Mark as Resolved'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleReopen(n)}
                        disabled={updatingId === n.id}
                        style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                      >
                        {updatingId === n.id ? 'Reopening...' : '↩ Reopen'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
