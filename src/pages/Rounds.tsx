import React, { useEffect, useState } from 'react';
import { Business, Round, RoundEntry, RoundId } from '../types';
import {
  listRounds,
  listRoundEntries,
  watchAllRoundEntries,
  watchBusinesses,
  reorderRound,
  updateBusinessRounds,
  deleteSingleRoundEntryAndSync,
  toggleRoundEntryActiveAndSync,
} from '../data/api';
import {
  assignJobKeys,
  formatFrequencyFromRounds,
  parseIntervalFrequency,
  formatIntervalFrequency,
  getNextDateForRound,
  selectDueEntries,
} from '../lib/rounds';
import { FrequencyRoundSelect } from '../components/run/FrequencyRoundSelect';
import { useCurrentUser } from '../context/UserContext';
import { getAssignedRoundsForUser, getTodayIsoDate } from '../lib/users';

export const Rounds: React.FC = () => {
  const { email, settings } = useCurrentUser();
  const allowedRounds = React.useMemo(
    () => getAssignedRoundsForUser(email, settings),
    [email, settings]
  );
  const [selectedRoundId, setSelectedRoundId] = useState<RoundId>('MON1');

  useEffect(() => {
    if (allowedRounds.length > 0 && !allowedRounds.includes(selectedRoundId)) {
      setSelectedRoundId(allowedRounds[0]);
    }
  }, [allowedRounds, selectedRoundId]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [allEntries, setAllEntries] = useState<RoundEntry[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);

  // Quick edit modal or state
  const [quickEditingEntry, setQuickEditingEntry] = useState<RoundEntry | null>(null);
  const [quickEditJobId, setQuickEditJobId] = useState<string | undefined>(undefined);
  const [quickEditEntryIds, setQuickEditEntryIds] = useState<string[]>([]);
  const [quickEditSelectedRounds, setQuickEditSelectedRounds] = useState<RoundId[]>([]);
  const [quickEditCustomInterval, setQuickEditCustomInterval] = useState('');
  const [quickEditLastDoneDate, setQuickEditLastDoneDate] = useState('');
  const [quickEditMode, setQuickEditMode] = useState<'fixed' | 'interval'>('fixed');
  const [loadingBusinessRounds, setLoadingBusinessRounds] = useState(false);
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);

  // Add existing business modal state
  const [showAddBusinessModal, setShowAddBusinessModal] = useState(false);
  const [selectedBusinessId, setSelectedBusinessId] = useState('');
  const [newEntryPrice, setNewEntryPrice] = useState<number>(0);
  const [newEntryGroup, setNewEntryGroup] = useState('');
  const [newEntryJobDesc, setNewEntryJobDesc] = useState('');
  const [addSelectedRounds, setAddSelectedRounds] = useState<RoundId[]>(['MON1']);
  const [addCustomInterval, setAddCustomInterval] = useState('');
  const [addLastDoneDate, setAddLastDoneDate] = useState('');
  const [addSchedulingMode, setAddSchedulingMode] = useState<'fixed' | 'interval'>('fixed');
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

  // Watch all round entries so rebounding interval jobs can be evaluated for the upcoming round date
  useEffect(() => {
    setLoading(true);
    const unsubscribe = watchAllRoundEntries((list) => {
      setAllEntries(list);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const nextRoundDate = React.useMemo(
    () => getNextDateForRound(selectedRoundId),
    [selectedRoundId]
  );

  // Map for fast business lookups
  const businessMap = React.useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const entries = React.useMemo(
    () =>
      selectDueEntries(allEntries, selectedRoundId, nextRoundDate, true, getTodayIsoDate())
        .filter((e) => businessMap.get(e.businessId)?.status !== 'removed')
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [allEntries, selectedRoundId, nextRoundDate, businessMap]
  );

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
      await toggleRoundEntryActiveAndSync(entry, !entry.active);
    } catch (err) {
      console.error('Failed to toggle active:', err);
      alert('Error saving entry.');
    }
  };

  // Open quick edit modal and fetch all assigned rounds for THIS logical job
  const handleOpenQuickEdit = async (entry: RoundEntry) => {
    setQuickEditingEntry({ ...entry });
    setQuickEditJobId(entry.jobId);
    setQuickEditEntryIds([entry.id]);
    setQuickEditSelectedRounds([entry.roundId]);
    setQuickEditLastDoneDate(entry.lastDoneDate || '');

    const initInterval = (list: RoundEntry[]) => {
      for (const item of list) {
        const parsed = parseIntervalFrequency(item.frequency) ?? parseIntervalFrequency(item.extraInfo);
        if (parsed) {
          setQuickEditCustomInterval(
            formatIntervalFrequency(parsed.value, parsed.unit, parsed.day, parsed.week)
          );
          setQuickEditMode('interval');
          return;
        }
      }
      const fallbackEvery = list.find(
        (item) => item.frequency && /^every\s+\d+/i.test(item.frequency.trim())
      );
      if (fallbackEvery) {
        setQuickEditCustomInterval(fallbackEvery.frequency.trim());
        setQuickEditMode('interval');
      } else {
        setQuickEditCustomInterval('');
        setQuickEditMode('fixed');
      }
    };

    initInterval([entry]);

    setLoadingBusinessRounds(true);
    try {
      const bizEntries = await listRoundEntries(undefined, entry.businessId);
      if (bizEntries && bizEntries.length > 0) {
        const jobKeyById = assignJobKeys(bizEntries);
        const targetJobKey = jobKeyById.get(entry.id);
        const sameJobEntries = targetJobKey
          ? bizEntries.filter((e) => jobKeyById.get(e.id) === targetJobKey)
          : [entry];

        const resolvedJobId =
          entry.jobId || sameJobEntries.find((e) => e.jobId)?.jobId;
        setQuickEditJobId(resolvedJobId);
        setQuickEditEntryIds(sameJobEntries.map((e) => e.id));

        const assignedRounds = Array.from(new Set(sameJobEntries.map((e) => e.roundId)));
        if (assignedRounds.length > 0) {
          setQuickEditSelectedRounds(assignedRounds);
        }

        if (!entry.lastDoneDate) {
          const foundDate = sameJobEntries.find((e) => e.lastDoneDate)?.lastDoneDate;
          if (foundDate) setQuickEditLastDoneDate(foundDate);
        }

        initInterval([entry, ...sameJobEntries]);
      }
    } catch (err) {
      console.error('Failed to load business rounds:', err);
    } finally {
      setLoadingBusinessRounds(false);
    }
  };

  // Save quick edit
  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditingEntry) return;

    if (quickEditSelectedRounds.length === 0) {
      alert('Please select at least one round/week for this business.');
      return;
    }
    if (quickEditMode === 'interval' && !parseIntervalFrequency(quickEditCustomInterval)) {
      alert('Please enter a valid interval number (1 or greater).');
      return;
    }

    try {
      setSavingQuickEdit(true);
      const computedFrequency = quickEditCustomInterval.trim()
        ? quickEditCustomInterval.trim()
        : formatFrequencyFromRounds(quickEditSelectedRounds);

      await updateBusinessRounds({
        businessId: quickEditingEntry.businessId,
        jobId: quickEditJobId,
        existingEntryIds: quickEditEntryIds,
        targetRoundIds: quickEditSelectedRounds,
        entryTemplate: {
          price: Number(quickEditingEntry.price) || 0,
          group: (quickEditingEntry.group || '').trim(),
          jobDescription: (quickEditingEntry.jobDescription || '').trim(),
          extraInfo: quickEditingEntry.extraInfo || '',
          irregular: !!quickEditingEntry.irregular,
          active: quickEditingEntry.active !== false,
          lastDoneDate: quickEditLastDoneDate,
        },
        frequencyDisplay: computedFrequency,
      });

      setQuickEditingEntry(null);
    } catch (err) {
      console.error('Failed to quick edit entry:', err);
      alert('Error saving changes.');
    } finally {
      setSavingQuickEdit(false);
    }
  };

  // Delete round entry
  const handleDeleteEntry = async (entry: RoundEntry) => {
    const biz = businessMap.get(entry.businessId);
    const name = biz ? biz.name : 'Unknown Business';
    if (!window.confirm(`Are you sure you want to remove "${name}" from this round?`)) {
      return;
    }
    try {
      await deleteSingleRoundEntryAndSync(entry);
      if (quickEditingEntry?.id === entry.id) {
        setQuickEditingEntry(null);
      }
    } catch (err) {
      console.error('Failed to delete round entry:', err);
      alert('Error removing stop from round.');
    }
  };

  const openAddBusinessModal = () => {
    setSelectedBusinessId('');
    setNewEntryPrice(0);
    setNewEntryGroup('');
    setNewEntryJobDesc('');
    setAddSelectedRounds([selectedRoundId]);
    setAddCustomInterval('');
    setAddLastDoneDate('');
    setAddSchedulingMode('fixed');
    setShowAddBusinessModal(true);
  };

  // Add existing business job to selected round(s)
  const handleAddBusinessToRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBusinessId) {
      alert('Please select a business.');
      return;
    }
    if (addSelectedRounds.length === 0) {
      alert('Please select at least one round/week for this job.');
      return;
    }
    if (addSchedulingMode === 'interval' && !parseIntervalFrequency(addCustomInterval)) {
      alert('Please enter a valid interval number (1 or greater).');
      return;
    }

    try {
      setAddingBusiness(true);
      const computedFrequency = addCustomInterval.trim()
        ? addCustomInterval.trim()
        : formatFrequencyFromRounds(addSelectedRounds);

      await updateBusinessRounds({
        businessId: selectedBusinessId,
        isNewJob: true,
        targetRoundIds: addSelectedRounds,
        entryTemplate: {
          price: Number(newEntryPrice) || 0,
          group: newEntryGroup.trim(),
          jobDescription: newEntryJobDesc.trim(),
          extraInfo: '',
          irregular: false,
          active: true,
          lastDoneDate: addLastDoneDate,
        },
        frequencyDisplay: computedFrequency,
      });

      setShowAddBusinessModal(false);
      setSelectedBusinessId('');
      setNewEntryPrice(0);
      setNewEntryGroup('');
      setNewEntryJobDesc('');
      setAddSelectedRounds([selectedRoundId]);
      setAddCustomInterval('');
      setAddLastDoneDate('');
      setAddSchedulingMode('fixed');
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
          onClick={openAddBusinessModal}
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
        {allowedRounds.map((rid) => {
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

      {allowedRounds.length === 0 ? (
        <div
          className="card"
          style={{ textAlign: 'center', padding: '3rem 1.5rem', color: 'var(--text-muted)' }}
        >
          <div style={{ fontSize: '1.15rem', fontWeight: 600, marginBottom: '0.4rem' }}>
            No rounds assigned to your account
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            Contact the Admin to assign rounds and an active duration in Settings.
          </p>
        </div>
      ) : (
        <>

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
                          {biz?.status === 'paused' && (
                            <span
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                padding: '0.1rem 0.45rem',
                                borderRadius: '999px',
                                backgroundColor: '#fff3e0',
                                color: '#e65100',
                                border: '1px solid #ffe0b2',
                              }}
                            >
                              Paused
                            </span>
                          )}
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
                          {parseIntervalFrequency(entry.frequency) ?? parseIntervalFrequency(entry.extraInfo) ? (
                            <span
                              style={{
                                color: '#047857',
                                backgroundColor: '#dcfce7',
                                border: '1px solid #86efac',
                                padding: '0.1rem 0.4rem',
                                borderRadius: '4px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                              }}
                              title={`Continuous Rebounding: Cleaned every ${(parseIntervalFrequency(entry.frequency) ?? parseIntervalFrequency(entry.extraInfo))?.value} ${(parseIntervalFrequency(entry.frequency) ?? parseIntervalFrequency(entry.extraInfo))?.unit}${entry.lastDoneDate ? ` (Last done: ${entry.lastDoneDate})` : ''}`}
                            >
                              ⏱ Rebounding ({parseIntervalFrequency(entry.frequency) ? entry.frequency : entry.extraInfo}){entry.lastDoneDate ? ` • Last: ${entry.lastDoneDate}` : ''}
                            </span>
                          ) : (
                            <span>
                              <strong>Freq:</strong> {entry.frequency || 'Monthly'}
                            </span>
                          )}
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
                          onClick={() => handleOpenQuickEdit(entry)}
                        >
                          Quick Edit
                        </button>

                        {!biz && (
                          <button
                            type="button"
                            style={{
                              minHeight: '36px',
                              padding: '0.3rem 0.6rem',
                              fontSize: '0.8rem',
                              backgroundColor: '#fee2e2',
                              color: '#b91c1c',
                              border: '1px solid #f87171',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              fontWeight: 600,
                            }}
                            onClick={() => handleDeleteEntry(entry)}
                          >
                            Remove Stop
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
        </>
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
                    Frequency / Scheduled Runs *
                  </label>
                  {loadingBusinessRounds ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '0.5rem 0' }}>
                      Loading schedule...
                    </div>
                  ) : (
                    <FrequencyRoundSelect
                      key={quickEditingEntry.id}
                      selectedRounds={quickEditSelectedRounds}
                      onChange={setQuickEditSelectedRounds}
                      disabled={savingQuickEdit}
                      currentRoundId={selectedRoundId}
                      customInterval={quickEditCustomInterval}
                      onCustomIntervalChange={setQuickEditCustomInterval}
                      lastDoneDate={quickEditLastDoneDate}
                      onLastDoneDateChange={setQuickEditLastDoneDate}
                      onModeChange={setQuickEditMode}
                    />
                  )}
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

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.75rem', marginTop: '1rem' }}>
                  <button
                    type="button"
                    style={{
                      minHeight: '44px',
                      padding: '0.6rem 1rem',
                      background: 'transparent',
                      color: '#dc2626',
                      border: '1px solid #dc2626',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      marginRight: 'auto',
                      fontWeight: 600,
                    }}
                    onClick={() => quickEditingEntry && handleDeleteEntry(quickEditingEntry)}
                    disabled={savingQuickEdit}
                  >
                    Remove from Round
                  </button>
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
                    onChange={(e) => {
                      const bizId = e.target.value;
                      setSelectedBusinessId(bizId);
                      if (bizId && !newEntryGroup.trim()) {
                        const existingGroup = allEntries.find(
                          (ent) => ent.businessId === bizId && ent.group?.trim()
                        )?.group;
                        const fallbackSuburb = businessMap.get(bizId)?.suburb || '';
                        const prefill = (existingGroup || fallbackSuburb).trim();
                        if (prefill) setNewEntryGroup(prefill);
                      }
                    }}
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
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                    Job Description
                  </label>
                  <input
                    type="text"
                    value={newEntryJobDesc}
                    onChange={(e) => setNewEntryJobDesc(e.target.value)}
                    placeholder="e.g. Outside/door, Office partitions in/out"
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
                    Frequency / Scheduled Runs *
                  </label>
                  <FrequencyRoundSelect
                    key={`add_${selectedRoundId}_${showAddBusinessModal}`}
                    selectedRounds={addSelectedRounds}
                    onChange={setAddSelectedRounds}
                    disabled={addingBusiness}
                    currentRoundId={selectedRoundId}
                    customInterval={addCustomInterval}
                    onCustomIntervalChange={setAddCustomInterval}
                    lastDoneDate={addLastDoneDate}
                    onLastDoneDateChange={setAddLastDoneDate}
                    onModeChange={setAddSchedulingMode}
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
