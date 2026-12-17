import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { auth } from '../firebase';
import { useCurrentUser } from '../context/UserContext';
import {
  addNote,
  DEFAULT_INVOICE_PROFILE,
  deleteDay,
  isEmailSendingActive,
  saveBusiness,
  setBanked,
  setDayClosed,
  setVisitPaidWithSync,
  shouldPromptSendReceiptAfterEmailAdded,
  syncNotesForVisit,
  updateDayContractorMeta,
  updateJobLastDoneDate,
  updateNote,
  updateVisit,
  watchAllRoundEntries,
  watchBusinesses,
  watchDay,
  watchNotesForDay,
  watchVisits,
} from '../data/api';
import {
  planDayEmails,
  resendVisitEmail,
  sendVisitEmailIfEligible,
  viewVisitPdf,
} from '../data/email';
import { parseEmails } from '../lib/documents';
import { exportDayToExcel } from '../lib/export';
import {
  findMatchingReboundingJobs,
  ReboundingJobMatch,
  ROUND_NAMES,
  sortVisitsByRoundOrder,
} from '../lib/rounds';
import { dayTotals } from '../lib/totals';
import {
  canUserAccessDay,
  formatUserDisplayName,
  isSoloAdminMode,
  isUserAdmin,
  resolveDayContractorEmail,
  resolveDayContractorName,
  resolveDayShare,
} from '../lib/users';
import {
  appendEditHistory,
  appendUniqueNoteLine,
  computeSummaryCounts,
  describeVisitChanges,
  formatLongDate,
  formatShortTime,
  getVisitNoteText,
  getVisitSummaryTier,
  isPriceChanged,
  isVisitFollowUp,
  isVisitUnpaid,
  matchesSummaryFilter,
  NOT_DONE_REASON_LABELS,
  priceDiff,
  SummaryFilter,
} from '../lib/visitSummary';
import { Business, Day, Note, NotDoneReason, PaymentType, RoundEntry, Visit } from '../types';
import { ReboundUpdateModal } from '../components/run/ReboundUpdateModal';
import { SendEmailsModal } from '../components/run/SendEmailsModal';
import { SendReceiptPromptModal } from '../components/run/SendReceiptPromptModal';
import { VisitDetailModal } from '../components/run/VisitDetailModal';
import '../components/run/run.css';

interface SummaryLocationState {
  from?: string;
  justFinished?: boolean;
}

interface SummaryShopRowProps {
  visit: Visit;
  displayOrder: number;
  business?: Business;
  linkedNote?: Note;
  jobDescription?: string;
  isResendingEmail: boolean;
  isEditingNote: boolean;
  isTelemetryExpanded: boolean;
  onStartEditNote: (visitId: string) => void;
  onCancelEditNote: () => void;
  onSaveInlineNote: (visit: Visit, noteText: string, followUp: boolean) => Promise<void>;
  onToggleFollowUp: (visit: Visit) => Promise<void>;
  onOpenEditModal: (visit: Visit) => void;
  onToggleTelemetry: (visitId: string) => void;
  onViewPdf: (visit: Visit) => void;
  onResendEmail: (visit: Visit) => void;
  onAddEmail: (visit: Visit, business?: Business) => void;
  onTogglePaid?: (visit: Visit, nextPaid: boolean) => Promise<void>;
}

