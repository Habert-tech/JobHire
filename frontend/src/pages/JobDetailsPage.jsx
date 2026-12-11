import { useEffect, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useParams } from 'react-router-dom';
import { fetchJobById, reportJob } from '../api/jobApi';
import { applyToJob, saveJob, unsaveJob } from '../api/candidateApi';
import { useAuth } from '../auth/useAuth';
// eslint-disable-next-line no-unused-vars -- Navbar is referenced in JSX.
import Navbar from '../components/layout/Navbar';
import {
  formatCalendarDate,
  formatDate,
  formatSalary,
  isBeforeOpenDate
} from '../utils/formatters';
import { getEducationLabel, getExperienceLabel } from '../utils/jobRequirementLabels';
import { getEmploymentTypeLabel } from '../utils/employmentTypes';
import './HomePage.css';
import '../components/jobs/JobCard.css';
import './CandidateProfilePage.css';
import './JobDetailsDiscovery.css';

const REPORT_REASONS = [
  ['duplicate', 'Duplicate vacancy'],
  ['fraud', 'Possible scam or fraud'],
  ['misleading', 'Misleading information'],
  ['expired', 'Vacancy appears to be expired'],
  ['incorrect_information', 'Incorrect information'],
  ['other', 'Other']
];
const COMPANY_VERIFICATION_LINKS = [
  { field: 'companyWebsite', label: 'Website' },
  { field: 'companyLinkedin', label: 'LinkedIn' },
  { field: 'companyInstagram', label: 'Instagram' },
  { field: 'companyTiktok', label: 'TikTok' }
];

function isExternalJob(job) {
  return job?.applicationMethod === 'external'
    || (!job?.applicationMethod && Boolean(job?.applicationUrl));
}

