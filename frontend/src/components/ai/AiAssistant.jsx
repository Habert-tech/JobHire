import { useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is rendered in JSX.
import { Link } from 'react-router-dom';
import { askJobHireAssistant } from '../../api/aiApi';
import { formatCalendarDate } from '../../utils/formatters';
import './AiAssistant.css';

function getErrorMessage(error) {
  const serverMessage = error?.response?.data?.message;
  if (error?.response?.status === 503) {
    return serverMessage || 'AI assistance is currently unavailable. Please try again later.';
  }
  return serverMessage || error?.message || 'The assistant could not complete this request.';
}

export default function AiAssistant() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || isLoading) return;

    setIsLoading(true);
    setError('');
    setAnswer(null);
    try {
      setAnswer(await askJobHireAssistant(trimmedQuestion));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="ai-assistant" aria-labelledby="ai-assistant-title">
      <div className="ai-assistant-heading">
        <p className="home-section-eyebrow">Grounded in public listings and career resources</p>
        <h2 id="ai-assistant-title">Ask the JobHire assistant</h2>
        <p>Get job-search guidance with source citations. The assistant does not make hiring decisions.</p>
      </div>
      <form className="ai-assistant-form" onSubmit={handleSubmit}>
        <label htmlFor="ai-assistant-question">Your question</label>
        <textarea
          id="ai-assistant-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={1200}
          rows={3}
          placeholder="For example: Which published roles are remote and open to applicants in Kenya?"
        />
        <button type="submit" disabled={isLoading || !question.trim()}>
          {isLoading ? 'Searching sources...' : 'Ask'}
        </button>
      </form>

      {error && <p className="ai-assistant-error" role="alert">{error}</p>}
      {isLoading && <p className="ai-assistant-status" role="status">Checking published sources...</p>}
      {answer && (
        <div className="ai-assistant-answer" aria-live="polite">
          <p>{answer.answer}</p>
          {answer.jobs?.length > 0 && (
            <div className="ai-assistant-job-list">
              {answer.jobs.map((job) => (
                <Link className="ai-assistant-job" to={`/jobs/${encodeURIComponent(job.id)}`} key={job.id}>
                  <strong>{job.title}</strong>
                  <span>{job.company} · {job.location}</span>
                  <small>
                    {job.workMode || 'Work mode not listed'}
                    {job.applicationDeadline
                      ? ` · Deadline ${formatCalendarDate(job.applicationDeadline)}`
                      : ''}
                  </small>
                </Link>
              ))}
            </div>
          )}
          {answer.citations?.length > 0 && (
            <div className="ai-assistant-citations">
              <strong>Sources</strong>
              <ul>
                {answer.citations.map((citation) => (
                  <li key={`${citation.type}-${citation.id}`}>
                    {citation.type === 'job'
                      ? <Link to={`/jobs/${encodeURIComponent(citation.id)}`}>{citation.title}</Link>
                      : <span>{citation.title} (career resource)</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
