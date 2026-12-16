// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- BrandWordmark is rendered in JSX.
import BrandWordmark from '../components/layout/BrandWordmark';
import './AuthLayout.css';

export default function AuthLayout({ title, description, children }) {
  return (
    <main className="auth-page">
      <div className="auth-split">
        <aside className="auth-visual">
          <Link className="auth-brand" to="/" aria-label="JobHire home">
            <img className="auth-brand-icon" src="/jh-icon.png" alt="JobHire logo" />
            <BrandWordmark />
          </Link>

          <div className="auth-promo-copy">
            <p className="auth-eyebrow">Your next chapter starts here</p>
            <h1>Find work that moves you forward.</h1>
            <p className="auth-promo-description">
              Discover opportunities, connect with great teams, and build a career you love.
            </p>
          </div>

          <section className="auth-promo-card" aria-label="About JobHire">
            <div className="auth-promo-card-heading">
              <span className="auth-avatar" aria-hidden="true">JH</span>
              <div>
                <p className="auth-promo-card-title">Your next move</p>
                <p className="auth-promo-card-subtitle">A clearer path to work</p>
              </div>
            </div>
            <p className="auth-promo-card-copy">
              Explore opportunities, compare job details, and take your next career step with JobHire.
            </p>
          </section>
        </aside>

        <section className="auth-panel" aria-label={title}>
          <div className="auth-content">
            <div className="auth-heading">
              <h2>{title}</h2>
              <p>{description}</p>
            </div>
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
