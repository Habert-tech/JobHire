import { useEffect, useId, useRef, useState } from 'react';
import axiosInstance from '../../api/axiosInstance';
import './EmployerUpgradeModal.css';

function getJobId(job) {
  return job?._id || job?.id || '';
}

export default function EmployerUpgradeModal({ jobs, initialJobId, onClose, onComplete }) {
  const id = useId();
  const featureableJobs = jobs.filter((job) => !job.isFeatured);
  const initialPlan = featureableJobs.length ? 'featured_job' : 'verified_employer';
  const [upgradeType, setUpgradeType] = useState(initialPlan);
  const [jobId, setJobId] = useState(
    initialJobId || getJobId(featureableJobs[0])
  );
  const [phoneNumber, setPhoneNumber] = useState('');
  const [checkoutRequestID, setCheckoutRequestID] = useState('');
  const [status, setStatus] = useState('');
  const [receipt, setReceipt] = useState('');
  const [resultMessage, setResultMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!checkoutRequestID) {
      return undefined;
    }

    let active = true;
    let checking = false;
    const intervalId = window.setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const response = await axiosInstance.get(
          `/payments/status/${encodeURIComponent(checkoutRequestID)}`
        );
        if (!active) return;
        const payment = response.data;
        if (payment.status === 'completed') {
          setStatus('completed');
          setReceipt(payment.mpesaReceiptNumber || '');
          setResultMessage('Payment confirmed. Your employer upgrade is active.');
          onCompleteRef.current?.(payment);
          window.clearInterval(intervalId);
        } else if (payment.status === 'failed') {
          setStatus('failed');
          setResultMessage(payment.resultDesc || 'Payment was not completed. You can try again.');
          window.clearInterval(intervalId);
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || 'Unable to check payment status. Retrying…');
        }
      } finally {
        checking = false;
      }
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [checkoutRequestID]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const payload = { phoneNumber, upgradeType };
      if (upgradeType === 'featured_job') {
        payload.jobId = jobId;
      }
      const response = await axiosInstance.post('/payments/employer-upgrade', payload);
      setCheckoutRequestID(response.data.checkoutRequestID);
      setStatus('pending');
      setResultMessage('Check your phone and enter your M-Pesa PIN.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to send the M-Pesa prompt.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const isPending = status === 'pending';
  const isComplete = status === 'completed';

  return (
    <div className="employer-upgrade-backdrop">
      <section
        className="employer-upgrade-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-heading`}
      >
        <header className="employer-upgrade-header">
          <div>
            <p className="employer-upgrade-eyebrow">Employer upgrades</p>
            <h2 id={`${id}-heading`}>Upgrade / Boost via M-Pesa</h2>
          </div>
          <button type="button" className="employer-upgrade-close" onClick={onClose} aria-label="Close checkout">
            ×
          </button>
        </header>

        {isPending ? (
          <div className="employer-upgrade-waiting" role="status" aria-live="polite">
            <span className="employer-upgrade-spinner" aria-hidden="true" />
            <h3>Check your phone</h3>
            <p>Enter your M-Pesa PIN to complete payment. We’re checking for confirmation.</p>
            {error && <p className="employer-upgrade-error">{error}</p>}
          </div>
        ) : isComplete ? (
          <div className="employer-upgrade-confirmation" role="status">
            <span className="employer-upgrade-confirmation-mark" aria-hidden="true">✓</span>
            <span className="employer-upgrade-confirmation-badge">Payment confirmed</span>
            <p>{resultMessage}</p>
            {receipt && <p className="employer-upgrade-receipt">M-Pesa receipt: <strong>{receipt}</strong></p>}
            <button type="button" className="employer-upgrade-submit" onClick={onClose}>Done</button>
          </div>
        ) : (
          <form className="employer-upgrade-form" onSubmit={handleSubmit}>
            <label htmlFor={`${id}-plan`}>Upgrade plan</label>
            <select
              id={`${id}-plan`}
              value={upgradeType}
              onChange={(event) => setUpgradeType(event.target.value)}
            >
              <option value="featured_job">Feature a job — KES 500</option>
              <option value="verified_employer">Verified Employer badge — KES 1,000</option>
            </select>

            {upgradeType === 'featured_job' && (
              <>
                <label htmlFor={`${id}-job`}>Job listing</label>
                <select
                  id={`${id}-job`}
                  value={jobId}
                  onChange={(event) => setJobId(event.target.value)}
                  required
                >
                  <option value="">Select a job listing</option>
                  {featureableJobs.map((job, index) => (
                    <option value={getJobId(job)} key={getJobId(job) || index}>
                      {job.title || 'Untitled job'}
                    </option>
                  ))}
                </select>
                {!featureableJobs.length && (
                  <p className="employer-upgrade-hint">
                    {jobs.length
                      ? 'All your current listings are featured. Create a new listing to boost it.'
                      : 'Create a job listing before choosing this plan.'}
                  </p>
                )}
              </>
            )}

            <label htmlFor={`${id}-phone`}>M-Pesa phone number</label>
            <input
              id={`${id}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="07XXXXXXXX or 2547XXXXXXXX"
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
              required
            />
            <p className="employer-upgrade-hint">Your phone will receive a secure STK Push prompt.</p>
            {error && <p className="employer-upgrade-error" role="alert">{error}</p>}
            {status === 'failed' && <p className="employer-upgrade-error" role="alert">{resultMessage}</p>}
            <button
              className="employer-upgrade-submit"
              type="submit"
              disabled={isSubmitting || (upgradeType === 'featured_job' && !jobId)}
            >
              {isSubmitting ? 'Sending prompt…' : 'Send M-Pesa Prompt'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
