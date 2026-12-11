import { useId, useState } from 'react';
import { callAiTool } from '../../api/aiApi';
import { getStatusConfig } from '../../utils/statusHelpers';
import { validateJobForm } from '../../utils/validators';
import { EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_VALUES } from '../../utils/employmentTypes';
import {
  EDUCATION_LEVEL_LABELS,
  EXPERIENCE_LEVEL_LABELS
} from '../../utils/jobRequirementLabels';
import './JobForm.css';

const EMPLOYER_PUBLICATION_STATUSES = ['draft', 'pending', 'published', 'closed'];
const LEGACY_JOB_TYPE = Object.freeze(Object.fromEntries(
  EMPLOYMENT_TYPES.map(({ value, label }) => [value, label])
));
const COMPANY_LINK_FIELDS = [
  { name: 'companyWebsite', label: 'Company Website', placeholder: 'https://company.example' },
  { name: 'companyLinkedin', label: 'Company LinkedIn', placeholder: 'https://linkedin.com/company/company-name' },
  { name: 'companyInstagram', label: 'Company Instagram', placeholder: 'https://instagram.com/company-name' },
  { name: 'companyTiktok', label: 'Company TikTok', placeholder: 'https://tiktok.com/@company-name' }
];

function splitLocations(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function toDateInput(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function createFormData(initialData) {
  const legacyStatus = initialData.status === 'verified' ? 'published' : initialData.status;
  const publicationStatus = initialData.publicationStatus || legacyStatus || 'draft';
  const legacyEmploymentType = typeof initialData.jobType === 'string'
    ? initialData.jobType.toLowerCase()
    : '';
  return {
    title: initialData.title || '',
    company: initialData.company || '',
    location: initialData.location || '',
    description: initialData.description || '',
    salary: initialData.salary ?? 'Competitive',
    jobType: initialData.jobType || 'Full-time',
    employmentType: initialData.employmentType || (
      EMPLOYMENT_TYPE_VALUES.includes(legacyEmploymentType)
        ? legacyEmploymentType
        : initialData.jobType === 'Remote' ? 'freelance' : 'full-time'
    ),
    workMode: initialData.workMode || (initialData.jobType === 'Remote' ? 'remote' : 'on-site'),
    country: initialData.country || 'Kenya',
    county: initialData.county || '',
    city: initialData.city || '',
    settlement: initialData.settlement || '',
    remoteEligibilityScope: initialData.remoteEligibility?.scope || 'global',
    remoteEligibilityCountries: Array.isArray(initialData.remoteEligibility?.countries)
      ? initialData.remoteEligibility.countries.join(', ')
      : '',
    remoteEligibilityRegions: Array.isArray(initialData.remoteEligibility?.regions)
      ? initialData.remoteEligibility.regions.join(', ')
      : '',
    experienceLevel: initialData.experienceLevel || 'any',
    educationLevel: initialData.educationLevel || 'any',
    salaryMin: initialData.salaryMin == null ? '' : String(initialData.salaryMin),
    salaryMax: initialData.salaryMax == null ? '' : String(initialData.salaryMax),
    currency: initialData.currency || 'KES',
    applicationDeadline: toDateInput(initialData.applicationDeadline),
    applicationMethod: initialData.applicationMethod
      || (initialData.applicationUrl ? 'external' : 'internal'),
    sourceName: initialData.sourceName || '',
    externalId: initialData.externalId || '',
    originalSourceUrl: initialData.originalSourceUrl || '',
    applicationUrl: initialData.applicationUrl || '',
    companyWebsite: initialData.companyWebsite || '',
    companyLinkedin: initialData.companyLinkedin || '',
    companyInstagram: initialData.companyInstagram || '',
    companyTiktok: initialData.companyTiktok || '',
    applicationInstructions: initialData.applicationInstructions || '',
    category: initialData.category || '',
    publicationStatus,
    requirements: Array.isArray(initialData.requirements)
      ? initialData.requirements.join('\n')
      : initialData.requirements || '',
    skills: Array.isArray(initialData.skills) ? initialData.skills.join('\n') : ''
  };
}

export default function JobForm({ initialData = {}, onSubmit, isSubmitting = false }) {
  const id = useId();
  const [formData, setFormData] = useState(() => createFormData(initialData));
  const [errors, setErrors] = useState({});
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiCaveats, setAiCaveats] = useState([]);
  const [interviewQuestions, setInterviewQuestions] = useState([]);
  const isEdit = Boolean(initialData._id);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((currentData) => ({ ...currentData, [name]: value }));
    setErrors((currentErrors) => ({ ...currentErrors, [name]: '' }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    const nextErrors = validateJobForm(formData);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    onSubmit({
      ...formData,
      jobType: LEGACY_JOB_TYPE[formData.employmentType] || 'Full-time',
      salaryMin: formData.salaryMin === '' ? undefined : Number(formData.salaryMin),
      salaryMax: formData.salaryMax === '' ? undefined : Number(formData.salaryMax),
      applicationDeadline: formData.applicationDeadline || null,
      remoteEligibility: formData.workMode === 'remote'
        ? {
          scope: formData.remoteEligibilityScope,
          countries: splitLocations(formData.remoteEligibilityCountries),
          regions: splitLocations(formData.remoteEligibilityRegions)
        }
        : null,
      requirements: formData.requirements
        .split(/\r?\n/)
        .map((requirement) => requirement.trim())
        .filter(Boolean),
      skills: formData.skills
        .split(/\r?\n/)
        .map((skill) => skill.trim())
        .filter(Boolean)
    });
  };

  const renderError = (field) => errors[field] && (
    <span className="job-form-error" id={`${id}-${field}-error`} role="alert">
      {errors[field]}
    </span>
  );

  async function draftDescription() {
    if (!formData.title.trim()) {
      setAiError('Add a job title before requesting a description draft.');
      return;
    }
    setAiError('');
    setIsAiBusy(true);
    try {
      const jobBrief = [
        formData.description,
        formData.requirements && `Requirements:\n${formData.requirements}`,
        formData.skills && `Skills:\n${formData.skills}`
      ].filter(Boolean).join('\n\n') || `Only the title "${formData.title}" is known. Do not invent additional job facts.`;
      const result = await callAiTool('draftJobDescription', {
        title: formData.title,
        company: formData.company,
        location: formData.location,
        employmentType: formData.employmentType,
        workMode: formData.workMode,
        jobBrief
      });
      setFormData((current) => ({
        ...current,
        description: result.description,
        skills: current.skills || (result.requiredSkills || []).join('\n')
      }));
      setErrors((current) => ({ ...current, description: '' }));
      setAiCaveats(result.caveats || []);
    } catch (requestError) {
      setAiError(requestError?.response?.data?.message || requestError.message || 'AI drafting is unavailable.');
    } finally {
      setIsAiBusy(false);
    }
  }

  async function extractSkills() {
    const text = [formData.description, formData.requirements, formData.skills].filter(Boolean).join('\n');
    if (!text.trim()) {
      setAiError('Add a job description or requirements before extracting skills.');
      return;
    }
    setAiError('');
    setIsAiBusy(true);
    try {
      const result = await callAiTool('extractRequiredSkills', { text });
      setFormData((current) => ({ ...current, skills: result.skills.join('\n') }));
      setAiCaveats([]);
    } catch (requestError) {
      setAiError(requestError?.response?.data?.message || requestError.message || 'AI skill extraction is unavailable.');
    } finally {
      setIsAiBusy(false);
    }
  }

  async function suggestInterviewQuestions() {
    if (!formData.description.trim()) {
      setAiError('Add a job description before requesting interview questions.');
      return;
    }
    setAiError('');
    setIsAiBusy(true);
    try {
      const result = await callAiTool('generateInterviewQuestions', {
        jobDescription: formData.description,
        requiredSkills: formData.skills.split(/\r?\n/).map((skill) => skill.trim()).filter(Boolean)
      });
      setInterviewQuestions(result.questions || []);
      setAiCaveats(result.caveats || []);
    } catch (requestError) {
      setAiError(requestError?.response?.data?.message || requestError.message || 'AI question drafting is unavailable.');
    } finally {
      setIsAiBusy(false);
    }
  }

  return (
    <form className="job-form" onSubmit={handleSubmit} noValidate>
      <div className="job-form-grid">
        <div className="job-form-field">
          <label htmlFor={`${id}-title`}>Job title</label>
          <input
            id={`${id}-title`}
            name="title"
            value={formData.title}
            onChange={handleChange}
            required
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? `${id}-title-error` : undefined}
          />
          {renderError('title')}
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-company`}>Company</label>
          <input
            id={`${id}-company`}
            name="company"
            value={formData.company}
            onChange={handleChange}
            required
            aria-invalid={Boolean(errors.company)}
            aria-describedby={errors.company ? `${id}-company-error` : undefined}
          />
          {renderError('company')}
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-location`}>Location</label>
          <input
            id={`${id}-location`}
            name="location"
            value={formData.location}
            onChange={handleChange}
            required
            aria-invalid={Boolean(errors.location)}
            aria-describedby={errors.location ? `${id}-location-error` : undefined}
          />
          {renderError('location')}
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-salary`}>Salary</label>
          <input
            id={`${id}-salary`}
            name="salary"
            value={formData.salary}
            onChange={handleChange}
          />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-employmentType`}>Employment type</label>
          <select
            id={`${id}-employmentType`}
            name="employmentType"
            value={formData.employmentType}
            onChange={handleChange}
          >
            {EMPLOYMENT_TYPES.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-workMode`}>Work mode</label>
          <select id={`${id}-workMode`} name="workMode" value={formData.workMode} onChange={handleChange}>
            <option value="on-site">On-site</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-country`}>Country</label>
          <input id={`${id}-country`} name="country" value={formData.country} onChange={handleChange} />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-county`}>County / region</label>
          <input
            id={`${id}-county`}
            name="county"
            value={formData.county}
            onChange={handleChange}
            placeholder="Turkana"
          />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-city`}>City / town</label>
          <input
            id={`${id}-city`}
            name="city"
            value={formData.city}
            onChange={handleChange}
            placeholder="Lodwar"
          />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-settlement`}>Settlement / locality</label>
          <input
            id={`${id}-settlement`}
            name="settlement"
            value={formData.settlement}
            onChange={handleChange}
            placeholder="Kakuma 1, Kakuma 2, or Kalobeyei Settlement"
          />
        </div>

        {formData.workMode === 'remote' && (
          <>
            <div className="job-form-field">
              <label htmlFor={`${id}-remoteEligibilityScope`}>Remote eligibility</label>
              <select
                id={`${id}-remoteEligibilityScope`}
                name="remoteEligibilityScope"
                value={formData.remoteEligibilityScope}
                onChange={handleChange}
              >
                <option value="global">Global</option>
                <option value="countries">Specific countries</option>
                <option value="regions">Specific regions</option>
              </select>
            </div>
            {formData.remoteEligibilityScope === 'countries' && (
              <div className="job-form-field">
                <label htmlFor={`${id}-remoteEligibilityCountries`}>Eligible countries (comma-separated)</label>
                <input
                  id={`${id}-remoteEligibilityCountries`}
                  name="remoteEligibilityCountries"
                  value={formData.remoteEligibilityCountries}
                  onChange={handleChange}
                />
              </div>
            )}
            {formData.remoteEligibilityScope === 'regions' && (
              <div className="job-form-field">
                <label htmlFor={`${id}-remoteEligibilityRegions`}>Eligible regions (comma-separated)</label>
                <input
                  id={`${id}-remoteEligibilityRegions`}
                  name="remoteEligibilityRegions"
                  value={formData.remoteEligibilityRegions}
                  onChange={handleChange}
                />
              </div>
            )}
          </>
        )}

        <div className="job-form-field">
          <label htmlFor={`${id}-experienceLevel`}>Experience level</label>
          <select id={`${id}-experienceLevel`} name="experienceLevel" value={formData.experienceLevel} onChange={handleChange}>
            {Object.entries(EXPERIENCE_LEVEL_LABELS).map(([value, label]) => (
              <option value={value} key={value}>{label}</option>
            ))}
          </select>
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-educationLevel`}>Education level</label>
          <select id={`${id}-educationLevel`} name="educationLevel" value={formData.educationLevel} onChange={handleChange}>
            {Object.entries(EDUCATION_LEVEL_LABELS).map(([value, label]) => (
              <option value={value} key={value}>{label}</option>
            ))}
          </select>
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-salaryMin`}>Minimum salary</label>
          <input id={`${id}-salaryMin`} name="salaryMin" type="number" min="0" value={formData.salaryMin} onChange={handleChange} />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-salaryMax`}>Maximum salary</label>
          <input id={`${id}-salaryMax`} name="salaryMax" type="number" min="0" value={formData.salaryMax} onChange={handleChange} />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-currency`}>Currency (ISO code)</label>
          <input id={`${id}-currency`} name="currency" value={formData.currency} onChange={handleChange} maxLength={3} />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-applicationDeadline`}>Application deadline</label>
          <input
            id={`${id}-applicationDeadline`}
            name="applicationDeadline"
            type="date"
            value={formData.applicationDeadline}
            onChange={handleChange}
          />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-applicationMethod`}>Application method</label>
          <select
            id={`${id}-applicationMethod`}
            name="applicationMethod"
            value={formData.applicationMethod}
            onChange={handleChange}
          >
            <option value="internal">Internal - apply in JobHire</option>
            <option value="external">External - apply on another site</option>
          </select>
        </div>

        {formData.applicationMethod === 'external' && (
          <>
            <div className="job-form-field">
              <label htmlFor={`${id}-sourceName`}>External source</label>
              <input
                id={`${id}-sourceName`}
                name="sourceName"
                value={formData.sourceName}
                onChange={handleChange}
                required
              />
            </div>
            <div className="job-form-field">
              <label htmlFor={`${id}-externalId`}>Source job ID (optional)</label>
              <input id={`${id}-externalId`} name="externalId" value={formData.externalId} onChange={handleChange} />
            </div>
            <div className="job-form-field job-form-description">
              <label htmlFor={`${id}-applicationUrl`}>External application URL</label>
              <input
                id={`${id}-applicationUrl`}
                name="applicationUrl"
                value={formData.applicationUrl}
                onChange={handleChange}
                required
                placeholder="https://"
              />
            </div>
            <div className="job-form-field job-form-description">
              <label htmlFor={`${id}-originalSourceUrl`}>Original listing URL (optional)</label>
              <input
                id={`${id}-originalSourceUrl`}
                name="originalSourceUrl"
                value={formData.originalSourceUrl}
                onChange={handleChange}
                placeholder="https://"
              />
            </div>
          </>
        )}

        <div className="job-form-field">
          <label htmlFor={`${id}-category`}>Category</label>
          <input
            id={`${id}-category`}
            name="category"
            value={formData.category}
            onChange={handleChange}
          />
        </div>

        <div className="job-form-field">
          <label htmlFor={`${id}-publicationStatus`}>Publication status</label>
          <select
            id={`${id}-publicationStatus`}
            name="publicationStatus"
            value={formData.publicationStatus}
            onChange={handleChange}
            aria-invalid={Boolean(errors.publicationStatus)}
            aria-describedby={errors.publicationStatus ? `${id}-publicationStatus-error` : undefined}
          >
            {EMPLOYER_PUBLICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {getStatusConfig(status).label}
              </option>
            ))}
            {!EMPLOYER_PUBLICATION_STATUSES.includes(formData.publicationStatus) && (
              <option value={formData.publicationStatus} disabled>
                {getStatusConfig(formData.publicationStatus).label}
              </option>
            )}
          </select>
          {renderError('publicationStatus')}
        </div>

        <div className="job-form-field job-form-description">
          <label htmlFor={`${id}-description`}>Description</label>
          <textarea
            id={`${id}-description`}
            name="description"
            value={formData.description}
            onChange={handleChange}
            rows={6}
            required
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? `${id}-description-error` : undefined}
          />
          {renderError('description')}
          <div className="job-form-ai-actions">
            <button type="button" onClick={draftDescription} disabled={isAiBusy || isSubmitting}>
              {isAiBusy ? 'Working...' : 'Draft description with AI'}
            </button>
            <button type="button" onClick={suggestInterviewQuestions} disabled={isAiBusy || isSubmitting}>
              Suggest interview questions
            </button>
          </div>
        </div>

        <div className="job-form-field job-form-description">
          <label htmlFor={`${id}-requirements`}>Requirements (one per line)</label>
          <textarea
            id={`${id}-requirements`}
            name="requirements"
            value={formData.requirements}
            onChange={handleChange}
            rows={4}
          />
        </div>

        <div className="job-form-field job-form-description">
          <label htmlFor={`${id}-skills`}>Skills (one per line)</label>
          <textarea
            id={`${id}-skills`}
            name="skills"
            value={formData.skills}
            onChange={handleChange}
            rows={3}
          />
          <button className="job-form-ai-button" type="button" onClick={extractSkills} disabled={isAiBusy || isSubmitting}>
            Extract skills with AI
          </button>
        </div>

        <section className="job-form-section job-form-description" aria-labelledby={`${id}-company-links-heading`}>
          <h3 id={`${id}-company-links-heading`}>Company Links &amp; Socials <span>(Optional)</span></h3>
          <div className="job-form-link-grid">
            {COMPANY_LINK_FIELDS.map(({ name, label, placeholder }) => (
              <div className="job-form-field" key={name}>
                <label htmlFor={`${id}-${name}`}>{label}</label>
                <input
                  id={`${id}-${name}`}
                  name={name}
                  type="text"
                  inputMode="url"
                  value={formData[name]}
                  onChange={handleChange}
                  placeholder={placeholder}
                  aria-invalid={Boolean(errors[name])}
                  aria-describedby={errors[name] ? `${id}-${name}-error` : undefined}
                />
                {renderError(name)}
              </div>
            ))}
          </div>
        </section>

        <section className="job-form-section job-form-description" aria-labelledby={`${id}-application-instructions-heading`}>
          <h3 id={`${id}-application-instructions-heading`}>Further Information / Application Instructions</h3>
          <div className="job-form-field">
            <label htmlFor={`${id}-applicationInstructions`}>Instructions for candidates</label>
            <textarea
              id={`${id}-applicationInstructions`}
              name="applicationInstructions"
              value={formData.applicationInstructions}
              onChange={handleChange}
              rows={4}
              maxLength={1500}
              placeholder="Share interview stages, required documents, or work-culture notes."
              aria-invalid={Boolean(errors.applicationInstructions)}
              aria-describedby={errors.applicationInstructions
                ? `${id}-applicationInstructions-error`
                : undefined}
            />
            <span className="job-form-character-counter">
              {formData.applicationInstructions.length}/1500 characters
            </span>
            {renderError('applicationInstructions')}
          </div>
        </section>
      </div>

      {aiError && <p className="job-form-ai-error" role="alert">{aiError}</p>}
      {aiCaveats.length > 0 && (
        <p className="job-form-ai-note" role="status">Review this AI draft carefully: {aiCaveats.join(' ')}</p>
      )}
      {interviewQuestions.length > 0 && (
        <section className="job-form-ai-result" aria-label="Draft interview questions">
          <h3>Interview questions for human review</h3>
          <ol>{interviewQuestions.map((question, index) => <li key={`${index}-${question}`}>{question}</li>)}</ol>
        </section>
      )}
      <button className="job-form-submit" type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Saving...' : isEdit ? 'Update Job' : 'Create Job'}
      </button>
    </form>
  );
}
