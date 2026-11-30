import { useCallback, useEffect, useMemo, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link } from 'react-router-dom';
import {
  createEmployerJob,
  getEmployerJobs,
  updateEmployerJob
} from '../api/employerApi';
import { deleteJob } from '../api/jobApi';
import { useAuth } from '../auth/useAuth';
// eslint-disable-next-line no-unused-vars -- ApplicantReviewDrawer is rendered in JSX.
import ApplicantReviewDrawer from '../components/employer/ApplicantReviewDrawer';
// eslint-disable-next-line no-unused-vars -- OrganizationProfilePanel is rendered in JSX.
import OrganizationProfilePanel from '../components/employer/OrganizationProfilePanel';
// eslint-disable-next-line no-unused-vars -- JobForm is rendered in JSX.
import JobForm from '../components/jobs/JobForm';
import { formatDate } from '../utils/formatters';
import { getStatusConfig, JOB_STATUSES } from '../utils/statusHelpers';
import '../components/jobs/JobCard.css';
import './StaffDashboardPage.css';
import './EmployerATS.css';

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'Something went wrong. Please try again.';
}

function getJobStatus(job) {
  if (typeof job?.publicationStatus === 'string') {
    return job.publicationStatus.trim().toLowerCase();
  }
  const legacyStatus = typeof job?.status === 'string' ? job.status.trim().toLowerCase() : '';
  return legacyStatus === 'verified' ? 'published' : legacyStatus || 'pending';
}

function getJobId(job) {
  return job?._id || job?.id;
}

