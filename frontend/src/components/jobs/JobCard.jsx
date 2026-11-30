// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link } from 'react-router-dom';
import {
  formatCalendarDate,
  formatDate,
  formatSalary,
  isBeforeOpenDate
} from '../../utils/formatters';
import { getEmploymentTypeLabel } from '../../utils/employmentTypes';
import { getStatusConfig } from '../../utils/statusHelpers';
import './JobCard.css';

export default function JobCard({ job, showStatus = false }) {
  const jobData = job || {};
  const postedDate = formatDate(jobData.createdAt);
  const parsedDate = jobData.createdAt ? new Date(jobData.createdAt) : null;
  const dateTime = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? parsedDate.toISOString()
    : null;
  const statusConfig = getStatusConfig(jobData.status);
  const company = jobData.company || 'Company not listed';
  const companyInitial = company.charAt(0).toUpperCase();
  const isExternal = jobData.applicationMethod === 'external'
    || (!jobData.applicationMethod && Boolean(jobData.applicationUrl));
  const isBeforeOpening = isBeforeOpenDate(jobData.openDate);
  const employmentType = getEmploymentTypeLabel(jobData.employmentType || jobData.jobType);
  const location = [
    jobData.settlement,
    jobData.city,
    jobData.county,
    jobData.country
  ].filter(Boolean).join(', ') || jobData.location || 'Location not listed';
  const detailsPath = jobData._id
    ? `/jobs/${encodeURIComponent(jobData._id)}`
    : '/jobs';

  return (
    <article className="job-card">
      <div className="job-card-heading">
        <div className="job-card-company-badge">
          <span className="job-company-mark" aria-hidden="true">{companyInitial}</span>
          <span>{company}</span>
        </div>
        {showStatus && (
          <span className={`job-status ${statusConfig.badgeClass}`}>
            {statusConfig.label}
          </span>
        )}
        {jobData.isFeatured === true && (
          <span className="job-featured-badge">Featured</span>
        )}
      </div>

      <h2 className="job-card-title">{jobData.title || 'Untitled job'}</h2>

      <dl className="job-card-details">
        <div>
          <dt>Location</dt>
          <dd>{location}</dd>
        </div>
        <div>
          <dt>Salary</dt>
          <dd className="job-card-salary">{formatSalary(jobData.salary)}</dd>
        </div>
        {employmentType && (
          <div>
            <dt>Employment type</dt>
            <dd>{employmentType}</dd>
          </div>
        )}
        <div>
          <dt>Posted</dt>
          <dd>{dateTime ? <time dateTime={dateTime}>{postedDate}</time> : postedDate}</dd>
        </div>
        {jobData.openDate && (
          <div>
            <dt>Opens</dt>
            <dd>{formatCalendarDate(jobData.openDate)}</dd>
          </div>
        )}
        {jobData.deadline && (
          <div>
            <dt>Deadline</dt>
            <dd>{formatCalendarDate(jobData.deadline)}</dd>
          </div>
        )}
        {jobData.applicationDeadline && (
          <div>
            <dt>Application deadline</dt>
            <dd>{formatCalendarDate(jobData.applicationDeadline)}</dd>
          </div>
        )}
      </dl>

      <div className="job-card-actions">
        <Link className="job-card-link" to={detailsPath}>View Details</Link>
        {isBeforeOpening ? (
          <button className="job-card-apply job-card-apply--disabled" type="button" disabled>
            Opens {formatCalendarDate(jobData.openDate)}
          </button>
        ) : (
          <Link className="job-card-apply" to={detailsPath}>
            {isExternal ? 'External application' : 'Apply Now'}
          </Link>
        )}
      </div>
    </article>
  );
}
