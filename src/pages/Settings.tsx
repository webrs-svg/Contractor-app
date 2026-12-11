import React, { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import bundledSeed from '../../tools/out/seed.json';
import { RoundAssignmentEditor, DEFAULT_ROUND_ASSIGNMENT } from '../components/settings/RoundAssignmentEditor';
import { GOOGLE_OAUTH_CLIENT_ID } from '../config';
import { useCurrentUser } from '../context/UserContext';
import {
  DEFAULT_INVOICE_PROFILE,
  getSettings,
  getUserProfiles,
  importSeed,
  listBusinesses,
  saveSettings,
  saveUserProfile,
} from '../data/api';
import { sendTestEmail } from '../data/email';
import { auth } from '../firebase';
import { addDays, getLocalDateString } from '../lib/documents';
import { exportBusinessesToExcel } from '../lib/export';
import { getStoredGmailAuth, requestGmailToken, verifySenderAccount } from '../lib/gmail';
import { renderPdfBlob } from '../lib/pdf';
import {
  applyUserProfileOverrides,
  BOOTSTRAPPED_ADMIN_EMAILS,
  defaultNameFromEmail,
  describeRoundAssignment,
  findOverlappingRoundAssignments,
  getEffectiveUsers,
  getTodayIsoDate,
  normalizeEmail,
  resolveUserShare,
} from '../lib/users';
import { SeedFile } from '../seed.schema';
import {
  DocumentData,
  InvoiceProfile,
  RoundAssignment,
  RoundId,
  UserAccount,
  UserRole,
} from '../types';

export const Settings: React.FC = () => {
  const { email, profile, isAdmin, settings } = useCurrentUser();

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Failed to sign out:', err);
    }
  };

  const [sharePercent, setSharePercent] = useState<number>(70);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [newMemberName, setNewMemberName] = useState<string>('');
  const [newMemberEmail, setNewMemberEmail] = useState<string>('');
  const [newMemberRole, setNewMemberRole] = useState<UserRole>('contractor');
  const [newMemberShare, setNewMemberShare] = useState<number>(70);
  const [newMemberRounds, setNewMemberRounds] = useState<RoundAssignment>(DEFAULT_ROUND_ASSIGNMENT);
  const [expandedUserEmail, setExpandedUserEmail] = useState<string | null>(null);

  const [invoiceProfile, setInvoiceProfile] = useState<InvoiceProfile>(DEFAULT_INVOICE_PROFILE);
  const [previewingPdf, setPreviewingPdf] = useState<'invoice' | 'receipt' | null>(null);

  const [authorizingGmail, setAuthorizingGmail] = useState<boolean>(false);
  const [gmailStatus, setGmailStatus] = useState<{
    connected: boolean;
    email?: string;
    error?: string;
  } | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState<boolean>(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{
    success?: string;
    error?: string;
  } | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [usernameDraft, setUsernameDraft] = useState<string>('');
  const [savingUsername, setSavingUsername] = useState<boolean>(false);
  const [usernameStatus, setUsernameStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const fallbackName = email ? defaultNameFromEmail(email) : '';
    setUsernameDraft(profile?.name?.trim() || fallbackName);
  }, [profile?.name, email]);

  const [exportingBiz, setExportingBiz] = useState<boolean>(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const [importing, setImporting] = useState<boolean>(false);
  const [importProgressText, setImportProgressText] = useState<string>('');
  const [importPercent, setImportPercent] = useState<number>(0);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    Promise.all([getSettings(), getStoredGmailAuth(), getUserProfiles()])
      .then(([s, storedGmail, profiles]) => {
        if (!active) return;
        const pct =
          typeof s.contractorShare === 'number' ? Math.round(s.contractorShare * 100) : 70;
        setSharePercent(pct);
        setNewMemberShare(pct);
        const withOverrides = applyUserProfileOverrides(s, profiles) || s;
        setUsers(getEffectiveUsers(withOverrides));

        const prof = s.invoiceProfile
          ? { ...DEFAULT_INVOICE_PROFILE, ...s.invoiceProfile }
          : DEFAULT_INVOICE_PROFILE;
        setInvoiceProfile(prof);

        if (storedGmail?.refreshToken) {
          setGmailStatus({
            connected: true,
            email: storedGmail.email || prof.senderEmail,
          });
        }
      })
      .catch((err) => {
        console.error('Failed to load settings:', err);
        if (active) setSaveError('Failed to load settings from server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isAdmin) return;

    const activeAdmins = users.filter((u) => u.role === 'admin' && u.active !== false);
    if (activeAdmins.length === 0) {
      setSaveError('At least one active Admin account must remain.');
      return;
    }

    try {
      setSaving(true);
      setSaveMessage(null);
      setSaveError(null);
      const shareDecimal = Math.min(1, Math.max(0, sharePercent / 100));

      await saveSettings({
        contractorShare: shareDecimal,
        users,
        invoiceProfile,
      });

      await Promise.all(
        users.map((u) => saveUserProfile(u.email, u.name).catch(() => {}))
      );

      setSaveMessage('Settings saved successfully!');
      setTimeout(() => setSaveMessage(null), 3500);
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      setSaveError(err?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = usernameDraft.trim();
    if (!trimmed) {
      setUsernameStatus({ type: 'error', text: 'Username cannot be empty.' });
      return;
    }
    if (trimmed.length > 80) {
      setUsernameStatus({ type: 'error', text: 'Username must be 80 characters or fewer.' });
      return;
    }
    if (!email) {
      setUsernameStatus({ type: 'error', text: 'No signed-in account found.' });
      return;
    }

    try {
      setSavingUsername(true);
      setUsernameStatus(null);
      await saveUserProfile(email, trimmed);
      if (isAdmin && users.length > 0) {
        const updated = users.map((u) =>
          normalizeEmail(u.email) === email ? { ...u, name: trimmed } : u
        );
        setUsers(updated);
        await saveSettings({ users: updated });
      }
      setUsernameStatus({ type: 'success', text: 'Username updated!' });
      setTimeout(() => setUsernameStatus(null), 3000);
    } catch (err: any) {
      console.error('Failed to save username:', err);
      setUsernameStatus({ type: 'error', text: err?.message || 'Failed to update username.' });
    } finally {
      setSavingUsername(false);
    }
  };

  const handlePreviewPdf = async (type: 'invoice' | 'receipt') => {
    setPreviewingPdf(type);
    try {
      const today = getLocalDateString();
      const sampleDoc: DocumentData = {
        type,
        number: type === 'invoice' ? 'INV-0001' : 'REC-0001',
        issueDate: today,
        dueDate:
          type === 'invoice' ? addDays(today, invoiceProfile.paymentTermsDays ?? 14) : undefined,
        seller: invoiceProfile,
        customer: {
          name: 'Sample Cafe & Bakery',
          address: '123 High Street, Richmond VIC 3121',
          email: ['manager@samplecafe.com.au'],
        },
        lines: [
          {
            description: 'Window cleaning - Shopfront and side panels',
            amount: 65,
          },
        ],
        total: 65,
        paymentMethod: type === 'invoice' ? 'transfer' : 'cash',
        accountCycle: type === 'invoice' ? '14 Days' : undefined,
      };
      const blob = await renderPdfBlob(sampleDoc);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${sampleDoc.number}.pdf`;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (err: any) {
      console.error('Failed to preview PDF:', err);
      alert(`Error generating preview PDF: ${err?.message || String(err)}`);
    } finally {
      setPreviewingPdf(null);
    }
  };

  const handleAuthorizeGmail = async () => {
    setAuthorizingGmail(true);
    setGmailStatus(null);
    setTestEmailStatus(null);
    try {
      const sender = invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com';
      const token = await requestGmailToken(sender, { interactive: true, forceConsent: true });
      const verified = await verifySenderAccount(token, sender);
      setGmailStatus({ connected: true, email: verified.email });
    } catch (err: any) {
      console.error('Gmail Authorization error:', err);
      setGmailStatus({
        connected: false,
        error: err?.message || 'Failed to authorize Gmail account',
      });
    } finally {
      setAuthorizingGmail(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setTestEmailStatus(null);
    try {
      const sender = invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com';
      const res = await sendTestEmail({ ...invoiceProfile, senderEmail: sender });
      setTestEmailStatus({
        success: `Test email sent successfully to ${sender}! (Message ID: ${res.id}). Check your inbox or Sent folder.`,
      });
      setGmailStatus({ connected: true, email: sender });
    } catch (err: any) {
      console.error('Test email sending failed:', err);
      setTestEmailStatus({
        error: err?.message || 'Failed to send test email.',
      });
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    const normEmail = normalizeEmail(newMemberEmail);
    const displayName = newMemberName.trim() || defaultNameFromEmail(normEmail);
    if (!normEmail) return;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
      alert('Please enter a valid Google email address.');
      return;
    }
    if (users.some((u) => normalizeEmail(u.email) === normEmail)) {
      alert('This email is already in the team list.');
      return;
    }

    const clampedPct = Math.min(100, Math.max(0, Number(newMemberShare) || 0));
    setUsers((prev) => [
      ...prev,
      {
        email: normEmail,
        name: displayName,
        role: newMemberRole,
        active: true,
        ...(newMemberRole === 'contractor'
          ? { share: clampedPct / 100, roundAssignment: newMemberRounds }
          : {}),
      },
    ]);
    setNewMemberName('');
    setNewMemberEmail('');
    setNewMemberRole('contractor');
    setNewMemberShare(sharePercent);
    setNewMemberRounds(DEFAULT_ROUND_ASSIGNMENT);
  };

  const updateUserField = (targetEmail: string, patch: Partial<UserAccount>) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (normalizeEmail(u.email) !== normalizeEmail(targetEmail)) return u;
        const nextRole = patch.role ?? u.role;
        const nextShare =
          patch.share !== undefined
            ? patch.share
            : nextRole === 'contractor' && u.share === undefined
              ? sharePercent / 100
              : u.share;
        const nextUser: UserAccount = {
          ...u,
          ...patch,
          role: nextRole,
        };
        if (nextShare !== undefined) nextUser.share = nextShare;
        else delete nextUser.share;
        if ('leavePeriod' in patch && !patch.leavePeriod) delete nextUser.leavePeriod;
        if ('roundAssignment' in patch && !patch.roundAssignment) delete nextUser.roundAssignment;
        return nextUser;
      })
    );
  };

  const handleToggleUserActive = (u: UserAccount) => {
    const norm = normalizeEmail(u.email);
    const currentlyActive = u.active !== false;
    if (currentlyActive) {
      if (norm === email) {
        alert('You cannot deactivate the account you are currently signed in with.');
        return;
      }
      const remainingAdmins = users.filter(
        (other) => other.role === 'admin' && other.active !== false && normalizeEmail(other.email) !== norm
      );
      if (u.role === 'admin' && remainingAdmins.length === 0) {
        alert('At least one active Admin must remain.');
        return;
      }
    }
    updateUserField(u.email, { active: !currentlyActive });
  };

  const handleRemoveUser = (u: UserAccount) => {
    const norm = normalizeEmail(u.email);
    if (norm === email) {
      alert('You cannot remove your own active session account.');
      return;
    }
    if (BOOTSTRAPPED_ADMIN_EMAILS.includes(norm)) {
      alert('Core business owner accounts cannot be removed.');
      return;
    }
    const remainingAdmins = users.filter(
      (other) => other.role === 'admin' && other.active !== false && normalizeEmail(other.email) !== norm
    );
    if (u.role === 'admin' && remainingAdmins.length === 0) {
      alert('At least one active Admin must remain.');
      return;
    }
    if (
      window.confirm(
        `Remove ${u.name} (${u.email}) from the team list?\n\nTip: If they did past runs, mark them "Inactive" instead so their name stays attached to historical reports.`
      )
    ) {
      setUsers((prev) => prev.filter((other) => normalizeEmail(other.email) !== norm));
    }
  };

  const handleExportBusinesses = async () => {
    try {
      setExportingBiz(true);
      setExportMessage(null);
      const list = await listBusinesses();
      if (list.length === 0) {
        alert('No businesses found to export.');
        return;
      }
      exportBusinessesToExcel(list, 'businesses.xlsx');
      setExportMessage(`Successfully exported ${list.length} businesses to businesses.xlsx`);
      setTimeout(() => setExportMessage(null), 4000);
    } catch (err: any) {
      console.error('Failed to export businesses:', err);
      alert(`Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setExportingBiz(false);
    }
  };

  const runSeedImport = async (seedData: Partial<SeedFile>, sourceLabel: string) => {
    if (
      !window.confirm(
        `Are you sure you want to import seed data from ${sourceLabel}? This will update rounds, businesses, and pricing structures in the database.`
      )
    ) {
      return;
    }

    try {
      setImporting(true);
      setImportPercent(5);
      setImportProgressText('Starting seed import...');
      setImportResult(null);
      setImportError(null);

      await importSeed(seedData, (msg: string) => {
        setImportProgressText(msg);
        if (msg.includes('settings')) {
          setImportPercent(10);
        } else if (msg.includes('rounds')) {
          setImportPercent(25);
        } else if (msg.includes('businesses')) {
          const match = msg.match(/(\d+)\/(\d+)/);
          if (match) {
            const done = parseInt(match[1], 10);
            const total = parseInt(match[2], 10);
            setImportPercent(25 + Math.round((done / total) * 35));
          } else {
            setImportPercent(35);
          }
        } else if (msg.includes('round entries')) {
          const match = msg.match(/(\d+)\/(\d+)/);
          if (match) {
            const done = parseInt(match[1], 10);
            const total = parseInt(match[2], 10);
            setImportPercent(60 + Math.round((done / total) * 35));
          } else {
            setImportPercent(70);
          }
        } else if (msg.includes('completed')) {
          setImportPercent(100);
        }
      });

      setImportPercent(100);
      setImportResult(`Seed data successfully imported from ${sourceLabel}!`);
    } catch (err: any) {
      console.error('Seed import failed:', err);
      setImportError(err?.message || 'Failed to import seed data.');
    } finally {
      setImporting(false);
    }
  };

  const handleImportBundledSeed = () => {
    runSeedImport(bundledSeed as unknown as SeedFile, 'bundled tools/out/seed.json');
  };

  const handleUploadSeedFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const text = ev.target?.result as string;
        const parsed = JSON.parse(text) as SeedFile;
        if (!parsed.rounds || !parsed.businesses || !parsed.roundEntries) {
          throw new Error(
            'Invalid seed file: missing rounds, businesses, or roundEntries arrays.'
          );
        }
        await runSeedImport(parsed, file.name);
      } catch (err: any) {
        console.error('File parsing error:', err);
        setImportError(`Invalid JSON file: ${err?.message || 'Parse error'}`);
      } finally {
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setImportError('Failed to read the selected file.');
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const todayIso = getTodayIsoDate();
  const overlappingRoundsMap = findOverlappingRoundAssignments(
    {
      ...(settings || { contractorShare: sharePercent / 100, allowedEmails: [] }),
      contractorShare: sharePercent / 100,
      users,
    },
    todayIso
  );
  const myRatePct = Math.round(resolveUserShare(email, settings) * 100);
  const myAssignmentDesc = describeRoundAssignment(
    profile?.roundAssignment,
    todayIso,
    profile?.leavePeriod
  );

  return (
    <div className="container" style={{ maxWidth: '850px', paddingBottom: '3rem' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>
          {isAdmin ? 'System Settings' : 'Account'}
        </h2>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          {isAdmin
            ? 'Configure team members, contractor percentages, invoices, and system data'
            : 'Your signed-in contractor account and assigned rate'}
        </p>
      </div>

      {/* Account Session Card */}
      <div
        className="card"
        style={{
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              marginBottom: '0.25rem',
            }}
          >
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, margin: 0 }}>Account Session</h3>
            <span
              style={{
                padding: '0.12rem 0.5rem',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: 700,
                backgroundColor: isAdmin ? '#dbeafe' : '#ede9fe',
                color: isAdmin ? '#1d4ed8' : '#5b21b6',
              }}
            >
              {isAdmin ? 'Admin' : 'Contractor'}
            </span>
          </div>

          <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-muted)' }}>
            Signed in as:{' '}
            <strong style={{ color: 'var(--text)' }}>
              {profile?.name?.trim() || (email ? defaultNameFromEmail(email) : 'Unknown user')}
            </strong>
          </p>

          <form
            onSubmit={handleSaveUsername}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '0.5rem',
              marginTop: '0.65rem',
            }}
          >
            <label
              htmlFor="account-username-input"
              style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-muted)' }}
            >
              Username:
            </label>
            <input
              id="account-username-input"
              type="text"
              maxLength={80}
              value={usernameDraft}
              onChange={(e) => setUsernameDraft(e.target.value)}
              placeholder="Enter display username"
              style={{
                padding: '0.35rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                fontSize: '0.9rem',
                minWidth: '180px',
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingUsername || !usernameDraft.trim()}
              style={{ padding: '0.35rem 0.8rem', fontSize: '0.85rem', minHeight: '34px' }}
            >
              {savingUsername ? 'Saving...' : 'Save Username'}
            </button>
            {usernameStatus && (
              <span
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color:
                    usernameStatus.type === 'success'
                      ? 'var(--success, #16a34a)'
                      : 'var(--danger, #dc2626)',
                }}
              >
                {usernameStatus.type === 'success' ? '✓ ' : ''}
                {usernameStatus.text}
              </span>
            )}
          </form>

          {!isAdmin && (
            <>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Your contractor rate for new runs:{' '}
                <strong style={{ color: '#6a1b9a' }}>{myRatePct}%</strong>
              </p>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Assigned rounds: <strong style={{ color: 'var(--text)' }}>{myAssignmentDesc.roundsLabel}</strong>
                {myAssignmentDesc.dateLabel ? <span> • {myAssignmentDesc.dateLabel}</span> : null}
              </p>
              {myAssignmentDesc.status === 'onLeave' && myAssignmentDesc.leaveLabel && (
                <p
                  style={{
                    margin: '0.25rem 0 0',
                    fontSize: '0.85rem',
                    color: '#92400e',
                    fontWeight: 600,
                  }}
                >
                  🏖 On Leave ({myAssignmentDesc.leaveLabel}) — your rounds are paused until{' '}
                  {profile?.leavePeriod?.endDate}.
                </p>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleSignOut}
          style={{ padding: '0.5rem 1rem', fontSize: '0.9rem' }}
        >
          Sign Out
        </button>
      </div>

      {isAdmin ? (
        loading ? (
          <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            <p>Loading settings...</p>
          </div>
        ) : (
          <>
            <form onSubmit={handleSaveSettings}>
              {/* Team & Contractor Percentages Card */}
              <div className="card" style={{ marginBottom: '1.5rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <div>
                    <h3 style={{ fontSize: '1.2rem', fontWeight: 600, margin: 0 }}>
                      👥 Team &amp; Contractor Percentages
                    </h3>
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.25rem',
                        marginBottom: 0,
                      }}
                    >
                      Manage who can sign in, their role (Admin or Contractor), and each
                      contractor&apos;s individual percentage.
                    </p>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      backgroundColor: '#f8fafc',
                      padding: '0.4rem 0.7rem',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      Default % (New Contractors):
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={sharePercent}
                      onChange={(e) => setSharePercent(Number(e.target.value))}
                      required
                      style={{
                        width: '68px',
                        padding: '0.25rem 0.45rem',
                        fontSize: '0.95rem',
                        fontWeight: 700,
                        borderRadius: '4px',
                        border: '1px solid var(--border)',
                        textAlign: 'right',
                      }}
                    />
                    <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>%</span>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '0.75rem',
                    marginBottom: '1rem',
                    padding: '0.6rem 0.85rem',
                    borderRadius: '6px',
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#1e40af',
                    fontSize: '0.83rem',
                  }}
                >
                  <strong>Note:</strong> Changing a contractor&apos;s percentage only affects their{' '}
                  <strong>future runs</strong> and never alters past runs or any other contractor.
                  Remember to click <strong>Save Settings</strong> below after making changes.
                </div>

                {/* Add Member Panel */}
                <div
                  style={{
                    marginBottom: '1rem',
                    padding: '0.75rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.65rem',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: '0.5rem',
                      alignItems: 'end',
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          marginBottom: '0.2rem',
                        }}
                      >
                        Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. John"
                        value={newMemberName}
                        onChange={(e) => setNewMemberName(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.45rem 0.65rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          fontSize: '0.9rem',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          marginBottom: '0.2rem',
                        }}
                      >
                        Google Email
                      </label>
                      <input
                        type="email"
                        placeholder="name@gmail.com"
                        value={newMemberEmail}
                        onChange={(e) => setNewMemberEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddMember(e);
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '0.45rem 0.65rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          fontSize: '0.9rem',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          marginBottom: '0.2rem',
                        }}
                      >
                        Role
                      </label>
                      <select
                        value={newMemberRole}
                        onChange={(e) => setNewMemberRole(e.target.value as UserRole)}
                        style={{
                          width: '100%',
                          padding: '0.45rem 0.65rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          fontSize: '0.9rem',
                          backgroundColor: 'white',
                        }}
                      >
                        <option value="contractor">Contractor</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                    {newMemberRole === 'contractor' && (
                      <div>
                        <label
                          style={{
                            display: 'block',
                            fontSize: '0.76rem',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            marginBottom: '0.2rem',
                          }}
                        >
                          Share %
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          value={newMemberShare}
                          onChange={(e) => setNewMemberShare(Number(e.target.value))}
                          style={{
                            width: '100%',
                            padding: '0.45rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            fontSize: '0.9rem',
                            textAlign: 'right',
                          }}
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleAddMember}
                      disabled={!newMemberEmail.trim()}
                      style={{ padding: '0.45rem 0.9rem', fontSize: '0.88rem', minHeight: '36px' }}
                    >
                      + Add Member
                    </button>
                  </div>

                  {newMemberRole === 'contractor' && (
                    <RoundAssignmentEditor
                      value={newMemberRounds}
                      onChange={setNewMemberRounds}
                      compact
                    />
                  )}
                </div>

                {/* Team List */}
                <div
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    backgroundColor: '#fafafa',
                  }}
                >
                  {users.length === 0 ? (
                    <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No team members configured.
                    </div>
                  ) : (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                      {users.map((u, idx) => {
                        const isActive = u.active !== false;
                        const memberPct =
                          typeof u.share === 'number' ? Math.round(u.share * 100) : sharePercent;
                        const isOwner = BOOTSTRAPPED_ADMIN_EMAILS.includes(normalizeEmail(u.email));
                        const isExpanded = expandedUserEmail === u.email;
                        const assignmentDesc =
                          u.role === 'contractor'
                            ? describeRoundAssignment(u.roundAssignment, todayIso, u.leavePeriod)
                            : null;

                        const memberOverlaps = new Map<RoundId, string[]>();
                        if (
                          u.role === 'contractor' &&
                          isActive &&
                          assignmentDesc?.status !== 'onLeave'
                        ) {
                          const myNorm = normalizeEmail(u.email);
                          for (const [rid, conflictUsers] of overlappingRoundsMap.entries()) {
                            if (conflictUsers.some((cu) => normalizeEmail(cu.email) === myNorm)) {
                              const others = conflictUsers
                                .filter((cu) => normalizeEmail(cu.email) !== myNorm)
                                .map((cu) => cu.name);
                              if (others.length > 0) {
                                memberOverlaps.set(rid, others);
                              }
                            }
                          }
                        }

                        return (
                          <li
                            key={u.email}
                            style={{
                              padding: '0.75rem 1rem',
                              borderBottom:
                                idx < users.length - 1 ? '1px solid var(--border)' : 'none',
                              backgroundColor: isActive ? 'var(--surface)' : '#f8fafc',
                              opacity: isActive ? 1 : 0.72,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: '0.65rem',
                              }}
                            >
                              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                                <input
                                  type="text"
                                  value={u.name}
                                  onChange={(e) => updateUserField(u.email, { name: e.target.value })}
                                  aria-label={`Display name for ${u.email}`}
                                  style={{
                                    fontWeight: 700,
                                    fontSize: '0.95rem',
                                    padding: '0.2rem 0.45rem',
                                    borderRadius: '4px',
                                    border: '1px solid var(--border)',
                                    width: '100%',
                                    maxWidth: '220px',
                                  }}
                                />
                                <div
                                  style={{
                                    fontSize: '0.8rem',
                                    color: 'var(--text-muted)',
                                    marginTop: '0.2rem',
                                    wordBreak: 'break-all',
                                  }}
                                >
                                  {u.email}
                                </div>

                                {assignmentDesc && (
                                  <div
                                    style={{
                                      display: 'flex',
                                      flexWrap: 'wrap',
                                      gap: '0.35rem',
                                      marginTop: '0.3rem',
                                      alignItems: 'center',
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: '0.74rem',
                                        fontWeight: 600,
                                        padding: '0.1rem 0.45rem',
                                        borderRadius: '999px',
                                        backgroundColor:
                                          assignmentDesc.status === 'onLeave'
                                            ? '#fef3c7'
                                            : assignmentDesc.status === 'expired' ||
                                                assignmentDesc.status === 'none'
                                              ? '#fee2e2'
                                              : assignmentDesc.status === 'scheduled'
                                                ? '#fef3c7'
                                                : '#e0f2fe',
                                        color:
                                          assignmentDesc.status === 'onLeave'
                                            ? '#92400e'
                                            : assignmentDesc.status === 'expired' ||
                                                assignmentDesc.status === 'none'
                                              ? '#991b1b'
                                              : assignmentDesc.status === 'scheduled'
                                                ? '#92400e'
                                                : '#0369a1',
                                      }}
                                    >
                                      {assignmentDesc.status === 'onLeave'
                                        ? `🏖 On Leave (${assignmentDesc.leaveLabel})`
                                        : `📅 ${assignmentDesc.roundsLabel}`}
                                    </span>

                                    {memberOverlaps.size > 0 && (
                                      <span
                                        style={{
                                          fontSize: '0.73rem',
                                          fontWeight: 700,
                                          padding: '0.1rem 0.45rem',
                                          borderRadius: '999px',
                                          backgroundColor: '#fffbeb',
                                          border: '1px solid #fde68a',
                                          color: '#92400e',
                                        }}
                                        title={`Shared rounds: ${Array.from(memberOverlaps.entries())
                                          .map(([rid, names]) => `${rid} (${names.join(', ')})`)
                                          .join(', ')}`}
                                      >
                                        ⚠ Overlap ({Array.from(memberOverlaps.keys()).join(', ')})
                                      </span>
                                    )}

                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                      •{' '}
                                      {assignmentDesc.status === 'onLeave'
                                        ? `${assignmentDesc.roundsLabel} paused`
                                        : assignmentDesc.durationLabel}
                                      {assignmentDesc.status === 'expired'
                                        ? ' (Expired)'
                                        : assignmentDesc.status === 'scheduled'
                                          ? ' (Scheduled)'
                                          : ''}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.5rem',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <select
                                  value={u.role}
                                  onChange={(e) =>
                                    updateUserField(u.email, { role: e.target.value as UserRole })
                                  }
                                  aria-label={`Role for ${u.email}`}
                                  style={{
                                    padding: '0.3rem 0.5rem',
                                    borderRadius: '4px',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.82rem',
                                    fontWeight: 600,
                                    backgroundColor: 'white',
                                  }}
                                >
                                  <option value="contractor">Contractor</option>
                                  <option value="admin">Admin</option>
                                </select>

                                {u.role === 'contractor' && (
                                  <>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={memberPct}
                                        onChange={(e) =>
                                          updateUserField(u.email, {
                                            share:
                                              Math.min(
                                                100,
                                                Math.max(0, Number(e.target.value) || 0)
                                              ) / 100,
                                          })
                                        }
                                        aria-label={`Share percentage for ${u.email}`}
                                        style={{
                                          width: '62px',
                                          padding: '0.28rem 0.4rem',
                                          fontSize: '0.88rem',
                                          fontWeight: 700,
                                          borderRadius: '4px',
                                          border: '1px solid var(--border)',
                                          textAlign: 'right',
                                        }}
                                      />
                                      <span
                                        style={{
                                          fontSize: '0.85rem',
                                          fontWeight: 700,
                                          color: 'var(--text-muted)',
                                        }}
                                      >
                                        %
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedUserEmail(isExpanded ? null : u.email)
                                      }
                                      style={{
                                        padding: '0.28rem 0.6rem',
                                        fontSize: '0.78rem',
                                        fontWeight: 600,
                                        borderRadius: '6px',
                                        border: isExpanded
                                          ? '1px solid #0284c7'
                                          : '1px solid var(--border)',
                                        cursor: 'pointer',
                                        backgroundColor: isExpanded ? '#e0f2fe' : 'white',
                                        color: isExpanded ? '#0369a1' : 'var(--text)',
                                      }}
                                    >
                                      📅 {isExpanded ? 'Hide Rounds' : 'Assign Rounds'}
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleToggleUserActive(u)}
                                  style={{
                                    padding: '0.28rem 0.6rem',
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    borderRadius: '999px',
                                    border: '1px solid var(--border)',
                                    cursor: 'pointer',
                                    backgroundColor: isActive ? '#dcfce7' : '#fee2e2',
                                    color: isActive ? '#166534' : '#991b1b',
                                  }}
                                  title={
                                    isActive
                                      ? 'Click to deactivate login access (keeps historical reports)'
                                      : 'Click to reactivate login access'
                                  }
                                >
                                  {isActive ? '✓ Active' : 'Inactive'}
                                </button>

                                {!isOwner && (
                                  <button
                                    type="button"
                                    className="btn btn-danger"
                                    onClick={() => handleRemoveUser(u)}
                                    style={{
                                      padding: '0.25rem 0.55rem',
                                      fontSize: '0.78rem',
                                      borderRadius: '4px',
                                    }}
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>

                            {u.role === 'contractor' && isExpanded && (
                              <div style={{ marginTop: '0.75rem' }}>
                                <RoundAssignmentEditor
                                  value={u.roundAssignment}
                                  onChange={(nextAssignment) =>
                                    updateUserField(u.email, { roundAssignment: nextAssignment })
                                  }
                                  overlapsByRound={memberOverlaps}
                                  leavePeriod={u.leavePeriod}
                                  onLeavePeriodChange={(nextLeave) =>
                                    updateUserField(u.email, { leavePeriod: nextLeave })
                                  }
                                />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>

              {/* Invoice & Receipt Details Card */}
              <div className="card" style={{ marginBottom: '1.5rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <div>
                    <h3 style={{ fontSize: '1.2rem', fontWeight: 600, margin: 0 }}>
                      🧾 Invoice &amp; Receipt Details
                    </h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      Used on customer emails and generated PDF dockets/invoices. ABN is included
                      (not registered for GST).
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem', minHeight: '36px' }}
                      onClick={() => handlePreviewPdf('invoice')}
                      disabled={previewingPdf !== null}
                    >
                      {previewingPdf === 'invoice' ? 'Generating...' : '📄 Preview Invoice PDF'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem', minHeight: '36px' }}
                      onClick={() => handlePreviewPdf('receipt')}
                      disabled={previewingPdf !== null}
                    >
                      {previewingPdf === 'receipt' ? 'Generating...' : '🧾 Preview Receipt PDF'}
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '1rem',
                    marginTop: '1rem',
                  }}
                >
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                      Trading Name
                    </label>
                    <input
                      type="text"
                      value={invoiceProfile.tradingName}
                      onChange={(e) =>
                        setInvoiceProfile({ ...invoiceProfile, tradingName: e.target.value })
                      }
                      placeholder="Sutton's Window Cleaning"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                      ABN
                    </label>
                    <input
                      type="text"
                      value={invoiceProfile.abn}
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, abn: e.target.value })}
                      placeholder="e.g. 12 345 678 901"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                      Sender Email (Gmail)
                    </label>
                    <input
                      type="email"
                      value={invoiceProfile.senderEmail}
                      onChange={(e) =>
                        setInvoiceProfile({ ...invoiceProfile, senderEmail: e.target.value })
                      }
                      style={{
                        width: '100%',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        background: '#f8fafc',
                      }}
                      required
                    />
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      Must match authenticated Gmail address
                    </span>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={invoiceProfile.phone || ''}
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, phone: e.target.value })}
                      placeholder="e.g. 0400 000 000"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                    />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                      Business Address / Suburb
                    </label>
                    <input
                      type="text"
                      value={invoiceProfile.address || ''}
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, address: e.target.value })}
                      placeholder="e.g. Melbourne, VIC 3000"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                  <h4 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.4rem', color: '#334155' }}>
                    Bank Details for Invoices (Transfer / Account / Cheque)
                  </h4>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                    These instructions appear on unpaid invoices so customers can pay via direct deposit.
                  </p>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: '1rem',
                    }}
                  >
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                        Bank Name
                      </label>
                      <input
                        type="text"
                        value={invoiceProfile.bankName || ''}
                        onChange={(e) =>
                          setInvoiceProfile({ ...invoiceProfile, bankName: e.target.value })
                        }
                        placeholder="e.g. Commonwealth Bank"
                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                        BSB
                      </label>
                      <input
                        type="text"
                        value={invoiceProfile.bsb || ''}
                        onChange={(e) => setInvoiceProfile({ ...invoiceProfile, bsb: e.target.value })}
                        placeholder="e.g. 063-000"
                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                        Account Number
                      </label>
                      <input
                        type="text"
                        value={invoiceProfile.accountNumber || ''}
                        onChange={(e) =>
                          setInvoiceProfile({ ...invoiceProfile, accountNumber: e.target.value })
                        }
                        placeholder="e.g. 1234 5678"
                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                        Account Name
                      </label>
                      <input
                        type="text"
                        value={invoiceProfile.accountName || ''}
                        onChange={(e) =>
                          setInvoiceProfile({ ...invoiceProfile, accountName: e.target.value })
                        }
                        placeholder="e.g. Suttons Window Cleaning"
                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                        Payment Terms (Days)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="90"
                        value={invoiceProfile.paymentTermsDays || 14}
                        onChange={(e) =>
                          setInvoiceProfile({
                            ...invoiceProfile,
                            paymentTermsDays: parseInt(e.target.value) || 14,
                          })
                        }
                        style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Gmail Sending & Authorization Card */}
              <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid #0284c7' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div>
                    <h3
                      style={{
                        fontSize: '1.2rem',
                        fontWeight: 600,
                        margin: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <span>✉ Gmail Sending &amp; Authorization</span>
                    </h3>
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.25rem',
                        marginBottom: 0,
                      }}
                    >
                      Configure and test sending invoices and receipts directly from{' '}
                      <strong>{invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com'}</strong> via
                      Gmail API.
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.85rem', padding: '0.45rem 0.9rem', minHeight: '38px' }}
                      onClick={handleAuthorizeGmail}
                      disabled={authorizingGmail || sendingTestEmail}
                    >
                      {authorizingGmail ? 'Connecting...' : '🔑 Authorize / Connect Gmail'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.85rem', padding: '0.45rem 0.9rem', minHeight: '38px' }}
                      onClick={handleSendTestEmail}
                      disabled={authorizingGmail || sendingTestEmail}
                      title="Sends a test email to your own Gmail address with a sample PDF"
                    >
                      {sendingTestEmail ? 'Sending Test Email...' : '✉ Send Test Email'}
                    </button>
                  </div>
                </div>

                {gmailStatus?.connected && (
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      backgroundColor: '#e8f5e9',
                      color: '#166534',
                      borderRadius: '6px',
                      fontSize: '0.9rem',
                      fontWeight: 500,
                      marginBottom: '0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <span>✓</span>
                    <span>
                      <strong>Connected Permanently:</strong> Gmail offline authorization is saved for{' '}
                      <u>{gmailStatus.email}</u>. Any approved user can mark shops as done and emails
                      will be sent automatically without login popups.
                    </span>
                  </div>
                )}

                {gmailStatus?.error && (
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      backgroundColor: '#fee2e2',
                      color: '#991b1b',
                      borderRadius: '6px',
                      fontSize: '0.9rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <strong>Authorization Failed:</strong> {gmailStatus.error}
                  </div>
                )}

                {testEmailStatus?.success && (
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      backgroundColor: '#e8f5e9',
                      color: '#166534',
                      borderRadius: '6px',
                      fontSize: '0.9rem',
                      fontWeight: 500,
                      marginBottom: '0.75rem',
                    }}
                  >
                    ✓ {testEmailStatus.success}
                  </div>
                )}

                {testEmailStatus?.error && (
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      backgroundColor: '#fee2e2',
                      color: '#991b1b',
                      borderRadius: '6px',
                      fontSize: '0.9rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <strong>Test Email Error:</strong> {testEmailStatus.error}
                  </div>
                )}

                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '0.85rem 1rem',
                    fontSize: '0.85rem',
                    color: '#334155',
                    marginTop: '0.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  <div>
                    <strong>OAuth Client ID:</strong>{' '}
                    <code
                      style={{
                        fontSize: '0.8rem',
                        background: '#e2e8f0',
                        padding: '0.15rem 0.4rem',
                        borderRadius: '4px',
                      }}
                    >
                      {GOOGLE_OAUTH_CLIENT_ID
                        ? `${GOOGLE_OAUTH_CLIENT_ID.slice(0, 16)}...apps.googleusercontent.com`
                        : 'Not configured'}
                    </code>
                  </div>
                  <div style={{ marginTop: '0.25rem' }}>
                    <strong>Do I need to set this up every time?</strong>
                    <p style={{ margin: '0.2rem 0 0 0', color: '#64748b', lineHeight: 1.45 }}>
                      <strong>No, this is a one-time setup.</strong> Once Lori clicks{' '}
                      <strong>Authorize / Connect Gmail</strong> once and approves access for{' '}
                      <code>{invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com'}</code>, a
                      permanent offline token is securely saved in Firestore. From then on, marking
                      shops as done on any device sends emails automatically in the background without
                      ever asking anyone to log in again.
                    </p>
                  </div>
                </div>
              </div>

              {saveMessage && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: '#e8f5e9',
                    color: 'var(--success)',
                    borderRadius: '6px',
                    marginBottom: '1rem',
                    fontWeight: 600,
                  }}
                >
                  ✓ {saveMessage}
                </div>
              )}

              {saveError && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: '#ffebee',
                    color: 'var(--danger)',
                    borderRadius: '6px',
                    marginBottom: '1rem',
                    fontWeight: 600,
                  }}
                >
                  ⚠ {saveError}
                </div>
              )}

              <div style={{ marginBottom: '2rem' }}>
                <button
                  type="submit"
                  className="btn btn-success"
                  disabled={saving}
                  style={{ padding: '0.65rem 1.5rem', fontSize: '1rem' }}
                >
                  {saving ? 'Saving...' : '💾 Save Settings'}
                </button>
              </div>
            </form>

            {/* Data Export Card */}
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                Data Export
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Export all customer business records, pricing, and notes to an Excel spreadsheet.
              </p>
              {exportMessage && (
                <div
                  style={{
                    padding: '0.6rem 0.8rem',
                    backgroundColor: '#e8f5e9',
                    color: 'var(--success)',
                    borderRadius: '6px',
                    fontSize: '0.9rem',
                    marginBottom: '0.75rem',
                    fontWeight: 500,
                  }}
                >
                  ✓ {exportMessage}
                </div>
              )}
              <button
                type="button"
                className="btn"
                onClick={handleExportBusinesses}
                disabled={exportingBiz}
                style={{ padding: '0.6rem 1.25rem', fontSize: '0.95rem', gap: '0.5rem' }}
              >
                <span>📊</span> {exportingBiz ? 'Exporting...' : 'Export All Businesses to Excel'}
              </button>
            </div>

            {/* Import Seed Data Card */}
            <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid #f57c00' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                Import Seed Data
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Initialize or reset database records with predefined rounds, businesses, and pricing
                structures.
              </p>

              {importing && (
                <div style={{ marginBottom: '1.25rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.85rem',
                      marginBottom: '0.35rem',
                      fontWeight: 600,
                    }}
                  >
                    <span>{importProgressText}</span>
                    <span>{importPercent}%</span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: '10px',
                      backgroundColor: '#e0e0e0',
                      borderRadius: '5px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${importPercent}%`,
                        height: '100%',
                        backgroundColor: 'var(--primary)',
                        transition: 'width 0.3s ease-in-out',
                      }}
                    />
                  </div>
                </div>
              )}

              {importResult && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: '#e8f5e9',
                    color: 'var(--success)',
                    borderRadius: '6px',
                    marginBottom: '1rem',
                    fontWeight: 600,
                  }}
                >
                  ✓ {importResult}
                </div>
              )}

              {importError && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: '#ffebee',
                    color: 'var(--danger)',
                    borderRadius: '6px',
                    marginBottom: '1rem',
                    fontWeight: 600,
                  }}
                >
                  ⚠ {importError}
                </div>
              )}

              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleImportBundledSeed}
                  disabled={importing}
                  style={{ padding: '0.6rem 1.2rem', fontSize: '0.95rem', fontWeight: 600 }}
                >
                  📦 Load Bundled Seed (tools/out/seed.json)
                </button>

                <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>or</span>

                <label
                  className="btn btn-secondary"
                  style={{
                    padding: '0.6rem 1.2rem',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    cursor: importing ? 'not-allowed' : 'pointer',
                    opacity: importing ? 0.6 : 1,
                    margin: 0,
                  }}
                >
                  📁 Upload Custom seed.json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleUploadSeedFile}
                    disabled={importing}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>
          </>
        )
      ) : null}
    </div>
  );
};
