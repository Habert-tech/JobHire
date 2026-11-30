import { useEffect, useState } from 'react';
import {
  createOrganization,
  getMyOrganization,
  updateOrganization
} from '../../api/employerApi';

const ORGANIZATION_TYPES = [
  'private company',
  'NGO',
  'INGO',
  'government',
  'school/university',
  'recruitment agency',
  'SMB',
  'humanitarian',
  'international'
];

const EMPTY_ORGANIZATION = {
  name: '',
  type: 'private company',
  logo: '',
  description: '',
  website: '',
  officialEmail: '',
  country: 'Kenya',
  location: '',
  industry: ''
};

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'Unable to save organization profile.';
}

function statusLabel(status) {
  return typeof status === 'string'
    ? status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    : 'Pending';
}

export default function OrganizationProfilePanel({ onOrganizationChange }) {
  const [organization, setOrganization] = useState(null);
  const [formData, setFormData] = useState(EMPTY_ORGANIZATION);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    getMyOrganization()
      .then((result) => {
        if (active) {
          setOrganization(result);
          setFormData({ ...EMPTY_ORGANIZATION, ...result });
          onOrganizationChange?.(result);
        }
      })
      .catch((requestError) => {
        if (!active) {
          return;
        }
        if (requestError?.response?.status === 404) {
          setOrganization(null);
          onOrganizationChange?.(null);
        } else {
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
  }, [onOrganizationChange]);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = organization
        ? await updateOrganization(formData)
        : await createOrganization(formData);
      setOrganization(saved);
      setFormData({ ...EMPTY_ORGANIZATION, ...saved });
      onOrganizationChange?.(saved);
      setMessage(organization
        ? 'Organization profile saved. Changes are pending verification.'
        : 'Organization registered and submitted for verification.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="employer-panel organization-panel" aria-labelledby="organization-heading">
      <div className="employer-panel-heading">
        <div>
          <h2 id="organization-heading">Organization profile</h2>
          <p>Organization details are reviewed before jobs can be published.</p>
        </div>
        {!isLoading && organization && (
          <span className={`employer-verification-badge employer-verification-badge--${organization.verificationStatus}`}>
            {statusLabel(organization.verificationStatus)}
          </span>
        )}
      </div>

      {isLoading ? (
        <p className="employer-inline-state" role="status">Loading organization profile...</p>
      ) : (
        <form className="organization-form" onSubmit={handleSubmit}>
          <div className="organization-form-grid">
            <label>
              Organization name
              <input name="name" value={formData.name} onChange={handleChange} required maxLength={160} />
            </label>
            <label>
              Organization type
              <select name="type" value={formData.type} onChange={handleChange} required>
                {ORGANIZATION_TYPES.map((type) => <option value={type} key={type}>{type}</option>)}
              </select>
            </label>
            <label>
              Official email
              <input name="officialEmail" type="email" value={formData.officialEmail} onChange={handleChange} />
            </label>
            <label>
              Website
              <input name="website" type="url" value={formData.website} onChange={handleChange} />
            </label>
            <label>
              Country
              <input name="country" value={formData.country} onChange={handleChange} />
            </label>
            <label>
              Location
              <input name="location" value={formData.location} onChange={handleChange} />
            </label>
            <label>
              Industry
              <input name="industry" value={formData.industry} onChange={handleChange} />
            </label>
            <label>
              Logo URL
              <input name="logo" type="url" value={formData.logo} onChange={handleChange} />
            </label>
            <label className="organization-form-description">
              Description
              <textarea name="description" rows={3} value={formData.description} onChange={handleChange} />
            </label>
          </div>
          {error && <p className="employer-form-error" role="alert">{error}</p>}
          {message && <p className="employer-form-success" role="status">{message}</p>}
          <button className="staff-primary-button" type="submit" disabled={isSaving}>
            {isSaving ? 'Saving...' : organization ? 'Save organization' : 'Register organization'}
          </button>
        </form>
      )}
    </section>
  );
}