function safeExternalUrl(value) {
  if (typeof value !== 'string') {
    return '';
  }
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function remoteEligibilityLabel(value) {
  if (!value || typeof value !== 'object') {
    return '';
  }
  if (value.scope === 'global') {
    return 'Open to applicants globally';
  }
  const locations = [
    ...(Array.isArray(value.countries) ? value.countries : []),
    ...(Array.isArray(value.regions) ? value.regions : [])
  ];
  return locations.length
    ? `Eligible locations: ${locations.join(', ')}`
    : 'Remote eligibility is limited';
}

function jobLocation(job) {
  return [
    job.settlement,
    job.city,
    job.county,
    job.country
  ].filter(Boolean).join(', ') || job.location || 'Not specified';
}

function salaryRange(job) {
  if (job.salaryMin == null && job.salaryMax == null) {
    return formatSalary(job.salary);
  }
  const currency = job.currency || 'KES';
  const minimum = job.salaryMin == null ? '—' : Number(job.salaryMin).toLocaleString();
  const maximum = job.salaryMax == null ? '—' : Number(job.salaryMax).toLocaleString();
  return `${currency} ${minimum} – ${maximum}`;
}

export default function JobDetailsPage() {
  const { id } = useParams();
  const { isAuthenticated } = useAuth();
  const [job, setJob] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [resume, setResume] = useState(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('other');
  const [reportDetails, setReportDetails] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const isBeforeOpening = isBeforeOpenDate(job?.openDate);

  useEffect(() => {
    let active = true;

    async function loadJob() {
      setIsLoading(true);
      setError('');
      try {
        const response = await fetchJobById(id);
        const result = response?.data && !Array.isArray(response.data) ? response.data : response;
        if (!result || typeof result !== 'object') {
          throw new Error('The jobs service returned an unexpected response.');
        }
        if (active) {
          setJob(result);
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message || 'Unable to load this job.');
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    loadJob();
    return () => {
      active = false;
    };
  }, [id]);

  async function handleApply(event) {
    event.preventDefault();
    if (!resume) {
      setActionError('Choose a PDF or DOCX resume to continue.');
      return;
    }

    setIsSubmitting(true);
    setActionError('');
    try {
      await applyToJob(id, { resume, coverLetter });
      setIsApplyOpen(false);
      setResume(null);
      setCoverLetter('');
      setActionMessage('Your application was submitted.');
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || requestError.message || 'Unable to submit your application.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveJob() {
    setIsSaving(true);
    setActionError('');
    setActionMessage('');
    try {
      if (isSaved) {
        await unsaveJob(id);
        setIsSaved(false);
        setActionMessage('Job removed from your saved jobs.');
      } else {
        await saveJob(id);
        setIsSaved(true);
        setActionMessage('Job saved to your profile.');
      }
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || requestError.message || 'Unable to update saved jobs.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleReport(event) {
    event.preventDefault();
    if (!isAuthenticated) {
      setActionError('Log in to report a vacancy.');
      return;
    }

    setIsReporting(true);
    setActionError('');
    try {
      await reportJob(id, { reason: reportReason, details: reportDetails });
      setIsReportOpen(false);
      setReportDetails('');
      setActionMessage('Thank you. The vacancy report was submitted for review.');
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || requestError.message || 'Unable to submit this report.');
    } finally {
      setIsReporting(false);
    }
  }

  function closeReportModal() {
    if (isReporting) {
      return;
    }
    setIsReportOpen(false);
    setActionError('');
  }

  function closeApplyModal() {
    if (isSubmitting) {
      return;
    }
    setIsApplyOpen(false);
    setResume(null);
    setCoverLetter('');
    setActionError('');
  }

  const companyLinks = job
    ? COMPANY_VERIFICATION_LINKS
      .map(({ field, label }) => ({ label, url: safeExternalUrl(job[field]) }))
      .filter(({ url }) => url)
    : [];
  const applicationInstructions = typeof job?.applicationInstructions === 'string'
    ? job.applicationInstructions.trim()
    : '';

  return (
    <div className="home-page">
      <Navbar />
      <main>
        <section className="home-jobs" aria-labelledby="job-details-title">
          {isLoading ? (
            <p className="home-state" role="status">Loading job details...</p>
          ) : error ? (
            <div className="home-state home-error" role="alert">
              <p>{error}</p>
              <Link className="job-card-link" to="/jobs">Browse jobs</Link>
            </div>
          ) : (
            <article className="job-card job-details-card">
              <p className="home-section-eyebrow">{job.company || 'Job opportunity'}</p>
              {companyLinks.length > 0 && (
                <div className="job-company-links" aria-label="Company verification links">
                  {companyLinks.map(({ label, url }) => (
                    <a
                      className="job-company-link"
                      href={url}
                      key={label}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {label}
                    </a>
                  ))}
                </div>
              )}
              <h1 className="job-card-title" id="job-details-title">{job.title || 'Untitled job'}</h1>
              <div className="job-details-badges">
                <span className={`job-application-badge ${isExternalJob(job) ? 'is-external' : 'is-internal'}`}>
                  {isExternalJob(job) ? 'External application' : 'Internal Apply'}
                </span>
                {job.isFeatured === true && <span className="job-featured-badge">Featured</span>}
                {job.workMode && <span className="job-details-tag">{job.workMode}</span>}
                {(job.employmentType || job.jobType) && (
                  <span className="job-details-tag">
                    {getEmploymentTypeLabel(job.employmentType || job.jobType)}
                  </span>
                )}
              </div>
              <dl className="job-card-details">
                <div><dt>Location</dt><dd>{jobLocation(job)}</dd></div>
                <div><dt>Salary</dt><dd>{salaryRange(job)}</dd></div>
                <div><dt>Posted</dt><dd>{formatDate(job.createdAt)}</dd></div>
                {job.openDate && (
                  <div><dt>Opens</dt><dd>{formatCalendarDate(job.openDate)}</dd></div>
                )}
                {job.deadline && (
                  <div><dt>Deadline</dt><dd>{formatCalendarDate(job.deadline)}</dd></div>
                )}
                <div><dt>Experience</dt><dd>{getExperienceLabel(job.experienceLevel)}</dd></div>
                <div><dt>Education</dt><dd>{getEducationLabel(job.educationLevel)}</dd></div>
                {job.applicationDeadline && (
                  <div><dt>Application deadline</dt><dd>{formatCalendarDate(job.applicationDeadline)}</dd></div>
                )}
              </dl>
              {isExternalJob(job) ? (
                <aside className="external-application-notice">
                  <strong>This application is handled outside JobHire.</strong>
                  <p>
                    {job.sourceName ? `Source: ${job.sourceName}. ` : ''}
                    JobHire will not submit or track an application for this vacancy.
                  </p>
                  {remoteEligibilityLabel(job.remoteEligibility) && (
                    <p>{remoteEligibilityLabel(job.remoteEligibility)}</p>
                  )}
                  {job.originalSourceUrl && safeExternalUrl(job.originalSourceUrl) && (
                    <a href={safeExternalUrl(job.originalSourceUrl)} target="_blank" rel="noopener noreferrer">
                      View original listing
                    </a>
                  )}
                </aside>
              ) : (
                <p className="internal-application-notice">
                  Submit your CV and cover letter securely through JobHire.
                </p>
              )}
              <div>
                <h2>About the role</h2>
                <p>{job.description || 'No description has been provided for this role yet.'}</p>
              </div>
              {applicationInstructions && (
                <aside className="job-application-instructions">
                  <h2>Further Information &amp; Application Instructions</h2>
                  <p>{applicationInstructions}</p>
                </aside>
              )}
              <div className="job-card-actions">
                <Link className="job-card-link" to="/jobs">Back to jobs</Link>
                {isBeforeOpening && (
                  <button className="job-card-apply job-card-apply--disabled" type="button" disabled>
                    Opens {formatCalendarDate(job.openDate)}
                  </button>
                )}
                {!isBeforeOpening && isExternalJob(job) && safeExternalUrl(job.applicationUrl) && (
                  <a
                    className="job-card-apply"
                    href={safeExternalUrl(job.applicationUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Continue to external application
                  </a>
                )}
                {!isBeforeOpening && isExternalJob(job) && !safeExternalUrl(job.applicationUrl) && (
                  <span className="job-external-link-error">The external application link is unavailable.</span>
                )}
                {!isBeforeOpening && !isExternalJob(job) && isAuthenticated && (
                  <button className="job-card-apply" type="button" onClick={() => {
                    setActionError('');
                    setActionMessage('');
                    setIsApplyOpen(true);
                  }}>
                    Apply Now
                  </button>
                )}
                {!isBeforeOpening && !isExternalJob(job) && !isAuthenticated && (
                  <Link className="job-card-apply" to="/login">Log in to apply</Link>
                )}
                <button
                  className="job-report-trigger"
                  type="button"
                  onClick={() => {
                    setActionError('');
                    setActionMessage('');
                    setIsReportOpen(true);
                  }}
                >
                  Report vacancy
                </button>
                {isAuthenticated && (
                  <button
                    className="job-card-apply"
                    type="button"
                    onClick={handleSaveJob}
                    disabled={isSaving}
                  >
                    {isSaving ? 'Saving...' : isSaved ? 'Remove saved job' : 'Save job'}
                  </button>
                )}
              </div>
              {actionError && !isApplyOpen && <p className="home-error" role="alert">{actionError}</p>}
              {actionMessage && (
                <p className="candidate-feedback" role="status">
                  {actionMessage}{' '}
                  {actionMessage === 'Your application was submitted.' && (
                    <Link to="/my-applications">View My Applications</Link>
                  )}
                </p>
              )}
            </article>
          )}
        </section>
      </main>
      {isApplyOpen && (
        <div className="candidate-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            closeApplyModal();
          }
        }}>
          <section
            className="candidate-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="apply-modal-title"
          >
            <div className="candidate-modal-heading">
              <div>
                <p className="home-section-eyebrow">Application</p>
                <h2 id="apply-modal-title">Apply for {job?.title || 'this role'}</h2>
              </div>
              <button
                type="button"
                aria-label="Close application form"
                onClick={closeApplyModal}
                disabled={isSubmitting}
              >
                Close
              </button>
            </div>
            <form className="candidate-form" onSubmit={handleApply}>
              <label>
                Resume (PDF or DOCX, max 5 MB)
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  required
                  onChange={(event) => setResume(event.target.files?.[0] || null)}
                />
              </label>
              <label>
                Cover letter
                <textarea
                  value={coverLetter}
                  onChange={(event) => setCoverLetter(event.target.value)}
                  maxLength={5000}
                  rows={6}
                  placeholder="Share why you are interested in this role."
                />
              </label>
              {actionError && <p className="home-error" role="alert">{actionError}</p>}
              <div className="candidate-modal-actions">
                <button type="button" onClick={closeApplyModal} disabled={isSubmitting}>
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Submitting...' : 'Submit application'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {isReportOpen && (
        <div className="candidate-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            closeReportModal();
          }
        }}>
          <section
            className="candidate-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-modal-title"
          >
            <div className="candidate-modal-heading">
              <div>
                <p className="home-section-eyebrow">Help keep listings trustworthy</p>
                <h2 id="report-modal-title">Report this vacancy</h2>
              </div>
              <button type="button" onClick={closeReportModal} disabled={isReporting}>Close</button>
            </div>
            {isAuthenticated ? (
              <form className="candidate-form" onSubmit={handleReport}>
                <label>
                  Reason
                  <select value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
                    {REPORT_REASONS.map(([value, label]) => (
                      <option value={value} key={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Details (optional)
                  <textarea
                    value={reportDetails}
                    onChange={(event) => setReportDetails(event.target.value)}
                    maxLength={2000}
                    rows={4}
                    placeholder="Tell us what needs review."
                  />
                </label>
                {actionError && <p className="home-error" role="alert">{actionError}</p>}
                <div className="candidate-modal-actions">
                  <button type="button" onClick={closeReportModal} disabled={isReporting}>Cancel</button>
                  <button type="submit" disabled={isReporting}>
                    {isReporting ? 'Sending...' : 'Submit report'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="external-application-notice">
                You must <Link to="/login">log in</Link> before you can report a vacancy.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
