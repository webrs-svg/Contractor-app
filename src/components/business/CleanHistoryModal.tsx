import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Business } from '../../types';
import { CleanHistoryView } from './CleanHistoryView';
import { StatusBadge } from '../admin/StatusBadge';

interface CleanHistoryModalProps {
  business: Business | null;
  onClose: () => void;
}

export const CleanHistoryModal: React.FC<CleanHistoryModalProps> = ({
  business,
  onClose,
}) => {
  const navigate = useNavigate();

  if (!business) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          maxWidth: '720px',
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          backgroundColor: 'white',
          margin: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem',
            borderBottom: '1px solid var(--border)',
            paddingBottom: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0 }}>
                {business.name}
              </h2>
              <StatusBadge status={business.status} />
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              {[business.address || business.street, business.suburb].filter(Boolean).join(', ') || 'No address specified'}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#f1f5f9',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              fontSize: '1.1rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              lineHeight: 1,
            }}
            title="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Clean History Body */}
        <CleanHistoryView
          businessId={business.id}
          businessName={business.name}
          showTitle={false}
          onViewDay={(dayId) => {
            onClose();
            navigate(`/day/${dayId}`);
          }}
        />

        {/* Modal Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid var(--border)',
            paddingTop: '0.75rem',
            marginTop: '0.5rem',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: '0.85rem', minHeight: '38px', padding: '0.35rem 0.75rem' }}
            onClick={() => {
              onClose();
              const basePath = business.clientType === 'house' ? 'houses' : 'businesses';
              navigate(`/${basePath}/${business.id}`);
            }}
          >
            {business.clientType === 'house'
              ? 'Open Full House Profile →'
              : 'Open Full Business Profile →'}
          </button>

          <button
            type="button"
            className="btn"
            style={{ fontSize: '0.85rem', minHeight: '38px', padding: '0.35rem 0.9rem' }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
