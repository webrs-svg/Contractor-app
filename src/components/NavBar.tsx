import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';

export const NavBar: React.FC = () => {
  const { pathname } = useLocation();
  const isClientsRoute =
    pathname === '/clients' ||
    pathname.startsWith('/businesses') ||
    pathname.startsWith('/houses');

  return (
    <div className="nav-header">
      <nav className="nav-bar">
        <NavLink to="/" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Today&apos;s Run
        </NavLink>
        <NavLink to="/pending" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Pending
        </NavLink>
        <NavLink
          to="/businesses"
          className={() => `nav-link ${isClientsRoute ? 'active' : ''}`}
        >
          Clients
        </NavLink>
        <NavLink to="/quotes" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Quotes
        </NavLink>
        <NavLink to="/rounds" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Rounds
        </NavLink>
        <NavLink to="/notes" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Notes
        </NavLink>
        <NavLink to="/monthly" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Monthly
        </NavLink>
        <NavLink to="/settings" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Settings
        </NavLink>
      </nav>
      {isClientsRoute && (
        <nav className="sub-nav-bar" aria-label="Clients sections">
          <NavLink
            to="/businesses"
            className={({ isActive }) => `sub-nav-link ${isActive ? 'active' : ''}`}
          >
            Businesses
          </NavLink>
          <NavLink
            to="/houses"
            className={({ isActive }) => `sub-nav-link ${isActive ? 'active' : ''}`}
          >
            Houses
          </NavLink>
        </nav>
      )}
    </div>
  );
};
