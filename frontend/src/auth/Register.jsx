import { useId, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
// eslint-disable-next-line no-unused-vars -- AuthLayout is referenced in JSX.
import AuthLayout from './AuthLayout';
// eslint-disable-next-line no-unused-vars -- OAuthLinks is referenced in JSX.
import OAuthLinks from './OAuthLinks';
import { validateRegisterForm } from '../utils/validators';

export default function Register() {
  const { register } = useAuth();
  const id = useId();
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'jobseeker'
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((currentData) => ({ ...currentData, [name]: value }));
    setFieldErrors((currentErrors) => ({ ...currentErrors, [name]: '' }));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const errors = validateRegisterForm(formData);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      await register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        role: formData.role
      });
      navigate('/verify-otp', { state: { email: formData.email.trim() } });
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to create your account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      description="Join JobHire and find your next opportunity."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {error && <div className="auth-error" role="alert">{error}</div>}

        <div className="auth-field">
          <label htmlFor={`${id}-name`}>Full name</label>
          <input
            id={`${id}-name`}
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Enter your full name"
            value={formData.name}
            onChange={handleChange}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? `${id}-name-error` : undefined}
          />
          {fieldErrors.name && (
            <span className="auth-field-error" id={`${id}-name-error`} role="alert">
              {fieldErrors.name}
            </span>
          )}
        </div>

        <div className="auth-field">
          <label htmlFor={`${id}-email`}>Email address</label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            value={formData.email}
            onChange={handleChange}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? `${id}-email-error` : undefined}
          />
          {fieldErrors.email && (
            <span className="auth-field-error" id={`${id}-email-error`} role="alert">
              {fieldErrors.email}
            </span>
          )}
        </div>

        <div className="auth-field">
          <label htmlFor={`${id}-role`}>Account type</label>
          <select
            id={`${id}-role`}
            name="role"
            value={formData.role}
            onChange={handleChange}
          >
            <option value="jobseeker">Job seeker</option>
            <option value="employer">Employer / recruiter</option>
          </select>
        </div>

        <div className="auth-field">
          <label htmlFor={`${id}-password`}>Password</label>
          <input
            id={`${id}-password`}
            name="password"
            type="password"
            autoComplete="new-password"
            value={formData.password}
            onChange={handleChange}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? `${id}-password-error` : undefined}
          />
          {fieldErrors.password && (
            <span className="auth-field-error" id={`${id}-password-error`} role="alert">
              {fieldErrors.password}
            </span>
          )}
        </div>

        <button className="auth-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <OAuthLinks />
      <p className="auth-footer">
        Already have an account? <Link className="auth-inline-link" to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
