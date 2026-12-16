// eslint-disable-next-line no-unused-vars -- Navbar is rendered in JSX.
import Navbar from '../components/layout/Navbar';
import './HomePage.css';
import './PolicyPage.css';

export default function TermsOfService() {
  return (
    <div className="home-page policy-page">
      <Navbar />
      <main className="policy-content">
        <p className="home-section-eyebrow">Legal &amp; Trust</p>
        <h1>Terms of Service</h1>
        <p className="policy-updated">Last updated: December 16, 2026</p>
        <p className="policy-intro">
          These terms apply when you access or use JobHire. By using the
          service, you agree to follow them.
        </p>

        <section className="policy-section">
          <h2>Using JobHire</h2>
          <p>
            JobHire helps job seekers discover opportunities and employers
            publish vacancies. You agree to provide accurate information,
            protect your account credentials, and use the service lawfully and
            respectfully.
          </p>
        </section>

        <section className="policy-section">
          <h2>Listings and applications</h2>
          <p>
            Employers are responsible for the accuracy and suitability of
            their listings. JobHire does not guarantee a listing, application,
            interview, or employment outcome. Some applications are handled on
            external websites and are subject to those sites' terms.
          </p>
        </section>

        <section className="policy-section">
          <h2>Acceptable use</h2>
          <p>
            Do not misuse the service, submit deceptive or unlawful content,
            interfere with other users, or attempt to access accounts or
            information without permission.
          </p>
        </section>

        <section className="policy-section">
          <h2>Changes and contact</h2>
          <p>
            JobHire may update these terms as the service changes. Continued
            use after an update means you accept the revised terms. For
            questions, contact{' '}
            <a href="mailto:support@jobhire.app">support@jobhire.app</a>.
          </p>
        </section>
      </main>
    </div>
  );
}
