import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from '../firebase';
import { watchSettings, watchUserProfiles } from '../data/settings';
import {
  applyUserProfileOverrides,
  getUserProfile,
  isUserAdmin,
  isUserApproved,
  normalizeEmail,
} from '../lib/users';
import { Settings, UserAccount } from '../types';

export type AccessState = 'idle' | 'checking' | 'approved' | 'denied';

export interface UserContextValue {
  user: User | null;
  setUser: (user: User | null) => void;
  email: string;
  profile: UserAccount | null;
  isAdmin: boolean;
  settings: Settings | null;
  accessState: AccessState;
}

const UserContext = createContext<UserContextValue | undefined>(undefined);

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [rawSettings, setRawSettings] = useState<Settings | null>(null);
  const [profileOverrides, setProfileOverrides] = useState<Record<string, string>>({});
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setRawSettings(null);
        setProfileOverrides({});
        setPermissionDenied(false);
        setLoadingSettings(false);
      }
    });
  }, []);

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!uid) {
      setLoadingSettings(false);
      return;
    }

    setLoadingSettings(true);
    setPermissionDenied(false);

    const unsubSettings = watchSettings(
      (nextSettings) => {
        setRawSettings(nextSettings);
        setPermissionDenied(false);
        setLoadingSettings(false);
      },
      (err: unknown) => {
        if ((err as { code?: string } | null)?.code === 'permission-denied') {
          setPermissionDenied(true);
        }
        setLoadingSettings(false);
      }
    );

    const unsubProfiles = watchUserProfiles((profiles) => {
      setProfileOverrides(profiles);
    });

    return () => {
      unsubSettings();
      unsubProfiles();
    };
  }, [uid]);

  const settings = useMemo(
    () => applyUserProfileOverrides(rawSettings, profileOverrides),
    [rawSettings, profileOverrides]
  );

  const email = normalizeEmail(user?.email);

  const accessState: AccessState = useMemo(() => {
    if (!user) return 'idle';
    if (permissionDenied) return 'denied';
    if (loadingSettings || !settings) return 'checking';
    return isUserApproved(email, settings) ? 'approved' : 'denied';
  }, [user, permissionDenied, loadingSettings, settings, email]);

  const profile = useMemo(() => getUserProfile(email, settings), [email, settings]);
  const isAdmin = useMemo(() => isUserAdmin(email, settings), [email, settings]);

  const value = useMemo<UserContextValue>(
    () => ({
      user,
      setUser,
      email,
      profile,
      isAdmin,
      settings,
      accessState,
    }),
    [user, email, profile, isAdmin, settings, accessState]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
};

export function useCurrentUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error('useCurrentUser must be used within a UserProvider');
  }
  return ctx;
}
