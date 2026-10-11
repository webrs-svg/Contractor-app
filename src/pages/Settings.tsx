import React, { useEffect, useState } from 'react';
import {
  getSettings,
  saveSettings,
  importSeed,
  listBusinesses,
} from '../data/api';
import { exportBusinessesToExcel } from '../lib/export';
import { SeedFile } from '../seed.schema';
import bundledSeed from '../../tools/out/seed.json';

export const SettingsPage: React.FC = () => {
  // Settings state
  const [contractorSharePercent, setContractorSharePercent] = useState<number>(70); // defaults to 70%
  const [allowedEmails, setAllowedEmails] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState<string>('');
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

    getSettings()
      .then((s) => {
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
