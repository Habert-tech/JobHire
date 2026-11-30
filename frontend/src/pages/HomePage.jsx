import { useEffect, useState } from 'react';
import { fetchJobs } from '../api/jobApi';
// eslint-disable-next-line no-unused-vars -- Navbar is referenced in JSX.
import Navbar from '../components/layout/Navbar';
// eslint-disable-next-line no-unused-vars -- JobCard is referenced in JSX.
import JobCard from '../components/jobs/JobCard';
// eslint-disable-next-line no-unused-vars -- Pagination is referenced in JSX.
import Pagination from '../components/jobs/Pagination';
// eslint-disable-next-line no-unused-vars -- AiAssistant is rendered in JSX.
import AiAssistant from '../components/ai/AiAssistant';
import './HomePage.css';

const PAGE_SIZE = 9;

function normalizeJobResponse(response, page, filters) {
  if (Array.isArray(response)) {
    const keyword = filters.keyword.toLowerCase();
    const location = filters.location.toLowerCase();
    const filteredJobs = response.filter((job) => {
      const searchableText = [job.title, job.company, job.location]
        .map((value) => String(value || '').toLowerCase());
      return (!keyword || searchableText.some((value) => value.includes(keyword)))
        && (!location || String(job.location || '').toLowerCase().includes(location));
    });
    const totalPages = Math.ceil(filteredJobs.length / PAGE_SIZE);
    const start = (page - 1) * PAGE_SIZE;

    return {
      jobs: filteredJobs.slice(start, start + PAGE_SIZE),
      totalPages
    };
  }

  const jobs = Array.isArray(response?.data) ? response.data : [];
  const reportedPages = response?.pagination?.totalPages ?? response?.totalPages;
  return {
    jobs,
    totalPages: Number.isInteger(reportedPages)
      ? Math.max(0, reportedPages)
      : jobs.length > 0
        ? 1
        : 0
  };
}

function getErrorMessage(error) {
  return error.response?.data?.message || error.message || 'Unable to load jobs. Please try again.';
}

export default function HomePage() {
  const [keywordInput, setKeywordInput] = useState('');
  const [locationInput, setLocationInput] = useState('');
  const [filters, setFilters] = useState({ keyword: '', location: '' });
  const [page, setPage] = useState(1);
  const [jobs, setJobs] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadJobs() {
      const params = {
        page,
        limit: PAGE_SIZE,
        sort: '-createdAt'
      };
      if (filters.keyword) {
        params.keyword = filters.keyword;
      }
      if (filters.location) {
        params.location = filters.location;
      }

      try {
        const response = await fetchJobs(params);
        const result = normalizeJobResponse(response, page, filters);
        if (active) {
          setJobs(result.jobs);
          setTotalPages(result.totalPages);
        }
      } catch (requestError) {
        if (active) {
          setJobs([]);
          setTotalPages(0);
          setError(getErrorMessage(requestError));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    loadJobs();
    return () => {
      active = false;
    };
  }, [filters, page, retryCount]);

  const handleSearch = (event) => {
    event.preventDefault();
    setError('');
    setIsLoading(true);
    setPage(1);
    setFilters({
      keyword: keywordInput.trim(),
      location: locationInput.trim()
    });
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || (totalPages > 0 && nextPage > totalPages)) {
      return;
    }

    setError('');
    setIsLoading(true);
    setPage(nextPage);
  };

  const handleRetry = () => {
    setError('');
    setIsLoading(true);
    setRetryCount((count) => count + 1);
  };

  return (
    <div className="home-page">
      <Navbar />

      <main>
        <section className="home-hero">
          <div className="home-hero-content">
            <p className="home-hero-eyebrow">A better way to find your next role</p>
            <h1>Find work that works for you.</h1>
            <p className="home-hero-copy">
              Explore opportunities from teams ready for what you bring.
            </p>

            <form className="home-search" role="search" onSubmit={handleSearch}>
              <label className="home-search-field">
                <span>Job title or keyword</span>
                <input
                  type="search"
                  value={keywordInput}
                  onChange={(event) => setKeywordInput(event.target.value)}
                  placeholder="e.g. Product designer"
                />
              </label>
              <label className="home-search-field">
                <span>Location</span>
                <input
                  type="search"
                  value={locationInput}
                  onChange={(event) => setLocationInput(event.target.value)}
                  placeholder="City, region, or remote"
                />
              </label>
              <button type="submit" disabled={isLoading}>Search jobs</button>
            </form>
          </div>
        </section>

        <section className="home-how-it-works" aria-labelledby="how-it-works-title">
          <div className="home-section-heading">
            <p className="home-section-eyebrow">Simple by design</p>
            <h2 id="how-it-works-title">How JobHire Works</h2>
          </div>
          <ol className="home-steps">
            <li><span>01</span><strong>Explore roles</strong><p>Find openings that fit your goals.</p></li>
            <li><span>02</span><strong>Discover teams</strong><p>Learn about companies and their work.</p></li>
            <li><span>03</span><strong>Follow the application method</strong><p>Apply in JobHire or continue to the employer's external site.</p></li>
            <li><span>04</span><strong>Start your next chapter</strong><p>Take the next step in your career.</p></li>
          </ol>
        </section>

        <section className="home-jobs" aria-labelledby="latest-jobs-title">
          <div className="home-jobs-heading">
            <div>
              <p className="home-section-eyebrow">Fresh opportunities</p>
              <h2 id="latest-jobs-title">Latest jobs</h2>
            </div>
            {filters.keyword || filters.location ? (
              <p className="home-active-search">
                Results{filters.keyword ? ` for "${filters.keyword}"` : ''}
                {filters.location ? ` in "${filters.location}"` : ''}
              </p>
            ) : null}
          </div>

          {error ? (
            <div className="home-state home-error" role="alert">
              <p>{error}</p>
              <button type="button" onClick={handleRetry}>Try again</button>
            </div>
          ) : isLoading ? (
            <p className="home-state" role="status">Loading jobs...</p>
          ) : jobs.length > 0 ? (
            <>
              <div className="home-job-grid">
                {jobs.map((job) => <JobCard key={job._id} job={job} />)}
              </div>
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={handlePageChange}
              />
            </>
          ) : (
            <p className="home-state">No jobs found. Try adjusting your search.</p>
          )}
        </section>
        <AiAssistant />
      </main>
    </div>
  );
}
