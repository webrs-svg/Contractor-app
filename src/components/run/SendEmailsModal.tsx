import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Visit, Business, InvoiceProfile } from '../../types';
import { planDayEmails, sendDayEmails, SendResult } from '../../data/email';
import { GOOGLE_OAUTH_CLIENT_ID } from '../../config';

interface SendEmailsModalProps {
  dayId: string;
  date: string;
  visits: Visit[];
  businesses: Business[];
  profile: InvoiceProfile;
  onClose: () => void;
  onSuccess: () => void;
}

export const SendEmailsModal: React.FC<SendEmailsModalProps> = ({
  dayId,
  date,
  visits,
  businesses,
  profile,
  onClose,
  onSuccess,
}) => {
  const navigate = useNavigate();
  const [sending, setSending] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [results, setResults] = useState<SendResult[] | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'ready' | 'missing' | 'sent'>('ready');

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const plan = useMemo(() => {
    return planDayEmails(visits, businessMap);
  }, [visits, businessMap]);

  const invoiceCount = plan.toSend.filter((item) => item.docType === 'invoice').length;
  const receiptCount = plan.toSend.filter((item) => item.docType === 'receipt').length;

  const isConfigReady = Boolean(GOOGLE_OAUTH_CLIENT_ID);
  const isProfileReady = Boolean(profile.tradingName?.trim() && profile.abn?.trim());

  const handleSend = async () => {
    if (!isConfigReady) {
      alert('Google OAuth Client ID is not configured yet in src/config.ts. Please complete the one-time Google Cloud setup.');
      return;
    }
    if (!isProfileReady) {
      alert('Please fill in Trading Name and ABN under Settings before sending emails.');
      return;
    }

    setSending(true);
    setGeneralError(null);
    setProgress({ current: 0, total: plan.toSend.length });

    try {
      const res = await sendDayEmails(
        dayId,
        date,
        plan.toSend,
        profile,
        (current, total) => {
          setProgress({ current, total });
        }
      );
      setResults(res);
      onSuccess();
    } catch (err: any) {
      console.error('Failed to send day emails:', err);
      setGeneralError(err?.message || String(err));
    } finally {
      setSending(false);
      setProgress(null);
    }
  };

  const successCount = results ? results.filter((r) => r.status === 'sent').length : 0;
  const errorCount = results ? results.filter((r) => r.status === 'error').length : 0;

  return (
    <div className="run-modal-overlay" onClick={onClose}>
      <div
        className="run-modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '650px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        {/* Header */}
        <div className="run-modal-header" style={{ paddingBottom: '0.75rem' }}>
          <div>
            <h3 className="run-modal-title" style={{ fontSize: '1.25rem' }}>
              ✉ Send Daily Receipts & Invoices
            </h3>
            <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '0.2rem' }}>
              From: <strong>{profile.senderEmail}</strong> ({date})
            </div>
          </div>
          <button
            type="button"
            className="run-modal-close-btn"
            onClick={onClose}
            disabled={sending}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Configuration warnings */}
        {!isConfigReady && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fffbeb',
              border: '1px solid #fef3c7',
              borderRadius: '6px',
              color: '#b45309',
              fontSize: '0.85rem',
              marginBottom: '0.75rem',
            }}
          >
            ⚠️ <strong>OAuth Setup Required:</strong> The Google OAuth Client ID has not been added to <code>src/config.ts</code> yet. Create an OAuth 2.0 Client ID in Google Cloud Console and paste it into config.ts.
          </div>
        )}

        {!isProfileReady && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fffbeb',
              border: '1px solid #fef3c7',
              borderRadius: '6px',
              color: '#b45309',
              fontSize: '0.85rem',
              marginBottom: '0.75rem',
            }}
          >
            ⚠️ <strong>Profile Incomplete:</strong> Please ensure your Trading Name and ABN are filled in under{' '}
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/settings');
              }}
              style={{ background: 'none', border: 'none', color: '#2563eb', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
            >
              Settings
            </button>.
          </div>
        )}

        {generalError && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fee2e2',
              color: '#b91c1c',
              borderRadius: '6px',
              fontSize: '0.85rem',
              marginBottom: '0.75rem',
            }}
          >
            ❌ <strong>Error:</strong> {generalError}
          </div>
        )}

        {/* Results summary (if completed) */}
        {results && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: errorCount === 0 ? '#ecfdf5' : '#fffbeb',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              marginBottom: '0.75rem',
              fontSize: '0.9rem',
            }}
          >
            <strong>Finished sending:</strong> {successCount} successfully sent
            {errorCount > 0 && <span style={{ color: '#dc2626' }}>, {errorCount} failed</span>}
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border)', marginBottom: '0.75rem' }}>
          <button
            type="button"
            onClick={() => setActiveTab('ready')}
            style={{
              padding: '0.5rem 0.75rem',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === 'ready' ? '2px solid var(--primary)' : '2px solid transparent',
              fontWeight: activeTab === 'ready' ? 700 : 500,
              color: activeTab === 'ready' ? 'var(--primary)' : '#64748b',
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            Ready to Send ({plan.toSend.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('missing')}
            style={{
              padding: '0.5rem 0.75rem',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === 'missing' ? '2px solid #e11d48' : '2px solid transparent',
              fontWeight: activeTab === 'missing' ? 700 : 500,
              color: activeTab === 'missing' ? '#e11d48' : '#64748b',
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            Missing Email ({plan.missingEmail.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sent')}
            style={{
              padding: '0.5rem 0.75rem',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === 'sent' ? '2px solid #059669' : '2px solid transparent',
              fontWeight: activeTab === 'sent' ? 700 : 500,
              color: activeTab === 'sent' ? '#059669' : '#64748b',
              cursor: 'pointer',
              fontSize: '0.85rem',
            }}
          >
            Already Sent ({plan.alreadySent.length})
          </button>
        </div>

        {/* Tab content list with scroll */}
        <div style={{ flex: 1, overflowY: 'auto', maxHeight: '350px', paddingRight: '0.25rem' }}>
          {activeTab === 'ready' && (
            <div>
              {plan.toSend.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', fontSize: '0.9rem' }}>
                  No completed jobs waiting to be emailed today.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: '0.25rem' }}>
                    Includes <strong>{receiptCount} Cash/Prepaid receipts</strong> and <strong>{invoiceCount} Invoices</strong>.
                  </div>
                  {plan.toSend.map((item) => (
                    <div
                      key={item.visit.id}
                      style={{
                        padding: '0.6rem 0.75rem',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.85rem',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, color: '#1e293b' }}>{item.visit.name}</div>
                        <div style={{ color: '#64748b', fontSize: '0.78rem' }}>
                          To: {item.recipientEmails.join(', ')}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span
                          style={{
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            fontWeight: 600,
                            fontSize: '0.75rem',
                            background: item.docType === 'receipt' ? '#dcfce7' : '#e0e7ff',
                            color: item.docType === 'receipt' ? '#15803d' : '#4338ca',
                          }}
                        >
                          {item.docType === 'receipt' ? '🧾 RECEIPT' : '📄 INVOICE'}
                        </span>
                        <div style={{ fontWeight: 700, marginTop: '0.2rem' }}>
                          ${(typeof item.visit.amount === 'number' ? item.visit.amount : item.visit.price).toFixed(2)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'missing' && (
            <div>
              {plan.missingEmail.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#059669', fontSize: '0.9rem' }}>
                  ✓ All completed businesses have email addresses!
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.8rem', color: '#b91c1c' }}>
                    These jobs are completed but will be skipped because no email address is recorded:
                  </div>
                  {plan.missingEmail.map((v) => (
                    <div
                      key={v.id}
                      style={{
                        padding: '0.6rem 0.75rem',
                        border: '1px solid #fee2e2',
                        borderRadius: '6px',
                        background: '#fef2f2',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.85rem',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, color: '#1e293b' }}>{v.name}</div>
                        <div style={{ color: '#991b1b', fontSize: '0.78rem' }}>No email address</div>
                      </div>
                      {v.businessId && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', minHeight: '32px' }}
                          onClick={() => {
                            onClose();
                            const biz = v.businessId ? businessMap.get(v.businessId) : undefined;
                            const basePath = biz?.clientType === 'house' ? 'houses' : 'businesses';
                            navigate(`/${basePath}/${v.businessId}`);
                          }}
                        >
                          + Add Email
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'sent' && (
            <div>
              {plan.alreadySent.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', fontSize: '0.9rem' }}>
                  No emails sent yet today.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {plan.alreadySent.map((v) => (
                    <div
                      key={v.id}
                      style={{
                        padding: '0.6rem 0.75rem',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.85rem',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{v.name}</div>
                        <div style={{ color: '#64748b', fontSize: '0.78rem' }}>
                          Sent to: {v.emailTo || 'customer'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ color: '#059669', fontWeight: 600, fontSize: '0.8rem' }}>
                          ✓ {v.docNumber || 'SENT'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Progress indicator */}
        {sending && progress && (
          <div style={{ marginTop: '1rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 600 }}>
              <span>Sending emails via Gmail...</span>
              <span>{progress.current} / {progress.total}</span>
            </div>
            <div style={{ height: '8px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  background: 'var(--primary)',
                  width: `${progress.total > 0 ? (progress.current / progress.total) * 100 : 0}%`,
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.25rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1, minHeight: '44px' }}
            onClick={onClose}
            disabled={sending}
          >
            Close
          </button>
          <button
            type="button"
            className="btn btn-success"
            style={{ flex: 2, minHeight: '44px' }}
            onClick={handleSend}
            disabled={sending || plan.toSend.length === 0 || !isConfigReady}
          >
            {sending
              ? `Sending (${progress?.current || 0}/${progress?.total || plan.toSend.length})...`
              : `✉ Send ${plan.toSend.length} Emails`}
          </button>
        </div>
      </div>
    </div>
  );
};
