import { useId, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
// eslint-disable-next-line no-unused-vars -- AuthLayout is referenced in JSX.
import AuthLayout from './AuthLayout';
// eslint-disable-next-line no-unused-vars -- OAuthLinks is referenced in JSX.
import OAuthLinks from './OAuthLinks';
import { validateLoginForm } from '../utils/validators';

export default function Login() {
  const { login } = useAuth();
  const id = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(location.search);
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [successMessage, setSuccessMessage] = useState(location.state?.successMessage || '');
  const [error, setError] = useState(
    (searchParams.get('error') === 'facebook_failed'
      || searchParams.get('oauthError') === 'facebook')
      ? 'Facebook sign-in could not be completed. Please try again or sign in with email and password.'
      : ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((currentData) => ({ ...currentData, [name]: value }));
    setFieldErrors((currentErrors) => ({ ...currentErrors, [name]: '' }));
    setSuccessMessage('');
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const errors = validateLoginForm(formData);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSuccessMessage('');
    setError('');
    setIsSubmitting(true);
    try {
      await login({ email: formData.email.trim(), password: formData.password });
      navigate(location.state?.from?.pathname || '/jobs', { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to continue to your JobHire account."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {successMessage && <div className="auth-success" role="status">{successMessage}</div>}
        {error && <div className="auth-error" role="alert">{error}</div>}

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
          <label htmlFor={`${id}-password`}>Password</label>
          <input
            id={`${id}-password`}
            name="password"
            type="password"
            autoComplete="current-password"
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

        <div className="auth-forgot-link">
          <Link className="auth-inline-link" to="/forgot-password">Forgot password?</Link>
        </div>

        <button className="auth-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <OAuthLinks />
      <p className="auth-footer">
        New to JobHire? <Link className="auth-inline-link" to="/register">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
