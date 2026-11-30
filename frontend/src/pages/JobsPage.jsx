import { useEffect, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Navbar is rendered in JSX.
import Navbar from '../components/layout/Navbar';
// eslint-disable-next-line no-unused-vars -- JobCard is rendered in JSX.
import JobCard from '../components/jobs/JobCard';
// eslint-disable-next-line no-unused-vars -- Pagination is rendered in JSX.
import Pagination from '../components/jobs/Pagination';
import { fetchJobs } from '../api/jobApi';
import { EMPLOYMENT_TYPES } from '../utils/employmentTypes';
import './HomePage.css';
import './JobsPage.css';

const PAGE_SIZE = 12;

const EMPTY_FILTERS = Object.freeze({
  keyword: '',
  location: '',
  county: '',
  workMode: '',
  employmentType: '',
  salaryMin: '',
  salaryMax: '',
  sort: 'newest'
});

const KENYAN_COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa',
  'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi',
  'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu',
  'Machakos', 'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa',
  "Murang'a", 'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua',
  'Nyeri', 'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi',
  'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'
];

function normalizeJobResponse(response, requestedPage) {
  if (Array.isArray(response)) {
    const total = response.length;
    return {
      jobs: response.slice((requestedPage - 1) * PAGE_SIZE, requestedPage * PAGE_SIZE),
      pagination: {
        page: requestedPage,
        limit: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE)
      }
    };
  }
  if (!Array.isArray(response?.data) || !response.pagination) {
    throw new Error('The jobs service returned an unexpected response.');
  }
  return { jobs: response.data, pagination: response.pagination };
}

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'Unable to load jobs.';
}

export default function JobsPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 0
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadJobs() {
      const params = { page, limit: PAGE_SIZE, sort: filters.sort };
      Object.entries(filters).forEach(([name, value]) => {
        if (value && name !== 'sort') {
          params[name] = value;
        }
      });

      try {
        const result = normalizeJobResponse(await fetchJobs(params), page);
        if (active) {
          setJobs(result.jobs);
          setPagination(result.pagination);
          setError('');
        }
      } catch (requestError) {
        if (active) {
          setJobs([]);
          setPagination({ page, limit: PAGE_SIZE, total: 0, totalPages: 0 });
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

  function updateFilter(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
    setPage(1);
    setIsLoading(true);
  }

  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setPage(1);
    setError('');
    setIsLoading(true);
  }

  function changePage(nextPage) {
    if (nextPage < 1 || (pagination.totalPages && nextPage > pagination.totalPages)) {
      return;
    }
    setPage(nextPage);
    setIsLoading(true);
  }

  const hasActiveFilters = Object.entries(filters).some(([name, value]) => (
    name !== 'sort' && value !== ''
  ));

  return (
    <div className="home-page">
      <Navbar />
      <main>
        <section className="home-jobs jobs-discovery" aria-labelledby="jobs-title">
          <div className="home-jobs-heading">
            <div>
              <p className="home-section-eyebrow">Explore opportunities</p>
              <h1 id="jobs-title">Find your next role</h1>
              <p className="jobs-discovery-subtitle">
                Search local opportunities in Turkana and remote roles from global markets.
              </p>
            </div>
            <label className="jobs-sort-control">
              <span>Sort by</span>
              <select name="sort" value={filters.sort} onChange={updateFilter}>
                <option value="newest">Newest</option>
                <option value="deadline">Closing soon</option>
                <option value="salary">Highest salary</option>
              </select>
            </label>
          </div>

          <div className="jobs-discovery-layout">
            <aside className="jobs-filter-panel" aria-label="Filter job listings">
              <div className="jobs-filter-heading">
                <h2>Filters</h2>
                <button type="button" onClick={clearFilters} disabled={!hasActiveFilters}>
                  Clear all
                </button>
              </div>
              <label>
                Keyword
                <input
                  type="search"
                  name="keyword"
                  value={filters.keyword}
                  onChange={updateFilter}
                  placeholder="Title, skill, employer"
                />
              </label>
              <label>
                Location
                <input
                  type="search"
                  name="location"
                  value={filters.location}
                  onChange={updateFilter}
                  placeholder="Kakuma, Kalobeyei, Lodwar..."
                />
              </label>
              <label>
                County
                <select name="county" value={filters.county} onChange={updateFilter}>
                  <option value="">All counties</option>
                  {KENYAN_COUNTIES.map((county) => (
                    <option value={county} key={county}>{county}</option>
                  ))}
                </select>
              </label>
              <label>
                Work mode
                <select name="workMode" value={filters.workMode} onChange={updateFilter}>
                  <option value="">Any work mode</option>
                  <option value="on-site">On-site</option>
                  <option value="remote">Remote</option>
                  <option value="hybrid">Hybrid</option>
                </select>
              </label>
              <label>
                Employment type
                <select name="employmentType" value={filters.employmentType} onChange={updateFilter}>
                  <option value="">Any employment type</option>
                  {EMPLOYMENT_TYPES.map(({ value, label }) => (
                    <option value={value} key={value}>{label}</option>
                  ))}
                </select>
              </label>
              <fieldset className="jobs-salary-filter">
                <                legend>Salary range</legend>
                <label>
                  Minimum
                  <input
                    type="number"
                    name="salaryMin"
                    min="0"
                    value={filters.salaryMin}
                    onChange={updateFilter}
                    placeholder="Any"
                  />
                </label>
                <label>
                  Maximum
                  <input
                    type="number"
                    name="salaryMax"
                    min="0"
                    value={filters.salaryMax}
                    onChange={updateFilter}
                    placeholder="Any"
                  />
                </label>
              </fieldset>
            </aside>

            <section className="jobs-results" aria-label="Job search results">
              <div className="jobs-results-summary" aria-live="polite">
                <strong>
                  {isLoading ? 'Searching...' : `${pagination.total} ${pagination.total === 1 ? 'job' : 'jobs'}`}
                </strong>
                <span>{hasActiveFilters ? 'matching your filters' : 'currently available'}</span>
              </div>

              {error ? (
                <div className="home-state home-error" role="alert">
                  <p>{error}</p>
                  <button type="button" onClick={() => {
                    setIsLoading(true);
                    setRetryCount((count) => count + 1);
                  }}>
                    Try again
                  </button>
                </div>
              ) : isLoading ? (
                <p className="home-state" role="status">Loading jobs...</p>
              ) : jobs.length ? (
                <>
                  <div className="home-job-grid">
                    {jobs.map((job, index) => (
                      <JobCard key={job._id || `${job.title || 'job'}-${index}`} job={job} />
                    ))}
                  </div>
                  <Pagination
                    currentPage={page}
                    totalPages={pagination.totalPages}
                    onPageChange={changePage}
                  />
                </>
              ) : (
                <p className="home-state">
                  {hasActiveFilters ? 'No jobs match these filters. Try broadening your search.' : 'No jobs are available right now.'}
                </p>
              )}
            </section>
          </div>
        </section>
      </main>
    </div>
  );
}
