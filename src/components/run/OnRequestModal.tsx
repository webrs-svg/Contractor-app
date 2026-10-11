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
  const [addingId, setAddingId] = useState<string | null>(null);

  const filteredBusinesses = useMemo(() => {
    const term = search.toLowerCase().trim();
    // Eligible: status === 'onRequest' or 'active'
    const eligible = businesses.filter(
      (b) => b.status === 'onRequest' || b.status === 'active'
    );

    if (!term) return eligible;

    return eligible.filter(
      (b) =>
        b.name.toLowerCase().includes(term) ||
        b.suburb.toLowerCase().includes(term) ||
        (b.street && b.street.toLowerCase().includes(term))
    );
  }, [businesses, search]);

  const handlePick = async (id: string) => {
    setAddingId(id);
    try {
      await onSelect(id);
      onClose();
    } catch (err) {
      console.error('Failed to add on-request visit:', err);
      alert('Error adding visit from on-request list. Please try again.');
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

        <div style={{ marginBottom: '1rem' }}>
          <input
            type="text"
            className="run-input"
            placeholder="🔍 Search by name or suburb..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>

        <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
          {filteredBusinesses.length === 0 ? (
            <div className="summary-empty-state">
              No matching on-request or active businesses found.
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
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.98rem', color: '#212529' }}>
                    {b.name}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#6c757d' }}>
                    {b.suburb} {b.street ? `• ${b.street}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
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
