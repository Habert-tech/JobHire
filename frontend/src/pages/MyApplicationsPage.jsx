import { useEffect, useState } from 'react';
import {
  downloadApplicationResume,
  getMyApplications,
  withdrawApplication
} from '../api/candidateApi';
// eslint-disable-next-line no-unused-vars -- Navbar is referenced in JSX.
import Navbar from '../components/layout/Navbar';
import { formatDate } from '../utils/formatters';
import './HomePage.css';
import '../components/jobs/JobCard.css';
import './CandidateProfilePage.css';

function getApplications(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.data)) {
    return payload.data;
  }
  if (Array.isArray(payload?.applications)) {
    return payload.applications;
  }
  throw new Error('The applications service returned an unexpected response.');
}

const WITHDRAWABLE_STATUSES = new Set([
  'pending',
  'shortlisted',
  'interview'
]);

function getApplicationStatus(application) {
  const normalized = application?.withdrawnAt
    ? 'withdrawn'
    : typeof application?.status === 'string'
      ? application.status.trim().toLowerCase()
      : '';
  return {
    label: normalized.replaceAll('_', ' ') || 'pending',
    className: WITHDRAWABLE_STATUSES.has(normalized)
      ? `job-status--application-${normalized.replaceAll('_', '-')}`
      : `job-status--application-${normalized || 'pending'}`
  };
}

export default function MyApplicationsPage() {
  const [applications, setApplications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [actionError, setActionError] = useState('');
  const [activeActionId, setActiveActionId] = useState('');

  useEffect(() => {
    let active = true;

    async function loadApplications() {
      setIsLoading(true);
      setError('');
      try {
        const results = getApplications(await getMyApplications());
        if (active) {
          setApplications(results);
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message || 'Unable to load applications.');
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    loadApplications();
    return () => {
      active = false;
    };
  }, [retryCount]);

  async function handleWithdraw(applicationId) {
    setActiveActionId(applicationId);
    setActionError('');
    try {
      const updated = await withdrawApplication(applicationId);
      setApplications((current) => current.map((application) => (
        (application._id || application.id) === applicationId ? updated : application
      )));
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || requestError.message || 'Unable to withdraw this application.');
    } finally {
      setActiveActionId('');
    }
  }

  async function handleDownload(applicationId) {
    setActiveActionId(applicationId);
    setActionError('');
    try {
      await downloadApplicationResume(applicationId);
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || requestError.message || 'Unable to download your resume.');
    } finally {
      setActiveActionId('');
    }
  }

  return (
    <div className="home-page">
      <Navbar />
      <main>
        <section className="home-jobs" aria-labelledby="applications-title">
          <div className="home-jobs-heading">
            <div>
              <p className="home-section-eyebrow">Your job search</p>
              <h1 id="applications-title">My applications</h1>
            </div>
          </div>

          {error ? (
            <div className="home-state home-error" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => setRetryCount((count) => count + 1)}>
                Try again
              </button>
            </div>
          ) : isLoading ? (
            <p className="home-state" role="status">Loading applications...</p>
          ) : applications.length ? (
            <>
            {actionError && <div className="home-state home-error" role="alert">{actionError}</div>}
            <div className="home-job-grid">
              {applications.map((application, index) => {
                const job = application.job || {};
                const applicationId = application._id || application.id || index;
                const status = getApplicationStatus(application);
                return (
                  <article className="job-card" key={applicationId}>
                    <div className="job-card-heading">
                      <span className="job-card-company-badge">{job.company || application.company || 'Company not listed'}</span>
                      <span className={`job-status ${status.className}`}>
                        {status.label}
                      </span>
                    </div>
                    <h2 className="job-card-title">
                      {job.title || application.jobTitle || 'Job application'}
                    </h2>
                    {application.employerNote && (
                      <p className="application-employer-note">
                        <strong>Employer note:</strong> {application.employerNote}
                      </p>
                    )}
                    <p>Applied {formatDate(application.createdAt || application.appliedAt)}</p>
                    <div className="job-card-actions">
                      <button
                        className="job-card-apply"
                        type="button"
                        onClick={() => handleDownload(applicationId)}
                        disabled={activeActionId === applicationId}
                      >
                        Download resume
                      </button>
                      {WITHDRAWABLE_STATUSES.has(String(application.status || '').toLowerCase()) && (
                        <button
                          className="job-card-apply"
                          type="button"
                          onClick={() => handleWithdraw(applicationId)}
                          disabled={activeActionId === applicationId}
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            </>
          ) : (
            <p className="home-state">You have not submitted any applications yet.</p>
          )}
        </section>
      </main>
    </div>
  );
}
