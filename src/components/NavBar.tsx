import React from 'react';
import { NavLink } from 'react-router-dom';

export const NavBar: React.FC = () => {
  return (
    <nav className="nav-bar">
      <NavLink to="/" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
        Today&apos;s Run
      </NavLink>
      <NavLink to="/pending" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
        Pending
      </NavLink>
      <NavLink to="/businesses" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
        Businesses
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
  );
};
