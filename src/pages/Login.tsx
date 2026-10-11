import React, { useState, useEffect } from 'react';
import { auth, googleProvider } from '../firebase';
import { signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';

export const Login: React.FC<{ onUserChange: (user: User | null) => void }> = ({ onUserChange }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      onUserChange(user);
    });
  }, [onUserChange]);

  const handleLogin = async () => {
    try {
      setError(null);
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (err.code === 'auth/configuration-not-found') {
        setError('Google sign-in is not yet enabled in the Firebase Console. In Firebase Console, go to Authentication > Sign-in method, click Google, enable it, choose support email suttonswindowcleaning@gmail.com, and click Save.');
      } else {
        setError(err.message || 'Failed to sign in');
      }
    }
  };

  const handleLogout = () => {
    signOut(auth);
  };

  return (
    <div className="container" style={{ textAlign: 'center', marginTop: '2rem' }}>
      <div className="card">
        <h2>Window Cleaning Run</h2>
        {currentUser ? (
          <div>
            <p style={{ margin: '1rem 0' }}>Signed in as: <strong>{currentUser.email}</strong></p>
            <button className="btn btn-secondary" onClick={handleLogout}>Sign Out</button>
          </div>
        ) : (
          <div>
            <p style={{ margin: '1rem 0', color: 'var(--text-muted)' }}>
              Sign in with your approved Google account to continue.
            </p>
            {error && <p style={{ color: 'var(--danger)', marginBottom: '1rem' }}>{error}</p>}
            <button className="btn btn-block" onClick={handleLogin}>
              Sign In with Google
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
