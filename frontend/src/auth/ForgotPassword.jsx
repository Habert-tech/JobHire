import { useId, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link, useNavigate } from 'react-router-dom';
import { requestPasswordReset, resetPassword } from '../api/authApi';
import { validatePasswordResetForm } from '../utils/validators';
// eslint-disable-next-line no-unused-vars -- AuthLayout is referenced in JSX.
import AuthLayout from './AuthLayout';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPassword() {
  const id = useId();
  const navigate = useNavigate();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSendResetCode = async (event) => {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFieldErrors({ email: 'Enter a valid email address.' });
      return;
    }

    setFieldErrors({});
    setError('');
    setStatusMessage('');
    setIsSubmitting(true);
    try {
      const response = await requestPasswordReset({ email: trimmedEmail });
      setEmail(trimmedEmail);
      setStatusMessage(
        response.message || 'If an account with that email exists, a password reset code has been sent.'
      );
      setStep('reset');
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
        || requestError.message
        || 'Unable to send a password reset code.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    const errors = validatePasswordResetForm({ otp, newPassword, confirmPassword });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      await resetPassword({ email: email.trim(), otp: otp.trim(), newPassword });
      navigate('/login', {
        replace: true,
        state: { successMessage: 'Your password has been reset. You can now sign in.' }
      });
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
        || requestError.message
        || 'Unable to reset your password.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangeEmail = () => {
    setStep('email');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setFieldErrors({});
    setError('');
    setStatusMessage('');
  };

  return (
    <AuthLayout
      title={step === 'email' ? 'Forgot your password?' : 'Reset your password'}
      description={step === 'email'
        ? 'Enter your email address and we will send a reset code if an account exists.'
        : `Enter the 6-digit code sent to ${email}.`}
    >
      {step === 'email' ? (
        <form className="auth-form" onSubmit={handleSendResetCode} noValidate>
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
              required
            />
            {fieldErrors.email && (
              <span className="auth-field-error" id={`${id}-email-error`} role="alert">
                {fieldErrors.email}
              </span>
            )}
          </div>

          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Sending...' : 'Send Reset Code'}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleResetPassword} noValidate>
          {statusMessage && <div className="auth-success" role="status">{statusMessage}</div>}
          {error && <div className="auth-error" role="alert">{error}</div>}

          <div className="auth-field">
            <label htmlFor={`${id}-otp`}>6-digit reset code</label>
            <input
              id={`${id}-otp`}
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otp}
              onChange={(event) => {
                setOtp(event.target.value.replace(/\D/g, '').slice(0, 6));
                setFieldErrors((currentErrors) => ({ ...currentErrors, otp: '' }));
                setError('');
              }}
              aria-invalid={Boolean(fieldErrors.otp)}
              aria-describedby={fieldErrors.otp ? `${id}-otp-error` : undefined}
              required
            />
            {fieldErrors.otp && (
              <span className="auth-field-error" id={`${id}-otp-error`} role="alert">
                {fieldErrors.otp}
              </span>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor={`${id}-new-password`}>New password</label>
            <input
              id={`${id}-new-password`}
              name="newPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={72}
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setFieldErrors((currentErrors) => ({ ...currentErrors, newPassword: '' }));
                setError('');
              }}
              aria-invalid={Boolean(fieldErrors.newPassword)}
              aria-describedby={fieldErrors.newPassword ? `${id}-new-password-error` : undefined}
              required
            />
            {fieldErrors.newPassword && (
              <span className="auth-field-error" id={`${id}-new-password-error`} role="alert">
                {fieldErrors.newPassword}
              </span>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor={`${id}-confirm-password`}>Confirm new password</label>
            <input
              id={`${id}-confirm-password`}
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={72}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setFieldErrors((currentErrors) => ({ ...currentErrors, confirmPassword: '' }));
                setError('');
              }}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={fieldErrors.confirmPassword ? `${id}-confirm-password-error` : undefined}
              required
            />
            {fieldErrors.confirmPassword && (
              <span className="auth-field-error" id={`${id}-confirm-password-error`} role="alert">
                {fieldErrors.confirmPassword}
              </span>
            )}
          </div>

          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Resetting...' : 'Reset Password'}
          </button>
          <div className="auth-forgot-link">
            <button className="auth-inline-link auth-text-button" type="button" onClick={handleChangeEmail}>
              Use a different email
            </button>
          </div>
        </form>
      )}

      <p className="auth-footer">
        Remember your password? <Link className="auth-inline-link" to="/login">Go to login</Link>
      </p>
    </AuthLayout>
  );
}
