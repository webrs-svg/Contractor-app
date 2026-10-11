import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Business,
  BusinessStatus,
  PaymentType,
  RoundEntry,
  RoundId,
} from '../types';
import {
  watchBusiness,
  saveBusiness,
  deleteBusiness,
  listRoundEntries,
  saveRoundEntry,
} from '../data/api';
import { StatusBadge } from '../components/admin/StatusBadge';

const ALL_ROUNDS: { id: RoundId; label: string }[] = [
  { id: 'MON1', label: 'MON 1 (Week 1 Monday)' },
  { id: 'MON2', label: 'MON 2 (Week 2 Monday)' },
  { id: 'MON3', label: 'MON 3 (Week 3 Monday)' },
  { id: 'MON4', label: 'MON 4 (Week 4 Monday)' },
  { id: 'MON5', label: 'MON 5 (Week 5 Monday)' },
  { id: 'FRI1', label: 'FRI 1 (Week 1 Friday)' },
  { id: 'FRI2', label: 'FRI 2 (Week 2 Friday)' },
  { id: 'FRI3', label: 'FRI 3 (Week 3 Friday)' },
  { id: 'FRI4', label: 'FRI 4 (Week 4 Friday)' },
  { id: 'FRI5', label: 'FRI 5 (Week 5 Friday)' },
  { id: 'MONTHLY1', label: 'MONTHLY 1' },
];

const PAYMENT_OPTIONS: { value: PaymentType; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'account', label: 'Account' },
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'cheque', label: 'Cheque' },
];

const STATUS_OPTIONS: { value: BusinessStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'onRequest', label: 'On Request' },
  { value: 'removed', label: 'Removed' },
];

