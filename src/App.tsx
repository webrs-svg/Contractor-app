import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { auth } from './firebase';
import { UserProvider, useCurrentUser } from './context/UserContext';
import { NavBar } from './components/NavBar';
import { Login } from './pages/Login';
import { TodayRun } from './pages/TodayRun';
import { DaySummary } from './pages/DaySummary';
import { Businesses } from './pages/Businesses';
import { BusinessEdit } from './pages/BusinessEdit';
import { Rounds } from './pages/Rounds';
import { Notes } from './pages/Notes';
import { Pending } from './pages/Pending';
import { Monthly } from './pages/Monthly';
import { Settings } from './pages/Settings';
import { Quotes } from './pages/Quotes';

const AppRoutes: React.FC = () => {
  const { user, setUser, accessState } = useCurrentUser();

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
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>Checking account access...</p>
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
              This account is not active on the approved users list. Please sign out and sign in
              with an approved Google account.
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
                <Route path="/clients" element={<Navigate to="/businesses" replace />} />
                <Route path="/businesses" element={<Businesses clientType="business" />} />
                <Route
                  path="/businesses/:id"
                  element={<BusinessEdit defaultClientType="business" />}
                />
                <Route path="/houses" element={<Businesses clientType="house" />} />
                <Route
                  path="/houses/:id"
                  element={<BusinessEdit defaultClientType="house" />}
                />
                <Route path="/quotes" element={<Quotes />} />
                <Route path="/rounds" element={<Rounds />} />
                <Route path="/notes" element={<Notes />} />
                <Route path="/pending" element={<Pending />} />
                <Route path="/monthly" element={<Monthly />} />
                <Route path="/settings" element={<Settings />} />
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

export const App: React.FC = () => {
  return (
    <UserProvider>
      <AppRoutes />
    </UserProvider>
  );
};
