import { useId, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is referenced in JSX.
import { Link } from 'react-router-dom';
import axiosInstance from '../api/axiosInstance';
// eslint-disable-next-line no-unused-vars -- AuthLayout is referenced in JSX.
import AuthLayout from '../auth/AuthLayout';

function normalizePhoneNumber(value) {
  const digits = value.replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (/^0[17]\d{8}$/.test(digits)) {
    return `254${digits.slice(1)}`;
  }
  if (/^254[17]\d{8}$/.test(digits)) {
    return digits;
  }
  return null;
}

export default function PaymentForm() {
  const id = useId();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setStatus('');

    const normalizedPhone = normalizePhoneNumber(phoneNumber.trim());
    const numericAmount = Number(amount);
    if (!normalizedPhone) {
      setError('Enter a valid Kenyan mobile number, such as 0712345678 or 254712345678.');
      return;
    }
    if (!Number.isSafeInteger(numericAmount) || numericAmount < 1) {
      setError('Enter a whole-number amount of at least KES 1.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await axiosInstance.post('/payments/stkpush', {
        phoneNumber: normalizedPhone,
        amount: numericAmount
      });
      setStatus(response.data?.message || 'Payment request sent. Check your phone to complete it.');
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
        || requestError.message
        || 'Unable to start the payment. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Pay with M-Pesa"
      description="Enter your M-Pesa number and the amount to receive a secure STK Push prompt."
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        {error && <div className="auth-error" role="alert">{error}</div>}
        {status && <p role="status">{status}</p>}

        <div className="auth-field">
          <label htmlFor={`${id}-phone`}>M-Pesa phone number</label>
          <input
            id={`${id}-phone`}
            name="phoneNumber"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="0712345678"
            value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)}
            required
          />
        </div>

        <div className="auth-field">
          <label htmlFor={`${id}-amount`}>Amount (KES)</label>
          <input
            id={`${id}-amount`}
            name="amount"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </div>

        <button className="auth-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Sending request...' : 'Request payment'}
        </button>
      </form>

      <p className="auth-footer">
        <Link className="auth-inline-link" to="/">Back to JobHire</Link>
      </p>
    </AuthLayout>
  );
}