export const BusinessEdit: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = !id || id === 'new';

  const [form, setForm] = useState<Partial<Business>>({
    name: '',
    suburb: '',
    street: '',
    address: '',
    defaultPayment: 'cash',
    accountCycle: '',
    accessInfo: '',
    contacts: '',
    permanentNotes: '',
    status: 'active',
    statusNote: '',
  });

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [roundEntries, setRoundEntries] = useState<RoundEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(!isNew);

  // Edit/Add round entry modal/inline state
  const [editingEntry, setEditingEntry] = useState<Partial<RoundEntry> | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  const [showPriceHistoryModal, setShowPriceHistoryModal] = useState<RoundEntry | null>(null);

  // Load business data
  useEffect(() => {
    if (isNew) return;

    const unsubscribe = watchBusiness(id!, (b) => {
      if (b) {
        setForm(b);
      } else {
        alert('Business not found');
        navigate('/businesses');
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [id, isNew, navigate]);

  // Load round entries for this business
  const refreshRoundEntries = async () => {
    if (isNew || !id) return;
    try {
      setLoadingEntries(true);
      const entries = await listRoundEntries(undefined, id);
      setRoundEntries(entries);
    } catch (err) {
      console.error('Failed to load round entries:', err);
    } finally {
      setLoadingEntries(false);
    }
  };

  useEffect(() => {
    if (!isNew && id) {
      refreshRoundEntries();
    }
  }, [id, isNew]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim()) {
      alert('Business name is required.');
      return;
    }
    if (!form.suburb?.trim()) {
      alert('Suburb is required.');
      return;
    }

    try {
      setSaving(true);
      const savedId = await saveBusiness({
        ...form,
        id: isNew ? undefined : id,
        name: form.name.trim(),
        suburb: form.suburb.trim(),
      });

      if (isNew) {
        navigate(`/businesses/${savedId}`, { replace: true });
      } else {
        alert('Business saved successfully.');
      }
    } catch (err) {
      console.error('Error saving business:', err);
      alert('Failed to save business.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePermanent = async () => {
    if (isNew || !id) return;

    const confirmed = window.confirm(
      `⚠️ PERMANENT DELETE WARNING ⚠️\n\nAre you completely sure you want to permanently delete "${form.name}"?\nThis cannot be undone!`
    );
    if (!confirmed) return;

    try {
      setSaving(true);
      await deleteBusiness(id);
      alert('Business was permanently deleted.');
      navigate('/businesses');
    } catch (err) {
      console.error('Failed to delete business:', err);
      alert('Error deleting business.');
      setSaving(false);
    }
  };

  // Open round entry modal for new entry
  const handleAddNewRoundEntry = () => {
    if (isNew || !id) {
      alert('Please save the business first before adding it to a round.');
      return;
    }
    setEditingEntry({
      businessId: id,
      roundId: 'MON1',
      order: roundEntries.length,
      group: '',
      jobDescription: '',
      extraInfo: '',
      frequency: 'Monthly',
      irregular: false,
      price: 0,
      active: true,
    });
  };

  const handleSaveRoundEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry || !editingEntry.roundId || !id) return;

    try {
      setSavingEntry(true);
      await saveRoundEntry({
        ...editingEntry,
        businessId: id,
        roundId: editingEntry.roundId,
        price: Number(editingEntry.price) || 0,
        order: Number(editingEntry.order) || 0,
      });
      setEditingEntry(null);
      await refreshRoundEntries();
    } catch (err) {
      console.error('Failed to save round entry:', err);
      alert('Error saving round entry.');
    } finally {
      setSavingEntry(false);
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        Loading business details...
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingBottom: '4rem' }}>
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
          <button
            onClick={() => navigate('/businesses')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--primary)',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
              fontSize: '0.9rem',
              marginBottom: '0.3rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
            }}
          >
            ← Back to Businesses
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>
              {isNew ? 'New Business' : form.name || 'Edit Business'}
            </h2>
            {!isNew && form.status && <StatusBadge status={form.status} />}
          </div>
        </div>

        {!isNew && (
          <button
            type="button"
            className="btn btn-danger"
            style={{ minHeight: '44px', padding: '0.5rem 1rem', fontSize: '0.9rem' }}
            onClick={handleDeletePermanent}
            disabled={saving}
          >
            Delete Permanently
          </button>
        )}
      </div>

      {/* Main Business Details Form */}
      <form onSubmit={handleSaveBusiness}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h3 style={{ fontSize: '1.15rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
            Business Information
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Business Name *
              </label>
              <input
                type="text"
                name="name"
                required
                value={form.name || ''}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Suburb *
              </label>
              <input
                type="text"
                name="suburb"
                required
                value={form.suburb || ''}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Street
              </label>
              <input
                type="text"
                name="street"
                value={form.street || ''}
                onChange={handleChange}
                placeholder="e.g. Bridge Rd"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Full Address / Unit No.
              </label>
              <input
                type="text"
                name="address"
                value={form.address || ''}
                onChange={handleChange}
                placeholder="e.g. Shop 4 / 123 Bridge Rd"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Default Payment Type
              </label>
              <select
                name="defaultPayment"
                value={form.defaultPayment || 'cash'}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  backgroundColor: 'white',
                  minHeight: '44px',
                }}
              >
                {PAYMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Account Cycle
              </label>
              <input
                type="text"
                name="accountCycle"
                value={form.accountCycle || ''}
                onChange={handleChange}
                placeholder="e.g. End of month, 14 days"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Status
              </label>
              <select
                name="status"
                value={form.status || 'active'}
                onChange={handleChange}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  backgroundColor: 'white',
                  minHeight: '44px',
                }}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                Status Note / Reason
              </label>
              <input
                type="text"
                name="statusNote"
                value={form.statusNote || ''}
                onChange={handleChange}
                placeholder="e.g. Renovating until Nov, Paused for winter"
                style={{
                  width: '100%',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
              Contacts
            </label>
            <textarea
              name="contacts"
              rows={2}
              value={form.contacts || ''}
              onChange={handleChange}
              placeholder="Name, phone number, email..."
              style={{
                width: '100%',
                padding: '0.6rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
              Access Information
            </label>
            <textarea
              name="accessInfo"
              rows={2}
              value={form.accessInfo || ''}
              onChange={handleChange}
              placeholder="Key code, side gate, security instructions..."
              style={{
                width: '100%',
                padding: '0.6rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
              Permanent Notes
            </label>
            <textarea
              name="permanentNotes"
              rows={2}
              value={form.permanentNotes || ''}
              onChange={handleChange}
              placeholder="Customer quirks, special window requirements..."
              style={{
                width: '100%',
                padding: '0.6rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.95rem',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate('/businesses')}
              style={{ minHeight: '44px' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-success"
              disabled={saving}
              style={{ minHeight: '44px', minWidth: '120px' }}
            >
              {saving ? 'Saving...' : isNew ? 'Create Business' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>

      {/* Associated Round Entries Section */}
      {!isNew && (
        <div className="card" style={{ marginTop: '1.5rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              borderBottom: '1px solid var(--border)',
              paddingBottom: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1.2rem', margin: 0 }}>Round Entries</h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Rounds this business is scheduled on, price, frequency, and route position.
              </p>
            </div>
            <button
              type="button"
              className="btn"
              style={{ minHeight: '40px', padding: '0.4rem 0.9rem', fontSize: '0.9rem' }}
              onClick={handleAddNewRoundEntry}
            >
              + Add to Another Round
            </button>
          </div>

          {loadingEntries ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem' }}>
              Loading round entries...
            </p>
          ) : roundEntries.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
              <p>This business is not assigned to any round yet.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAddNewRoundEntry}
                style={{ marginTop: '0.5rem' }}
              >
                Assign to a Round
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {roundEntries.map((re) => {
                const roundInfo = ALL_ROUNDS.find((r) => r.id === re.roundId);
                const hasPriceHistory = re.priceHistory && re.priceHistory.length > 0;

                return (
                  <div
                    key={re.id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      backgroundColor: re.active ? 'white' : '#f8f9fa',
                      opacity: re.active ? 1 : 0.75,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: '1rem',
                              backgroundColor: '#e3f2fd',
                              color: '#0d47a1',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                            }}
                          >
                            {re.roundId}
                          </span>
                          <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                            {roundInfo?.label}
                          </span>
                          {!re.active && (
                            <span
                              style={{
                                fontSize: '0.75rem',
                                backgroundColor: '#e0e0e0',
                                padding: '0.1rem 0.4rem',
                                borderRadius: '4px',
                              }}
                            >
                              Inactive
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.9rem', marginTop: '0.3rem' }}>
                          <strong>Job:</strong> {re.jobDescription || 'Standard clean'}
                          {re.group && <span style={{ marginLeft: '0.75rem' }}><strong>Group:</strong> {re.group}</span>}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--success)' }}>
                          ${re.price}
                        </div>
                        {hasPriceHistory && (
                          <button
                            type="button"
                            onClick={() => setShowPriceHistoryModal(re)}
                            style={{
                              background: 'none',
                              border: 'none',
                              fontSize: '0.75rem',
                              color: 'var(--primary)',
                              textDecoration: 'underline',
                              padding: 0,
                              cursor: 'pointer',
                            }}
                          >
                            Price history ({re.priceHistory.length})
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        fontSize: '0.85rem',
                        color: 'var(--text-muted)',
                        paddingTop: '0.4rem',
                        borderTop: '1px solid #f0f0f0',
                      }}
                    >
                      <div>
                        <span>Frequency: <strong>{re.frequency || 'N/A'}</strong></span>
                        <span style={{ marginLeft: '0.75rem' }}>Route Order: <strong>#{re.order}</strong></span>
                        {re.lastDoneDate && (
                          <span style={{ marginLeft: '0.75rem' }}>Last done: <strong>{re.lastDoneDate}</strong></span>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ minHeight: '36px', padding: '0.25rem 0.65rem', fontSize: '0.85rem' }}
                          onClick={() => setEditingEntry(re)}
                        >
                          Edit Entry / Price
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Edit or Add Round Entry */}
      {editingEntry && (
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
          onClick={() => !savingEntry && setEditingEntry(null)}
        >
          <div
            className="card"
            style={{
              maxWidth: '520px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              backgroundColor: 'white',
              margin: 0,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: '1rem', fontSize: '1.2rem' }}>
              {editingEntry.id ? 'Edit Round Entry' : 'Add to Round'}
            </h3>

            <form onSubmit={handleSaveRoundEntry}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Select Round *
                  </label>
                  <select
                    value={editingEntry.roundId || 'MON1'}
                    onChange={(e) => setEditingEntry({ ...editingEntry, roundId: e.target.value as RoundId })}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.8rem',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontSize: '0.95rem',
                      minHeight: '44px',
                      backgroundColor: 'white',
                    }}
                  >
                    {ALL_ROUNDS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                      Price ($) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={editingEntry.price ?? 0}
                      onChange={(e) => setEditingEntry({ ...editingEntry, price: parseFloat(e.target.value) || 0 })}
                      style={{
                        width: '100%',
                        padding: '0.6rem 0.8rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        fontSize: '0.95rem',
                        minHeight: '44px',
                      }}
                    />
                    <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      Changing price records history
                    </small>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                      Route Order #
                    </label>
                    <input
                      type="number"
                      value={editingEntry.order ?? 0}
                      onChange={(e) => setEditingEntry({ ...editingEntry, order: parseInt(e.target.value, 10) || 0 })}
                      style={{
                        width: '100%',
                        padding: '0.6rem 0.8rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        fontSize: '0.95rem',
                        minHeight: '44px',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Group / Street Section
                  </label>
                  <input
                    type="text"
                    value={editingEntry.group || ''}
                    placeholder="e.g. Bridge Rd - North Side"
                    onChange={(e) => setEditingEntry({ ...editingEntry, group: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.8rem',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontSize: '0.95rem',
                      minHeight: '44px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Job Description
                  </label>
                  <input
                    type="text"
                    value={editingEntry.jobDescription || ''}
                    placeholder="e.g. Outside only, Inside & outside"
                    onChange={(e) => setEditingEntry({ ...editingEntry, jobDescription: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.8rem',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontSize: '0.95rem',
                      minHeight: '44px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Frequency
                  </label>
                  <input
                    type="text"
                    value={editingEntry.frequency || ''}
                    placeholder="e.g. 4 Weekly, 8 Weekly, Fortnightly"
                    onChange={(e) => setEditingEntry({ ...editingEntry, frequency: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.8rem',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontSize: '0.95rem',
                      minHeight: '44px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Extra Info / Notes
                  </label>
                  <input
                    type="text"
                    value={editingEntry.extraInfo || ''}
                    placeholder="e.g. Ask for manager, ladder needed"
                    onChange={(e) => setEditingEntry({ ...editingEntry, extraInfo: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.8rem',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontSize: '0.95rem',
                      minHeight: '44px',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.25rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      checked={editingEntry.active ?? true}
                      onChange={(e) => setEditingEntry({ ...editingEntry, active: e.target.checked })}
                    />
                    Active on this round
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      checked={editingEntry.irregular ?? false}
                      onChange={(e) => setEditingEntry({ ...editingEntry, irregular: e.target.checked })}
                    />
                    Irregular clean
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setEditingEntry(null)}
                    disabled={savingEntry}
                    style={{ minHeight: '44px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-success"
                    disabled={savingEntry}
                    style={{ minHeight: '44px', minWidth: '110px' }}
                  >
                    {savingEntry ? 'Saving...' : 'Save Entry'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Price History */}
      {showPriceHistoryModal && (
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
          onClick={() => setShowPriceHistoryModal(null)}
        >
          <div
            className="card"
            style={{
              maxWidth: '480px',
              width: '100%',
              backgroundColor: 'white',
              margin: 0,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: '0.75rem', fontSize: '1.2rem' }}>
              Price Change History ({showPriceHistoryModal.roundId})
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Current Price: <strong>${showPriceHistoryModal.price}</strong>
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '300px', overflowY: 'auto' }}>
              {showPriceHistoryModal.priceHistory && showPriceHistoryModal.priceHistory.length > 0 ? (
                showPriceHistoryModal.priceHistory.map((h, i) => (
                  <div
                    key={i}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '0.5rem 0.75rem',
                      fontSize: '0.85rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>{h.date}</span>
                      <span style={{ marginLeft: '0.5rem', fontWeight: 600 }}>
                        ${h.from} → ${h.to}
                      </span>
                    </div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      by {h.by || 'admin'}
                    </span>
                  </div>
                ))
              ) : (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No history recorded yet.</div>
              )}
            </div>

            <div style={{ marginTop: '1.25rem', textAlign: 'right' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowPriceHistoryModal(null)}
                style={{ minHeight: '40px' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
