import { useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import './Navbar.css';

export default function Navbar() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const closeMenu = () => {
    setMenuOpen(false);
  };

  const handleLogout = () => {
    logout();
    closeMenu();
    navigate('/login', { replace: true });
  };

  return (
    <header className="site-navbar">
      <div className="navbar-inner">
        <Link className="navbar-brand" to="/" onClick={closeMenu}>
          <img className="navbar-brand-icon" src="/jh-icon.png" alt="JobHire logo" />
          JobHire
        </Link>

        <button
          className="navbar-toggle"
          type="button"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>

        <nav
          className={`navbar-nav${menuOpen ? ' is-open' : ''}`}
          id="primary-navigation"
          aria-label="Primary navigation"
        >
          <div className="navbar-links">
            <Link className="navbar-link" to="/jobs" onClick={closeMenu}>Jobs</Link>
          </div>

          <div className="navbar-actions">
            {loading ? (
              <span className="navbar-auth-loading" role="status">Checking session...</span>
            ) : isAuthenticated ? (
              <>
                <Link className="navbar-link" to="/my-applications" onClick={closeMenu}>
                  My Applications
                </Link>
                <Link className="navbar-link" to="/candidate/profile" onClick={closeMenu}>
                  Candidate Profile
                </Link>
                <Link className="navbar-link navbar-post-job" to="/jobs/new" onClick={closeMenu}>
                  Post a Job
                </Link>
                <div className="navbar-user">
                  <span className="navbar-user-name">
                    {user?.displayName || user?.name || user?.email || 'Account'}
                  </span>
                  <span className="navbar-role">{user?.role || 'Staff'}</span>
                </div>
                <button className="navbar-logout" type="button" onClick={handleLogout}>
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link className="navbar-link" to="/login" onClick={closeMenu}>Login</Link>
                <Link className="navbar-link navbar-register" to="/register" onClick={closeMenu}>
                  Register
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
