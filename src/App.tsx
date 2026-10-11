import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { User } from 'firebase/auth';
import { NavBar } from './components/NavBar';
import { TodayRun } from './pages/TodayRun';
import { DaySummary } from './pages/DaySummary';
import { Businesses } from './pages/Businesses';
import { BusinessEdit } from './pages/BusinessEdit';
import { Rounds } from './pages/Rounds';
import { Notes } from './pages/Notes';
import { Monthly } from './pages/Monthly';
import { SettingsPage } from './pages/Settings';
import { Login } from './pages/Login';

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);

  return (
    <BrowserRouter>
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
            <Route path="/monthly" element={<Monthly />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        ) : (
          <Route path="*" element={<Login onUserChange={setUser} />} />
        )}
      </Routes>
    </BrowserRouter>
  );
};
