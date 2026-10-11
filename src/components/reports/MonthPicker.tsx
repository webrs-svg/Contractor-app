import React from 'react';

interface MonthPickerProps {
  value: string; // YYYY-MM
  onChange: (value: string) => void;
}

export const MonthPicker: React.FC<MonthPickerProps> = ({ value, onChange }) => {
  const handlePrev = () => {
    const [yearStr, monthStr] = value.split('-');
    let year = parseInt(yearStr, 10);
    let month = parseInt(monthStr, 10) - 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    onChange(`${year}-${String(month).padStart(2, '0')}`);
  };

  const handleNext = () => {
    const [yearStr, monthStr] = value.split('-');
    let year = parseInt(yearStr, 10);
    let month = parseInt(monthStr, 10) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    onChange(`${year}-${String(month).padStart(2, '0')}`);
  };

  const handleCurrent = () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    onChange(`${yyyy}-${mm}`);
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        flexWrap: 'wrap',
      }}
    >
      <button
        type="button"
        className="btn btn-secondary"
        onClick={handlePrev}
        aria-label="Previous Month"
        style={{ padding: '0.4rem 0.8rem', fontSize: '0.9rem' }}
      >
        ◀ Prev
      </button>

      <input
        type="month"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        style={{
          padding: '0.45rem 0.75rem',
          fontSize: '1rem',
          borderRadius: '6px',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--surface)',
          fontWeight: 600,
          color: 'var(--text)',
        }}
      />

      <button
        type="button"
        className="btn btn-secondary"
        onClick={handleNext}
        aria-label="Next Month"
        style={{ padding: '0.4rem 0.8rem', fontSize: '0.9rem' }}
      >
        Next ▶
      </button>

      <button
        type="button"
        className="btn btn-secondary"
        onClick={handleCurrent}
        style={{ padding: '0.4rem 0.8rem', fontSize: '0.9rem' }}
      >
        Current Month
      </button>
    </div>
  );
};
