import React from 'react';
import { BusinessStatus } from '../../types';

interface StatusBadgeProps {
  status: BusinessStatus;
}

const statusConfig: Record<BusinessStatus, { label: string; bg: string; color: string; border: string }> = {
  active: {
    label: 'Active',
    bg: '#e8f5e9',
    color: '#2e7d32',
    border: '#c8e6c9',
  },
  paused: {
    label: 'Paused',
    bg: '#fff3e0',
    color: '#e65100',
    border: '#ffe0b2',
  },
  onRequest: {
    label: 'On Request',
    bg: '#e3f2fd',
    color: '#0d47a1',
    border: '#bbdefb',
  },
  removed: {
    label: 'Removed',
    bg: '#ffebee',
    color: '#c62828',
    border: '#ffcdd2',
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const cfg = statusConfig[status] || {
    label: status,
    bg: '#f5f5f5',
    color: '#616161',
    border: '#e0e0e0',
  };

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.2rem 0.55rem',
        borderRadius: '999px',
        fontSize: '0.75rem',
        fontWeight: 600,
        letterSpacing: '0.02em',
        textTransform: 'uppercase',
        backgroundColor: cfg.bg,
        color: cfg.color,
        border: `1px solid ${cfg.border}`,
      }}
    >
      {cfg.label}
    </span>
  );
};
