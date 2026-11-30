import { useId, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { getStatusConfig, JOB_STATUSES } from '../../utils/statusHelpers';
import './JobFilters.css';

export default function JobFilters({ onFilterChange }) {
  const { isAuthenticated } = useAuth();
  const id = useId();
  const [keyword, setKeyword] = useState('');
  const [sort, setSort] = useState('-createdAt');
  const [status, setStatus] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();

    const filters = { page: 1, sort };
    const trimmedKeyword = keyword.trim();
    if (trimmedKeyword) {
      filters.keyword = trimmedKeyword;
    }
    if (isAuthenticated && status) {
      filters.status = status;
    }

    onFilterChange(filters);
  };

  return (
    <form className="job-filters" role="search" onSubmit={handleSubmit}>
      <div className="job-filter-field job-filter-keyword">
        <label htmlFor={`${id}-keyword`}>Search jobs</label>
        <input
          id={`${id}-keyword`}
          type="search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="Title, company, or location"
        />
      </div>

      <div className="job-filter-field">
        <label htmlFor={`${id}-sort`}>Sort by</label>
        <select
          id={`${id}-sort`}
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="-createdAt">Newest</option>
          <option value="createdAt">Oldest</option>
        </select>
      </div>

      {isAuthenticated && (
        <div className="job-filter-field">
          <label htmlFor={`${id}-status`}>Status</label>
          <select
            id={`${id}-status`}
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            {JOB_STATUSES.map((jobStatus) => (
              <option key={jobStatus} value={jobStatus}>
                {getStatusConfig(jobStatus).label}
              </option>
            ))}
          </select>
        </div>
      )}

      <button className="job-filter-submit" type="submit">Apply filters</button>
    </form>
  );
}
