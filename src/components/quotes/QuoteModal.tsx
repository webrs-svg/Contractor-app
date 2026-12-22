import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClientLocation, ClientPhoto, ClientType, PaymentType, Quote } from '../../types';
import {
  addQuotePhoto,
  deleteQuotePhoto,
  saveQuote,
  watchQuotePhotos,
} from '../../data/api';
import { parseEmails } from '../../lib/documents';
import { buildGoogleMapsUrl, getCurrentPosition, normalizeMapsUrl } from '../../lib/maps';
import { compressImageFile, MAX_PHOTOS_PER_RECORD } from '../../lib/images';

const PAYMENT_OPTIONS: { value: PaymentType; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'account', label: 'Account' },
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'cheque', label: 'Cheque' },
];

type PendingPhoto = Omit<ClientPhoto, 'id' | 'createdAt' | 'createdBy'> & {
  tempId: string;
};

export interface QuoteModalProps {
  quote: Quote | null;
  onClose: () => void;
  onSaved?: (quoteId: string, isNew: boolean) => void;
}

export const QuoteModal: React.FC<QuoteModalProps> = ({ quote, onClose, onSaved }) => {
  const isNew = !quote;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [clientType, setClientType] = useState<ClientType>(quote?.clientType || 'business');
  const [name, setName] = useState(quote?.name || '');
  const [suburb, setSuburb] = useState(quote?.suburb || '');
  const [street, setStreet] = useState(quote?.street || '');
  const [address, setAddress] = useState(quote?.address || '');
  const [mapsUrl, setMapsUrl] = useState(quote?.mapsUrl || '');
  const [location, setLocation] = useState<ClientLocation | undefined>(quote?.location);
  const [defaultPayment, setDefaultPayment] = useState<PaymentType>(
    quote?.defaultPayment || 'cash'
  );
  const [accountCycle, setAccountCycle] = useState(quote?.accountCycle || '');
  const [email, setEmail] = useState(quote?.email || '');
  const [contacts, setContacts] = useState(quote?.contacts || '');
  const [accessInfo, setAccessInfo] = useState(quote?.accessInfo || '');
  const [permanentNotes, setPermanentNotes] = useState(quote?.permanentNotes || '');
  const [jobDescription, setJobDescription] = useState(quote?.jobDescription || '');
  const [price, setPrice] = useState(
    quote && typeof quote.price === 'number' ? String(quote.price) : ''
  );

  const [savedPhotos, setSavedPhotos] = useState<ClientPhoto[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const isHouse = clientType === 'house';
  const singularTitle = isHouse ? 'House' : 'Business';
  const validMapsUrl = useMemo(() => normalizeMapsUrl(mapsUrl), [mapsUrl]);

  useEffect(() => {
    if (!quote?.id) {
      setSavedPhotos([]);
      return;
    }
    const unsub = watchQuotePhotos(quote.id, (list) => {
      setSavedPhotos(list);
    });
    return () => unsub();
  }, [quote?.id]);

  const totalPhotoCount = isNew ? pendingPhotos.length : savedPhotos.length;

  const handleUseCurrentLocation = async () => {
    if (locating) return;
    try {
      setLocating(true);
      const pos = await getCurrentPosition();
      setMapsUrl(buildGoogleMapsUrl(pos.lat, pos.lng));
      setLocation(pos);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not get your current location.');
    } finally {
      setLocating(false);
    }
  };

  const handleSelectPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = MAX_PHOTOS_PER_RECORD - totalPhotoCount;
    if (remaining <= 0) {
      alert(`You can attach up to ${MAX_PHOTOS_PER_RECORD} photos per quote.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      alert(`Only adding the first ${remaining} photo(s) (max ${MAX_PHOTOS_PER_RECORD}).`);
    }

    try {
      setCompressing(true);
      for (const file of toProcess) {
        const compressed = await compressImageFile(file);
        if (quote?.id) {
          await addQuotePhoto(quote.id, compressed);
        } else {
          setPendingPhotos((prev) => [
            ...prev,
            { ...compressed, tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` },
          ]);
        }
      }
    } catch (err) {
      console.error('Failed to process photo:', err);
      alert(err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setCompressing(false);
    }
  };

  const handleDeleteSavedPhoto = async (photoId: string) => {
    if (!quote?.id) return;
    if (!window.confirm('Remove this photo?')) return;
    try {
      await deleteQuotePhoto(quote.id, photoId);
    } catch (err) {
      console.error('Failed to delete photo:', err);
      alert('Error deleting photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert(`${singularTitle} name is required.`);
      return;
    }
    if (!suburb.trim()) {
      alert('Suburb is required.');
      return;
    }
    if (email.trim() && parseEmails(email).length === 0) {
      alert('Please enter a valid email address (comma-separated for multiple).');
      return;
    }

    let normalizedMapsUrl = '';
    if (mapsUrl.trim()) {
      const parsed = normalizeMapsUrl(mapsUrl);
      if (!parsed) {
        alert('Please enter a valid http(s) Google Maps link or "lat, lng" coordinates.');
        return;
      }
      normalizedMapsUrl = parsed;
    }

    const numericPrice = Number(price);
    const cleanPrice = Number.isFinite(numericPrice) && numericPrice >= 0 ? numericPrice : 0;

    try {
      setSaving(true);
      const savedId = await saveQuote({
        id: quote?.id,
        clientType,
        name: name.trim(),
        suburb: suburb.trim(),
        street: street.trim(),
        address: address.trim(),
        mapsUrl: normalizedMapsUrl,
        location: normalizedMapsUrl ? location ?? null : null,
        defaultPayment,
        accountCycle: accountCycle.trim(),
        email: email.trim(),
        contacts: contacts.trim(),
        accessInfo: accessInfo.trim(),
        permanentNotes: permanentNotes.trim(),
        jobDescription: jobDescription.trim(),
        price: cleanPrice,
      });

      if (isNew && pendingPhotos.length > 0) {
        for (const p of pendingPhotos) {
          const { tempId: _ignored, ...photoData } = p;
          await addQuotePhoto(savedId, photoData);
        }
      }

      onSaved?.(savedId, isNew);
      onClose();
    } catch (err) {
      console.error('Failed to save quote:', err);
      alert('Failed to save quote.');
    } finally {
      setSaving(false);
    }
  };

  const displayPhotos: {
    id: string;
    dataUrl: string;
    sizeBytes: number;
    isPending: boolean;
  }[] = isNew
    ? pendingPhotos.map((p) => ({
        id: p.tempId,
        dataUrl: p.dataUrl,
        sizeBytes: p.sizeBytes,
        isPending: true,
      }))
    : savedPhotos.map((p) => ({
        id: p.id,
        dataUrl: p.dataUrl,
        sizeBytes: p.sizeBytes,
        isPending: false,
      }));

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
        padding: '0.75rem',
        zIndex: 1000,
      }}
      onClick={() => !saving && onClose()}
    >
      <div
        className="card"
        style={{
          maxWidth: '720px',
          width: '100%',
          maxHeight: '92vh',
          overflowY: 'auto',
          backgroundColor: 'white',
          margin: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            borderBottom: '1px solid var(--border)',
            paddingBottom: '0.75rem',
          }}
        >
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0 }}>
            {isNew ? 'New Quote' : quote.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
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
            title="Close"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Business / House Toggle */}
          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.35rem' }}>
              Client Type
            </label>
            <div
              style={{
                display: 'inline-flex',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                overflow: 'hidden',
                backgroundColor: '#f8fafc',
              }}
            >
              {(['business', 'house'] as const).map((type) => {
                const active = clientType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setClientType(type)}
                    style={{
                      border: 'none',
                      padding: '0.5rem 1.25rem',
                      fontSize: '0.9rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      minHeight: '40px',
                      backgroundColor: active ? 'var(--primary)' : 'transparent',
                      color: active ? 'white' : 'var(--text-muted)',
                    }}
                  >
                    {type === 'business' ? 'Business' : 'House'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quote Details */}
          <div
            style={{
              backgroundColor: '#f0f9ff',
              border: '1px solid #bae6fd',
              borderRadius: '8px',
              padding: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0c4a6e' }}>
              Quote Details
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                  Job Description
                </label>
                <input
                  type="text"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="e.g. In and out, including mirrors"
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.8rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    fontSize: '0.95rem',
                    minHeight: '44px',
                    backgroundColor: 'white',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                  Quote Price ($)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g. 45"
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.8rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    fontSize: '0.95rem',
                    minHeight: '44px',
                    backgroundColor: 'white',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Client Fields */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                {singularTitle} Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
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
                Suburb *
              </label>
              <input
                type="text"
                required
                value={suburb}
                onChange={(e) => setSuburb(e.target.value)}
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
                Street
              </label>
              <input
                type="text"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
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
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                Full Address / Unit No.
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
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
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                Default Payment Type
              </label>
              <select
                value={defaultPayment}
                onChange={(e) => setDefaultPayment(e.target.value as PaymentType)}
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
              <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                Account Cycle
              </label>
              <input
                type="text"
                value={accountCycle}
                onChange={(e) => setAccountCycle(e.target.value)}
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
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              ✉ Email Address
            </label>
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              📍 Google Maps Location
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                value={mapsUrl}
                onChange={(e) => {
                  setMapsUrl(e.target.value);
                  setLocation(undefined);
                }}
                placeholder="Paste Google Maps link or tap Use Current Location"
                style={{
                  flex: '1 1 220px',
                  minWidth: '180px',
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
                style={{ minHeight: '44px', padding: '0.5rem 0.85rem', fontSize: '0.85rem' }}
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
                    padding: '0.5rem 0.85rem',
                    fontSize: '0.85rem',
                    color: '#0369a1',
                    backgroundColor: '#e0f2fe',
                  }}
                >
                  🗺 Open in Maps ↗
                </a>
              )}
              {mapsUrl && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setMapsUrl('');
                    setLocation(undefined);
                  }}
                  style={{ minHeight: '44px', padding: '0.5rem 0.75rem', fontSize: '0.85rem' }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Contacts
            </label>
            <textarea
              rows={2}
              value={contacts}
              onChange={(e) => setContacts(e.target.value)}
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
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Access Information
            </label>
            <textarea
              rows={2}
              value={accessInfo}
              onChange={(e) => setAccessInfo(e.target.value)}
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
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
              Permanent Notes
            </label>
            <textarea
              rows={2}
              value={permanentNotes}
              onChange={(e) => setPermanentNotes(e.target.value)}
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

          {/* Photos Section */}
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '0.85rem',
              backgroundColor: '#f8fafc',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: displayPhotos.length > 0 ? '0.75rem' : 0,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                  Photos ({totalPhotoCount}/{MAX_PHOTOS_PER_RECORD})
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Automatically compressed (WebP/JPEG, max 1280px) to save space.
                </div>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleSelectPhotos}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={compressing || totalPhotoCount >= MAX_PHOTOS_PER_RECORD}
                  onClick={() => fileInputRef.current?.click()}
                  style={{ minHeight: '38px', padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                >
                  {compressing ? 'Compressing...' : '+ Add Photos'}
                </button>
              </div>
            </div>

            {displayPhotos.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))',
                  gap: '0.6rem',
                }}
              >
                {displayPhotos.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      position: 'relative',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      border: '1px solid var(--border)',
                      backgroundColor: 'white',
                    }}
                  >
                    <img
                      src={p.dataUrl}
                      alt="Quote attachment"
                      onClick={() => setLightboxUrl(p.dataUrl)}
                      style={{
                        width: '100%',
                        height: '90px',
                        objectFit: 'cover',
                        display: 'block',
                        cursor: 'zoom-in',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (p.isPending) {
                          setPendingPhotos((prev) => prev.filter((item) => item.tempId !== p.id));
                        } else {
                          handleDeleteSavedPhoto(p.id);
                        }
                      }}
                      title="Remove photo"
                      style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        border: 'none',
                        backgroundColor: 'rgba(0,0,0,0.65)',
                        color: 'white',
                        fontSize: '0.75rem',
                        lineHeight: 1,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      ✕
                    </button>
                    <div
                      style={{
                        fontSize: '0.68rem',
                        color: 'var(--text-muted)',
                        textAlign: 'center',
                        padding: '0.15rem 0.25rem',
                      }}
                    >
                      {Math.max(1, Math.round(p.sizeBytes / 1024))} KB
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Buttons */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', paddingTop: '0.25rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={saving}
              style={{ minHeight: '44px' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-success"
              disabled={saving || compressing}
              style={{ minHeight: '44px', minWidth: '130px' }}
            >
              {saving ? 'Saving...' : isNew ? 'Save Quote' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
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
          onClick={(e) => {
            e.stopPropagation();
            setLightboxUrl(null);
          }}
        >
          <img
            src={lightboxUrl}
            alt="Full size quote photo"
            style={{
              maxWidth: '95vw',
              maxHeight: '90vh',
              objectFit: 'contain',
              borderRadius: '6px',
            }}
          />
        </div>
      )}
    </div>
  );
};
