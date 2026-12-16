// eslint-disable-next-line no-unused-vars -- Navbar is rendered in JSX.
import Navbar from '../components/layout/Navbar';
import './HomePage.css';
import './PolicyPage.css';

export default function PrivacyPolicy() {
  return (
    <div className="home-page policy-page">
      <Navbar />
      <main className="policy-content">
        <p className="home-section-eyebrow">Legal &amp; Trust</p>
        <h1>Privacy Policy</h1>
        <p className="policy-updated">Last updated: December 16, 2026</p>
        <p className="policy-intro">
          This policy explains how JobHire handles information when you use our
          job discovery and hiring services.
        </p>

        <section className="policy-section">
          <h2>Information you provide</h2>
          <p>
            Depending on how you use JobHire, you may provide account and
            contact details, profile information, job listings, application
            materials such as a resume or cover letter, and messages or other
            information you submit through the service.
          </p>
        </section>

        <section className="policy-section">
          <h2>How information is used and shared</h2>
          <p>
            Information is used to operate JobHire, support job discovery and
            applications, maintain accounts, and respond to requests. When you
            submit an application, the information you choose to include is
            shared with the relevant employer. Signing in through Google or
            Facebook is handled in part by that provider under its own privacy
            terms.
          </p>
        </section>

        <section className="policy-section">
          <h2>External job links</h2>
          <p>
            Some listings direct you to an employer or another external
            website to apply. Those websites operate independently and their
            own privacy policies govern information you provide there.
          </p>
        </section>

        <section className="policy-section">
          <h2>Your choices and questions</h2>
          <p>
            You can choose what information to submit when using JobHire.
            For questions about this policy or your information, contact us at{' '}
            <a href="mailto:support@jobhire.app">support@jobhire.app</a>.
          </p>
        </section>
      </main>
    </div>
  );
}
