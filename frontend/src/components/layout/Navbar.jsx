import { useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { normalizeRole } from '../../auth/roles';
// eslint-disable-next-line no-unused-vars -- BrandWordmark is rendered in JSX.
import BrandWordmark from './BrandWordmark';
import './Navbar.css';

export default function Navbar() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const role = normalizeRole(user?.role);
  const isEmployer = role === 'employer';
  const isCandidate = role === 'jobseeker';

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
        <Link className="navbar-brand" to="/" onClick={closeMenu} aria-label="JobHire home">
          <img className="navbar-brand-icon" src="/jh-icon.png" alt="JobHire logo" />
          <BrandWordmark />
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
                {isCandidate && (
                  <>
                    <Link className="navbar-link" to="/my-applications" onClick={closeMenu}>
                      My Applications
                    </Link>
                    <Link className="navbar-link" to="/candidate/profile" onClick={closeMenu}>
                      Candidate Profile
                    </Link>
                  </>
                )}
                {isEmployer && (
                  <>
                    <Link
                      className="navbar-link navbar-post-job"
                      to="/dashboard?createJob=1"
                      onClick={closeMenu}
                    >
                      Post a Job
                    </Link>
                    <Link
                      className="navbar-link"
                      to="/dashboard#manage-jobs"
                      onClick={closeMenu}
                    >
                      Employer Dashboard
                    </Link>
                  </>
                )}
                {role === 'admin' && (
                  <Link className="navbar-link" to="/admin" onClick={closeMenu}>
                    Admin Dashboard
                  </Link>
                )}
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
