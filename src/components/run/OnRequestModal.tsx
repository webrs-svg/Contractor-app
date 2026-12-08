import React, { useState, useMemo } from 'react';
import { Business } from '../../types';

interface OnRequestModalProps {
  businesses: Business[];
  onSelect: (businessId: string) => Promise<void>;
  onClose: () => void;
}

export const OnRequestModal: React.FC<OnRequestModalProps> = ({
  businesses,
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'onRequest' | 'all'>('onRequest');
  const [addingId, setAddingId] = useState<string | null>(null);

  const onRequestBusinesses = useMemo(
    () => businesses.filter((b) => b.status === 'onRequest'),
    [businesses]
  );

  const activeBusinesses = useMemo(
    () => businesses.filter((b) => b.status === 'active'),
    [businesses]
  );

  const filteredBusinesses = useMemo(() => {
    const term = search.toLowerCase().trim();
    const source =
      tab === 'onRequest'
        ? onRequestBusinesses
        : [...onRequestBusinesses, ...activeBusinesses];

    let list = source;
    if (term) {
      list = source.filter((b) => {
        const name = (b.name || '').toLowerCase();
        const suburb = (b.suburb || '').toLowerCase();
        const street = (b.street || '').toLowerCase();
        const note = (b.statusNote || b.permanentNotes || '').toLowerCase();
        return (
          name.includes(term) ||
          suburb.includes(term) ||
          street.includes(term) ||
          note.includes(term)
        );
      });
    }

    // Sort: On-Request first, then alphabetically by name
    return list.slice().sort((a, b) => {
      if (a.status === 'onRequest' && b.status !== 'onRequest') return -1;
      if (a.status !== 'onRequest' && b.status === 'onRequest') return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [search, tab, onRequestBusinesses, activeBusinesses]);

  const handlePick = async (id: string) => {
    setAddingId(id);
    try {
      await onSelect(id);
      onClose();
    } catch (err: any) {
      console.error('Failed to add on-request visit:', err);
      alert(`Error adding visit from on-request list: ${err?.message || err}`);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className="run-modal-overlay" onClick={onClose}>
      <div className="run-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="run-modal-header">
          <div>
            <h3 className="run-modal-title">Pick From On-Request List</h3>
            <div style={{ fontSize: '0.85rem', color: '#6c757d' }}>
              Select a business to add to today's run
            </div>
          </div>
          <button
            type="button"
            className="run-modal-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Tab switcher: On-Request vs All */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            marginBottom: '0.75rem',
          }}
        >
          <button
            type="button"
            className={`btn ${tab === 'onRequest' ? '' : 'btn-secondary'}`}
            style={{
              flex: 1,
              padding: '0.4rem 0.6rem',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
            onClick={() => setTab('onRequest')}
          >
            On-Request ({onRequestBusinesses.length})
          </button>
          <button
            type="button"
            className={`btn ${tab === 'all' ? '' : 'btn-secondary'}`}
            style={{
              flex: 1,
              padding: '0.4rem 0.6rem',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
            onClick={() => setTab('all')}
          >
            All Businesses ({onRequestBusinesses.length + activeBusinesses.length})
          </button>
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <input
            type="text"
            className="run-input"
            placeholder="🔍 Search by name, suburb, or street..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>

        <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
          {filteredBusinesses.length === 0 ? (
            <div className="summary-empty-state">
              {tab === 'onRequest' && onRequestBusinesses.length === 0
                ? 'No on-request businesses found in database.'
                : 'No matching businesses found.'}
            </div>
          ) : (
            filteredBusinesses.map((b) => (
              <div
                key={b.id}
                onClick={() => !addingId && handlePick(b.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.75rem',
                  borderBottom: '1px solid #edf2f7',
                  cursor: addingId ? 'default' : 'pointer',
                  backgroundColor: addingId === b.id ? '#e8f5e9' : 'transparent',
                }}
              >
                <div style={{ flex: 1, marginRight: '0.5rem' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.98rem', color: '#212529' }}>
                    {b.name}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#6c757d' }}>
                    {b.suburb || ''} {b.street ? `• ${b.street}` : ''}
                  </div>
                  {(b.statusNote || b.permanentNotes) && (
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: '#d97706',
                        marginTop: '0.15rem',
                        fontWeight: 500,
                      }}
                    >
                      📝 {b.statusNote || b.permanentNotes}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                  <span
                    className="badge"
                    style={{
                      background: b.status === 'onRequest' ? '#fff3e0' : '#e8f5e9',
                      color: b.status === 'onRequest' ? '#e65100' : '#2e7d32',
                    }}
                  >
                    {b.status === 'onRequest' ? 'On Request' : 'Active'}
                  </span>
                  <span className={`badge badge-${b.defaultPayment || 'cash'}`}>
                    {(b.defaultPayment || 'cash').toUpperCase()}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', marginLeft: '0.25rem' }}
                    disabled={addingId === b.id}
                  >
                    {addingId === b.id ? 'Adding...' : '+ Add'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ marginTop: '1rem', textAlign: 'right' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: '44px', width: '100%' }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
