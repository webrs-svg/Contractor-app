import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Business,
  BusinessStatus,
  ClientPhoto,
  ClientType,
  PaymentType,
  RoundEntry,
  RoundId,
} from '../types';
import {
  watchBusiness,
  saveBusiness,
  deleteBusiness,
  watchAllRoundEntries,
  deleteBusinessJob,
  syncOpenDaysForBusinessStatus,
  watchClientPhotos,
  addClientPhoto,
  deleteClientPhoto,
} from '../data/api';
import { StatusBadge } from '../components/admin/StatusBadge';
import { parseEmails } from '../lib/documents';
import { buildGoogleMapsUrl, getCurrentPosition, normalizeMapsUrl } from '../lib/maps';
import { compressImageFile, MAX_PHOTOS_PER_RECORD } from '../lib/images';
import { buildClientPriceHistory, buildCurrentJobPrices } from '../lib/priceHistory';
import {
  BusinessJobGroup,
  groupEntriesByJob,
  parseIntervalFrequency,
} from '../lib/rounds';
import { CleanHistoryView } from '../components/business/CleanHistoryView';
import { JobScheduleForm } from '../components/business/JobScheduleForm';
import { useCurrentUser } from '../context/UserContext';
import { formatUserDisplayName } from '../lib/users';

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

function createEmptyForm(clientType: ClientType): Partial<Business> {
  return {
    clientType,
    name: '',
    suburb: '',
    street: '',
    address: '',
    mapsUrl: '',
    location: undefined,
    defaultPayment: 'cash',
    accountCycle: '',
    accessInfo: '',
    contacts: '',
    email: '',
    permanentNotes: '',
    status: 'active',
    statusNote: '',
  };
}

export interface BusinessEditProps {
  defaultClientType?: ClientType;
}

