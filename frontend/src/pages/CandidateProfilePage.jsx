import { useEffect, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is rendered in JSX.
import { Link, Navigate } from 'react-router-dom';
import {
  getCandidateProfile,
  getSavedJobs,
  unsaveJob,
  updateCandidateProfile
} from '../api/candidateApi';
import { normalizeRole } from '../auth/roles';
import { useAuth } from '../auth/useAuth';
// eslint-disable-next-line no-unused-vars -- CandidateAIInsights is rendered in JSX.
import CandidateAIInsights from '../components/ai/CandidateAIInsights';
// eslint-disable-next-line no-unused-vars -- Navbar is rendered in JSX.
import Navbar from '../components/layout/Navbar';
import '../components/jobs/JobCard.css';
import './HomePage.css';
import './CandidateProfilePage.css';

const EMPTY_PROFILE = {
  headline: '',
  skills: '',
  phone: '',
  location: '',
  workModePreference: 'any',
  linkedinUrl: '',
  portfolioUrl: '',
  tiktokUrl: '',
  instagramUrl: '',
  youtubeUrl: '',
  furtherInfo: ''
};

const PROFILE_LINK_FIELDS = [
  { name: 'linkedinUrl', label: 'LinkedIn URL', placeholder: 'https://linkedin.com/in/your-name' },
  { name: 'portfolioUrl', label: 'Portfolio / GitHub URL', placeholder: 'https://github.com/your-name' },
  { name: 'tiktokUrl', label: 'TikTok URL', placeholder: 'https://tiktok.com/@your-name' },
  { name: 'instagramUrl', label: 'Instagram URL', placeholder: 'https://instagram.com/your-name' },
  { name: 'youtubeUrl', label: 'YouTube URL', placeholder: 'https://youtube.com/@your-name' }
];

function isValidProfileUrl(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return true;
  }
  if (/^[/?#]/.test(trimmed)) {
    return false;
  }

  const protocolMatch = trimmed.match(/^([a-z][a-z\d+.-]*):/i);
  const isHostWithPort = /^[a-z\d.-]+:\d+(?:[/?#]|$)/i.test(trimmed)
    && trimmed.slice(0, trimmed.indexOf(':')).includes('.');
  const hasHttpProtocol = /^https?:\/\//i.test(trimmed);
  if (protocolMatch && !isHostWithPort && !hasHttpProtocol) {
    return false;
  }

  const candidate = hasHttpProtocol ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function getErrorMessage(error) {
  return error.response?.data?.message || error.message || 'Unable to load candidate information.';
}

export default function CandidateProfilePage() {
  const { user } = useAuth();
  const role = normalizeRole(user?.role);

  if (role === 'admin') {
    return <Navigate to="/admin" replace />;
  }
  if (role === 'employer') {
    return <Navigate to="/dashboard" replace />;
  }
  if (role !== 'jobseeker') {
    return <CandidateRoleNotice role={role} />;
  }

  return <CandidateProfileContent user={user} />;
}

// eslint-disable-next-line no-unused-vars -- CandidateRoleNotice is rendered in JSX.
function CandidateRoleNotice({ role }) {
  return (
    <div className="home-page">
      <Navbar />
      <main className="candidate-page">
        <header className="candidate-page-heading">
          <div className="candidate-page-heading-copy">
            <p className="home-section-eyebrow">Your account</p>
            <h1>Candidate profile</h1>
            <p>Candidate profile tools are available to jobseeker accounts.</p>
          </div>
        </header>
        <section className="candidate-panel candidate-role-notice" role="alert">
          <h2>This account does not have a candidate role</h2>
          <p>
            {role
              ? `You are signed in with the ${role} role.`
              : 'Your signed-in account does not have a recognized role.'}
            {' '}Sign in with a candidate account or register a new one to manage a candidate profile.
          </p>
          <div className="candidate-role-actions">
            <Link to="/register">Register a candidate account</Link>
            <Link to="/login">Switch accounts</Link>
          </div>
        </section>
      </main>
    </div>
  );
}

// eslint-disable-next-line no-unused-vars -- CandidateProfileContent is rendered in JSX.
function CandidateProfileContent({ user }) {
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [savedJobs, setSavedJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingResume, setIsGeneratingResume] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [removingId, setRemovingId] = useState('');
  const [profileSaveAttempted, setProfileSaveAttempted] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadCandidateData() {
      setIsLoading(true);
      setError('');
      try {
        const [candidateProfile, jobs] = await Promise.all([
          getCandidateProfile(),
          getSavedJobs()
        ]);
        if (active) {
          setProfile({
            ...EMPTY_PROFILE,
            ...candidateProfile,
            skills: Array.isArray(candidateProfile.skills) ? candidateProfile.skills.join(', ') : ''
          });
          setSavedJobs(Array.isArray(jobs) ? jobs.filter(Boolean) : []);
        }
      } catch (requestError) {
        if (active) {
          setError(getErrorMessage(requestError));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    loadCandidateData();
    return () => {
      active = false;
    };
  }, []);

  function handleChange(event) {
    const { name, value } = event.target;
    setProfile((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setProfileSaveAttempted(true);
    if (PROFILE_LINK_FIELDS.some(({ name }) => !isValidProfileUrl(profile[name]))) {
      setError('Review the highlighted links. Only valid HTTP or HTTPS URLs are allowed.');
      return;
    }

    setIsSaving(true);
    try {
      const updatedProfile = await updateCandidateProfile({
        ...profile,
        skills: profile.skills.split(',').map((skill) => skill.trim()).filter(Boolean)
      });
      setProfile({
        ...updatedProfile,
        skills: Array.isArray(updatedProfile.skills) ? updatedProfile.skills.join(', ') : ''
      });
      setProfileSaveAttempted(false);
      setMessage('Your profile has been saved.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemoveSavedJob(jobId) {
    setRemovingId(jobId);
    setError('');
    setMessage('');
    try {
      await unsaveJob(jobId);
      setSavedJobs((current) => current.filter((job) => job._id !== jobId));
      setMessage('Saved job removed.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setRemovingId('');
    }
  }

  async function handleDownloadResume() {
    setError('');
    setMessage('');
    setIsGeneratingResume(true);
    try {
      const { generateResumePdf } = await import('../utils/generateResumePdf.js');
      generateResumePdf({
        ...user,
        ...profile,
        skills: profile.skills.split(',').map((skill) => skill.trim()).filter(Boolean)
      });
      setMessage('Your resume PDF has been downloaded.');
    } catch (generationError) {
      setError(generationError.message || 'Unable to generate your resume PDF.');
    } finally {
      setIsGeneratingResume(false);
    }
  }

  return (
    <div className="home-page">
      <Navbar />
      <main className="candidate-page">
        <header className="candidate-page-heading">
          <div className="candidate-page-heading-copy">
            <p className="home-section-eyebrow">Your account</p>
            <h1>Candidate profile</h1>
            <p>Keep your profile current and revisit jobs you have saved.</p>
          </div>
          <div className="candidate-profile-actions">
            <button
              className="job-card-link candidate-resume-button"
              type="button"
              onClick={handleDownloadResume}
              disabled={isLoading || isGeneratingResume}
            >
              {isGeneratingResume ? 'Generating...' : 'Download PDF Resume'}
            </button>
            <Link className="job-card-link" to="/my-applications">My applications</Link>
          </div>
        </header>

        {error && <p className="candidate-feedback candidate-feedback--error" role="alert">{error}</p>}
        {message && <p className="candidate-feedback" role="status">{message}</p>}
        {isLoading ? (
          <p className="home-state" role="status">Loading your profile...</p>
        ) : (
          <>
            <div className="candidate-profile-layout">
              <section className="candidate-panel" aria-labelledby="candidate-profile-title">
                <h2 id="candidate-profile-title">Profile details</h2>
                <form className="candidate-form" onSubmit={handleSubmit}>
                  <label>
                    Headline
                    <input
                      name="headline"
                      value={profile.headline}
                      onChange={handleChange}
                      maxLength={160}
                    />
                  </label>
                  <label>
                    Skills (comma-separated)
                    <input
                      name="skills"
                      value={profile.skills}
                      onChange={handleChange}
                      placeholder="Communication, logistics, data entry"
                    />
                  </label>
                  <label>
                    Phone
                    <input
                      name="phone"
                      type="tel"
                      value={profile.phone}
                      onChange={handleChange}
                      maxLength={30}
                    />
                  </label>
                  <label>
                    Location
                    <input
                      name="location"
                      value={profile.location}
                      onChange={handleChange}
                      maxLength={120}
                      placeholder="Kakuma, Turkana County"
                    />
                  </label>
                  <label>
                    Preferred work mode
                    <select
                      name="workModePreference"
                      value={profile.workModePreference}
                      onChange={handleChange}
                    >
                      <option value="any">Any work mode</option>
                      <option value="on-site">On-site</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="remote">Remote</option>
                    </select>
                  </label>
                  <section className="candidate-form-section" aria-labelledby="candidate-links-heading">
                    <h3 id="candidate-links-heading">
                      Links &amp; Portfolio <span>(Optional)</span>
                    </h3>
                    <div className="candidate-links-grid">
                      {PROFILE_LINK_FIELDS.map(({ name, label, placeholder }) => {
                        const fieldError = profileSaveAttempted && !isValidProfileUrl(profile[name])
                          ? 'Enter a valid HTTP or HTTPS URL.'
                          : '';
                        return (
                          <label key={name}>
                            {label}
                            <input
                              name={name}
                              type="text"
                              inputMode="url"
                              autoComplete="url"
                              value={profile[name] || ''}
                              onChange={handleChange}
                              placeholder={placeholder}
                              aria-invalid={Boolean(fieldError)}
                              aria-describedby={fieldError ? `${name}-error` : undefined}
                            />
                            {fieldError && (
                              <span className="candidate-field-error" id={`${name}-error`} role="alert">
                                {fieldError}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </section>
                  <section className="candidate-form-section" aria-labelledby="candidate-bio-heading">
                    <h3 id="candidate-bio-heading">Further Information / Bio</h3>
                    <div className="candidate-bio-field">
                      <label htmlFor="candidate-further-info">Your bio</label>
                      <textarea
                        id="candidate-further-info"
                        name="furtherInfo"
                        value={profile.furtherInfo || ''}
                        onChange={handleChange}
                        rows={4}
                        maxLength={1000}
                        placeholder="Share your availability, relocation preferences, certifications, or career goals."
                      />
                      <span className="candidate-bio-counter">
                        {profile.furtherInfo?.length || 0}/1000 characters
                      </span>
                    </div>
                  </section>
                  <button className="candidate-submit" type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save profile'}
                  </button>
                </form>
              </section>

              <section className="candidate-panel" aria-labelledby="saved-jobs-title">
                <div className="candidate-saved-heading">
                  <div>
                    <p className="home-section-eyebrow">Your shortlist</p>
                    <h2 id="saved-jobs-title">Saved jobs</h2>
                  </div>
                  <Link to="/jobs">Find jobs</Link>
                </div>
                {savedJobs.length ? (
                  <ul className="candidate-saved-list">
                    {savedJobs.map((job) => (
                      <li key={job._id}>
                        <div>
                          <Link to={`/jobs/${encodeURIComponent(job._id)}`}>{job.title}</Link>
                          <p>{job.company} · {job.location}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedJob(job._id)}
                          disabled={removingId === job._id}
                        >
                          {removingId === job._id ? 'Removing...' : 'Remove'}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="candidate-empty-state">You have not saved any jobs yet.</p>
                )}
              </section>
            </div>
            {['jobseeker', 'student'].includes(user?.role) && <CandidateAIInsights />}
          </>
        )}
      </main>
    </div>
  );
}
