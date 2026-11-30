import { useId, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';
// eslint-disable-next-line no-unused-vars -- AuthLayout is referenced in JSX.
import AuthLayout from './AuthLayout';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function OtpVerification() {
  const { verifyOtp } = useAuth();
  const id = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(location.state?.email || '');
  const [otp, setOtp] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!otp.trim()) {
      errors.otp = 'Verification code is required.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      await verifyOtp({ email: email.trim(), otp: otp.trim() });
      navigate('/jobs', { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to verify your code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Verify your email"
      description="Enter the verification code sent to your email address."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {error && <div className="auth-error" role="alert">{error}</div>}

        <div className="auth-field">
          <label htmlFor={`${id}-email`}>Email address</label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setFieldErrors((currentErrors) => ({ ...currentErrors, email: '' }));
              setError('');
            }}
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
          <label htmlFor={`${id}-otp`}>Verification code</label>
          <input
            id={`${id}-otp`}
            name="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={otp}
            onChange={(event) => {
              setOtp(event.target.value);
              setFieldErrors((currentErrors) => ({ ...currentErrors, otp: '' }));
              setError('');
            }}
            aria-invalid={Boolean(fieldErrors.otp)}
            aria-describedby={fieldErrors.otp ? `${id}-otp-error` : undefined}
          />
          {fieldErrors.otp && (
            <span className="auth-field-error" id={`${id}-otp-error`} role="alert">
              {fieldErrors.otp}
            </span>
          )}
        </div>

        <button className="auth-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Verifying...' : 'Verify email'}
        </button>
      </form>

      <p className="auth-footer">
        Need to sign in instead? <Link className="auth-inline-link" to="/login">Go to login</Link>
      </p>
    </AuthLayout>
  );
}
