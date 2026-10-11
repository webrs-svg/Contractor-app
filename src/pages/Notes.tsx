import React, { useEffect, useState, useMemo } from 'react';
import { listNotes, addNote, resolveNote, listBusinesses } from '../data/api';
import { Note, Business } from '../types';

export const Notes: React.FC = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter: 'all' vs 'followUp'
  const [filter, setFilter] = useState<'all' | 'followUp'>('all');
  const [hideResolved, setHideResolved] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Quick note form state
  const todayStr = useMemo(() => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const [date, setDate] = useState<string>(todayStr);
  const [text, setText] = useState<string>('');
  const [followUp, setFollowUp] = useState<boolean>(false);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Resolving state tracker
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Fetch businesses for display and dropdown
  useEffect(() => {
    listBusinesses()
      .then((bList) => setBusinesses(bList))
      .catch((err) => console.error('Failed to load businesses for notes:', err));
  }, []);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const loadNotes = async () => {
    setLoading(true);
    setError(null);
    try {
      // If filter is followUp, we can request followUpOnly
      const fetchedNotes = await listNotes({
        followUpOnly: filter === 'followUp' ? true : undefined,
      });
      setNotes(fetchedNotes);
    } catch (err: any) {
      console.error('Failed to fetch notes:', err);
      setError(err?.message || 'Failed to fetch notes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotes();
  }, [filter]);

  // Handle adding new note
  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;

    try {
      setSubmitting(true);
      setFormSuccess(null);

      await addNote({
        date: date || todayStr,
        text: text.trim(),
        followUp,
        businessId: selectedBusinessId || undefined,
        author: '',
      });

      setText('');
      setFollowUp(false);
      setSelectedBusinessId('');
      setFormSuccess('Note added successfully!');
      setTimeout(() => setFormSuccess(null), 3000);

      await loadNotes();
    } catch (err: any) {
      console.error('Failed to add note:', err);
      alert(`Failed to add note: ${err?.message || 'Unknown error'}`);
    } finally {
      setSubmitting(false);
    }
  };

  // Handle resolving note
  const handleResolve = async (noteId: string) => {
    try {
      setResolvingId(noteId);
      await resolveNote(noteId);
      // Optimistic update
      setNotes((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, resolved: true } : n))
      );
    } catch (err: any) {
      console.error('Failed to resolve note:', err);
      alert(`Failed to resolve note: ${err?.message || 'Unknown error'}`);
    } finally {
      setResolvingId(null);
    }
  };

  // Filtered notes
  const displayedNotes = useMemo(() => {
    return notes.filter((n) => {
      if (filter === 'followUp' && !n.followUp) {
        return false;
      }
      if (hideResolved && n.resolved) {
        return false;
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchesText = n.text?.toLowerCase().includes(term);
        const matchesAuthor = n.author?.toLowerCase().includes(term);
        const businessName = n.businessId ? businessMap.get(n.businessId)?.name?.toLowerCase() : '';
        const matchesBusiness = businessName?.includes(term);
        if (!matchesText && !matchesAuthor && !matchesBusiness) {
          return false;
        }
      }
      return true;
    });
  }, [notes, filter, hideResolved, searchTerm, businessMap]);

  const followUpCount = useMemo(() => {
    return notes.filter((n) => n.followUp && !n.resolved).length;
  }, [notes]);

  return (
    <div className="container" style={{ maxWidth: '900px', paddingBottom: '3rem' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Notes & Follow-ups</h2>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Log general observations, special instructions, and track pending follow-ups
        </p>
      </div>

      {/* Quick Add Note Card */}
      <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid var(--primary)' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 600, marginBottom: '0.75rem' }}>
          Add Quick Note
        </h3>

        {formSuccess && (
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
            ✓ {formSuccess}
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
                value={date}
                onChange={(e) => setDate(e.target.value)}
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
                value={selectedBusinessId}
                onChange={(e) => setSelectedBusinessId(e.target.value)}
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
              value={text}
              onChange={(e) => setText(e.target.value)}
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
                color: followUp ? 'var(--warning)' : 'inherit',
              }}
            >
              <input
                type="checkbox"
                checked={followUp}
                onChange={(e) => setFollowUp(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              Requires Follow-up
            </label>

            <button
              type="submit"
              className="btn btn-success"
              disabled={submitting || !text.trim()}
              style={{ padding: '0.5rem 1.25rem', fontSize: '0.95rem' }}
            >
              {submitting ? 'Saving...' : '+ Add Note'}
            </button>
          </div>
        </form>
      </div>

      {/* Filter and Search Bar */}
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
            className={`btn ${filter === 'all' ? '' : 'btn-secondary'}`}
            onClick={() => setFilter('all')}
            style={{ padding: '0.4rem 0.85rem', fontSize: '0.9rem' }}
          >
            All Notes ({notes.length})
          </button>
          <button
            type="button"
            className={`btn ${filter === 'followUp' ? '' : 'btn-secondary'}`}
            onClick={() => setFilter('followUp')}
            style={{
              padding: '0.4rem 0.85rem',
              fontSize: '0.9rem',
              backgroundColor: filter === 'followUp' ? 'var(--warning)' : undefined,
              color: filter === 'followUp' ? 'white' : undefined,
            }}
          >
            Follow-up Only {followUpCount > 0 ? `(${followUpCount} pending)` : ''}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {filter === 'followUp' && (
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
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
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

      {/* Error State */}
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

      {/* Notes List */}
      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p>Loading notes...</p>
        </div>
      ) : displayedNotes.length === 0 ? (
        <div
          className="card"
          style={{
            padding: '2.5rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <p style={{ fontSize: '1.05rem', marginBottom: '0.25rem' }}>No notes found.</p>
          <p style={{ fontSize: '0.85rem' }}>
            {searchTerm
              ? 'Try adjusting your search criteria.'
              : filter === 'followUp'
              ? 'No follow-up notes pending!'
              : 'Add your first note using the form above.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {displayedNotes.map((note) => {
            const bus = note.businessId ? businessMap.get(note.businessId) : undefined;
            const isFollowUpUnresolved = note.followUp && !note.resolved;

            return (
              <div
                key={note.id}
                className="card"
                style={{
                  margin: 0,
                  borderLeft: isFollowUpUnresolved
                    ? '4px solid var(--warning)'
                    : note.resolved
                    ? '4px solid var(--success)'
                    : '4px solid #9e9e9e',
                  backgroundColor: 'var(--surface)',
                }}
              >
                {/* Note Card Header */}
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
                    <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{note.date}</span>

                    {bus && (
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
                        📍 {bus.name}
                      </span>
                    )}

                    {note.author && (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        by {note.author}
                      </span>
                    )}
                  </div>

                  <div>
                    {note.followUp ? (
                      note.resolved ? (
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

                {/* Note Text */}
                <div
                  style={{
                    fontSize: '0.95rem',
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                    color: note.resolved ? 'var(--text-muted)' : 'var(--text)',
                    margin: '0.5rem 0',
                  }}
                >
                  {note.text}
                </div>

                {/* Card Action for follow-ups */}
                {isFollowUpUnresolved && (
                  <div
                    style={{
                      marginTop: '0.75rem',
                      paddingTop: '0.5rem',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'flex-end',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-success"
                      onClick={() => handleResolve(note.id)}
                      disabled={resolvingId === note.id}
                      style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                    >
                      {resolvingId === note.id ? 'Resolving...' : '✓ Mark as Resolved'}
                    </button>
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
