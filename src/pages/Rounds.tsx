import React, { useEffect, useState } from 'react';
import { Business, Round, RoundEntry, RoundId } from '../types';
import {
  listRounds,
  watchRoundEntries,
  watchBusinesses,
  reorderRound,
  saveRoundEntry,
} from '../data/api';

const ROUND_IDS: RoundId[] = [
  'MON1',
  'MON2',
  'MON3',
  'MON4',
  'MON5',
  'FRI1',
  'FRI2',
  'FRI3',
  'FRI4',
  'FRI5',
  'MONTHLY1',
];

export const Rounds: React.FC = () => {
  const [selectedRoundId, setSelectedRoundId] = useState<RoundId>('MON1');
  const [rounds, setRounds] = useState<Round[]>([]);
  const [entries, setEntries] = useState<RoundEntry[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);

  // Quick edit modal or state
  const [quickEditingEntry, setQuickEditingEntry] = useState<RoundEntry | null>(null);
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);

  // Add existing business modal state
  const [showAddBusinessModal, setShowAddBusinessModal] = useState(false);
  const [selectedBusinessId, setSelectedBusinessId] = useState('');
  const [newEntryPrice, setNewEntryPrice] = useState<number>(0);
  const [newEntryGroup, setNewEntryGroup] = useState('');
  const [newEntryJobDesc, setNewEntryJobDesc] = useState('');
  const [newEntryFrequency, setNewEntryFrequency] = useState('Monthly');
  const [addingBusiness, setAddingBusiness] = useState(false);

  // Reorder loading state
  const [reordering, setReordering] = useState(false);

  // Fetch all rounds on mount
  useEffect(() => {
    let isMounted = true;
    listRounds().then((res) => {
      if (isMounted) {
        setRounds(res);
      }
    }).catch(console.error);

    // Watch businesses to resolve business names and populate "Add Business" dropdown
    const unsubBiz = watchBusinesses((list) => {
      setBusinesses(list);
    });

    return () => {
      isMounted = false;
      unsubBiz();
    };
  }, []);

  // Watch round entries for the selected round
  useEffect(() => {
    setLoading(true);
    const unsubscribe = watchRoundEntries(selectedRoundId, (list) => {
      setEntries(list);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [selectedRoundId]);

  // Map for fast business lookups
  const businessMap = React.useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  // Group entries by group name while maintaining order
  const groupedEntries = React.useMemo(() => {
    const groups: { groupName: string; items: RoundEntry[] }[] = [];
    let currentGroupName = '';
    let currentList: RoundEntry[] = [];

    entries.forEach((entry) => {
      const g = entry.group?.trim() || 'General';
      if (g !== currentGroupName) {
        if (currentList.length > 0) {
          groups.push({ groupName: currentGroupName, items: currentList });
        }
        currentGroupName = g;
        currentList = [entry];
      } else {
        currentList.push(entry);
      }
    });

    if (currentList.length > 0) {
      groups.push({ groupName: currentGroupName, items: currentList });
    }

    return groups;
  }, [entries]);

  // Move up or down
  const handleMove = async (index: number, direction: 'up' | 'down') => {
    if (reordering) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= entries.length) return;

    try {
      setReordering(true);
      const newEntries = [...entries];
      const temp = newEntries[index];
      newEntries[index] = newEntries[targetIndex];
      newEntries[targetIndex] = temp;

      const orderedIds = newEntries.map((e) => e.id);
      await reorderRound(selectedRoundId, orderedIds);
    } catch (err) {
      console.error('Failed to reorder round:', err);
      alert('Error updating order.');
    } finally {
      setReordering(false);
    }
  };

  // Toggle active quickly
  const handleToggleActive = async (entry: RoundEntry) => {
    try {
      await saveRoundEntry({
        ...entry,
        active: !entry.active,
      });
    } catch (err) {
      console.error('Failed to toggle active:', err);
      alert('Error saving entry.');
    }
  };

  // Save quick edit
  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditingEntry) return;

    try {
      setSavingQuickEdit(true);
      await saveRoundEntry({
        ...quickEditingEntry,
        price: Number(quickEditingEntry.price) || 0,
      });
      setQuickEditingEntry(null);
    } catch (err) {
      console.error('Failed to quick edit entry:', err);
      alert('Error saving changes.');
    } finally {
      setSavingQuickEdit(false);
    }
  };

  // Add existing business to current round
  const handleAddBusinessToRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBusinessId) {
      alert('Please select a business.');
      return;
    }

    try {
      setAddingBusiness(true);
      const newOrder = entries.length;
      await saveRoundEntry({
        businessId: selectedBusinessId,
        roundId: selectedRoundId,
        order: newOrder,
        price: Number(newEntryPrice) || 0,
        group: newEntryGroup.trim(),
        jobDescription: newEntryJobDesc.trim(),
        frequency: newEntryFrequency.trim() || 'Monthly',
        irregular: false,
        active: true,
      });

      setShowAddBusinessModal(false);
      setSelectedBusinessId('');
      setNewEntryPrice(0);
      setNewEntryGroup('');
      setNewEntryJobDesc('');
      setNewEntryFrequency('Monthly');
    } catch (err) {
      console.error('Failed to add business to round:', err);
      alert('Error adding business to round.');
    } finally {
      setAddingBusiness(false);
    }
  };

  const selectedRoundObj = rounds.find((r) => r.id === selectedRoundId);

  return (
    <div className="container" style={{ paddingBottom: '4rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>Rounds Management</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
            Reorder route stops, manage prices, and configure round assignments.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          style={{ minHeight: '44px', padding: '0.6rem 1.2rem', gap: '0.4rem' }}
          onClick={() => setShowAddBusinessModal(true)}
        >
          <span>+</span> Add Business to Round
        </button>
      </div>

      {/* Round Selector Tabs / Pills */}
      <div
        style={{
          display: 'flex',
          gap: '0.4rem',
          overflowX: 'auto',
          paddingBottom: '0.5rem',
          marginBottom: '1rem',
          whiteSpace: 'nowrap',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {ROUND_IDS.map((rid) => {
          const isActive = rid === selectedRoundId;
          return (
            <button
              key={rid}
              type="button"
              onClick={() => setSelectedRoundId(rid)}
              style={{
                padding: '0.5rem 0.85rem',
                borderRadius: '6px',
                border: isActive ? '1px solid var(--primary)' : '1px solid var(--border)',
                backgroundColor: isActive ? 'var(--primary)' : 'white',
                color: isActive ? 'white' : 'var(--text)',
                fontWeight: isActive ? 700 : 500,
                fontSize: '0.875rem',
                minHeight: '40px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {rid}
            </button>
          );
        })}
      </div>

      {/* Round Header / Stats */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1rem',
          padding: '0.85rem 1rem',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '1.15rem' }}>
            {selectedRoundId} {selectedRoundObj?.name ? `• ${selectedRoundObj.name}` : ''}
          </h3>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Total Stops: <strong>{entries.length}</strong> | Active:{' '}
            <strong>{entries.filter((e) => e.active).length}</strong> | Total Value:{' '}
            <strong>
              ${entries.reduce((sum, e) => (e.active ? sum + (Number(e.price) || 0) : sum), 0)}
            </strong>
          </span>
        </div>
      </div>

      {/* Round Entries List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
          Loading route entries for {selectedRoundId}...
        </div>
      ) : entries.length === 0 ? (
        <div
          className="card"
          style={{ textAlign: 'center', padding: '3rem 1.5rem', color: 'var(--text-muted)' }}
        >
          <div style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            No stops on this round
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            Click &ldquo;Add Business to Round&rdquo; above to schedule stops here.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {groupedEntries.map((group, groupIdx) => (
            <div key={`${group.groupName}-${groupIdx}`}>
              <div
                style={{
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--primary-dark)',
                  backgroundColor: '#e3f2fd',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  marginBottom: '0.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>{group.groupName}</span>
                <span style={{ fontSize: '0.8rem', fontWeight: 500, color: '#555' }}>
                  {group.items.length} {group.items.length === 1 ? 'stop' : 'stops'}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {group.items.map((entry) => {
                  const globalIdx = entries.findIndex((e) => e.id === entry.id);
                  const biz = businessMap.get(entry.businessId);

                  return (
                    <div
                      key={entry.id}
                      className="card"
                      style={{
                        margin: 0,
                        padding: '0.75rem 1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                        opacity: entry.active ? 1 : 0.65,
                        backgroundColor: entry.active ? 'white' : '#fafafa',
                      }}
                    >
                      {/* Left: Reorder buttons & Position */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.2rem',
                          }}
                        >
                          <button
                            type="button"
                            disabled={globalIdx === 0 || reordering}
                            onClick={() => handleMove(globalIdx, 'up')}
                            style={{
                              background: '#f0f0f0',
                              border: '1px solid var(--border)',
                              borderRadius: '4px',
                              width: '32px',
                              height: '24px',
                              cursor: globalIdx === 0 || reordering ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.75rem',
                              fontWeight: 'bold',
                            }}
                            title="Move Up"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            disabled={globalIdx === entries.length - 1 || reordering}
                            onClick={() => handleMove(globalIdx, 'down')}
                            style={{
                              background: '#f0f0f0',
                              border: '1px solid var(--border)',
                              borderRadius: '4px',
                              width: '32px',
                              height: '24px',
                              cursor:
                                globalIdx === entries.length - 1 || reordering
                                  ? 'not-allowed'
                                  : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.75rem',
                              fontWeight: 'bold',
                            }}
                            title="Move Down"
                          >
                            ▼
                          </button>
                        </div>

                        <span
                          style={{
                            fontSize: '0.85rem',
                            fontWeight: 700,
                            color: 'var(--text-muted)',
                            minWidth: '28px',
                          }}
                        >
                          #{entry.order}
                        </span>
                      </div>

                      {/* Middle: Business info & Job */}
                      <div style={{ flex: '1 1 200px', minWidth: '180px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text)' }}>
                            {biz ? biz.name : 'Unknown Business'}
                          </span>
                          {biz?.suburb && (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              ({biz.suburb})
                            </span>
                          )}
                        </div>

                        <div
                          style={{
                            fontSize: '0.85rem',
                            color: '#495057',
                            marginTop: '0.2rem',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.6rem',
                          }}
                        >
                          <span>
                            <strong>Job:</strong> {entry.jobDescription || 'Standard'}
                          </span>
                          <span>
                            <strong>Freq:</strong> {entry.frequency || 'Monthly'}
                          </span>
                          {entry.irregular && (
                            <span
                              style={{
                                color: '#d97706',
                                backgroundColor: '#fef3c7',
                                padding: '0.1rem 0.35rem',
                                borderRadius: '4px',
                                fontSize: '0.75rem',
                              }}
                            >
                              Irregular
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Price & Active switch */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '1rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ textAlign: 'right' }}>
                          <span
                            style={{
                              fontSize: '1.15rem',
                              fontWeight: 700,
                              color: 'var(--success)',
                            }}
                          >
                            ${entry.price}
                          </span>
                        </div>

                        {/* Active toggle */}
                        <button
                          type="button"
                          onClick={() => handleToggleActive(entry)}
                          style={{
                            minHeight: '36px',
                            padding: '0.3rem 0.6rem',
                            borderRadius: '4px',
                            border: '1px solid var(--border)',
                            backgroundColor: entry.active ? '#e8f5e9' : '#eeeeee',
                            color: entry.active ? '#2e7d32' : '#757575',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {entry.active ? 'Active' : 'Inactive'}
                        </button>

                        {/* Quick edit button */}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{
                            minHeight: '36px',
                            padding: '0.3rem 0.6rem',
                            fontSize: '0.8rem',
                          }}
                          onClick={() => setQuickEditingEntry({ ...entry })}
                        >
                          Quick Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Edit Modal */}
      {quickEditingEntry && (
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
          onClick={() => !savingQuickEdit && setQuickEditingEntry(null)}
        >
          <div
            className="card"
            style={{
              maxWidth: '500px',
              width: '100%',
              backgroundColor: 'white',
              margin: 0,
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: '1rem', fontSize: '1.2rem' }}>
              Quick Edit Stop ({businessMap.get(quickEditingEntry.businessId)?.name || 'Stop'})
            </h3>

            <form onSubmit={handleSaveQuickEdit}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
                      value={quickEditingEntry.price}
                      onChange={(e) =>
                        setQuickEditingEntry({
                          ...quickEditingEntry,
                          price: parseFloat(e.target.value) || 0,
                        })
                      }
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
                      Group / Street Section
                    </label>
                    <input
                      type="text"
                      value={quickEditingEntry.group || ''}
                      onChange={(e) =>
                        setQuickEditingEntry({
                          ...quickEditingEntry,
                          group: e.target.value,
                        })
                      }
                      placeholder="e.g. Bridge Rd - North Side"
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
                    Job Description
                  </label>
                  <input
                    type="text"
                    value={quickEditingEntry.jobDescription || ''}
                    onChange={(e) =>
                      setQuickEditingEntry({
                        ...quickEditingEntry,
                        jobDescription: e.target.value,
                      })
                    }
                    placeholder="e.g. Outside only"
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
                    value={quickEditingEntry.frequency || ''}
                    onChange={(e) =>
                      setQuickEditingEntry({
                        ...quickEditingEntry,
                        frequency: e.target.value,
                      })
                    }
                    placeholder="e.g. 4 Weekly"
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
                      checked={quickEditingEntry.active}
                      onChange={(e) =>
                        setQuickEditingEntry({
                          ...quickEditingEntry,
                          active: e.target.checked,
                        })
                      }
                    />
                    Active on this round
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      checked={quickEditingEntry.irregular}
                      onChange={(e) =>
                        setQuickEditingEntry({
                          ...quickEditingEntry,
                          irregular: e.target.checked,
                        })
                      }
                    />
                    Irregular clean
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setQuickEditingEntry(null)}
                    disabled={savingQuickEdit}
                    style={{ minHeight: '44px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-success"
                    disabled={savingQuickEdit}
                    style={{ minHeight: '44px', minWidth: '110px' }}
                  >
                    {savingQuickEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Existing Business to Round */}
      {showAddBusinessModal && (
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
          onClick={() => !addingBusiness && setShowAddBusinessModal(false)}
        >
          <div
            className="card"
            style={{
              maxWidth: '500px',
              width: '100%',
              backgroundColor: 'white',
              margin: 0,
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginBottom: '1rem', fontSize: '1.2rem' }}>
              Add Business to {selectedRoundId}
            </h3>

            <form onSubmit={handleAddBusinessToRound}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Choose Business *
                  </label>
                  <select
                    required
                    value={selectedBusinessId}
                    onChange={(e) => setSelectedBusinessId(e.target.value)}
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
                    <option value="">-- Select a business --</option>
                    {businesses
                      .filter((b) => b.status !== 'removed')
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.suburb}) [{b.status}]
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
                      value={newEntryPrice}
                      onChange={(e) => setNewEntryPrice(parseFloat(e.target.value) || 0)}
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
                      value={newEntryFrequency}
                      onChange={(e) => setNewEntryFrequency(e.target.value)}
                      placeholder="e.g. Monthly, 4 Weekly"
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
                    value={newEntryGroup}
                    onChange={(e) => setNewEntryGroup(e.target.value)}
                    placeholder="e.g. Bridge Rd - North Side"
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
                    value={newEntryJobDesc}
                    onChange={(e) => setNewEntryJobDesc(e.target.value)}
                    placeholder="e.g. Outside only"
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

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowAddBusinessModal(false)}
                    disabled={addingBusiness}
                    style={{ minHeight: '44px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-success"
                    disabled={addingBusiness}
                    style={{ minHeight: '44px', minWidth: '110px' }}
                  >
                    {addingBusiness ? 'Adding...' : 'Add to Round'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
