import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Quote } from '../types';
import { approveQuote, deleteQuote, watchQuotes } from '../data/api';
import { QuoteModal } from '../components/quotes/QuoteModal';
import { JobScheduleForm } from '../components/business/JobScheduleForm';

export const Quotes: React.FC = () => {
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [editingQuote, setEditingQuote] = useState<{ mode: 'new' | 'edit'; quote: Quote | null } | null>(null);
  const [approvePromptQuote, setApprovePromptQuote] = useState<Quote | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [scheduleAfterApprove, setScheduleAfterApprove] = useState<{
    businessId: string;
    quote: Quote;
    copiedPhotoCount: number;
  } | null>(null);

  const [feedbackModal, setFeedbackModal] = useState<{
    title: string;
    message: string;
    businessId: string;
    clientType: 'business' | 'house';
  } | null>(null);

  useEffect(() => {
    const unsub = watchQuotes((list) => {
      setQuotes(list);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quotes;
    return quotes.filter((item) => {
      return (
        (item.name || '').toLowerCase().includes(q) ||
        (item.suburb || '').toLowerCase().includes(q) ||
        (item.street || '').toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q) ||
        (item.jobDescription || '').toLowerCase().includes(q)
      );
    });
  }, [quotes, search]);

  const handleDelete = async (quote: Quote) => {
    if (deletingId === quote.id) return;
    if (!window.confirm(`Delete quote for "${quote.name}"? This cannot be undone.`)) {
      return;
    }
    try {
      setDeletingId(quote.id);
      await deleteQuote(quote.id);
    } catch (err) {
      console.error('Failed to delete quote:', err);
      alert('Error deleting quote.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmApprove = async (quote: Quote, addToRun: boolean) => {
    if (approvingId) return;
    try {
      setApprovingId(quote.id);
      const { businessId, copiedPhotoCount } = await approveQuote(quote, { status: 'active' });
      setApprovePromptQuote(null);

      const listLabel = quote.clientType === 'house' ? 'Houses' : 'Businesses';
      const photoNote =
        copiedPhotoCount > 0
          ? ` ${copiedPhotoCount} photo${copiedPhotoCount === 1 ? '' : 's'} moved to the client profile.`
          : '';

      if (addToRun) {
        setScheduleAfterApprove({ businessId, quote, copiedPhotoCount });
      } else {
        setFeedbackModal({
          title: 'Quote Approved!',
          message: `"${quote.name}" has been moved to Clients (${listLabel}) and removed from Quotes.${photoNote}`,
          businessId,
          clientType: quote.clientType || 'business',
        });
      }
    } catch (err) {
      console.error('Failed to approve quote:', err);
      alert('Error approving quote. Please try again.');
    } finally {
      setApprovingId(null);
    }
  };

  const formatAddress = (q: Quote): string => {
    return [q.address || q.street, q.suburb].filter(Boolean).join(', ') || 'No address';
  };

  return (
    <div className="container" style={{ paddingBottom: '3rem' }}>
      {/* Header */}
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
          <h2 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0 }}>Quotes</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
            Preliminary list of potential clients before approval.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          style={{ minHeight: '44px', padding: '0.6rem 1.2rem', gap: '0.4rem' }}
          onClick={() => setEditingQuote({ mode: 'new', quote: null })}
        >
          <span>+</span> New Quote
        </button>
      </div>

      {/* Search Bar */}
      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1rem' }}>
        <label
          htmlFor="quotes-search"
          style={{
            display: 'block',
            fontSize: '0.8rem',
            fontWeight: 600,
            color: 'var(--text-muted)',
            marginBottom: '0.25rem',
          }}
        >
          SEARCH QUOTES
        </label>
        <input
          id="quotes-search"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, suburb, address, or description..."
          style={{
            width: '100%',
            padding: '0.6rem 0.85rem',
            borderRadius: '6px',
            border: '1px solid var(--border)',
            fontSize: '0.95rem',
            minHeight: '44px',
          }}
        />
      </div>

      {/* Quotes List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
          Loading quotes...
        </div>
      ) : filteredQuotes.length === 0 ? (
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3rem 1.5rem',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            No quotes found
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem' }}>
            {quotes.length === 0
              ? 'Tap "+ New Quote" to add your first potential client.'
              : 'Try adjusting your search query.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredQuotes.map((q) => {
            const isBusy = approvingId === q.id || deletingId === q.id;
            return (
              <div
                key={q.id}
                className="card"
                style={{
                  margin: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button
                      type="button"
                      onClick={() => setEditingQuote({ mode: 'edit', quote: q })}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontSize: '1.1rem',
                        fontWeight: 700,
                        color: 'var(--primary-dark)',
                        wordBreak: 'break-word',
                        textDecoration: 'underline',
                        textDecorationColor: 'rgba(17, 82, 147, 0.3)',
                        textUnderlineOffset: '3px',
                      }}
                    >
                      {q.name}
                    </button>
                    <div
                      style={{
                        marginTop: '0.25rem',
                        fontSize: '0.9rem',
                        color: 'var(--text-muted)',
                        wordBreak: 'break-word',
                      }}
                    >
                      {formatAddress(q)}
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: '1.2rem',
                      fontWeight: 700,
                      color: 'var(--success)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ${q.price ?? 0}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                    paddingTop: '0.45rem',
                    borderTop: '1px solid #f0f0f0',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-success"
                    disabled={isBusy}
                    style={{ minHeight: '38px', padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                    onClick={() => setApprovePromptQuote(q)}
                  >
                    {approvingId === q.id ? 'Approving...' : 'Quote Approved'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={isBusy}
                    style={{ minHeight: '38px', padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
                    onClick={() => handleDelete(q)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / View / Edit Quote Modal */}
      {editingQuote && (
        <QuoteModal
          quote={editingQuote.quote}
          onClose={() => setEditingQuote(null)}
        />
      )}

      {/* Approval Confirmation Modal */}
      {approvePromptQuote && (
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
          onClick={() => !approvingId && setApprovePromptQuote(null)}
        >
          <div
            className="card"
            style={{
              maxWidth: '460px',
              width: '100%',
              backgroundColor: 'white',
              margin: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '1.25rem', margin: 0 }}>Approve Quote</h3>
            <p style={{ margin: 0, color: 'var(--text)', fontSize: '0.95rem' }}>
              Would you like to add <strong>{approvePromptQuote.name}</strong> to a run?
            </p>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Either way, this client (and any attached photos) will be moved to{' '}
              <strong>
                Clients → {approvePromptQuote.clientType === 'house' ? 'Houses' : 'Businesses'}
              </strong>{' '}
              and removed from Quotes.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-success btn-block"
                disabled={Boolean(approvingId)}
                style={{ minHeight: '44px' }}
                onClick={() => handleConfirmApprove(approvePromptQuote, true)}
              >
                {approvingId === approvePromptQuote.id
                  ? 'Moving client...'
                  : 'Yes, Add to a Run'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={Boolean(approvingId)}
                style={{ minHeight: '44px' }}
                onClick={() => handleConfirmApprove(approvePromptQuote, false)}
              >
                No, Just Move to Clients
              </button>
              <button
                type="button"
                disabled={Boolean(approvingId)}
                onClick={() => setApprovePromptQuote(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontWeight: 600,
                  padding: '0.45rem',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Approval Run Scheduler Modal */}
      {scheduleAfterApprove && (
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
          >
            <h3 style={{ marginBottom: '0.25rem', fontSize: '1.2rem' }}>
              Add to a Run – {scheduleAfterApprove.quote.name}
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              This client has been moved to Clients. Choose which round(s) to schedule below.
            </p>
            <JobScheduleForm
              businessId={scheduleAfterApprove.businessId}
              defaultGroup={scheduleAfterApprove.quote.suburb || ''}
              defaultJobDescription={scheduleAfterApprove.quote.jobDescription || ''}
              defaultPrice={scheduleAfterApprove.quote.price}
              onSaved={() => {
                const { businessId, quote, copiedPhotoCount } = scheduleAfterApprove;
                const listLabel = quote.clientType === 'house' ? 'Houses' : 'Businesses';
                const photoNote =
                  copiedPhotoCount > 0
                    ? ` ${copiedPhotoCount} photo${copiedPhotoCount === 1 ? '' : 's'} moved to the client profile.`
                    : '';
                setScheduleAfterApprove(null);
                setFeedbackModal({
                  title: 'Client Added & Scheduled!',
                  message: `"${quote.name}" has been moved to Clients (${listLabel}) and added to the selected run(s).${photoNote}`,
                  businessId,
                  clientType: quote.clientType || 'business',
                });
              }}
              onCancel={() => {
                const { businessId, quote, copiedPhotoCount } = scheduleAfterApprove;
                const listLabel = quote.clientType === 'house' ? 'Houses' : 'Businesses';
                const photoNote =
                  copiedPhotoCount > 0
                    ? ` ${copiedPhotoCount} photo${copiedPhotoCount === 1 ? '' : 's'} moved to the client profile.`
                    : '';
                setScheduleAfterApprove(null);
                setFeedbackModal({
                  title: 'Moved to Clients',
                  message: `"${quote.name}" has been moved to Clients (${listLabel}) without being added to a run.${photoNote} You can schedule it later from the client profile.`,
                  businessId,
                  clientType: quote.clientType || 'business',
                });
              }}
            />
          </div>
        </div>
      )}

      {/* Feedback Pop-up Modal */}
      {feedbackModal && (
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
            zIndex: 1050,
          }}
          onClick={() => setFeedbackModal(null)}
        >
          <div
            className="card"
            style={{
              maxWidth: '440px',
              width: '100%',
              backgroundColor: 'white',
              margin: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '1.25rem', margin: 0, color: 'var(--success)' }}>
              {feedbackModal.title}
            </h3>
            <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text)' }}>
              {feedbackModal.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '40px' }}
                onClick={() => {
                  const path =
                    feedbackModal.clientType === 'house'
                      ? `/houses/${feedbackModal.businessId}`
                      : `/businesses/${feedbackModal.businessId}`;
                  setFeedbackModal(null);
                  navigate(path);
                }}
              >
                Open Client Profile →
              </button>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '40px' }}
                onClick={() => setFeedbackModal(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
