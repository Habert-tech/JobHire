const STATUS_ENTRIES = [
  ['draft', 'Draft', 'job-status--draft'],
  ['pending', 'Pending', 'job-status--pending'],
  ['published', 'Published', 'job-status--verified'],
  ['expired', 'Expired', 'job-status--expired'],
  ['closed', 'Closed', 'job-status--closed'],
  ['rejected', 'Rejected', 'job-status--rejected']
];

export const JOB_STATUSES = Object.freeze(STATUS_ENTRIES.map(([status]) => status));

const STATUS_CONFIG = new Map(
  STATUS_ENTRIES.map(([status, label, badgeClass]) => [
    status,
    Object.freeze({ label, badgeClass })
  ])
);

const UNKNOWN_STATUS_CONFIG = Object.freeze({
  label: 'Unknown',
  badgeClass: 'job-status--unknown'
});

export function getStatusConfig(status) {
  const rawStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
  const normalizedStatus = rawStatus === 'verified' ? 'published' : rawStatus;
  return STATUS_CONFIG.get(normalizedStatus) || UNKNOWN_STATUS_CONFIG;
}
