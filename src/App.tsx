import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import { getSettings } from './data/api';
import { NavBar } from './components/NavBar';
import { TodayRun } from './pages/TodayRun';
import { DaySummary } from './pages/DaySummary';
import { Businesses } from './pages/Businesses';
import { BusinessEdit } from './pages/BusinessEdit';
import { Rounds } from './pages/Rounds';
import { Notes } from './pages/Notes';
import { Pending } from './pages/Pending';
import { Monthly } from './pages/Monthly';
import { SettingsPage } from './pages/Settings';
import { Login } from './pages/Login';

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [accessState, setAccessState] = useState<'idle' | 'checking' | 'approved' | 'denied'>('idle');

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!uid) {
      setAccessState('idle');
      return;
    }

    let cancelled = false;
    setAccessState('checking');

    getSettings()
      .then(() => {
        if (!cancelled) {
          setAccessState('approved');
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (err?.code === 'permission-denied') {
          setAccessState('denied');
        } else {
          setAccessState('approved');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  return (
    <BrowserRouter>
      {user && (accessState === 'checking' || accessState === 'idle') ? (
        <div
          className="container"
          style={{
            minHeight: '80vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '460px',
              textAlign: 'center',
              padding: '2rem 1.5rem',
              margin: 0,
            }}
          >
            <h2 style={{ marginBottom: '0.5rem' }}>Window Cleaning Run</h2>
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Checking account access...
            </p>
          </div>
        </div>
      ) : user && accessState === 'denied' ? (
        <div
          className="container"
          style={{
            minHeight: '80vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '460px',
              textAlign: 'center',
              padding: '2rem 1.5rem',
              margin: 0,
            }}
          >
            <h2 style={{ color: 'var(--danger)', marginBottom: '0.75rem' }}>Access Denied</h2>
            <p style={{ marginBottom: '0.75rem' }}>
              Signed in as <strong>{user.email || 'Unknown account'}</strong>.
            </p>
            <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
              This account is not on the approved users list. Please sign out and sign in with an approved Google account.
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => signOut(auth).catch(console.error)}
            >
              Sign Out
            </button>
          </div>
        </div>
      ) : (
        <>
          {user && <NavBar />}
          <Routes>
            <Route path="/login" element={<Login onUserChange={setUser} />} />
            {user ? (
              <>
                <Route path="/" element={<TodayRun />} />
                <Route path="/day/:dayId" element={<DaySummary />} />
                <Route path="/businesses" element={<Businesses />} />
                <Route path="/businesses/:id" element={<BusinessEdit />} />
                <Route path="/rounds" element={<Rounds />} />
                <Route path="/notes" element={<Notes />} />
                <Route path="/pending" element={<Pending />} />
                <Route path="/monthly" element={<Monthly />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </>
            ) : (
              <Route path="*" element={<Login onUserChange={setUser} />} />
            )}
          </Routes>
        </>
      )}
    </BrowserRouter>
  );
};
