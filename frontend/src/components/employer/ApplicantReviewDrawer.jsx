import { useEffect, useMemo, useState } from 'react';
import {
  getJobApplications,
  updateApplicationStatus,
  updateEmployerApplication
} from '../../api/employerApi';
import {
  downloadApplicationResume,
  previewApplicationResume
} from '../../api/candidateApi';

const APPLICATION_STATUS_ACTIONS = [
  { status: 'shortlisted', label: 'Shortlist' },
  { status: 'interview', label: 'Schedule Interview' },
  { status: 'hired', label: 'Hire' },
  { status: 'rejected', label: 'Reject' }
];

const APPLICANT_PROFILE_LINKS = [
  { name: 'linkedinUrl', label: 'LinkedIn' },
  { name: 'portfolioUrl', label: 'Portfolio / GitHub' },
  { name: 'tiktokUrl', label: 'TikTok' },
  { name: 'instagramUrl', label: 'Instagram' },
  { name: 'youtubeUrl', label: 'YouTube' }
];

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'Unable to complete this action.';
}

function labelFor(value) {
  return typeof value === 'string'
    ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    : '';
}

function asDateInput(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function interviewFields(application) {
  const interview = application?.interview || {};
  return {
    date: asDateInput(interview.date),
    time: interview.time || '',
    type: interview.type || 'video',
    locationOrLink: interview.locationOrLink || '',
    instructions: interview.instructions || '',
    status: interview.status || 'scheduled'
  };
}

function getExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return '';
  }
  const trimmed = value.trim();
  if (/^[/?#]/.test(trimmed)) {
    return '';
  }

  const protocolMatch = trimmed.match(/^([a-z][a-z\d+.-]*):/i);
  const isHostWithPort = /^[a-z\d.-]+:\d+(?:[/?#]|$)/i.test(trimmed)
    && trimmed.slice(0, trimmed.indexOf(':')).includes('.');
  const hasHttpProtocol = /^https?:\/\//i.test(trimmed);
  if (protocolMatch && !isHostWithPort && !hasHttpProtocol) {
    return '';
  }

  try {
    const url = new URL(hasHttpProtocol ? trimmed : `https://${trimmed}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? url.toString() : '';
  } catch {
    return '';
  }
}

export default function ApplicantReviewDrawer({ job, onClose }) {
  const [applications, setApplications] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [pdfDownloadingId, setPdfDownloadingId] = useState('');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [resumePreview, setResumePreview] = useState('');
  const [notes, setNotes] = useState('');
  const [employerNote, setEmployerNote] = useState('');
  const [interview, setInterview] = useState(interviewFields(null));
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    getJobApplications(job._id)
      .then((result) => {
        if (!active) {
          return;
        }
        const rows = Array.isArray(result) ? result : [];
        const firstApplication = rows[0] || null;
        setApplications(rows);
        setSelectedId(firstApplication?._id || '');
        setNotes(firstApplication?.recruiterNotes || '');
        setEmployerNote(firstApplication?.employerNote || '');
        setInterview(interviewFields(firstApplication));
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError));
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [job._id]);

  const selectedApplication = useMemo(
    () => applications.find((application) => application._id === selectedId) || null,
    [applications, selectedId]
  );

  function handleInterviewChange(event) {
    const { name, value } = event.target;
    setInterview((current) => ({ ...current, [name]: value }));
  }

  function selectApplication(application) {
    if (resumePreview) {
      window.URL.revokeObjectURL(resumePreview);
      setResumePreview('');
    }
    setSelectedId(application._id);
    setNotes(application.recruiterNotes || '');
    setEmployerNote(application.employerNote || '');
    setInterview(interviewFields(application));
    setError('');
    setSuccess('');
  }

  async function handleDownload() {
    if (!selectedApplication) {
      return;
    }
    setIsDownloading(true);
    setError('');
    try {
      await downloadApplicationResume(selectedApplication._id);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleDownloadCandidatePdf(application) {
    const candidate = application.applicant || {};
    setPdfDownloadingId(application._id);
    setError('');
    setSuccess('');
    try {
      const { generateResumePdf } = await import('../../utils/generateResumePdf.js');
      generateResumePdf({
        ...candidate,
        name: candidate.name || candidate.displayName
      });
      setSuccess(`${candidate.name || candidate.displayName || 'Candidate'}'s PDF resume downloaded.`);
    } catch (generationError) {
      setError(generationError.message || 'Unable to generate this candidate resume.');
    } finally {
      setPdfDownloadingId('');
    }
  }

  async function handlePreview() {
    if (!selectedApplication) {
      return;
    }
    setIsPreviewing(true);
    setError('');
    try {
      const file = await previewApplicationResume(selectedApplication._id);
      if (file.type !== 'application/pdf') {
        setError('Browser preview is available for PDF files. Download this DOCX CV to view it.');
        return;
      }
      if (resumePreview) {
        window.URL.revokeObjectURL(resumePreview);
      }
      setResumePreview(window.URL.createObjectURL(file));
    } catch (previewError) {
      setError(getErrorMessage(previewError));
    } finally {
      setIsPreviewing(false);
    }
  }

  function closePreview() {
    if (resumePreview) {
      window.URL.revokeObjectURL(resumePreview);
      setResumePreview('');
    }
  }

  async function handleStatusUpdate(nextStatus) {
    if (!selectedApplication) {
      return;
    }

    setIsSaving(true);
    setError('');
    setSuccess('');
    try {
      const updated = await updateApplicationStatus(selectedApplication._id, {
        status: nextStatus,
        employerNote: employerNote.trim()
      });
      setApplications((current) => current.map((application) => (
        application._id === updated._id ? { ...application, ...updated } : application
      )));
      setEmployerNote(updated.employerNote || '');
      setSuccess(`Candidate status updated to ${labelFor(nextStatus)}.`);
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!selectedApplication) {
      return;
    }

    const hasInterviewInput = Boolean(
      interview.date
      || interview.time
      || interview.locationOrLink
      || interview.instructions
      || interview.status !== 'scheduled'
    );
    if (hasInterviewInput && (!interview.date || !interview.time || !interview.type)) {
      setError('Complete the interview date, time, and type.');
      return;
    }

    const updates = { recruiterNotes: notes };
    if (hasInterviewInput) {
      updates.interview = interview;
    }

    setIsSaving(true);
    setError('');
    setSuccess('');
    try {
      const updated = await updateEmployerApplication(selectedApplication._id, updates);
      setApplications((current) => current.map((application) => (
        application._id === updated._id ? updated : application
      )));
      setSuccess('Applicant details saved.');
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  }

  const applicant = selectedApplication?.applicant || {};
  const applicantLinks = APPLICANT_PROFILE_LINKS
    .map(({ name, label }) => ({ label, url: getExternalUrl(applicant[name]) }))
    .filter(({ url }) => url);

  useEffect(() => () => {
    if (resumePreview) {
      window.URL.revokeObjectURL(resumePreview);
    }
  }, [resumePreview]);

  return (
    <div className="employer-drawer-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    }}>
      <section className="employer-drawer" role="dialog" aria-modal="true" aria-labelledby="applicant-review-heading">
        <header className="employer-drawer-header">
          <div>
            <p className="staff-eyebrow">Applicant review</p>
            <h2 id="applicant-review-heading">{job.title}</h2>
          </div>
          <button className="employer-drawer-close" type="button" onClick={onClose} aria-label="Close applicant review">×</button>
        </header>

        {error && <p className="employer-form-error" role="alert">{error}</p>}
        {success && <p className="employer-form-success" role="status">{success}</p>}

        {isLoading ? (
          <p className="employer-inline-state" role="status">Loading applicants...</p>
        ) : applications.length === 0 ? (
          <p className="employer-inline-state">No applications have been submitted for this job yet.</p>
        ) : (
          <div className="employer-applicant-layout">
            <nav className="employer-applicant-list" aria-label="Applicants">
              {applications.map((application) => (
                <div className="employer-applicant-entry" key={application._id}>
                  <button
                    className={`employer-applicant-option${application._id === selectedId ? ' is-selected' : ''}`}
                    type="button"
                    onClick={() => selectApplication(application)}
                  >
                    <strong>{application.applicant?.name || application.applicant?.displayName || 'Candidate'}</strong>
                    <span>{labelFor(application.status)}</span>
                  </button>
                  <button
                    className="employer-secondary-button employer-applicant-pdf-button"
                    type="button"
                    onClick={() => handleDownloadCandidatePdf(application)}
                    disabled={Boolean(pdfDownloadingId)}
                  >
                    {pdfDownloadingId === application._id ? 'Generating PDF...' : 'Download Candidate CV (PDF)'}
                  </button>
                </div>
              ))}
            </nav>

            {selectedApplication && (
              <article className="employer-applicant-details">
                <div className="employer-candidate-summary">
                  <div>
                    <h3>{applicant.name || applicant.displayName || 'Candidate'}</h3>
                    <p>{applicant.email || 'Email not provided'}</p>
                  </div>
                  <button className="employer-secondary-button" type="button" onClick={handleDownload} disabled={isDownloading}>
                    {isDownloading ? 'Preparing...' : 'Download CV'}
                  </button>
                  <button className="employer-secondary-button" type="button" onClick={handlePreview} disabled={isPreviewing}>
                    {isPreviewing ? 'Loading...' : 'Preview CV'}
                  </button>
                </div>
                {resumePreview && (
                  <section className="employer-resume-preview" aria-label="CV preview">
                    <button className="employer-secondary-button" type="button" onClick={closePreview}>Close preview</button>
                    <iframe title="Candidate CV preview" src={resumePreview} />
                  </section>
                )}
                <dl className="employer-candidate-profile">
                  <div><dt>Headline</dt><dd>{applicant.headline || '—'}</dd></div>
                  <div><dt>Location</dt><dd>{applicant.location || '—'}</dd></div>
                  <div><dt>Phone</dt><dd>{applicant.phone || '—'}</dd></div>
                  <div><dt>Work mode</dt><dd>{applicant.workModePreference || '—'}</dd></div>
                  <div className="employer-candidate-skills">
                    <dt>Skills</dt>
                    <dd>{Array.isArray(applicant.skills) && applicant.skills.length ? applicant.skills.join(', ') : '—'}</dd>
                  </div>
                </dl>

                {applicantLinks.length > 0 && (
                  <section className="employer-candidate-extra" aria-labelledby="candidate-links-heading">
                    <h4 id="candidate-links-heading">Links &amp; portfolio</h4>
                    <div className="employer-candidate-link-list">
                      {applicantLinks.map(({ label, url }) => (
                        <a
                          className="employer-candidate-link"
                          href={url}
                          key={label}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {label}
                        </a>
                      ))}
                    </div>
                  </section>
                )}
                {applicant.furtherInfo && (
                  <section className="employer-candidate-extra employer-candidate-bio">
                    <h4>Further Information</h4>
                    <p>{applicant.furtherInfo}</p>
                  </section>
                )}

                <section className="employer-cover-letter">
                  <h3>Cover letter</h3>
                  <p>{selectedApplication.coverLetter || 'No cover letter was provided.'}</p>
                </section>

                <form className="employer-review-form" onSubmit={handleSave}>
                  <section className="employer-status-update" aria-labelledby="application-status-heading">
                    <h3 id="application-status-heading">Application status</h3>
                    <p>Current status: <strong>{labelFor(selectedApplication.status || 'pending')}</strong></p>
                    <label>
                      Note for candidate
                      <textarea
                        value={employerNote}
                        onChange={(event) => setEmployerNote(event.target.value)}
                        rows={3}
                        maxLength={500}
                      />
                    </label>
                    <div className="employer-status-actions">
                      {APPLICATION_STATUS_ACTIONS.map(({ status, label }) => (
                        <button
                          className="employer-secondary-button"
                          type="button"
                          key={status}
                          onClick={() => handleStatusUpdate(status)}
                          disabled={isSaving}
                        >
                          {isSaving ? 'Saving...' : label}
                        </button>
                      ))}
                    </div>
                  </section>
                  <label>
                    Private recruiter notes
                    <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} maxLength={5000} />
                  </label>

                  <fieldset>
                    <legend>Schedule interview</legend>
                    <div className="employer-interview-grid">
                      <label>
                        Date
                        <input name="date" type="date" value={interview.date} onChange={handleInterviewChange} />
                      </label>
                      <label>
                        Time
                        <input name="time" type="time" value={interview.time} onChange={handleInterviewChange} />
                      </label>
                      <label>
                        Type
                        <select name="type" value={interview.type} onChange={handleInterviewChange}>
                          <option value="on-site">On-site</option>
                          <option value="video">Video</option>
                          <option value="phone">Phone</option>
                        </select>
                      </label>
                      <label>
                        Location or link
                        <input name="locationOrLink" value={interview.locationOrLink} onChange={handleInterviewChange} maxLength={500} />
                      </label>
                      <label className="employer-interview-instructions">
                        Instructions
                        <textarea name="instructions" value={interview.instructions} onChange={handleInterviewChange} rows={2} maxLength={2000} />
                      </label>
                    </div>
                  </fieldset>
                  <button className="staff-primary-button" type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save review'}
                  </button>
                </form>
              </article>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
