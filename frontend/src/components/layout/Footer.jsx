// eslint-disable-next-line no-unused-vars -- Link is rendered in JSX.
import { Link } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- BrandWordmark is rendered in JSX.
import BrandWordmark from './BrandWordmark';
import './Footer.css';

const currentYear = 2026;

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <section className="footer-brand-section" aria-label="About JobHire">
          <Link className="navbar-brand footer-brand" to="/" aria-label="JobHire home">
            <img className="navbar-brand-icon" src="/jh-icon.png" alt="" />
            <BrandWordmark />
          </Link>
          <p>
            Connecting job seekers with verified employers to help every career move forward.
          </p>
        </section>

        <nav className="footer-column" aria-label="Footer navigation">
          <h2>Explore</h2>
          <Link to="/">Home</Link>
          <Link to="/jobs">Jobs</Link>
          <Link to="/about">About</Link>
          <Link to="/login">Sign in</Link>
          <Link to="/register">Register</Link>
        </nav>

        <nav className="footer-column" aria-label="Legal and trust">
          <h2>Legal &amp; Trust</h2>
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/terms">Terms of Service</Link>
        </nav>
      </div>

      <div className="footer-bottom">
        <p>© {currentYear} JobHire. All rights reserved.</p>
        <p>
          Support:{' '}
          <a href="mailto:support@jobhire.app">support@jobhire.app</a>
        </p>
      </div>
    </footer>
  );
}
