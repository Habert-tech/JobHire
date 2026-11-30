import { useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is rendered in JSX.
import { Link } from 'react-router-dom';
import { callAiTool } from '../../api/aiApi';
import './CandidateAIInsights.css';

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'AI insights are unavailable.';
}

export default function CandidateAIInsights() {
  const [recommendations, setRecommendations] = useState([]);
  const [recommendationAnswer, setRecommendationAnswer] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadRecommendations() {
    setError('');
    setAnalysis(null);
    setIsLoading(true);
    try {
      const result = await callAiTool('getJobRecommendations');
      setRecommendations(result.recommendations || []);
      setRecommendationAnswer(result.answer || '');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsLoading(false);
    }
  }

  async function analyzeResume() {
    if (!selectedJobId || !resumeText.trim()) {
      setError('Choose a vacancy and paste resume text to request a gap analysis.');
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      setAnalysis(await callAiTool('analyzeResumeGap', {
        jobId: selectedJobId,
        resumeText: resumeText.trim()
      }));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="candidate-ai-panel" aria-labelledby="candidate-ai-heading">
      <div className="candidate-ai-heading">
        <div>
          <p className="home-section-eyebrow">Optional AI suggestions</p>
          <h2 id="candidate-ai-heading">Job matches and resume review</h2>
          <p>Recommendations explain skill, location, and work-mode matches. They are not hiring predictions.</p>
        </div>
        <button type="button" onClick={loadRecommendations} disabled={isLoading}>
          {isLoading ? 'Working...' : 'Find suggested jobs'}
        </button>
      </div>

      {recommendations.length > 0 && (
        <div className="candidate-ai-jobs">
          {recommendationAnswer && <p className="candidate-ai-explanation">{recommendationAnswer}</p>}
          {recommendations.map(({ job, basis }) => (
            <article key={job.id} className="candidate-ai-job">
              <div>
                <Link to={`/jobs/${encodeURIComponent(job.id)}`}>{job.title}</Link>
                <p>{job.company} · {job.location}</p>
                <small>
                  {basis.matchedSkills.length
                    ? `Matching skills: ${basis.matchedSkills.join(', ')}`
                    : 'No listed skill overlap'}
                  {basis.locationMatch ? ' · Location match' : ''}
                  {basis.workModeMatch ? ' · Work-mode match' : ''}
                </small>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedJobId(job.id);
                  setAnalysis(null);
                }}
              >
                Review resume fit
              </button>
            </article>
          ))}
        </div>
      )}

      {selectedJobId && (
        <div className="candidate-ai-resume">
          <label htmlFor="candidate-ai-resume-text">Resume text for comparison</label>
          <textarea
            id="candidate-ai-resume-text"
            value={resumeText}
            onChange={(event) => setResumeText(event.target.value)}
            maxLength={12000}
            rows={5}
            placeholder="Paste the resume text you want to compare. JobHire does not read or upload your stored private CV for this request."
          />
          <p>This text is sent to the configured AI provider only after you submit. Review extracted details before using them.</p>
          <button type="button" onClick={analyzeResume} disabled={isLoading || !resumeText.trim()}>
            {isLoading ? 'Analyzing...' : 'Analyze against this vacancy'}
          </button>
        </div>
      )}

      {error && <p className="candidate-ai-error" role="alert">{error}</p>}
      {analysis && (
        <div className="candidate-ai-analysis" role="status">
          <h3>Suggestions to review</h3>
          <p>{analysis.experienceSummary || 'No experience summary was provided.'}</p>
          <strong>Skills found in the text</strong>
          <p>{analysis.extractedSkills.join(', ') || 'No skills were extracted.'}</p>
          <strong>Possible gaps to consider</strong>
          <ul>{analysis.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
          <p className="candidate-ai-review-note">AI-extracted details may be incomplete or incorrect. Confirm them yourself before using them.</p>
        </div>
      )}
    </section>
  );
}
