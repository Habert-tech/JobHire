import './Pagination.css';

export default function Pagination({ currentPage, totalPages, onPageChange }) {
  const page = Number.isInteger(currentPage) && currentPage > 0 ? currentPage : 1;
  const pages = Number.isInteger(totalPages) && totalPages > 0 ? totalPages : 0;
  const hasPages = pages > 0;

  return (
    <nav className="job-pagination" aria-label="Job listings pages">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={!hasPages || page <= 1}
        aria-label="Go to previous page"
      >
        Previous
      </button>
      <span aria-live="polite">
        {hasPages ? `Page ${page} of ${pages}` : 'No pages'}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={!hasPages || page >= pages}
        aria-label="Go to next page"
      >
        Next
      </button>
    </nav>
  );
}
