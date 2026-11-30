// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- Navbar is referenced in JSX.
import Navbar from '../components/layout/Navbar';
import './HomePage.css';

export default function About() {
  return (
    <div className="home-page">
      <Navbar />
      <main>
        <section className="home-hero">
          <div className="home-hero-content">
            <p className="home-hero-eyebrow">About JobHire</p>
            <h1>Better connections between people and work.</h1>
            <p className="home-hero-copy">
              JobHire helps candidates discover opportunities and gives employers a clear way to share them.
            </p>
          </div>
        </section>

        <section className="home-how-it-works" aria-labelledby="about-how-title">
          <div className="home-section-heading">
            <p className="home-section-eyebrow">Our approach</p>
            <h2 id="about-how-title">A simpler job search</h2>
          </div>
          <ol className="home-steps">
            <li><span>01</span><strong>Find opportunities</strong><p>Search roles by title, company, and location.</p></li>
            <li><span>02</span><strong>Learn about the role</strong><p>Review the details before taking your next step.</p></li>
            <li><span>03</span><strong>Move forward</strong><p>Connect with employers and build your next chapter.</p></li>
            <li><span>04</span><strong>Grow your career</strong><p>Keep discovering work that matches your goals.</p></li>
          </ol>
          <p className="home-section-heading">
            <Link className="job-card-link" to="/jobs">Explore open jobs</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
