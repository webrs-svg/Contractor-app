import React, { useEffect, useState } from 'react';
import { signOut, User, onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import {
  getSettings,
  saveSettings,
  importSeed,
  listBusinesses,
  DEFAULT_INVOICE_PROFILE,
  sendTestEmail,
} from '../data/api';
import { exportBusinessesToExcel } from '../lib/export';
import { SeedFile } from '../seed.schema';
import bundledSeed from '../../tools/out/seed.json';
import { InvoiceProfile, DocumentData } from '../types';
import { addDays, getLocalDateString } from '../lib/documents';
import { renderPdfBlob } from '../lib/pdf';
import { requestGmailToken, verifySenderAccount, getStoredGmailAuth } from '../lib/gmail';
import { GOOGLE_OAUTH_CLIENT_ID } from '../config';

export const SettingsPage: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
  }, []);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Failed to sign out:', err);
    }
  };

  // Settings state
  const [contractorSharePercent, setContractorSharePercent] = useState<number>(70); // defaults to 70%
  const [allowedEmails, setAllowedEmails] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState<string>('');
  const [invoiceProfile, setInvoiceProfile] = useState<InvoiceProfile>(DEFAULT_INVOICE_PROFILE);
  const [previewingDoc, setPreviewingDoc] = useState<'invoice' | 'receipt' | null>(null);

  // Gmail OAuth testing state
  const [testingAuth, setTestingAuth] = useState<boolean>(false);
  const [authStatus, setAuthStatus] = useState<{ connected: boolean; email?: string; error?: string } | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState<boolean>(false);
  const [testEmailResult, setTestEmailResult] = useState<{ success?: string; error?: string } | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Business export state
  const [exportingBusinesses, setExportingBusinesses] = useState<boolean>(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  // Seed import state
  const [importing, setImporting] = useState<boolean>(false);
  const [importProgressText, setImportProgressText] = useState<string>('');
  const [importProgressPercent, setImportProgressPercent] = useState<number>(0);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);



  // Load existing settings
  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    Promise.all([getSettings(), getStoredGmailAuth()])
      .then(([s, storedAuth]) => {
        if (!isMounted) return;
        if (typeof s.contractorShare === 'number') {
          // If Firestore returns 0.6 or 0.7, format as percentage
          setContractorSharePercent(Math.round(s.contractorShare * 100));
        } else {
          setContractorSharePercent(70);
        }

        if (Array.isArray(s.allowedEmails)) {
          setAllowedEmails(s.allowedEmails);
        }

        const profile = s.invoiceProfile
          ? { ...DEFAULT_INVOICE_PROFILE, ...s.invoiceProfile }
          : DEFAULT_INVOICE_PROFILE;
        setInvoiceProfile(profile);

        if (storedAuth?.refreshToken) {
          setAuthStatus({
            connected: true,
            email: storedAuth.email || profile.senderEmail,
          });
        }
      })
      .catch((err) => {
        console.error('Failed to load settings:', err);
        if (isMounted) {
          setSaveError('Failed to load settings from server.');
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Save Settings
  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    try {
      setSavingSettings(true);
      setSaveSuccess(null);
      setSaveError(null);

      const shareDecimal = contractorSharePercent / 100;

      await saveSettings({
        contractorShare: shareDecimal,
        allowedEmails,
        invoiceProfile,
      });

      setSaveSuccess('Settings saved successfully!');
      setTimeout(() => setSaveSuccess(null), 3500);
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      setSaveError(err?.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  // Preview Sample PDF
  const handlePreviewPdf = async (type: 'invoice' | 'receipt') => {
    setPreviewingDoc(type);
    try {
      const todayIso = getLocalDateString();
      const sampleDoc: DocumentData = {
        type,
        number: type === 'invoice' ? 'INV-0001' : 'REC-0001',
        issueDate: todayIso,
        dueDate: type === 'invoice' ? addDays(todayIso, invoiceProfile.paymentTermsDays ?? 14) : undefined,
        seller: invoiceProfile,
        customer: {
          name: 'Sample Cafe & Bakery',
          address: '123 High Street, Richmond VIC 3121',
          email: ['manager@samplecafe.com.au'],
        },
        lines: [
          { description: 'Window cleaning - Shopfront and side panels', amount: 65.0 },
        ],
        total: 65.0,
        paymentMethod: type === 'invoice' ? 'transfer' : 'cash',
        accountCycle: type === 'invoice' ? '14 Days' : undefined,
      };

      const blob = await renderPdfBlob(sampleDoc);
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      if (!win) {
        // Fallback for mobile/browsers with popup blockers: download/trigger directly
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
      setPreviewingDoc(null);
    }
  };

  // Test Gmail OAuth connection (forces offline consent so a permanent refresh_token is saved in Firestore)
  const handleTestAuth = async () => {
    setTestingAuth(true);
    setAuthStatus(null);
    setTestEmailResult(null);
    try {
      const email = invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com';
      const token = await requestGmailToken(email, {
        interactive: true,
        forceConsent: true,
      });
      const verified = await verifySenderAccount(token, email);
      setAuthStatus({ connected: true, email: verified.email });
    } catch (err: any) {
      console.error('Gmail Authorization error:', err);
      setAuthStatus({
        connected: false,
        error: err?.message || 'Failed to authorize Gmail account',
      });
    } finally {
      setTestingAuth(false);
    }
  };

  // Send a test email to the contractor's own Gmail
  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setTestEmailResult(null);
    try {
      const email = invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com';
      const res = await sendTestEmail({ ...invoiceProfile, senderEmail: email });
      setTestEmailResult({
        success: `Test email sent successfully to ${email}! (Message ID: ${res.id}). Check your inbox or Sent folder.`,
      });
      setAuthStatus({ connected: true, email });
    } catch (err: any) {
      console.error('Test email sending failed:', err);
      setTestEmailResult({
        error: err?.message || 'Failed to send test email.',
      });
    } finally {
      setSendingTestEmail(false);
    }
  };

  // Add Email
  const handleAddEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const email = newEmail.trim().toLowerCase();

    if (!email) return;

    // Basic email regex
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      alert('Please enter a valid email address.');
      return;
    }

    if (allowedEmails.map((e) => e.toLowerCase()).includes(email)) {
      alert('This email is already in the approved list.');
      return;
    }

    setAllowedEmails((prev) => [...prev, email]);
    setNewEmail('');
  };

  // Remove Email
  const handleRemoveEmail = (emailToRemove: string) => {
    if (allowedEmails.length <= 1) {
      if (!window.confirm('Removing the last approved email might lock everyone out of the system. Are you sure?')) {
        return;
      }
    }
    setAllowedEmails((prev) => prev.filter((e) => e !== emailToRemove));
  };

  // Export all businesses
  const handleExportBusinesses = async () => {
    try {
      setExportingBusinesses(true);
      setExportSuccess(null);

      const businesses = await listBusinesses();
      if (businesses.length === 0) {
        alert('No businesses found to export.');
        return;
      }

      exportBusinessesToExcel(businesses, 'businesses.xlsx');
      setExportSuccess(`Successfully exported ${businesses.length} businesses to businesses.xlsx`);
      setTimeout(() => setExportSuccess(null), 4000);
    } catch (err: any) {
      console.error('Failed to export businesses:', err);
      alert(`Export failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setExportingBusinesses(false);
    }
  };

  // Helper to run seed import with progress updates
  const runSeedImport = async (seedData: SeedFile, sourceLabel: string) => {
    const confirmed = window.confirm(
      `Are you sure you want to import seed data from ${sourceLabel}? This will update rounds, businesses, and pricing structures in the database.`
    );
    if (!confirmed) return;

    try {
      setImporting(true);
      setImportProgressPercent(5);
      setImportProgressText('Starting seed import...');
      setImportSuccess(null);
      setImportError(null);

      await importSeed(seedData, (msg: string) => {
        setImportProgressText(msg);

        // Approximate percentage from message
        if (msg.includes('settings')) {
          setImportProgressPercent(10);
        } else if (msg.includes('rounds')) {
          setImportProgressPercent(25);
        } else if (msg.includes('businesses')) {
          const match = msg.match(/(\d+)\/(\d+)/);
          if (match) {
            const current = parseInt(match[1], 10);
            const total = parseInt(match[2], 10);
            setImportProgressPercent(25 + Math.round((current / total) * 35));
          } else {
            setImportProgressPercent(35);
          }
        } else if (msg.includes('round entries')) {
          const match = msg.match(/(\d+)\/(\d+)/);
          if (match) {
            const current = parseInt(match[1], 10);
            const total = parseInt(match[2], 10);
            setImportProgressPercent(60 + Math.round((current / total) * 35));
          } else {
            setImportProgressPercent(70);
          }
        } else if (msg.includes('completed')) {
          setImportProgressPercent(100);
        }
      });

      setImportProgressPercent(100);
      setImportSuccess(`Seed data successfully imported from ${sourceLabel}!`);
    } catch (err: any) {
      console.error('Seed import failed:', err);
      setImportError(err?.message || 'Failed to import seed data.');
    } finally {
      setImporting(false);
    }
  };

  // Bundled seed import
  const handleImportBundled = () => {
    runSeedImport(bundledSeed as unknown as SeedFile, 'bundled tools/out/seed.json');
  };

  // Custom seed file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text) as SeedFile;

        if (!parsed.rounds || !parsed.businesses || !parsed.roundEntries) {
          throw new Error('Invalid seed file: missing rounds, businesses, or roundEntries arrays.');
        }

        await runSeedImport(parsed, file.name);
      } catch (err: any) {
        console.error('File parsing error:', err);
        setImportError(`Invalid JSON file: ${err?.message || 'Parse error'}`);
      } finally {
        e.target.value = ''; // Reset file input
      }
    };
    reader.onerror = () => {
      setImportError('Failed to read the selected file.');
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div className="container" style={{ maxWidth: '850px', paddingBottom: '3rem' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>System Settings</h2>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Configure contractor splits, authentication whitelist, and manage system data
        </p>
      </div>

      {/* Logged-in Account Box */}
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
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, margin: '0 0 0.25rem 0' }}>
            Account Session
          </h3>
          <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-muted)' }}>
            Signed in as:{' '}
            <strong style={{ color: 'var(--text)' }}>
              {currentUser?.email || 'Unknown user'}
            </strong>
            {currentUser?.displayName ? ` (${currentUser.displayName})` : ''}
          </p>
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

      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p>Loading settings...</p>
        </div>
      ) : (
        <>
          {/* Section 1: Contractor Share & Approved Emails Form */}
          <form onSubmit={handleSaveSettings}>
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                Contractor Share Percentage
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Default contractor split applied when calculating daily and monthly earnings.
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', maxWidth: '300px' }}>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={contractorSharePercent}
                  onChange={(e) => setContractorSharePercent(Number(e.target.value))}
                  required
                  style={{
                    width: '120px',
                    padding: '0.5rem 0.75rem',
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    textAlign: 'right',
                  }}
                />
                <span style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-muted)' }}>%</span>
              </div>
            </div>

            {/* Approved Emails Card */}
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                Approved User Emails
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Only users authenticated with these Google email addresses are allowed access to the app.
              </p>

              {/* Add email input */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  marginBottom: '1rem',
                  maxWidth: '500px',
                }}
              >
                <input
                  type="email"
                  placeholder="name@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.75rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    fontSize: '0.95rem',
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddEmail(e);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleAddEmail}
                  disabled={!newEmail.trim()}
                  style={{ padding: '0.5rem 1rem', fontSize: '0.9rem' }}
                >
                  + Add Email
                </button>
              </div>

              {/* Email List */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  overflow: 'hidden',
                  backgroundColor: '#fafafa',
                }}
              >
                {allowedEmails.length === 0 ? (
                  <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No emails in approved list.
                  </div>
                ) : (
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {allowedEmails.map((email, idx) => (
                      <li
                        key={idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '0.65rem 1rem',
                          borderBottom: idx < allowedEmails.length - 1 ? '1px solid var(--border)' : 'none',
                          backgroundColor: 'var(--surface)',
                        }}
                      >
                        <span style={{ fontSize: '0.95rem', fontWeight: 500 }}>{email}</span>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => handleRemoveEmail(email)}
                          style={{
                            padding: '0.25rem 0.6rem',
                            fontSize: '0.8rem',
                            borderRadius: '4px',
                          }}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Invoice & Receipt Configuration Card */}
            <div className="card" style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 600, margin: 0 }}>
                    🧾 Invoice & Receipt Details
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    Used on customer emails and generated PDF dockets/invoices. ABN is included (not registered for GST).
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem', minHeight: '36px' }}
                    onClick={() => handlePreviewPdf('invoice')}
                    disabled={previewingDoc !== null}
                  >
                    {previewingDoc === 'invoice' ? 'Generating...' : '📄 Preview Invoice PDF'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem', minHeight: '36px' }}
                    onClick={() => handlePreviewPdf('receipt')}
                    disabled={previewingDoc !== null}
                  >
                    {previewingDoc === 'receipt' ? 'Generating...' : '🧾 Preview Receipt PDF'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                    Trading Name
                  </label>
                  <input
                    type="text"
                    value={invoiceProfile.tradingName}
                    onChange={(e) => setInvoiceProfile({ ...invoiceProfile, tradingName: e.target.value })}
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
                    onChange={(e) => setInvoiceProfile({ ...invoiceProfile, senderEmail: e.target.value })}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)', background: '#f8fafc' }}
                    required
                  />
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Must match authenticated Gmail address</span>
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

              {/* Bank Details Sub-section for Invoices */}
              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                <h4 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.4rem', color: '#334155' }}>
                  Bank Details for Invoices (Transfer / Account / Cheque)
                </h4>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                  These instructions appear on unpaid invoices so customers can pay via direct deposit.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.3rem' }}>
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={invoiceProfile.bankName || ''}
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, bankName: e.target.value })}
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
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, accountNumber: e.target.value })}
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
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, accountName: e.target.value })}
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
                      onChange={(e) => setInvoiceProfile({ ...invoiceProfile, paymentTermsDays: parseInt(e.target.value) || 14 })}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid var(--border)' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Gmail Sending & Authorization Card */}
            <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid #0284c7' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 600, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span>✉ Gmail Sending & Authorization</span>
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem', marginBottom: 0 }}>
                    Configure and test sending invoices and receipts directly from <strong>{invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com'}</strong> via Gmail API.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.85rem', padding: '0.45rem 0.9rem', minHeight: '38px' }}
                    onClick={handleTestAuth}
                    disabled={testingAuth || sendingTestEmail}
                  >
                    {testingAuth ? 'Connecting...' : '🔑 Authorize / Connect Gmail'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.85rem', padding: '0.45rem 0.9rem', minHeight: '38px' }}
                    onClick={handleSendTestEmail}
                    disabled={testingAuth || sendingTestEmail}
                    title="Sends a test email to your own Gmail address with a sample PDF"
                  >
                    {sendingTestEmail ? 'Sending Test Email...' : '✉ Send Test Email'}
                  </button>
                </div>
              </div>

              {/* Status & Feedback alerts */}
              {authStatus?.connected && (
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
                    <strong>Connected Permanently:</strong> Gmail offline authorization is saved for <u>{authStatus.email}</u>. Any approved user can mark shops as done and emails will be sent automatically without login popups.
                  </span>
                </div>
              )}

              {authStatus?.error && (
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
                  <strong>Authorization Failed:</strong> {authStatus.error}
                </div>
              )}

              {testEmailResult?.success && (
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
                  ✓ {testEmailResult.success}
                </div>
              )}

              {testEmailResult?.error && (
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
                  <strong>Test Email Error:</strong> {testEmailResult.error}
                </div>
              )}

              {/* Informational Guidance / FAQ */}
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
                  <code style={{ fontSize: '0.8rem', background: '#e2e8f0', padding: '0.15rem 0.4rem', borderRadius: '4px' }}>
                    {GOOGLE_OAUTH_CLIENT_ID ? `${GOOGLE_OAUTH_CLIENT_ID.slice(0, 16)}...apps.googleusercontent.com` : 'Not configured'}
                  </code>
                </div>
                <div style={{ marginTop: '0.25rem' }}>
                  <strong>Do I need to set this up every time?</strong>
                  <p style={{ margin: '0.2rem 0 0 0', color: '#64748b', lineHeight: 1.45 }}>
                    <strong>No, this is a one-time setup.</strong> Once Lori clicks <strong>Authorize / Connect Gmail</strong> once and approves access for <code>{invoiceProfile.senderEmail || 'sttnwndwcleaning@gmail.com'}</code>, a permanent offline token is securely saved in Firestore. From then on, marking shops as done on any device sends emails automatically in the background without ever asking anyone to log in again.
                  </p>
                </div>
              </div>
            </div>

            {/* Save Settings feedback & button */}
            {saveSuccess && (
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
                ✓ {saveSuccess}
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
                disabled={savingSettings}
                style={{ padding: '0.65rem 1.5rem', fontSize: '1rem' }}
              >
                {savingSettings ? 'Saving...' : '💾 Save Settings'}
              </button>
            </div>
          </form>

          {/* Section 2: Data Export */}
          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
              Data Export
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Export all customer business records, pricing, and notes to an Excel spreadsheet.
            </p>

            {exportSuccess && (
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
                ✓ {exportSuccess}
              </div>
            )}

            <button
              type="button"
              className="btn"
              onClick={handleExportBusinesses}
              disabled={exportingBusinesses}
              style={{ padding: '0.6rem 1.25rem', fontSize: '0.95rem', gap: '0.5rem' }}
            >
              <span>📊</span>
              {exportingBusinesses ? 'Exporting...' : 'Export All Businesses to Excel'}
            </button>
          </div>

          {/* Section 3: Import Seed Data */}
          <div
            className="card"
            style={{
              marginBottom: '1.5rem',
              borderLeft: '4px solid #f57c00',
            }}
          >
            <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '0.5rem' }}>
              Import Seed Data
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Initialize or reset database records with predefined rounds, businesses, and pricing structures.
            </p>

            {/* Live Progress Bar and Status Text */}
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
                  <span>{importProgressPercent}%</span>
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
                      width: `${importProgressPercent}%`,
                      height: '100%',
                      backgroundColor: 'var(--primary)',
                      transition: 'width 0.3s ease-in-out',
                    }}
                  />
                </div>
              </div>
            )}

            {importSuccess && (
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
                ✓ {importSuccess}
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

            <div
              style={{
                display: 'flex',
                gap: '1rem',
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              {/* Button 1: Bundled seed */}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleImportBundled}
                disabled={importing}
                style={{
                  padding: '0.6rem 1.2rem',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                }}
              >
                📦 Load Bundled Seed (tools/out/seed.json)
              </button>

              <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>or</span>

              {/* Button 2 / File input: Custom seed file */}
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
                  onChange={handleFileUpload}
                  disabled={importing}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>


        </>
      )}
    </div>
  );
};

export const Settings = SettingsPage;
export default SettingsPage;