export default function StaffDashboardPage() {
  const { user, logout } = useAuth();
  const [jobs, setJobs] = useState([]);
  const [organization, setOrganization] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [isJobFormOpen, setIsJobFormOpen] = useState(false);
  const [jobToEdit, setJobToEdit] = useState(null);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const [reviewJob, setReviewJob] = useState(null);

  const handleOrganizationChange = useCallback((value) => {
    setOrganization(value);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadJobs() {
      setIsLoading(true);
      setLoadError('');
      try {
        const result = await getEmployerJobs();
        if (!Array.isArray(result)) {
          throw new Error('The employer jobs service returned an unexpected response.');
        }
        if (active) {
          setJobs(result);
        }
      } catch (error) {
        if (active) {
          setLoadError(getErrorMessage(error));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    loadJobs();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const statusCounts = useMemo(() => {
    const counts = Object.fromEntries(JOB_STATUSES.map((status) => [status, 0]));
    jobs.forEach((job) => {
      const status = getJobStatus(job);
      if (Object.hasOwn(counts, status)) {
        counts[status] += 1;
      }
    });
    return counts;
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return jobs.filter((job) => {
      const matchesStatus = !statusFilter || getJobStatus(job) === statusFilter;
      const searchableText = [job.title, job.company, job.location]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return matchesStatus && (!normalizedSearch || searchableText.includes(normalizedSearch));
    });
  }, [jobs, search, statusFilter]);

  const userName = user?.displayName || user?.name || user?.email || 'Employer';
  const userRole = user?.role || 'Employer';
  const userInitial = userName.charAt(0).toUpperCase();
  const pendingCount = statusCounts.pending;
  const publishedCount = statusCounts.published;
  const isStatsUnavailable = isLoading || Boolean(loadError);

  function openJobForm(job = null) {
    setJobToEdit(job);
    setIsJobFormOpen(true);
    setActionError('');
  }

  async function handleJobSubmit(payload) {
    setIsSavingJob(true);
    setActionError('');
    try {
      if (jobToEdit) {
        const updated = await updateEmployerJob(getJobId(jobToEdit), payload);
        setJobs((current) => current.map((job) => (
          getJobId(job) === getJobId(updated) ? updated : job
        )));
      } else {
        const created = await createEmployerJob(payload);
        setJobs((current) => [created, ...current]);
      }
      setIsJobFormOpen(false);
      setJobToEdit(null);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setIsSavingJob(false);
    }
  }

  async function handleDelete(job) {
    const jobId = getJobId(job);
    if (!jobId || deletingId) {
      return;
    }
    if (!window.confirm(`Delete "${job.title || 'this listing'}"? This action cannot be undone.`)) {
      return;
    }

    setDeletingId(jobId);
    setActionError('');
    try {
      await deleteJob(jobId);
      setJobs((currentJobs) => currentJobs.filter((currentJob) => getJobId(currentJob) !== jobId));
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="staff-dashboard">
      <aside className="staff-sidebar" aria-label="Dashboard navigation">
        <Link className="staff-brand" to="/">
          <img className="staff-brand-mark" src="/jh-icon.png" alt="JobHire logo" />
          <span>JobHire</span>
        </Link>

        <p className="staff-sidebar-label">Workspace</p>
        <nav className="staff-side-nav">
          <a className="staff-side-link is-active" href="#overview" aria-current="page">
            <span className="staff-side-icon" aria-hidden="true">O</span>
            Overview
          </a>
          <a className="staff-side-link" href="#manage-jobs">
            <span className="staff-side-icon" aria-hidden="true">J</span>
            Manage Jobs
          </a>
          <Link className="staff-side-link" to="/jobs">
            <span className="staff-side-icon" aria-hidden="true">F</span>
            Find Jobs
          </Link>
        </nav>

        <div className="staff-sidebar-bottom">
          <div className="staff-sidebar-profile">
            <span className="staff-avatar" aria-hidden="true">{userInitial}</span>
            <span className="staff-sidebar-profile-text">
              <strong>{userName}</strong>
              <small>{userRole}</small>
            </span>
          </div>
          <button className="staff-sidebar-logout" type="button" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>

      <main className="staff-main">
        <header className="staff-topbar">
          <label className="staff-global-search">
            <span className="staff-search-icon" aria-hidden="true">⌕</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search jobs, companies, locations..."
              aria-label="Search jobs, companies, and locations"
            />
          </label>
          <div className="staff-topbar-profile">
            <span className="staff-topbar-greeting">Welcome back, <strong>{userName}</strong></span>
            <span className="staff-avatar staff-avatar--top" aria-hidden="true">{userInitial}</span>
          </div>
        </header>

        <div className="staff-content" id="overview">
          <section className="staff-page-heading">
            <div>
              <p className="staff-eyebrow">Employer workspace</p>
              <h1>Hiring dashboard</h1>
              <p className="staff-page-subtitle">Manage your organization, vacancies, and applicants.</p>
            </div>
            <button
              className="staff-primary-button"
              type="button"
              onClick={() => openJobForm()}
              disabled={!organization}
              title={!organization ? 'Register an organization before creating a job' : undefined}
            >
              + Create listing
            </button>
          </section>

          {!organization && !isLoading && (
            <p className="employer-onboarding-hint">
              Register your organization below before creating job listings.
            </p>
          )}

          {loadError && (
            <div className="staff-alert" role="alert">
              <span>{loadError}</span>
              <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button>
            </div>
          )}

          <OrganizationProfilePanel onOrganizationChange={handleOrganizationChange} />

          {organization && organization.verificationStatus !== 'verified' && (
            <p className="employer-onboarding-hint">
              Your organization is {organization.verificationStatus || 'pending'} verification. New jobs remain unpublished until the organization and job are verified.
            </p>
          )}

          <section className="staff-kpi-grid" aria-label="Employer job summary">
            <article className="staff-kpi-card">
              <div className="staff-kpi-topline">
                <span className="staff-kpi-icon staff-kpi-icon--total" aria-hidden="true">J</span>
                <span className="staff-kpi-caption">Your listings</span>
              </div>
              <strong className="staff-kpi-value">{isStatsUnavailable ? '—' : jobs.length}</strong>
              <span className="staff-kpi-label">Total Jobs</span>
            </article>
            <article className="staff-kpi-card">
              <div className="staff-kpi-topline">
                <span className="staff-kpi-icon staff-kpi-icon--verified" aria-hidden="true">P</span>
                <span className="staff-kpi-caption">Live listings</span>
              </div>
              <strong className="staff-kpi-value">{isStatsUnavailable ? '—' : publishedCount}</strong>
              <span className="staff-kpi-label">Published</span>
            </article>
            <article className="staff-kpi-card">
              <div className="staff-kpi-topline">
                <span className="staff-kpi-icon staff-kpi-icon--pending" aria-hidden="true">P</span>
                <span className="staff-kpi-caption">Needs review</span>
              </div>
              <strong className="staff-kpi-value">{isStatsUnavailable ? '—' : pendingCount}</strong>
              <span className="staff-kpi-label">Pending</span>
            </article>
            <article className="staff-kpi-card staff-profile-card">
              <div className="staff-profile-card-avatar" aria-hidden="true">{userInitial}</div>
              <div className="staff-profile-card-info">
                <span className="staff-kpi-caption">Employer account</span>
                <strong>{userName}</strong>
                <span>{user?.email || userRole}</span>
              </div>
            </article>
          </section>

          <section className="staff-status-panel" aria-labelledby="status-heading">
            <div className="staff-section-heading">
              <div>
                <h2 id="status-heading">Job lifecycle</h2>
                <p>Listing breakdown by publication state</p>
              </div>
              <span className="staff-distribution-total">
                {isLoading ? 'Loading...' : loadError ? 'Unavailable' : `${jobs.length} total`}
              </span>
            </div>
            <div className="staff-status-grid">
              {JOB_STATUSES.map((status) => {
                const config = getStatusConfig(status);
                const count = statusCounts[status];
                const percentage = jobs.length ? Math.round((count / jobs.length) * 100) : 0;
                return (
                  <div className="staff-status-item" key={status}>
                    <div className="staff-status-label-row">
                      <span className="staff-status-name">
                        <span className={`staff-status-dot ${config.badgeClass}`} aria-hidden="true" />
                        {config.label}
                      </span>
                      <span className="staff-status-count">{isStatsUnavailable ? '—' : count}</span>
                    </div>
                    <div
                      className="staff-status-track"
                      role="progressbar"
                      aria-label={`${config.label} jobs`}
                      aria-valuemin="0"
                      aria-valuemax={jobs.length}
                      aria-valuenow={isLoading ? 0 : count}
                    >
                      <span
                        className={`staff-status-fill ${config.badgeClass}`}
                        style={{ width: `${isStatsUnavailable ? 0 : percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="staff-manage-panel" id="manage-jobs" aria-labelledby="manage-heading">
            <div className="staff-section-heading staff-manage-heading">
              <div>
                <h2 id="manage-heading">Manage Jobs</h2>
                <p>Edit your vacancies or open their applicant review.</p>
              </div>
              <label className="staff-status-filter">
                <span>Status</span>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  aria-label="Filter jobs by status"
                >
                  <option value="">All statuses</option>
                  {JOB_STATUSES.map((status) => (
                    <option value={status} key={status}>{getStatusConfig(status).label}</option>
                  ))}
                </select>
              </label>
            </div>

            {actionError && <p className="staff-action-error" role="alert">{actionError}</p>}

            {isLoading && !loadError ? (
              <div className="staff-table-state" role="status">Loading your job listings...</div>
            ) : loadError ? (
              <div className="staff-table-state">Your listings could not be loaded.</div>
            ) : filteredJobs.length === 0 ? (
              <div className="staff-table-state">
                {jobs.length ? 'No listings match these filters.' : 'No job listings yet.'}
              </div>
            ) : (
              <div className="staff-table-scroll">
                <table className="staff-jobs-table">
                  <thead>
                    <tr>
                      <th scope="col">Job listing</th>
                      <th scope="col">Location</th>
                      <th scope="col">Posted</th>
                      <th scope="col">Publication</th>
                      <th scope="col">Verification</th>
                      <th scope="col"><span className="staff-visually-hidden">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredJobs.map((job, index) => {
                      const jobId = getJobId(job);
                      const publicationStatus = getJobStatus(job);
                      const statusConfig = getStatusConfig(publicationStatus);
                      const rowKey = jobId || `${job.title || 'job'}-${index}`;
                      return (
                        <tr key={rowKey}>
                          <td>
                            <div className="staff-job-title-cell">
                              <span className="staff-job-mark" aria-hidden="true">
                                {(job.company || 'J').charAt(0).toUpperCase()}
                              </span>
                              <span>
                                <strong>{job.title || 'Untitled job'}</strong>
                                <small>{job.company || 'Company not listed'}</small>
                              </span>
                            </div>
                          </td>
                          <td>{job.location || '—'}</td>
                          <td>{formatDate(job.createdAt)}</td>
                          <td>
                            <span className={`job-status ${statusConfig.badgeClass}`}>
                              {statusConfig.label}
                            </span>
                          </td>
                          <td>
                            <span className={`employer-verification-badge employer-verification-badge--${job.verificationStatus || (job.status === 'verified' ? 'verified' : 'pending')}`}>
                              {job.verificationStatus || (job.status === 'verified' ? 'verified' : 'pending')}
                            </span>
                          </td>
                          <td>
                            <div className="staff-row-actions">
                              <button
                                className="staff-edit-link"
                                type="button"
                                onClick={() => openJobForm(job)}
                                disabled={!jobId}
                              >
                                Edit
                              </button>
                              <button
                                className="staff-edit-link"
                                type="button"
                                onClick={() => setReviewJob(job)}
                                disabled={!jobId}
                              >
                                Applicants
                              </button>
                              <button
                                className="staff-delete-button"
                                type="button"
                                onClick={() => handleDelete(job)}
                                disabled={!jobId || deletingId !== null}
                                aria-label={`Delete ${job.title || 'job listing'}`}
                              >
                                {deletingId === jobId ? 'Deleting...' : 'Delete'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {!isLoading && !loadError && filteredJobs.length > 0 && (
              <div className="staff-table-footer">
                Showing <strong>{filteredJobs.length}</strong> of <strong>{jobs.length}</strong> listings
              </div>
            )}
          </section>
        </div>
      </main>

      {isJobFormOpen && (
        <div className="employer-modal-backdrop">
          <section className="employer-job-modal" role="dialog" aria-modal="true" aria-labelledby="job-form-heading">
            <header className="employer-drawer-header">
              <div>
                <p className="staff-eyebrow">Vacancy management</p>
                <h2 id="job-form-heading">{jobToEdit ? 'Edit job' : 'Create job'}</h2>
              </div>
              <button className="employer-drawer-close" type="button" onClick={() => setIsJobFormOpen(false)} aria-label="Close job form">×</button>
            </header>
            <JobForm
              key={getJobId(jobToEdit) || 'new-job'}
              initialData={jobToEdit || { company: organization?.name || '', publicationStatus: 'draft' }}
              onSubmit={handleJobSubmit}
              isSubmitting={isSavingJob}
            />
          </section>
        </div>
      )}

      {reviewJob && (
        <ApplicantReviewDrawer
          key={getJobId(reviewJob)}
          job={reviewJob}
          onClose={() => setReviewJob(null)}
        />
      )}
    </div>
  );
}