export const BusinessEdit: React.FC<BusinessEditProps> = ({
  defaultClientType = 'business',
}) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isAdmin, settings } = useCurrentUser();
  const isNew = !id || id === 'new';

  const [form, setForm] = useState<Partial<Business>>(() =>
    createEmptyForm(defaultClientType)
  );

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const loadedStatusRef = useRef<BusinessStatus | null>(null);
  const [roundEntries, setRoundEntries] = useState<RoundEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(!isNew);

  const effectiveClientType: ClientType = isNew
    ? defaultClientType
    : form.clientType || defaultClientType;
  const isHouse = effectiveClientType === 'house';
  const basePath = isHouse ? 'houses' : 'businesses';
  const singularTitle = isHouse ? 'House' : 'Business';
  const pluralTitle = isHouse ? 'Houses' : 'Businesses';
  const singularLower = isHouse ? 'house' : 'business';
  const validMapsUrl = useMemo(
    () => normalizeMapsUrl(form.mapsUrl || ''),
    [form.mapsUrl]
  );

  // Add/Edit job modal state
  const [editingJobModal, setEditingJobModal] = useState<{
    mode: 'edit' | 'new';
    job?: BusinessJobGroup;
  } | null>(null);
  const [showPriceHistoryModal, setShowPriceHistoryModal] = useState<{
    title: string;
    currentPrice: number;
    history: { date: string; from: number; to: number; by: string }[];
  } | null>(null);

  // Load business/house data and reset cleanly on route changes
  useEffect(() => {
    const fallbackPath = defaultClientType === 'house' ? 'houses' : 'businesses';
    const fallbackLabel = defaultClientType === 'house' ? 'House' : 'Business';

    if (isNew) {
      loadedStatusRef.current = null;
      setForm(createEmptyForm(defaultClientType));
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = watchBusiness(id!, (b) => {
      if (b) {
        loadedStatusRef.current = b.status || 'active';
        setForm(b);
      } else {
        loadedStatusRef.current = null;
        alert(`${fallbackLabel} not found`);
        navigate(`/${fallbackPath}`);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [id, isNew, defaultClientType, navigate]);

  // Watch round entries live for this business so changes from Rounds tab reflect immediately
  useEffect(() => {
    if (isNew || !id) {
      setRoundEntries([]);
      setLoadingEntries(false);
      return;
    }
    setLoadingEntries(true);
    const unsub = watchAllRoundEntries((all) => {
      setRoundEntries(all.filter((e) => e.businessId === id));
      setLoadingEntries(false);
    });
    return () => unsub();
  }, [id, isNew]);

  // Client photos (carried over from approved quotes or added directly)
  const [clientPhotos, setClientPhotos] = useState<ClientPhoto[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoLightboxUrl, setPhotoLightboxUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isNew || !id) {
      setClientPhotos([]);
      return;
    }
    const unsub = watchClientPhotos(id, (list) => {
      setClientPhotos(list);
    });
    return () => unsub();
  }, [id, isNew]);

  const jobGroups = useMemo(() => groupEntriesByJob(roundEntries), [roundEntries]);
  const currentJobPrices = useMemo(
    () => buildCurrentJobPrices(roundEntries),
    [roundEntries]
  );
  const clientPriceHistory = useMemo(
    () => buildClientPriceHistory(form, roundEntries),
    [form, roundEntries]
  );

  const handleAddClientPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!id || isNew) return;
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = MAX_PHOTOS_PER_RECORD - clientPhotos.length;
    if (remaining <= 0) {
      alert(`You can attach up to ${MAX_PHOTOS_PER_RECORD} photos per client.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      alert(`Only adding the first ${remaining} photo(s) (max ${MAX_PHOTOS_PER_RECORD}).`);
    }

    try {
      setUploadingPhoto(true);
      for (const file of toProcess) {
        const compressed = await compressImageFile(file);
        await addClientPhoto(id, compressed);
      }
    } catch (err) {
      console.error('Failed to add client photo:', err);
      alert(err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDeleteClientPhoto = async (photoId: string) => {
    if (!id || isNew) return;
    if (!window.confirm('Remove this photo?')) return;
    try {
      await deleteClientPhoto(id, photoId);
    } catch (err) {
      console.error('Failed to delete photo:', err);
      alert('Error deleting photo.');
    }
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: value,
      ...(name === 'mapsUrl' ? { location: undefined } : {}),
    }));
  };

  const handleUseCurrentLocation = async () => {
    if (locating) return;
    try {
      setLocating(true);
      const pos = await getCurrentPosition();
      const mapsUrl = buildGoogleMapsUrl(pos.lat, pos.lng);
      setForm((prev) => ({
        ...prev,
        mapsUrl,
        location: pos,
      }));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not get your current location.');
    } finally {
      setLocating(false);
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim()) {
      alert(`${singularTitle} name is required.`);
      return;
    }
    if (!form.suburb?.trim()) {
      alert('Suburb is required.');
      return;
    }

    if (form.email && form.email.trim()) {
      const parsed = parseEmails(form.email);
      if (parsed.length === 0) {
        alert('Please enter a valid email address (e.g. accounts@example.com). Multiple emails can be separated by commas.');
        return;
      }
    }

    let normalizedMapsUrl = '';
    if (form.mapsUrl && form.mapsUrl.trim()) {
      const parsedUrl = normalizeMapsUrl(form.mapsUrl);
      if (!parsedUrl) {
        alert('Please enter a valid http(s) Google Maps link or "lat, lng" coordinates.');
        return;
      }
      normalizedMapsUrl = parsedUrl;
    }

    try {
      setSaving(true);
      const prevStatus = loadedStatusRef.current;
      const nextStatus: BusinessStatus = form.status || 'active';
      // Strip priceHistory so editing client details never overwrites concurrent history writes
      const { priceHistory: _ignoredPriceHistory, ...formWithoutHistory } = form;
      const savedId = await saveBusiness({
        ...formWithoutHistory,
        id: isNew ? undefined : id,
        clientType: effectiveClientType,
        name: form.name.trim(),
        suburb: form.suburb.trim(),
        email: form.email?.trim() || '',
        mapsUrl: normalizedMapsUrl,
        location: normalizedMapsUrl ? form.location ?? null : null,
      });

      if (!isNew && prevStatus && prevStatus !== nextStatus) {
        await syncOpenDaysForBusinessStatus(savedId, nextStatus);
        loadedStatusRef.current = nextStatus;
      }

      if (isNew) {
        navigate(`/${basePath}/${savedId}`, { replace: true });
      } else {
        alert(`${singularTitle} saved successfully.`);
      }
    } catch (err) {
      console.error(`Error saving ${singularLower}:`, err);
      alert(`Failed to save ${singularLower}.`);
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
      alert(`${singularTitle} was permanently deleted.`);
      navigate(`/${basePath}`);
    } catch (err) {
      console.error(`Failed to delete ${singularLower}:`, err);
      alert(`Error deleting ${singularLower}.`);
      setSaving(false);
    }
  };

  // Open job schedule modal for a new job
  const handleAddNewJob = () => {
    if (isNew || !id) {
      alert(`Please save the ${singularLower} first before adding a scheduled job.`);
      return;
    }
    setEditingJobModal({ mode: 'new' });
  };

  const handleDeleteJob = async (job: BusinessJobGroup) => {
    if (!id) return;
    const label = job.jobDescription || 'this job';
    if (!confirm(`Are you sure you want to delete "${label}" from all its scheduled rounds?`)) {
      return;
    }
    try {
      await deleteBusinessJob({
        businessId: id,
        jobId: job.jobId,
        entryIds: job.entries.map((e) => e.id),
      });
    } catch (err) {
      console.error('Failed to delete job:', err);
      alert('Error deleting job.');
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        Loading {singularLower} details...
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
            onClick={() => navigate(`/${basePath}`)}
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
            ← Back to {pluralTitle}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>
              {isNew ? `New ${singularTitle}` : form.name || `Edit ${singularTitle}`}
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
            {singularTitle} Information
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                {singularTitle} Name *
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
                placeholder={isHouse ? 'e.g. Unit 2 / 14 Oak St' : 'e.g. Shop 4 / 123 Bridge Rd'}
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
              ✉ Email Address (for receipts & invoices)
            </label>
            <input
              type="text"
              name="email"
              value={form.email || ''}
              onChange={handleChange}
              placeholder={
                isHouse
                  ? 'e.g. homeowner@example.com (comma-separated for multiple)'
                  : 'e.g. accounts@business.com.au (comma-separated for multiple)'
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
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.25rem' }}>
              Used to send automated receipts (cash/prepaid) or invoices (transfer/account/cheque). Multiple emails can be separated by commas.
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
              📍 Google Maps Location
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                name="mapsUrl"
                value={form.mapsUrl || ''}
                onChange={handleChange}
                placeholder="Paste Google Maps link or tap Use Current Location"
                style={{
                  flex: '1 1 240px',
                  minWidth: '200px',
                  padding: '0.6rem 0.8rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  fontSize: '0.95rem',
                  minHeight: '44px',
                }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                style={{ minHeight: '44px', padding: '0.5rem 0.9rem', fontSize: '0.9rem' }}
              >
                {locating ? '📍 Locating...' : '📍 Use Current Location'}
              </button>
              {validMapsUrl && (
                <a
                  href={validMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                  style={{
                    minHeight: '44px',
                    padding: '0.5rem 0.9rem',
                    fontSize: '0.9rem',
                    color: '#0369a1',
                    backgroundColor: '#e0f2fe',
                  }}
                >
                  🗺 Open in Maps ↗
                </a>
              )}
              {form.mapsUrl && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, mapsUrl: '', location: undefined }))
                  }
                  style={{ minHeight: '44px', padding: '0.5rem 0.8rem', fontSize: '0.9rem' }}
                >
                  Clear
                </button>
              )}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.25rem' }}>
              Tap &ldquo;Use Current Location&rdquo; while on-site to save a Google Maps link automatically, or paste any Google Maps URL / &ldquo;lat, lng&rdquo; coordinates.
              {form.location && (
                <span style={{ marginLeft: '0.4rem', color: '#0369a1', fontWeight: 500 }}>
                  (GPS: {form.location.lat.toFixed(5)}, {form.location.lng.toFixed(5)})
                </span>
              )}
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
              onClick={() => navigate(`/${basePath}`)}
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
              {saving ? 'Saving...' : isNew ? `Create ${singularTitle}` : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>

      {/* Associated Scheduled Jobs & Frequency Section */}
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
              <h3 style={{ fontSize: '1.2rem', margin: 0 }}>Scheduled Jobs &amp; Frequency</h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Jobs scheduled for this {singularLower}, their frequencies, rounds, and pricing. Syncs live with the Rounds tab.
              </p>
            </div>
            <button
              type="button"
              className="btn"
              style={{ minHeight: '40px', padding: '0.4rem 0.9rem', fontSize: '0.9rem' }}
              onClick={handleAddNewJob}
            >
              + Add Job
            </button>
          </div>

          {loadingEntries ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem' }}>
              Loading scheduled jobs...
            </p>
          ) : jobGroups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
              <p>This {singularLower} is not assigned to any round yet.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAddNewJob}
                style={{ marginTop: '0.5rem' }}
              >
                + Add Scheduled Job
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {jobGroups.map((job) => {
                const isInterval = Boolean(
                  parseIntervalFrequency(job.frequency) || parseIntervalFrequency(job.customInterval)
                );
                const combinedHistory = Array.from(
                  new Map(
                    job.entries
                      .flatMap((e) => e.priceHistory || [])
                      .map((h) => [`${h.date}|${h.from}|${h.to}|${h.by}`, h])
                  ).values()
                );

                return (
                  <div
                    key={job.jobKey}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      backgroundColor: job.active ? 'white' : '#f8f9fa',
                      opacity: job.active ? 1 : 0.75,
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '1.02rem', color: 'var(--text)' }}>
                            {job.jobDescription || 'Standard Clean'}
                          </span>
                          {job.roundIds.map((rId) => {
                            const roundInfo = ALL_ROUNDS.find((r) => r.id === rId);
                            return (
                              <span
                                key={rId}
                                title={roundInfo?.label || rId}
                                style={{
                                  fontWeight: 700,
                                  fontSize: '0.78rem',
                                  backgroundColor: '#e3f2fd',
                                  color: '#0d47a1',
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                }}
                              >
                                {rId}
                              </span>
                            );
                          })}
                          {!job.active && (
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
                          {job.irregular && (
                            <span
                              style={{
                                fontSize: '0.75rem',
                                backgroundColor: '#fef3c7',
                                color: '#b45309',
                                padding: '0.1rem 0.4rem',
                                borderRadius: '4px',
                              }}
                            >
                              Irregular
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: '0.88rem', marginTop: '0.3rem', color: '#475569' }}>
                          {job.group && (
                            <span style={{ marginRight: '0.75rem' }}>
                              <strong>Group:</strong> {job.group}
                            </span>
                          )}
                          {job.extraInfo && (
                            <span>
                              <strong>Extra info:</strong> {job.extraInfo}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--success)' }}>
                          ${job.price}
                        </div>
                        {combinedHistory.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowPriceHistoryModal({
                                title: job.jobDescription || job.roundIds.join(', '),
                                currentPrice: job.price,
                                history: combinedHistory,
                              })
                            }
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
                            Price history ({combinedHistory.length})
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
                        paddingTop: '0.45rem',
                        borderTop: '1px solid #f0f0f0',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
                        {isInterval ? (
                          <span
                            style={{
                              color: '#047857',
                              backgroundColor: '#dcfce7',
                              border: '1px solid #86efac',
                              padding: '0.12rem 0.45rem',
                              borderRadius: '4px',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                            }}
                          >
                            ⏱ Rebounding ({job.frequency})
                          </span>
                        ) : (
                          <span>
                            Frequency: <strong>{job.frequency || 'N/A'}</strong>
                          </span>
                        )}
                        {job.lastDoneDate && (
                          <span>
                            Last done: <strong>{job.lastDoneDate}</strong>
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ minHeight: '36px', padding: '0.25rem 0.65rem', fontSize: '0.85rem' }}
                          onClick={() => setEditingJobModal({ mode: 'edit', job })}
                        >
                          Edit Job / Frequency
                        </button>
                        <button
                          type="button"
                          style={{
                            minHeight: '36px',
                            padding: '0.25rem 0.65rem',
                            fontSize: '0.85rem',
                            backgroundColor: '#fef2f2',
                            color: '#dc2626',
                            border: '1px solid #fecaca',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontWeight: 500,
                          }}
                          onClick={() => handleDeleteJob(job)}
                        >
                          Delete Job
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

      {/* Client Photos Section */}
      {!isNew && id && (
        <div id="client-photos" className="card" style={{ marginTop: '1.5rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
              borderBottom: '1px solid var(--border)',
              paddingBottom: '0.65rem',
              marginBottom: clientPhotos.length > 0 ? '0.85rem' : '0.5rem',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1.2rem', margin: 0 }}>
                Photos ({clientPhotos.length}/{MAX_PHOTOS_PER_RECORD})
              </h3>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Reference photos carried over from quotes or uploaded here.
              </p>
            </div>
            <div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*,.heic,.heif"
                multiple
                style={{ display: 'none' }}
                onChange={handleAddClientPhotos}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={uploadingPhoto || clientPhotos.length >= MAX_PHOTOS_PER_RECORD}
                onClick={() => photoInputRef.current?.click()}
                style={{ minHeight: '38px', padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
              >
                {uploadingPhoto ? 'Compressing...' : '+ Add Photos'}
              </button>
            </div>
          </div>

          {clientPhotos.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No photos attached yet.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                gap: '0.65rem',
              }}
            >
              {clientPhotos.map((p) => (
                <div
                  key={p.id}
                  style={{
                    position: 'relative',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    border: '1px solid var(--border)',
                    backgroundColor: '#f8fafc',
                  }}
                >
                  <img
                    src={p.dataUrl}
                    alt={`${form.name || singularTitle} photo`}
                    onClick={() => setPhotoLightboxUrl(p.dataUrl)}
                    style={{
                      width: '100%',
                      height: '100px',
                      objectFit: 'cover',
                      display: 'block',
                      cursor: 'zoom-in',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteClientPhoto(p.id)}
                    title="Remove photo"
                    style={{
                      position: 'absolute',
                      top: '4px',
                      right: '4px',
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      border: 'none',
                      backgroundColor: 'rgba(0,0,0,0.65)',
                      color: 'white',
                      fontSize: '0.78rem',
                      lineHeight: 1,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* History of Cleans Section */}
      {!isNew && id && (
        <div id="clean-history" className="card" style={{ marginTop: '1.5rem' }}>
          <CleanHistoryView
            businessId={id}
            businessName={form.name}
            showTitle={true}
          />
        </div>
      )}

      {/* Price History Section (directly below Clean History) */}
      {!isNew && id && (
        <div id="price-history" className="card" style={{ marginTop: '1.5rem' }}>
          <h3
            style={{
              fontSize: '1.2rem',
              margin: 0,
              borderBottom: '1px solid var(--border)',
              paddingBottom: '0.65rem',
              marginBottom: '0.85rem',
            }}
          >
            Price History
          </h3>

          {currentJobPrices.length > 0 && (
            <div style={{ marginBottom: '1rem' }}>
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                  marginBottom: '0.4rem',
                }}
              >
                Current Scheduled Price{currentJobPrices.length > 1 ? 's' : ''}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {currentJobPrices.map((jp, idx) => (
                  <span
                    key={`${jp.price}-${jp.jobDescription}-${idx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.88rem',
                      padding: '0.3rem 0.65rem',
                      borderRadius: '6px',
                      backgroundColor: jp.active ? '#ecfdf5' : '#f1f5f9',
                      border: jp.active ? '1px solid #a7f3d0' : '1px solid #cbd5e1',
                      color: '#0f172a',
                    }}
                  >
                    <strong style={{ color: '#15803d' }}>${jp.price}</strong>
                    {jp.jobDescription && (
                      <span style={{ color: '#475569' }}>— {jp.jobDescription}</span>
                    )}
                    {!jp.active && (
                      <span style={{ fontSize: '0.72rem', color: '#64748b' }}>(Inactive)</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
              marginBottom: '0.45rem',
            }}
          >
            Price Change Log
          </div>

          {clientPriceHistory.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No price changes recorded yet. Future price updates will be tracked here automatically with the date.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {clientPriceHistory.map((h, i) => (
                <div
                  key={`${h.date}-${h.from ?? 'init'}-${h.to}-${h.jobDescription || ''}-${i}`}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.88rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{h.date}</span>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>
                      {h.from !== undefined
                        ? `$${h.from} → $${h.to}`
                        : h.source === 'quote'
                        ? `Quoted: $${h.to}`
                        : `Initial: $${h.to}`}
                    </span>
                    {h.jobDescription && (
                      <span
                        style={{
                          fontSize: '0.78rem',
                          backgroundColor: '#f1f5f9',
                          color: '#334155',
                          padding: '0.1rem 0.45rem',
                          borderRadius: '4px',
                        }}
                      >
                        {h.jobDescription}
                      </span>
                    )}
                  </div>
                  {isAdmin && h.by && (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      by {formatUserDisplayName(h.by, settings)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Client Photo Lightbox */}
      {photoLightboxUrl && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 1100,
            cursor: 'zoom-out',
          }}
          onClick={() => setPhotoLightboxUrl(null)}
        >
          <img
            src={photoLightboxUrl}
            alt="Full size client photo"
            style={{
              maxWidth: '95vw',
              maxHeight: '90vh',
              objectFit: 'contain',
              borderRadius: '6px',
            }}
          />
        </div>
      )}

      {/* Modal: Add or Edit Scheduled Job */}
      {editingJobModal && id && (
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
          onClick={() => setEditingJobModal(null)}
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
              {editingJobModal.mode === 'edit'
                ? 'Edit Job & Frequency'
                : `Add Job – ${form.name || singularTitle}`}
            </h3>

            <JobScheduleForm
              key={editingJobModal.mode === 'edit' ? editingJobModal.job?.jobKey : 'new'}
              businessId={id}
              initialJob={editingJobModal.mode === 'edit' ? editingJobModal.job : null}
              defaultGroup={jobGroups[0]?.group || form.suburb || ''}
              onSaved={() => setEditingJobModal(null)}
              onCancel={() => setEditingJobModal(null)}
              onDeleted={
                editingJobModal.mode === 'edit' ? () => setEditingJobModal(null) : undefined
              }
            />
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
              Price Change History ({showPriceHistoryModal.title})
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Current Price: <strong>${showPriceHistoryModal.currentPrice}</strong>
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '300px', overflowY: 'auto' }}>
              {showPriceHistoryModal.history.length > 0 ? (
                showPriceHistoryModal.history.map((h, i) => (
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
                    {isAdmin && (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                        by {formatUserDisplayName(h.by || 'admin', settings)}
                      </span>
                    )}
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