const SummaryShopRow: React.FC<SummaryShopRowProps> = ({
  visit,
  displayOrder,
  business,
  linkedNote,
  jobDescription,
  isResendingEmail,
  isEditingNote,
  isTelemetryExpanded,
  onStartEditNote,
  onCancelEditNote,
  onSaveInlineNote,
  onToggleFollowUp,
  onOpenEditModal,
  onToggleTelemetry,
  onViewPdf,
  onResendEmail,
  onAddEmail,
  onTogglePaid,
}) => {
  const { settings } = useCurrentUser();
  const tier = getVisitSummaryTier(visit, linkedNote);
  const priceChanged = isPriceChanged(visit);
  const diff = priceDiff(visit);
  const amount = typeof visit.amount === 'number' ? visit.amount : visit.price;
  const unpaid = isVisitUnpaid(visit);
  const noteText = getVisitNoteText(visit, linkedNote);
  const hasNote = noteText.length > 0;
  const followUp = isVisitFollowUp(visit, linkedNote);

  const [draftNote, setDraftNote] = useState(noteText);
  const [draftFollowUp, setDraftFollowUp] = useState(followUp);
  const [savingNote, setSavingNote] = useState(false);
  const [togglingFollowUp, setTogglingFollowUp] = useState(false);
  const [togglingPaid, setTogglingPaid] = useState(false);

  useEffect(() => {
    if (isEditingNote) {
      setDraftNote(noteText);
      setDraftFollowUp(followUp);
    }
  }, [isEditingNote, visit.id, noteText, followUp]);

  const hasEmail = Boolean(business?.email?.trim() || visit.emailTo?.trim());
  const emailSending = isResendingEmail || isEmailSendingActive(visit);
  const emailSent = visit.emailStatus === 'sent';
  const emailError = visit.emailStatus === 'error';
  const descLabel = (visit.jobDescription || jobDescription || '').trim();
  const noteAuthorRaw = visit.noteAuthor || linkedNote?.author || visit.updatedBy || 'Field';
  const noteAuthorName = formatUserDisplayName(noteAuthorRaw, settings);
  const noteEditedByName =
    linkedNote?.updatedBy && linkedNote?.updatedAt
      ? formatUserDisplayName(linkedNote.updatedBy, settings)
      : undefined;
  const noteEditedAt =
    linkedNote?.updatedBy && linkedNote?.updatedAt ? linkedNote.updatedAt : undefined;

  const history = visit.editHistory || [];
  const latestEdit = history.length > 0 ? history[history.length - 1] : undefined;
  const hasTelemetry = history.length > 0 || Boolean(visit.lastModifiedBy);

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      await onSaveInlineNote(visit, draftNote.trim(), draftFollowUp);
    } finally {
      setSavingNote(false);
    }
  };

  const handleFollowUpClick = async () => {
    setTogglingFollowUp(true);
    try {
      await onToggleFollowUp(visit);
    } finally {
      setTogglingFollowUp(false);
    }
  };

  const handlePaidClick = async (nextPaid: boolean) => {
    if (!onTogglePaid) return;
    setTogglingPaid(true);
    try {
      await onTogglePaid(visit, nextPaid);
    } finally {
      setTogglingPaid(false);
    }
  };

  return (
    <article className={`summary-shop-row tier-${tier}`}>
      <div className="shop-row-main">
        <div className="shop-row-left">
          <div className="shop-title-line">
            <span className="shop-order-num">#{displayOrder}</span>
            {visit.status === 'done' && <span className="shop-status-pill done">✓ Done</span>}
            {visit.status === 'notDone' && (
              <span className="shop-status-pill notDone">
                ✕ Not Done —{' '}
                {visit.notDoneReason ? NOT_DONE_REASON_LABELS[visit.notDoneReason] : 'Not Done'}
              </span>
            )}
            {visit.status === 'pending' && (
              <span className="shop-status-pill pending">⏳ Pending (Untouched)</span>
            )}
            <span className="shop-name">{visit.name}</span>
            {business?.suburb && <span className="shop-suburb">({business.suburb})</span>}
            {visit.isExtra && <span className="badge badge-extra">EXTRA</span>}
          </div>

          {(visit.group || descLabel) && (
            <div className="shop-meta-line">
              {visit.group && <span className="shop-group-chip">{visit.group}</span>}
              {descLabel && <span>{descLabel}</span>}
            </div>
          )}

          <div className="shop-badges-line">
            <span className={`badge badge-${visit.payment || 'cash'}`}>
              {(visit.payment || 'cash').toUpperCase()}
            </span>

            {unpaid && (
              <>
                <span
                  className="badge"
                  style={{
                    background: '#fef3c7',
                    color: '#92400e',
                    border: '1px solid #fde68a',
                    fontWeight: 700,
                  }}
                  title="Marked as Unpaid (shown in Pending tab if flagged)"
                >
                  ⚠️ UNPAID
                </span>
                {visit.status === 'done' && onTogglePaid && (
                  <button
                    type="button"
                    className="shop-mini-btn"
                    style={{
                      background: '#16a34a',
                      color: '#ffffff',
                      borderColor: '#16a34a',
                    }}
                    disabled={togglingPaid}
                    onClick={() => handlePaidClick(true)}
                    title="Mark this job as Paid (syncs with Pending & Clean History)"
                  >
                    {togglingPaid ? 'Saving...' : '✓ Mark Paid'}
                  </button>
                )}
              </>
            )}

            {!unpaid &&
              visit.status === 'done' &&
              visit.paid &&
              (visit.payment !== 'cash' || Boolean(visit.solvedAt)) && (
                <>
                  <span
                    className="badge"
                    style={{
                      background: '#dcfce7',
                      color: '#15803d',
                      border: '1px solid #86efac',
                    }}
                    title={visit.paidAt ? `Paid on ${new Date(visit.paidAt).toLocaleDateString()}` : 'Paid'}
                  >
                    ✓ PAID
                  </span>
                  {onTogglePaid && (
                    <button
                      type="button"
                      className="shop-mini-btn"
                      disabled={togglingPaid}
                      onClick={() => handlePaidClick(false)}
                      title="Mark as Unpaid (syncs with Pending & Clean History)"
                    >
                      {togglingPaid ? 'Saving...' : 'Mark Unpaid'}
                    </button>
                  )}
                </>
              )}

            {visit.status === 'done' && (
              <>
                {visit.docNumber && (
                  <button
                    type="button"
                    className="shop-doc-btn"
                    onClick={() => onViewPdf(visit)}
                    title="Click to view PDF receipt/invoice"
                  >
                    {visit.docNumber} 📄
                  </button>
                )}

                {emailSending ? (
                  <span
                    className="badge"
                    style={{ background: '#fef3c7', color: '#92400e' }}
                    title="Sending email in progress..."
                  >
                    ⏳ Sending Email...
                  </span>
                ) : emailSent ? (
                  <span
                    className="badge"
                    style={{ background: '#dcfce7', color: '#15803d' }}
                    title={`Sent to: ${visit.emailTo || business?.email || ''}`}
                  >
                    ✓ Emailed
                  </span>
                ) : emailError ? (
                  <>
                    <span
                      className="badge"
                      style={{ background: '#fee2e2', color: '#b91c1c' }}
                      title={visit.emailError || 'Failed to send email'}
                    >
                      ❌ Email Failed
                    </span>
                    {hasEmail && (
                      <button
                        type="button"
                        className="shop-mini-btn"
                        disabled={emailSending}
                        onClick={() => onResendEmail(visit)}
                      >
                        {emailSending ? 'Sending...' : '↻ Retry'}
                      </button>
                    )}
                  </>
                ) : hasEmail ? (
                  <>
                    <span className="badge" style={{ background: '#f1f5f9', color: '#475569' }}>
                      ⏳ Email Pending
                    </span>
                    <button
                      type="button"
                      className="shop-mini-btn"
                      disabled={emailSending}
                      onClick={() => onResendEmail(visit)}
                    >
                      {emailSending ? 'Sending...' : '✉ Send'}
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      className="badge"
                      style={{
                        background: '#fffbeb',
                        color: '#b45309',
                        border: '1px solid #fde68a',
                      }}
                    >
                      ⚠ No Email
                    </span>
                    <button
                      type="button"
                      className="shop-mini-btn"
                      onClick={() => onAddEmail(visit, business)}
                    >
                      + Email
                    </button>
                  </>
                )}

                {emailSent && !emailSending && hasEmail && (
                  <button
                    type="button"
                    className="shop-mini-btn"
                    disabled={emailSending}
                    onClick={() => onResendEmail(visit)}
                    title="Resend receipt or invoice email"
                  >
                    {emailSending ? 'Sending...' : 'Resend'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="shop-row-right">
          <div className="shop-price-box">
            {visit.status === 'done' ? (
              priceChanged ? (
                <>
                  <div className="shop-price-line">
                    <span className="price-base-strike">${visit.price.toFixed(2)}</span>
                    <span className="price-charged-val">${amount.toFixed(2)}</span>
                  </div>
                  <span className={`price-diff-badge ${diff > 0 ? 'up' : 'down'}`}>
                    {diff > 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)} vs default
                  </span>
                </>
              ) : (
                <>
                  <div className="price-charged-val">${amount.toFixed(2)}</div>
                  <div className="price-default-caption">Default price</div>
                </>
              )
            ) : (
              <>
                <div className="price-charged-val" style={{ color: '#64748b', fontSize: '0.96rem' }}>
                  ${visit.price.toFixed(2)}
                </div>
                <div className="price-default-caption">Scheduled</div>
              </>
            )}
          </div>

          <div className="shop-row-actions">
            {!hasNote && !isEditingNote && (
              <button
                type="button"
                className="shop-mini-btn"
                onClick={() => onStartEditNote(visit.id)}
              >
                + Note
              </button>
            )}
            <button
              type="button"
              className="shop-edit-btn"
              onClick={() => onOpenEditModal(visit)}
            >
              ✎ Edit
            </button>
          </div>
        </div>
      </div>

      {isEditingNote ? (
        <div className="shop-note-editor">
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
            Edit Note for {visit.name}
          </div>
          <textarea
            className="shop-note-textarea"
            rows={2}
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder="Enter contractor or admin note (leave empty to clear)..."
            autoFocus
          />
          <div className="shop-note-editor-footer">
            <label className="shop-followup-checkbox">
              <input
                type="checkbox"
                checked={draftFollowUp}
                onChange={(e) => setDraftFollowUp(e.target.checked)}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              <span>🚩 Flag for Follow-up (Pending &amp; Notes)</span>
            </label>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button
                type="button"
                className="shop-mini-btn"
                onClick={onCancelEditNote}
                disabled={savingNote}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-success"
                style={{ minHeight: '30px', padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}
                onClick={handleSaveNote}
                disabled={savingNote}
              >
                {savingNote ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </div>
        </div>
      ) : hasNote ? (
        <div className="shop-note-box">
          <div className="shop-note-top">
            <div className="shop-note-text">
              <strong style={{ color: '#475569', marginRight: '0.35rem' }}>💬 Note:</strong>
              {noteText}
            </div>
            <div className="shop-note-actions">
              {followUp ? (
                <span
                  className="badge"
                  style={{
                    background: '#ffedd5',
                    color: '#9a3412',
                    border: '1px solid #fdba74',
                  }}
                >
                  🚩 Follow-up
                </span>
              ) : visit.followUp && linkedNote?.resolved ? (
                <span
                  className="badge"
                  style={{
                    background: '#dcfce7',
                    color: '#166534',
                    border: '1px solid #bbf7d0',
                  }}
                >
                  ✓ Resolved
                </span>
              ) : null}
              <button
                type="button"
                className={`shop-followup-btn ${followUp ? 'active' : ''}`}
                disabled={togglingFollowUp}
                onClick={handleFollowUpClick}
                title="Toggle follow-up status (syncs directly to Pending & Notes tabs)"
              >
                {togglingFollowUp
                  ? 'Saving...'
                  : followUp
                    ? '🚩 Follow-up On'
                    : '🚩 Mark Follow-up'}
              </button>
              <button
                type="button"
                className="shop-mini-btn"
                onClick={() => onStartEditNote(visit.id)}
              >
                Edit
              </button>
            </div>
          </div>
          <div className="shop-note-meta">
            <span>
              By <strong>{noteAuthorName}</strong>
            </span>
            {noteEditedByName && (
              <>
                <span>•</span>
                <span className="shop-note-edited">
                  Edited by {noteEditedByName}
                  {noteEditedAt ? ` · ${formatShortTime(noteEditedAt)}` : ''}
                </span>
              </>
            )}
          </div>
        </div>
      ) : null}

      {hasTelemetry && (
        <div className="shop-telemetry-bar">
          <button
            type="button"
            className="shop-telemetry-toggle"
            onClick={() => onToggleTelemetry(visit.id)}
          >
            <span>
              ✎ Modified by{' '}
              <strong>
                {formatUserDisplayName(latestEdit?.by || visit.lastModifiedBy, settings)}
              </strong>
              {(latestEdit?.at || visit.lastModifiedAt) &&
                ` · ${formatShortTime(latestEdit?.at || visit.lastModifiedAt)}`}
            </span>
            {history.length > 0 && (
              <span className="shop-telemetry-count">
                {history.length} {history.length === 1 ? 'edit' : 'edits'}
              </span>
            )}
            <span>{isTelemetryExpanded ? '▴' : '▾'}</span>
          </button>

          {isTelemetryExpanded && history.length > 0 && (
            <div className="shop-telemetry-list">
              {[...history].reverse().map((entry, idx) => (
                <div key={`${entry.at}_${idx}`}>
                  <strong>{formatShortTime(entry.at)}</strong> ·{' '}
                  <span style={{ color: '#0f172a', fontWeight: 600 }}>
                    {formatUserDisplayName(entry.by, settings)}
                  </span>{' '}
                  · <span>{entry.changes.join(', ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
};

export const DaySummary: React.FC = () => {
  const { dayId } = useParams<{ dayId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as SummaryLocationState | null) || null;
  const fromSource = locationState?.from;
  const cameFromMonthly = fromSource === 'monthly';

  const { email, isAdmin, settings } = useCurrentUser();

  const [justFinishedBanner, setJustFinishedBanner] = useState<boolean>(
    Boolean(locationState?.justFinished)
  );
  const [day, setDay] = useState<Day | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [allEntries, setAllEntries] = useState<RoundEntry[]>([]);
  const [dayNotes, setDayNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [, setDeleting] = useState<boolean>(false);
  const [showEmailModal, setShowEmailModal] = useState<boolean>(false);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [resendingVisitId, setResendingVisitId] = useState<string | null>(null);
  const [reboundPrompt, setReboundPrompt] = useState<{
    visit: Visit;
    matches: ReboundingJobMatch[];
  } | null>(null);
  const [sendReceiptPrompt, setSendReceiptPrompt] = useState<{
    visit: Visit;
    business?: Business;
    recipientEmail: string;
  } | null>(null);

  const [filter, setFilter] = useState<SummaryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [editingNoteVisitId, setEditingNoteVisitId] = useState<string | null>(null);
  const [expandedTelemetryIds, setExpandedTelemetryIds] = useState<Set<string>>(new Set());

  const [emailPanelOpen, setEmailPanelOpen] = useState<boolean>(false);
  const [bankPanelOpen, setBankPanelOpen] = useState<boolean>(false);

  const [editingGeneralNoteId, setEditingGeneralNoteId] = useState<string | null>(null);
  const [generalNoteDraft, setGeneralNoteDraft] = useState<string>('');
  const [generalNoteFollowUp, setGeneralNoteFollowUp] = useState<boolean>(false);
  const [savingGeneralNote, setSavingGeneralNote] = useState<boolean>(false);

  const [bankedInput, setBankedInput] = useState<string>('');
  const [bankedNoteInput, setBankedNoteInput] = useState<string>('');
  const [savingBanked, setSavingBanked] = useState<boolean>(false);
  const [bankedSaveMessage, setBankedSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubBiz = watchBusinesses(setBusinesses);
    const unsubEntries = watchAllRoundEntries(setAllEntries);
    return () => {
      unsubBiz();
      unsubEntries();
    };
  }, []);

  useEffect(() => {
    if (!dayId) return;
    setLoading(true);
    const unsubDay = watchDay(dayId, (d) => {
      setDay(d);
      if (d?.bankedAmount !== undefined) {
        setBankedInput(String(d.bankedAmount));
      } else {
        setBankedInput('');
      }
      setBankedNoteInput(d?.bankedNote || '');
      setLoading(false);
    });
    const unsubVisits = watchVisits(dayId, (vList) => {
      setVisits(vList);
    });
    const unsubNotes = watchNotesForDay(dayId, (nList) => {
      setDayNotes(nList);
    });
    return () => {
      unsubDay();
      unsubVisits();
      unsubNotes();
    };
  }, [dayId]);

  const businessMap = useMemo(() => {
    const map = new Map<string, Business>();
    businesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [businesses]);

  const roundEntriesForDay = useMemo(() => {
    if (!day?.roundId) return [];
    return allEntries.filter((e) => e.roundId === day.roundId);
  }, [allEntries, day?.roundId]);

  const orderedVisits = useMemo(() => {
    return sortVisitsByRoundOrder(visits, roundEntriesForDay, allEntries);
  }, [visits, roundEntriesForDay, allEntries]);

  const { notesByVisitId, generalDayNotes } = useMemo(() => {
    const byVisit = new Map<string, Note>();
    const byId = new Map<string, Note>();
    dayNotes.forEach((n) => byId.set(n.id, n));

    const visitIds = new Set(orderedVisits.map((v) => v.id));
    const claimedNoteIds = new Set<string>();

    for (const v of orderedVisits) {
      if (v.noteId && byId.has(v.noteId)) {
        const linked = byId.get(v.noteId)!;
        byVisit.set(v.id, linked);
        claimedNoteIds.add(linked.id);
      }
    }

    for (const n of dayNotes) {
      if (n.visitId && visitIds.has(n.visitId) && !byVisit.has(n.visitId)) {
        byVisit.set(n.visitId, n);
        claimedNoteIds.add(n.id);
      }
    }

    const general = dayNotes.filter(
      (n) => !claimedNoteIds.has(n.id) && !(n.visitId && visitIds.has(n.visitId)) && n.text?.trim()
    );

    return { notesByVisitId: byVisit, generalDayNotes: general };
  }, [dayNotes, orderedVisits]);

  const soloMode = useMemo(() => isSoloAdminMode(settings), [settings]);
  const ownerEmail = resolveDayContractorEmail(day, settings);
  const ownerIsAdmin = useMemo(() => isUserAdmin(ownerEmail, settings), [day, settings, ownerEmail]);
  const effectiveShare = useMemo(() => resolveDayShare(day, settings), [day, settings]);
  const contractorDisplayName = useMemo(() => resolveDayContractorName(day, settings), [day, settings]);

  const totals = useMemo(() => {
    return dayTotals(orderedVisits, effectiveShare, day?.bankedAmount);
  }, [orderedVisits, effectiveShare, day?.bankedAmount]);

  const counts = useMemo(
    () => computeSummaryCounts(orderedVisits, notesByVisitId),
    [orderedVisits, notesByVisitId]
  );

  const invoiceProfile = useMemo(() => {
    if (settings?.invoiceProfile) {
      return { ...DEFAULT_INVOICE_PROFILE, ...settings.invoiceProfile };
    }
    return DEFAULT_INVOICE_PROFILE;
  }, [settings]);

  const emailPlan = useMemo(() => planDayEmails(orderedVisits, businessMap), [orderedVisits, businessMap]);
  const doneBillableVisits = useMemo(
    () => orderedVisits.filter((v) => v.status === 'done' && (typeof v.amount === 'number' ? v.amount : v.price) > 0),
    [orderedVisits]
  );
  const pendingEmailVisits = useMemo(
    () => doneBillableVisits.filter((v) => v.emailStatus !== 'sent'),
    [doneBillableVisits]
  );

  const filteredVisits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedVisits.filter((v) => {
      const linkedNote = notesByVisitId.get(v.id);
      if (!matchesSummaryFilter(v, filter, linkedNote)) return false;
      if (!q) return true;
      const bus = v.businessId ? businessMap.get(v.businessId) : undefined;
      const noteText = getVisitNoteText(v, linkedNote).toLowerCase();
      return (
        v.name.toLowerCase().includes(q) ||
        (bus?.suburb || '').toLowerCase().includes(q) ||
        (v.group || '').toLowerCase().includes(q) ||
        (v.docNumber || '').toLowerCase().includes(q) ||
        noteText.includes(q)
      );
    });
  }, [orderedVisits, notesByVisitId, filter, searchQuery, businessMap]);

  const actorEmail = auth.currentUser?.email || 'system';

  const getJobDescription = (v: Visit): string => {
    if (v.jobDescription?.trim()) return v.jobDescription.trim();
    if (v.roundEntryId) {
      const entry = allEntries.find((e) => e.id === v.roundEntryId);
      if (entry?.jobDescription?.trim()) return entry.jobDescription.trim();
    }
    return '';
  };

  const applySummaryEdit = async (v: Visit, patch: Partial<Visit>) => {
    if (!dayId || !day) return;
    const linkedNote = notesByVisitId.get(v.id);
    const changes = describeVisitChanges(v, patch, linkedNote);
    const now = Date.now();
    const nextNoteText = 'note' in patch ? (patch.note ?? '').trim() : getVisitNoteText(v, linkedNote);
    const nextFollowUp = patch.followUp !== undefined ? Boolean(patch.followUp) : Boolean(v.followUp);
    let noteId = v.noteId || linkedNote?.id;

    if ('note' in patch || patch.followUp !== undefined) {
      if (noteId) {
        await syncNotesForVisit({
          visitId: v.id,
          noteId,
          patch: {
            text: nextNoteText,
            followUp: nextFollowUp,
            resolved: !nextFollowUp,
          },
        });
      } else if (nextNoteText || nextFollowUp) {
        noteId = await addNote({
          businessId: v.businessId || '',
          dayId: day.id,
          visitId: v.id,
          date: day.date,
          text: nextNoteText || `Follow-up flagged for ${v.name}`,
          followUp: nextFollowUp,
          author: v.noteAuthor || v.updatedBy || actorEmail,
        });
      }
    }

    const clearedFollowUp = isVisitFollowUp(v, linkedNote) && patch.followUp === false;
    const fullPatch: Partial<Visit> = {
      ...patch,
      ...(noteId && noteId !== v.noteId ? { noteId } : {}),
    };

    if (!v.noteAuthor && nextNoteText) {
      fullPatch.noteAuthor = v.updatedBy || actorEmail;
    }

    if (nextFollowUp) {
      fullPatch.solvedAt = undefined;
    } else if (clearedFollowUp) {
      fullPatch.solvedAt = now;
      if (v.solvedFromUnpaid === undefined && isVisitUnpaid(v)) {
        fullPatch.solvedFromUnpaid = true;
      }
    }

    if (changes.length > 0) {
      fullPatch.lastModifiedBy = actorEmail;
      fullPatch.lastModifiedAt = now;
      fullPatch.editHistory = appendEditHistory(v.editHistory, {
        at: now,
        by: actorEmail,
        source: 'summary',
        changes,
      });
    }

    const isTransitioningToDone = v.status !== 'done' && fullPatch.status === 'done';
    const isRevertingFromDone =
      v.status === 'done' && Boolean(fullPatch.status) && fullPatch.status !== 'done';

    await updateVisit(day.id, v.id, fullPatch, {
      existingVisit: v,
      dayDate: day.date,
      syncLastDoneDate: v.isExtra ? (isRevertingFromDone ? Boolean(v.reboundUpdated) : false) : true,
    });

    if (v.isExtra && isTransitioningToDone && !v.reboundUpdated) {
      const updatedForMatch: Visit = {
        ...v,
        ...fullPatch,
        status: 'done',
      };
      const matches = findMatchingReboundingJobs({
        visit: updatedForMatch,
        visitDate: day.date,
        businesses,
        allEntries,
      });
      if (matches.length > 0) {
        setReboundPrompt({ visit: updatedForMatch, matches });
      }
    }
  };

  const handleConfirmReboundUpdate = async (match: ReboundingJobMatch) => {
    if (!dayId || !day || !reboundPrompt) return;
    await updateJobLastDoneDate(match.representativeEntryId, day.date);
    await updateVisit(
      dayId,
      reboundPrompt.visit.id,
      {
        reboundUpdated: true,
        prevLastDoneDate: match.currentLastDoneDate,
        roundEntryId: match.representativeEntryId,
        businessId: match.business.id,
        ...(match.job.jobId ? { jobId: match.job.jobId } : {}),
        ...(match.frequency ? { frequency: match.frequency } : {}),
      },
      {
        existingVisit: reboundPrompt.visit,
        dayDate: day.date,
        syncLastDoneDate: false,
      }
    );
    setReboundPrompt(null);
  };

  const handleTogglePaid = async (v: Visit, nextPaid: boolean) => {
    if (!day) return;
    try {
      await setVisitPaidWithSync(day.id, v, nextPaid, 'summary');
    } catch (err: unknown) {
      console.error('Failed to update paid status:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating payment status: ${message || err}`);
    }
  };

  const handleSaveInlineNote = async (v: Visit, noteText: string, followUp: boolean) => {
    try {
      await applySummaryEdit(v, {
        note: noteText || undefined,
        followUp,
      });
      setEditingNoteVisitId(null);
    } catch (err: unknown) {
      console.error('Failed to save note:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error saving note: ${message || err}`);
    }
  };

  const handleToggleFollowUp = async (v: Visit) => {
    const linkedNote = notesByVisitId.get(v.id);
    const current = Boolean(v.followUp) || Boolean(linkedNote?.followUp && !linkedNote?.resolved);
    try {
      await applySummaryEdit(v, { followUp: !current });
    } catch (err: unknown) {
      console.error('Failed to toggle follow-up:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating follow-up: ${message || err}`);
    }
  };

  const handleSaveModalVisit = async (patch: {
    amount: number;
    payment: PaymentType;
    status: 'pending' | 'done' | 'notDone';
    notDoneReason?: NotDoneReason;
    note?: string;
    followUp?: boolean;
    saveToPermanentNotes?: boolean;
    paid?: boolean;
    unpaid?: boolean;
  }) => {
    if (!editingVisit) return;
    const current = orderedVisits.find((v) => v.id === editingVisit.id) || editingVisit;
    const resolvedPaidAt = patch.paid ? current.paidAt || Date.now() : undefined;

    await applySummaryEdit(current, {
      amount: patch.amount,
      payment: patch.payment,
      status: patch.status,
      notDoneReason: patch.notDoneReason,
      note: patch.note,
      followUp: patch.followUp,
      paid: patch.paid,
      unpaid: patch.unpaid,
      paidAt: resolvedPaidAt,
    });

    if (patch.saveToPermanentNotes && patch.note?.trim() && current.businessId) {
      const bus = businessMap.get(current.businessId);
      if (bus) {
        const nextPermanentNotes = appendUniqueNoteLine(bus.permanentNotes, patch.note);
        if (nextPermanentNotes !== (bus.permanentNotes || '').trim()) {
          await saveBusiness({
            id: bus.id,
            name: bus.name,
            permanentNotes: nextPermanentNotes,
          });
        }
      }
    }
  };

  const handleViewPdf = async (v: Visit) => {
    if (!day) return;
    try {
      const bus = v.businessId ? businessMap.get(v.businessId) : undefined;
      await viewVisitPdf(day.date, v, bus, invoiceProfile);
    } catch (err: unknown) {
      console.error('Failed to open PDF:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error opening PDF: ${message || err}`);
    }
  };

  const handleEditEmail = async (v: Visit, business?: Business) => {
    const liveVisit = visits.find((item) => item.id === v.id) || v;
    const bizId = liveVisit.businessId || business?.id;
    if (!bizId) {
      if (!dayId) return;
      const previousEmail = liveVisit.emailTo?.trim() || '';
      const input = window.prompt(
        `Enter email address for extra job "${liveVisit.name}":`,
        previousEmail
      );
      if (input === null) return;
      const trimmed = input.trim();
      if (trimmed && parseEmails(trimmed).length === 0) {
        alert('Please enter a valid email address.');
        return;
      }
      try {
        await updateVisit(dayId, liveVisit.id, { emailTo: trimmed });
        if (
          shouldPromptSendReceiptAfterEmailAdded({
            dayClosed: Boolean(day?.closed),
            previousEmail,
            newEmail: trimmed,
            visit: liveVisit,
          })
        ) {
          const updatedVisit: Visit = { ...liveVisit, emailTo: trimmed };
          setSendReceiptPrompt({
            visit: updatedVisit,
            recipientEmail: trimmed,
          });
        }
      } catch (err: unknown) {
        console.error('Failed to update email:', err);
        const message = err instanceof Error ? err.message : String(err);
        alert(`Error updating email: ${message || err}`);
      }
      return;
    }

    const existingBiz = business || businessMap.get(bizId);
    const previousEmail = existingBiz?.email?.trim() || liveVisit.emailTo?.trim() || '';
    const input = window.prompt(
      `Enter email address for "${liveVisit.name}" (for receipts & invoices):\n(Separate multiple emails with commas)`,
      existingBiz?.email || ''
    );
    if (input === null) return;
    const trimmed = input.trim();
    if (trimmed && parseEmails(trimmed).length === 0) {
      alert('Please enter a valid email address.');
      return;
    }

    try {
      await saveBusiness({
        id: bizId,
        name: existingBiz?.name || liveVisit.name,
        email: trimmed,
      });
      if (
        shouldPromptSendReceiptAfterEmailAdded({
          dayClosed: Boolean(day?.closed),
          previousEmail,
          newEmail: trimmed,
          visit: liveVisit,
        })
      ) {
        const updatedBusiness: Business = existingBiz
          ? { ...existingBiz, email: trimmed }
          : {
              id: bizId,
              name: liveVisit.name,
              suburb: '',
              email: trimmed,
              defaultPayment: liveVisit.payment || 'cash',
              status: 'active',
              updatedAt: Date.now(),
              updatedBy: actorEmail,
            };
        setSendReceiptPrompt({
          visit: liveVisit,
          business: updatedBusiness,
          recipientEmail: trimmed,
        });
      }
    } catch (err: unknown) {
      console.error('Failed to update email:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating email: ${message || err}`);
    }
  };

  const handleResendEmail = async (v: Visit, skipConfirm = false) => {
    if (!day) return;
    if (isEmailSendingActive(v) || resendingVisitId === v.id) {
      return;
    }
    const bus = v.businessId ? businessMap.get(v.businessId) : undefined;
    const fallbackEmail = v.emailTo?.trim();
    const targetBus: Business | undefined = bus
      ? bus.email?.trim()
        ? bus
        : fallbackEmail
          ? { ...bus, email: fallbackEmail }
          : bus
      : fallbackEmail
        ? {
            id: v.businessId || 'extra',
            name: v.name,
            suburb: '',
            email: fallbackEmail,
            defaultPayment: v.payment || 'cash',
            status: 'active',
            updatedAt: v.updatedAt || 0,
            updatedBy: v.updatedBy || 'system',
          }
        : undefined;

    if (!targetBus || !targetBus.email || !targetBus.email.trim()) {
      await handleEditEmail(v, bus);
      return;
    }

    if (!skipConfirm && v.emailStatus === 'sent') {
      const ok = window.confirm(
        `A receipt/invoice was already emailed for "${v.name}". Send another copy to ${targetBus.email}?`
      );
      if (!ok) return;
    }

    setResendingVisitId(v.id);
    try {
      const res = await resendVisitEmail(day.id, day.date, v, targetBus, invoiceProfile);
      if (res?.status === 'sent') {
        alert(`Successfully sent to ${res.recipient || targetBus.email}!`);
      } else {
        alert(`Failed to send email: ${res?.error || 'Unknown error'}`);
      }
    } catch (err: unknown) {
      console.error('Failed to resend email:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error resending email: ${message || err}`);
    } finally {
      setResendingVisitId(null);
    }
  };

  const handleSaveBanked = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayId) return;
    const amt = parseFloat(bankedInput);
    if (isNaN(amt) || amt < 0) {
      alert('Please enter a valid banked cash amount.');
      return;
    }
    setSavingBanked(true);
    try {
      await setBanked(dayId, amt, bankedNoteInput.trim() || undefined);
      setBankedSaveMessage('Banked amount saved successfully!');
      setTimeout(() => setBankedSaveMessage(null), 3000);
    } catch (err) {
      console.error('Failed to set banked amount:', err);
      alert('Error saving banked amount.');
    } finally {
      setSavingBanked(false);
    }
  };

  const handleExportExcel = () => {
    if (!day) return;
    try {
      exportDayToExcel(day, orderedVisits, undefined, effectiveShare, {
        getContractorName: () => contractorDisplayName,
      });
    } catch (err) {
      console.error('Failed to export to Excel:', err);
      alert('Error exporting day to Excel.');
    }
  };

  const handleEditSharePercent = async () => {
    if (!day || !isAdmin) return;
    const currentPct = Math.round(effectiveShare * 100);
    const input = window.prompt(
      `Set contractor share percentage for ${contractorDisplayName} on this run (${day.date}):`,
      String(currentPct)
    );
    if (input === null) return;
    const nextPct = parseFloat(input);
    if (Number.isNaN(nextPct) || nextPct < 0 || nextPct > 100) {
      alert('Please enter a valid percentage between 0 and 100.');
      return;
    }
    try {
      await updateDayContractorMeta(day.id, {
        contractorShare: nextPct / 100,
        ...(day.contractorEmail ? {} : { contractorEmail: resolveDayContractorEmail(day, settings) }),
        ...(day.contractorName ? {} : { contractorName: contractorDisplayName }),
      });
    } catch (err: unknown) {
      console.error('Failed to update day contractor share:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating share percentage: ${message || err}`);
    }
  };

  const handleToggleDayClosed = async () => {
    if (!day) return;
    const isClosed = Boolean(day.closed);
    const msg = isClosed
      ? `Re-open run for ${day.roundId ? ROUND_NAMES[day.roundId] : ''} on ${day.date}?\n\nThis will temporarily remove it from Monthly totals until marked finished again.`
      : `Mark run for ${day.roundId ? ROUND_NAMES[day.roundId] : ''} on ${day.date} as finished?\n\nThis will log the run to your Monthly tab and totals registry.`;
    if (!window.confirm(msg)) return;

    try {
      await setDayClosed(
        day.id,
        !isClosed,
        isClosed
          ? undefined
          : {
              lockShare: effectiveShare,
              contractorEmail: resolveDayContractorEmail(day, settings),
              contractorName: contractorDisplayName,
            }
      );
      setJustFinishedBanner(!isClosed);
    } catch (err: unknown) {
      console.error('Failed to update run status:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating run status: ${message || err}`);
    }
  };

  const handleDeleteDay = async () => {
    if (!day) return;
    const msg = `Are you sure you want to delete the run for ${day.roundId ? ROUND_NAMES[day.roundId] : ''} on ${day.date}?\n\nThis will permanently delete this day run and all its visit records.`;
    if (!window.confirm(msg)) return;

    try {
      setDeleting(true);
      await deleteDay(day.id);
      alert('Day run deleted successfully.');
      navigate(cameFromMonthly ? '/monthly' : '/');
    } catch (err: unknown) {
      console.error('Failed to delete run:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error deleting run: ${message || err}`);
      setDeleting(false);
    }
  };

  const jumpToFilter = (nextFilter: SummaryFilter) => {
    setFilter(nextFilter);
    const el = document.getElementById('summary-checklist');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleTelemetry = (visitId: string) => {
    setExpandedTelemetryIds((prev) => {
      const next = new Set(prev);
      if (next.has(visitId)) next.delete(visitId);
      else next.add(visitId);
      return next;
    });
  };

  const handleSaveGeneralNote = async (n: Note) => {
    setSavingGeneralNote(true);
    try {
      await updateNote(n.id, {
        text: generalNoteDraft.trim() || n.text,
        followUp: generalNoteFollowUp,
        resolved: !generalNoteFollowUp,
      });
      setEditingGeneralNoteId(null);
    } catch (err: unknown) {
      console.error('Failed to update general note:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Error updating note: ${message || err}`);
    } finally {
      setSavingGeneralNote(false);
    }
  };

  const backLabel =
    fromSource === 'monthly'
      ? '← Back to Monthly'
      : fromSource === 'pending'
        ? '← Back to Pending'
        : fromSource === 'notes'
          ? '← Back to Notes'
          : fromSource === 'business'
            ? '← Back to Business'
            : '← Back to Run';

  const handleBack = () => {
    if (fromSource === 'business') {
      navigate(-1);
    } else if (fromSource === 'monthly') {
      navigate('/monthly');
    } else if (fromSource === 'pending') {
      navigate('/pending');
    } else if (fromSource === 'notes') {
      navigate('/notes');
    } else {
      navigate('/');
    }
  };

  if (!dayId) {
    return (
      <div className="summary-page-container">
        <div className="card">
          <p>No day ID provided.</p>
          <button type="button" className="btn" onClick={handleBack}>
            {backLabel.replace('← ', '')}
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="summary-page-container">
        <div className="summary-empty-state">Loading day summary...</div>
      </div>
    );
  }

  if (day && settings && !canUserAccessDay(email, day, settings)) {
    return (
      <div className="summary-page-container">
        <div className="card" style={{ textAlign: 'center', padding: '2rem 1.5rem' }}>
          <h2 style={{ color: 'var(--danger)', marginBottom: '0.5rem' }}>Access Restricted</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
            You can only view your own runs and day summaries.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => navigate(cameFromMonthly ? '/monthly' : '/')}
          >
            {cameFromMonthly ? 'Back to Monthly' : "Back to Today's Run"}
          </button>
        </div>
      </div>
    );
  }

  const totalCount = counts.all || 1;
  const donePct = (counts.done / totalCount) * 100;
  const notDonePct = (counts.notDoneOnly / totalCount) * 100;
  const pendingPct = (counts.pendingOnly / totalCount) * 100;
  const cashJobsCount = orderedVisits.filter((v) => v.status === 'done' && v.payment === 'cash').length;
  const sharePct = Math.round(effectiveShare * 100);
  const businessShareAmt = Math.max(0, totals.total - totals.contractorShare);

  const filterChips: { id: SummaryFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All Shops', count: counts.all },
    { id: 'attention', label: 'Needs Attention', count: counts.attention },
    { id: 'done', label: 'Done', count: counts.done },
    { id: 'notDone', label: 'Not Done & Pending', count: counts.notDone },
    { id: 'priceChanged', label: 'Price Changed', count: counts.priceChanged },
    { id: 'onAccount', label: 'On Account', count: counts.onAccount },
    { id: 'notes', label: 'Has Notes', count: counts.notes },
  ];

  const liveModalVisit = editingVisit
    ? orderedVisits.find((v) => v.id === editingVisit.id) || editingVisit
    : null;

  return (
    <div className="summary-page-container">
      {justFinishedBanner && (
        <div className="summary-just-finished-banner">
          <div>
            <strong>🏁 Run finished!</strong> Logged to Monthly totals. Review any price changes,
            missed shops, or contractor notes below.
          </div>
          <button
            type="button"
            className="summary-dismiss-btn"
            onClick={() => setJustFinishedBanner(false)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Action Bar */}
      <div className="summary-action-bar">
        <button
          type="button"
          className="btn btn-secondary summary-action-btn"
          onClick={handleBack}
        >
          {backLabel}
        </button>

        <div className="summary-action-group">
          <button
            type="button"
            className="btn summary-action-btn"
            style={{
              backgroundColor: day?.closed ? '#16a34a' : '#d97706',
              color: '#ffffff',
            }}
            onClick={handleToggleDayClosed}
            title={day?.closed ? 'Click to re-open run' : 'Click to log run to Monthly tab'}
          >
            {day?.closed ? '✓ Run Finished' : '🏁 Finish Run'}
          </button>
          <button
            type="button"
            className="btn btn-success summary-action-btn"
            onClick={handleExportExcel}
          >
            📊 Export Excel
          </button>
          <button
            type="button"
            className="summary-delete-outline-btn"
            onClick={handleDeleteDay}
            title="Permanently remove this day run and all its visits"
          >
            🗑 Delete Run
          </button>
        </div>
      </div>

      {/* Header Card */}
      <section className="summary-header-card">
        <div>
          <div className="summary-header-title-row">
            <h2>Day Summary</h2>
            <span className={`summary-status-pill ${day?.closed ? 'closed' : 'open'}`}>
              {day?.closed
                ? '✓ Run Finished (Logged to Monthly)'
                : '⏳ In Progress (Not logged to Monthly yet)'}
            </span>
          </div>
          <div className="summary-header-subtitle">
            <strong>{formatLongDate(day?.date)}</strong>
            <span>•</span>
            <span>{day?.roundId ? `${ROUND_NAMES[day.roundId]} (${day.roundId})` : 'Day Run'}</span>
            {!soloMode && (
              <>
                <span>•</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.1rem 0.5rem',
                    borderRadius: '999px',
                    backgroundColor: ownerIsAdmin && sharePct === 0 ? '#e0f2fe' : '#ede9fe',
                    color: ownerIsAdmin && sharePct === 0 ? '#0369a1' : '#5b21b6',
                    fontWeight: 600,
                    fontSize: '0.82rem',
                  }}
                >
                  {ownerIsAdmin && sharePct === 0
                    ? `👑 ${contractorDisplayName} • Owner (100% Business)`
                    : `👷 ${contractorDisplayName} (${sharePct}%)`}
                </span>
              </>
            )}
          </div>
        </div>

        {(day?.startedAt || day?.closedAt) && (
          <div className="summary-timestamps-pill">
            {day.startedAt && (
              <span>
                Started <strong>{formatShortTime(day.startedAt)}</strong>
              </span>
            )}
            {day.startedAt && day.closedAt && <span>•</span>}
            {day.closedAt && (
              <span>
                Finished <strong>{formatShortTime(day.closedAt)}</strong>
              </span>
            )}
          </div>
        )}
      </section>

      {/* KPI Grid */}
      <section
        className="summary-kpi-grid"
        style={soloMode ? { gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' } : undefined}
      >
        <div className="summary-kpi-card cash">
          <div>
            <div className="summary-kpi-label">Cash to Deposit</div>
            <div className="summary-kpi-value" style={{ color: 'var(--success, #2e7d32)' }}>
              ${totals.cash.toFixed(2)}
            </div>
          </div>
          <div className="summary-kpi-sub">
            {cashJobsCount} cash {cashJobsCount === 1 ? 'job' : 'jobs'} collected
          </div>
        </div>

        <div className="summary-kpi-card total">
          <div>
            <div className="summary-kpi-label">Total Day Revenue</div>
            <div className="summary-kpi-value" style={{ color: 'var(--primary, #1976d2)' }}>
              ${totals.total.toFixed(2)}
            </div>
          </div>
          <div className="summary-kpi-sub">
            {counts.done} completed {counts.done === 1 ? 'shop' : 'shops'}
          </div>
        </div>

        {!soloMode && (
          <div className="summary-kpi-card contractor">
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <div className="summary-kpi-label">
                  {ownerIsAdmin && sharePct === 0
                    ? 'Owner Run (100% Business)'
                    : `Contractor ${sharePct}% Share`}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleEditSharePercent}
                    style={{
                      background: 'none',
                      border: '1px solid #d8b4fe',
                      borderRadius: '4px',
                      color: '#7e22ce',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      padding: '0.1rem 0.4rem',
                      cursor: 'pointer',
                    }}
                    title="Override contractor percentage for this day only"
                  >
                    Edit %
                  </button>
                )}
              </div>
              <div
                className="summary-kpi-value"
                style={{ color: ownerIsAdmin && sharePct === 0 ? '#0369a1' : '#8e24aa' }}
              >
                ${totals.contractorShare.toFixed(2)}
              </div>
            </div>
            <div className="summary-kpi-sub">
              {contractorDisplayName} • Business {100 - sharePct}%: ${businessShareAmt.toFixed(2)}
            </div>
          </div>
        )}

        <div className="summary-kpi-card bank">
          <div className="summary-kpi-label">Bank Transfer Total</div>
          <div className="summary-kpi-value" style={{ color: '#0288d1' }}>
            ${totals.bank.toFixed(2)}
          </div>
          <div className="summary-bank-breakdown">
            <div className="summary-bank-breakdown-item">
              <span>Transfer:</span>
              <strong>${totals.bankBreakdown.transfer.toFixed(2)}</strong>
            </div>
            <div className="summary-bank-breakdown-item">
              <span>Account:</span>
              <strong>${totals.bankBreakdown.account.toFixed(2)}</strong>
            </div>
            <div className="summary-bank-breakdown-item">
              <span>Prepaid:</span>
              <strong>${totals.bankBreakdown.prepaid.toFixed(2)}</strong>
            </div>
            <div className="summary-bank-breakdown-item">
              <span>Cheque:</span>
              <strong>${totals.bankBreakdown.cheque.toFixed(2)}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* Run Completion & Attention Strip */}
      <section className="summary-progress-card">
        <div className="summary-progress-top">
          <div className="summary-progress-title">Run Completion &amp; Admin Check</div>
          <div className="summary-progress-counts">
            {counts.done} / {counts.all} Done · {counts.notDoneOnly} Not Done · {counts.pendingOnly}{' '}
            Pending
          </div>
        </div>

        <div className="summary-progress-bar">
          <div className="seg-done" style={{ width: `${donePct}%` }} />
          <div className="seg-notDone" style={{ width: `${notDonePct}%` }} />
          <div className="seg-pending" style={{ width: `${pendingPct}%` }} />
        </div>

        <div className="summary-attention-strip">
          {counts.notDoneOnly === 0 &&
          counts.pendingOnly === 0 &&
          counts.priceChanged === 0 &&
          counts.followUps === 0 &&
          counts.notes === 0 &&
          counts.unpaid === 0 &&
          counts.onAccount === 0 ? (
            <span className="attention-all-clear">
              ✓ Everything clean — no missed shops, price changes, or pending notes!
            </span>
          ) : (
            <>
              <span className="attention-strip-label">Jump to:</span>
              {counts.notDoneOnly > 0 && (
                <button
                  type="button"
                  className="attention-pill red"
                  onClick={() => jumpToFilter('notDone')}
                >
                  ✕ {counts.notDoneOnly} Not Done
                </button>
              )}
              {counts.pendingOnly > 0 && (
                <button
                  type="button"
                  className="attention-pill amber"
                  onClick={() => jumpToFilter('notDone')}
                >
                  ⏳ {counts.pendingOnly} Pending
                </button>
              )}
              {counts.priceChanged > 0 && (
                <button
                  type="button"
                  className="attention-pill yellow"
                  onClick={() => jumpToFilter('priceChanged')}
                >
                  💲 {counts.priceChanged} Price Changed
                </button>
              )}
              {counts.followUps > 0 && (
                <button
                  type="button"
                  className="attention-pill orange"
                  onClick={() => jumpToFilter('attention')}
                >
                  🚩 {counts.followUps} {counts.followUps === 1 ? 'Follow-up' : 'Follow-ups'}
                </button>
              )}
              {counts.notes > 0 && (
                <button
                  type="button"
                  className="attention-pill sky"
                  onClick={() => jumpToFilter('notes')}
                >
                  💬 {counts.notes} {counts.notes === 1 ? 'Note' : 'Notes'}
                </button>
              )}
              {counts.unpaid > 0 && (
                <button
                  type="button"
                  className="attention-pill orange"
                  onClick={() => jumpToFilter('attention')}
                >
                  ⚠️ {counts.unpaid} Unpaid
                </button>
              )}
              {counts.onAccount > 0 && (
                <button
                  type="button"
                  className="attention-pill indigo"
                  onClick={() => jumpToFilter('onAccount')}
                >
                  📄 {counts.onAccount} On Account
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* Shop Checklist */}
      <section id="summary-checklist" className="summary-checklist-card">
        <div className="summary-checklist-header">
          <div className="summary-checklist-title-bar">
            <div>
              <h3>
                Day Shop Checklist{' '}
                <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.9rem' }}>
                  ({filteredVisits.length} shown)
                </span>
              </h3>
              <p className="summary-checklist-subtitle">
                Highlighted rows flag missed/pending jobs, price differences, unpaid flags, or
                contractor notes.
              </p>
            </div>
            <input
              type="search"
              className="summary-search-input"
              placeholder="Search shop, suburb, note, doc #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="summary-filter-tabs">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`summary-filter-chip ${filter === chip.id ? 'active' : ''}`}
                onClick={() => setFilter(chip.id)}
              >
                <span>{chip.label}</span>
                <span className="summary-filter-count">{chip.count}</span>
              </button>
            ))}
          </div>

          <div className="summary-color-legend">
            <strong style={{ color: '#334155' }}>Row colors:</strong>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: '#fff5f5', border: '1px solid #f87171' }}
              />
              Not Done
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: '#fffbeb', border: '1px solid #f59e0b' }}
              />
              Pending
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: '#fff7ed', border: '1px solid #f97316' }}
              />
              Follow-up / Unpaid
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: '#fefce8', border: '1px solid #ca8a04' }}
              />
              Price Changed
            </span>
            <span className="legend-item">
              <span
                className="legend-swatch"
                style={{ background: '#f0f9ff', border: '1px solid #0284c7' }}
              />
              Has Note
            </span>
          </div>
        </div>

        <div className="summary-checklist-body">
          {filteredVisits.length === 0 ? (
            <div
              className="summary-empty-state"
              style={{
                background: '#ffffff',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
              }}
            >
              {orderedVisits.length === 0
                ? 'No visits recorded for this day.'
                : 'No shops match the current filter or search.'}
            </div>
          ) : (
            filteredVisits.map((v, idx) => (
              <SummaryShopRow
                key={v.id}
                visit={v}
                displayOrder={idx + 1}
                business={v.businessId ? businessMap.get(v.businessId) : undefined}
                linkedNote={notesByVisitId.get(v.id)}
                jobDescription={getJobDescription(v)}
                isResendingEmail={resendingVisitId === v.id}
                isEditingNote={editingNoteVisitId === v.id}
                isTelemetryExpanded={expandedTelemetryIds.has(v.id)}
                onStartEditNote={(id) => setEditingNoteVisitId(id)}
                onCancelEditNote={() => setEditingNoteVisitId(null)}
                onSaveInlineNote={handleSaveInlineNote}
                onToggleFollowUp={handleToggleFollowUp}
                onOpenEditModal={(visit) => setEditingVisit(visit)}
                onToggleTelemetry={handleToggleTelemetry}
                onViewPdf={handleViewPdf}
                onResendEmail={handleResendEmail}
                onAddEmail={handleEditEmail}
                onTogglePaid={handleTogglePaid}
              />
            ))
          )}
        </div>
      </section>

      {/* General Day Notes */}
      {generalDayNotes.length > 0 && (
        <section className="summary-general-notes-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
              📝 General Day Notes ({generalDayNotes.length})
            </strong>
            <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
              Day-level notes not attached to a specific shop
            </span>
          </div>

          {generalDayNotes.map((n) => {
            const busName = n.businessId ? businessMap.get(n.businessId)?.name : undefined;
            const isEditing = editingGeneralNoteId === n.id;
            const isOpenFollowUp = Boolean(n.followUp && !n.resolved);

            return isEditing ? (
              <div key={n.id} className="shop-note-editor" style={{ marginTop: 0 }}>
                <textarea
                  className="shop-note-textarea"
                  rows={2}
                  value={generalNoteDraft}
                  onChange={(e) => setGeneralNoteDraft(e.target.value)}
                />
                <div className="shop-note-editor-footer">
                  <label className="shop-followup-checkbox">
                    <input
                      type="checkbox"
                      checked={generalNoteFollowUp}
                      onChange={(e) => setGeneralNoteFollowUp(e.target.checked)}
                    />
                    <span>🚩 Requires Follow-up</span>
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className="shop-mini-btn"
                      onClick={() => setEditingGeneralNoteId(null)}
                      disabled={savingGeneralNote}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-success"
                      style={{ minHeight: '30px', padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}
                      onClick={() => handleSaveGeneralNote(n)}
                      disabled={savingGeneralNote}
                    >
                      {savingGeneralNote ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div key={n.id} className="general-note-item">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: '0.86rem', fontWeight: 600, color: '#0f172a' }}>
                    {busName || 'General Note'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    {isOpenFollowUp && (
                      <span
                        className="badge"
                        style={{
                          background: '#ffedd5',
                          color: '#9a3412',
                          border: '1px solid #fdba74',
                        }}
                      >
                        🚩 Follow-up
                      </span>
                    )}
                    <button
                      type="button"
                      className={`shop-followup-btn ${isOpenFollowUp ? 'active' : ''}`}
                      onClick={() =>
                        updateNote(n.id, {
                          followUp: !isOpenFollowUp,
                          resolved: isOpenFollowUp,
                        }).catch(console.error)
                      }
                    >
                      {isOpenFollowUp ? '🚩 Follow-up On' : '🚩 Mark Follow-up'}
                    </button>
                    <button
                      type="button"
                      className="shop-mini-btn"
                      onClick={() => {
                        setEditingGeneralNoteId(n.id);
                        setGeneralNoteDraft(n.text);
                        setGeneralNoteFollowUp(isOpenFollowUp);
                      }}
                    >
                      Edit
                    </button>
                  </div>
                </div>
                <div
                  style={{
                    fontSize: '0.88rem',
                    color: '#1e293b',
                    marginTop: '0.25rem',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {n.text}
                </div>
                <div className="shop-note-meta" style={{ marginTop: '0.25rem' }}>
                  <span>
                    By <strong>{n.author ? formatUserDisplayName(n.author, settings) : 'User'}</strong>
                  </span>
                  {n.updatedBy && (
                    <>
                      <span>•</span>
                      <span className="shop-note-edited">
                        Edited by {formatUserDisplayName(n.updatedBy, settings)}
                        {n.updatedAt ? ` · ${formatShortTime(n.updatedAt)}` : ''}
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Email Operations Panel */}
      <section
        className={`summary-ops-card ${
          emailPlan.toSend.length > 0 || emailPlan.missingEmail.length > 0 ? 'has-attention' : ''
        }`}
      >
        <div
          className="summary-ops-header"
          onClick={() => setEmailPanelOpen((open) => !open)}
        >
          <div className="summary-ops-title-group">
            <h3>✉ Email Receipts &amp; Invoices</h3>
            <div className="summary-ops-pills">
              <span
                className="badge"
                style={{
                  borderRadius: '999px',
                  background: emailPlan.toSend.length > 0 ? '#bae6fd' : '#e2e8f0',
                  color: emailPlan.toSend.length > 0 ? '#0369a1' : '#64748b',
                }}
              >
                ● {emailPlan.toSend.length} Ready
              </span>
              <span
                className="badge"
                style={{
                  borderRadius: '999px',
                  background: emailPlan.alreadySent.length > 0 ? '#dcfce7' : '#e2e8f0',
                  color: emailPlan.alreadySent.length > 0 ? '#15803d' : '#64748b',
                }}
              >
                ✓ {emailPlan.alreadySent.length} Sent
              </span>
              {emailPlan.missingEmail.length > 0 && (
                <span
                  className="badge"
                  style={{
                    borderRadius: '999px',
                    background: '#fef3c7',
                    color: '#92400e',
                  }}
                >
                  ⚠ {emailPlan.missingEmail.length} Missing Email
                </span>
              )}
              {pendingEmailVisits.filter((v) => v.emailStatus === 'error').length > 0 && (
                <span
                  className="badge"
                  style={{
                    borderRadius: '999px',
                    background: '#fee2e2',
                    color: '#b91c1c',
                  }}
                >
                  ❌ {pendingEmailVisits.filter((v) => v.emailStatus === 'error').length} Failed
                </span>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn"
              style={{
                minHeight: '34px',
                padding: '0.35rem 0.85rem',
                fontSize: '0.82rem',
                background: '#0284c7',
              }}
              onClick={(e) => {
                e.stopPropagation();
                setShowEmailModal(true);
              }}
            >
              ✉{' '}
              {emailPlan.toSend.length > 0
                ? `Send Unsent (${emailPlan.toSend.length})`
                : 'Review Email Status'}
            </button>
            <span style={{ color: '#64748b', fontWeight: 700 }}>
              {emailPanelOpen ? '▴' : '▾'}
            </span>
          </div>
        </div>

        {emailPanelOpen && (
          <div className="summary-ops-body">
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569' }}>
              Emails are automatically sent when shops are marked done from{' '}
              <strong>{invoiceProfile.senderEmail}</strong>.
            </p>
            {pendingEmailVisits.length === 0 ? (
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#15803d' }}>
                ✓ All completed paid shops have been emailed.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {pendingEmailVisits.map((v) => {
                  const bus = v.businessId ? businessMap.get(v.businessId) : undefined;
                  const targetEmail = bus?.email?.trim() || v.emailTo?.trim() || '';
                  return (
                    <div
                      key={v.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        padding: '0.45rem 0.65rem',
                        fontSize: '0.82rem',
                      }}
                    >
                      <span>
                        <strong>{v.name}</strong> —{' '}
                        {targetEmail ? (
                          v.emailStatus === 'error' ? (
                            <span style={{ color: '#b91c1c' }}>
                              Failed ({v.emailError || 'Error'})
                            </span>
                          ) : (
                            <span style={{ color: '#475569' }}>{targetEmail}</span>
                          )
                        ) : (
                          <span style={{ color: '#b45309' }}>No email registered</span>
                        )}
                      </span>
                      {targetEmail ? (
                        <button
                          type="button"
                          className="shop-mini-btn"
                          disabled={resendingVisitId === v.id}
                          onClick={() => handleResendEmail(v)}
                        >
                          {resendingVisitId === v.id ? 'Sending...' : 'Send'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="shop-mini-btn"
                          onClick={() => handleEditEmail(v, bus)}
                        >
                          + Email
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Banked Cash Reconciliation */}
      <section className="summary-ops-card">
        <div
          className="summary-ops-header"
          onClick={() => setBankPanelOpen((open) => !open)}
        >
          <div className="summary-ops-title-group">
            <h3>🏦 Banked Cash Reconciliation</h3>
            {day?.bankedAmount == null ? (
              <span
                className="badge"
                style={{ borderRadius: '999px', background: '#f1f5f9', color: '#475569' }}
              >
                Not reconciled yet
              </span>
            ) : totals.bankedDifference === 0 ? (
              <span
                className="badge"
                style={{
                  borderRadius: '999px',
                  background: '#dcfce7',
                  color: '#15803d',
                  border: '1px solid #bbf7d0',
                }}
              >
                ✓ Matched (${day.bankedAmount.toFixed(2)})
              </span>
            ) : (
              <span
                className="badge"
                style={{
                  borderRadius: '999px',
                  background: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fcd34d',
                }}
              >
                ⚠️ Mismatch ({totals.bankedDifference != null && totals.bankedDifference > 0 ? '+' : ''}
                ${totals.bankedDifference != null ? totals.bankedDifference.toFixed(2) : '0.00'})
              </span>
            )}
            {day?.bankedBy && (
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                Saved by {formatUserDisplayName(day.bankedBy, settings)}
                {day.bankedAt ? ` · ${formatShortTime(day.bankedAt)}` : ''}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#1976d2' }}>
              Edit deposit
            </span>
            <span style={{ color: '#64748b', fontWeight: 700 }}>
              {bankPanelOpen ? '▴' : '▾'}
            </span>
          </div>
        </div>

        {bankPanelOpen && (
          <div className="summary-ops-body">
            {day?.bankedAmount != null &&
              (totals.bankedDifference === 0 ? (
                <div className="summary-alert match" style={{ marginBottom: 0 }}>
                  ✓ Banked cash matches collected cash exactly ($0.00 difference)
                </div>
              ) : (
                <div className="summary-alert mismatch" style={{ marginBottom: 0 }}>
                  ⚠️ Banked Cash Mismatch: Banked ${day.bankedAmount.toFixed(2)} vs Cash To Deposit $
                  {totals.cash.toFixed(2)} (Difference:{' '}
                  {totals.bankedDifference != null && totals.bankedDifference > 0 ? '+' : ''}$
                  {totals.bankedDifference != null ? totals.bankedDifference.toFixed(2) : '0.00'})
                </div>
              ))}

            {bankedSaveMessage && (
              <div className="summary-alert match" style={{ marginBottom: 0 }}>
                {bankedSaveMessage}
              </div>
            )}

            <form onSubmit={handleSaveBanked}>
              <div className="run-selector-grid">
                <div className="run-field">
                  <label htmlFor="banked-amount">Banked Cash Amount ($)</label>
                  <input
                    id="banked-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    className="run-input"
                    placeholder="Enter amount banked"
                    value={bankedInput}
                    onChange={(e) => setBankedInput(e.target.value)}
                    required
                  />
                </div>
                <div className="run-field">
                  <label htmlFor="banked-note">Deposit Note / Receipt No.</label>
                  <input
                    id="banked-note"
                    type="text"
                    className="run-input"
                    placeholder="e.g. Deposited at CBA ATM #12"
                    value={bankedNoteInput}
                    onChange={(e) => setBankedNoteInput(e.target.value)}
                  />
                </div>
              </div>
              <button
                type="submit"
                className="btn btn-block"
                style={{ minHeight: '42px' }}
                disabled={savingBanked}
              >
                {savingBanked ? 'Saving...' : 'Save Banked Cash'}
              </button>
            </form>
          </div>
        )}
      </section>

      {liveModalVisit && (
        <VisitDetailModal
          visit={liveModalVisit}
          business={liveModalVisit.businessId ? businessMap.get(liveModalVisit.businessId) : undefined}
          frequency={liveModalVisit.frequency}
          jobDescription={getJobDescription(liveModalVisit)}
          isSendingEmail={resendingVisitId === liveModalVisit.id}
          onClose={() => setEditingVisit(null)}
          onViewPdf={handleViewPdf}
          onEditEmail={handleEditEmail}
          onResendEmail={(v) => handleResendEmail(v, true)}
          onSave={handleSaveModalVisit}
        />
      )}

      {showEmailModal && day && (
        <SendEmailsModal
          dayId={day.id}
          date={day.date}
          visits={orderedVisits}
          businesses={businesses}
          profile={invoiceProfile}
          onClose={() => setShowEmailModal(false)}
          onSuccess={() => {}}
        />
      )}

      {reboundPrompt && day && (
        <ReboundUpdateModal
          visitName={reboundPrompt.visit.name}
          visitDate={day.date}
          matches={reboundPrompt.matches}
          onConfirmUpdate={handleConfirmReboundUpdate}
          onSkip={() => setReboundPrompt(null)}
        />
      )}

      {sendReceiptPrompt && day && (
        <SendReceiptPromptModal
          visit={sendReceiptPrompt.visit}
          recipientEmail={sendReceiptPrompt.recipientEmail}
          onConfirmSend={async () => {
            const bus = sendReceiptPrompt.business;
            const targetBus: Business = bus
              ? bus
              : {
                  id: sendReceiptPrompt.visit.businessId || 'extra',
                  name: sendReceiptPrompt.visit.name,
                  suburb: '',
                  email: sendReceiptPrompt.recipientEmail,
                  defaultPayment: sendReceiptPrompt.visit.payment || 'cash',
                  status: 'active',
                  updatedAt: sendReceiptPrompt.visit.updatedAt || Date.now(),
                  updatedBy: sendReceiptPrompt.visit.updatedBy || actorEmail,
                };
            setResendingVisitId(sendReceiptPrompt.visit.id);
            try {
              const res = await sendVisitEmailIfEligible(
                day.id,
                day.date,
                sendReceiptPrompt.visit,
                targetBus,
                invoiceProfile
              );
              if (res?.status === 'sent') {
                alert(`Successfully sent to ${res.recipient || targetBus.email}!`);
              } else if (res?.status === 'error') {
                alert(`Failed to send email: ${res.error || 'Unknown error'}`);
              }
            } catch (err: unknown) {
              console.error('Failed to send email:', err);
              const message = err instanceof Error ? err.message : String(err);
              alert(`Error sending email: ${message || err}`);
            } finally {
              setResendingVisitId(null);
              setSendReceiptPrompt(null);
            }
          }}
          onSkip={() => setSendReceiptPrompt(null)}
        />
      )}
    </div>
  );
};
