import { useEffect, useState } from 'react';
// eslint-disable-next-line no-unused-vars -- Link is rendered in JSX.
import { Link } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars -- AdminTable is rendered in JSX.
import AdminTable from '../components/admin/AdminTable';
import {
  getAdminAuditLogs,
  getAdminJobs,
  getAdminOrganizations,
  getAdminReports,
  getAdminStats,
  getAdminUsers,
  moderateAdminJob,
  resolveAdminReport,
  updateAdminUserStatus,
  verifyAdminOrganization
} from '../api/adminApi';
import { useAuth } from '../auth/useAuth';
// eslint-disable-next-line no-unused-vars -- BrandWordmark is rendered in JSX.
import BrandWordmark from '../components/layout/BrandWordmark';
import './AdminDashboardPage.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'organizations', label: 'Pending organizations' },
  { id: 'jobs', label: 'Vacancy moderation' },
  { id: 'users', label: 'Users' },
  { id: 'reports', label: 'Reported vacancies' },
  { id: 'audit-logs', label: 'Audit logs' }
];

const LOADERS = {
  organizations: getAdminOrganizations,
  jobs: getAdminJobs,
  users: getAdminUsers,
  reports: getAdminReports,
  'audit-logs': getAdminAuditLogs
};

const STAT_CARDS = [
  ['totalUsers', 'Total users'],
  ['jobSeekers', 'Job seekers'],
  ['employers', 'Employers'],
  ['verifiedOrganizations', 'Verified organizations'],
  ['pendingOrganizations', 'Pending organizations'],
  ['publishedJobs', 'Published vacancies'],
  ['pendingJobs', 'Pending vacancies'],
  ['expiredJobs', 'Expired vacancies'],
  ['internalJobs', 'Internal vacancies'],
  ['externalJobs', 'External vacancies'],
  ['totalApplications', 'Applications'],
  ['openReports', 'Open reports']
];

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'The admin request failed.';
}

function formatStatus(value) {
  return typeof value === 'string'
    ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    : '—';
}

function getId(record) {
  return record?._id || record?.id;
}

function askForReason(actionLabel) {
  const value = window.prompt(`Add a reason for ${actionLabel}:`);
  return typeof value === 'string' ? value.trim() : null;
}

// eslint-disable-next-line no-unused-vars -- AdminStatus is rendered in JSX.
function AdminStatus({ value }) {
  return <span className={`admin-status admin-status--${value || 'unknown'}`}>{formatStatus(value)}</span>;
}

export default function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [jobStatusFilter, setJobStatusFilter] = useState('pending');
  const [stats, setStats] = useState(null);
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminStats()
      .then((result) => {
        if (active) setStats(result);
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    const loader = LOADERS[activeTab];
    if (!loader) {
      return () => { active = false; };
    }

    (activeTab === 'jobs' ? loader(jobStatusFilter) : loader())
      .then((result) => {
        if (active) {
          if (!Array.isArray(result)) throw new Error('The admin service returned an unexpected response.');
          setRecords(result);
        }
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [activeTab, jobStatusFilter, refreshKey]);

  async function performAction(action, successMessage) {
    setIsBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(successMessage);
      setIsLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsBusy(false);
    }
  }

  function updateOrganization(organization, status) {
    const reason = status === 'verified' ? '' : askForReason(status === 'rejected' ? 'rejecting this organization' : 'suspending this organization');
    if (reason === null) return;
    return performAction(
      () => verifyAdminOrganization(getId(organization), status, reason),
      `Organization ${formatStatus(status).toLowerCase()}.`
    );
  }

  function updateJob(job, action) {
    const reason = action === 'reject' ? askForReason('rejecting this vacancy') : '';
    if (reason === null) return;
    return performAction(
      () => moderateAdminJob(getId(job), action, reason),
      `Vacancy ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'closed'}.`
    );
  }

  function updateUser(userRecord) {
    const accountStatus = userRecord.accountStatus === 'suspended' ? 'active' : 'suspended';
    const reason = accountStatus === 'suspended' ? askForReason('suspending this account') : '';
    if (reason === null) return;
    return performAction(
      () => updateAdminUserStatus(getId(userRecord), accountStatus, reason),
      `Account ${accountStatus}.`
    );
  }

  function updateReport(report, status) {
    const reason = window.prompt('Optional resolution notes:');
    if (reason === null) return;
    return performAction(
      () => resolveAdminReport(getId(report), status, reason.trim()),
      `Report marked ${formatStatus(status).toLowerCase()}.`
    );
  }

  const columns = activeTab === 'organizations' ? [
    { key: 'name', label: 'Organization', render: (row) => <><strong>{row.name}</strong><small>{row.type}</small></> },
    { key: 'owner', label: 'Owner', render: (row) => row.owner?.email || '—' },
    { key: 'verificationStatus', label: 'Status', render: (row) => <AdminStatus value={row.verificationStatus} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="admin-row-actions">
          <button type="button" disabled={isBusy} onClick={() => updateOrganization(row, 'verified')}>Verify</button>
          <button type="button" disabled={isBusy} onClick={() => updateOrganization(row, 'rejected')}>Reject</button>
          <button type="button" disabled={isBusy} onClick={() => updateOrganization(row, 'suspended')}>Suspend</button>
        </div>
      )
    }
  ] : activeTab === 'jobs' ? [
    { key: 'title', label: 'Vacancy', render: (row) => <><strong>{row.title}</strong><small>{row.company} · {row.location}</small></> },
    { key: 'publicationStatus', label: 'Status', render: (row) => <AdminStatus value={row.publicationStatus || row.status} /> },
    { key: 'applicationMethod', label: 'Application', render: (row) => formatStatus(row.applicationMethod || (row.applicationUrl ? 'external' : 'internal')) },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="admin-row-actions">
          <button type="button" disabled={isBusy} onClick={() => updateJob(row, 'approve')}>Approve</button>
          <button type="button" disabled={isBusy} onClick={() => updateJob(row, 'reject')}>Reject</button>
          <button type="button" disabled={isBusy} onClick={() => updateJob(row, 'close')}>Close</button>
        </div>
      )
    }
  ] : activeTab === 'users' ? [
    { key: 'name', label: 'User', render: (row) => <><strong>{row.displayName || row.name || 'Unnamed user'}</strong><small>{row.email}</small></> },
    { key: 'role', label: 'Role', render: (row) => formatStatus(row.role) },
    { key: 'accountStatus', label: 'Account', render: (row) => <AdminStatus value={row.accountStatus || 'active'} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <button type="button" disabled={isBusy} onClick={() => updateUser(row)}>
          {row.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
        </button>
      )
    }
  ] : activeTab === 'reports' ? [
    { key: 'job', label: 'Reported vacancy', render: (row) => <><strong>{row.job?.title || 'Vacancy unavailable'}</strong><small>{row.job?.company || ''}</small></> },
    { key: 'reason', label: 'Report reason', render: (row) => <><strong>{formatStatus(row.reason)}</strong><small>{row.details || 'No details provided'}</small></> },
    { key: 'status', label: 'Status', render: (row) => <AdminStatus value={row.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="admin-row-actions">
          <button type="button" disabled={isBusy} onClick={() => updateReport(row, 'reviewed')}>Reviewed</button>
          <button type="button" disabled={isBusy} onClick={() => updateReport(row, 'dismissed')}>Dismiss</button>
          <button type="button" disabled={isBusy} onClick={() => updateReport(row, 'actioned')}>Action taken</button>
        </div>
      )
    }
  ] : [
    { key: 'createdAt', label: 'When', render: (row) => row.createdAt ? new Date(row.createdAt).toLocaleString() : '—' },
    { key: 'actor', label: 'Admin', render: (row) => row.actor?.email || row.actor?.name || '—' },
    { key: 'action', label: 'Action', render: (row) => formatStatus(row.action) },
    { key: 'targetType', label: 'Target', render: (row) => `${row.targetType} · ${row.targetId}` },
    { key: 'reason', label: 'Notes', render: (row) => row.reason || '—' }
  ];

  const userName = user?.displayName || user?.name || user?.email || 'Administrator';

  return (
    <div className="admin-dashboard">
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/">
          <img className="admin-brand-icon" src="/jh-icon.png" alt="JobHire logo" />
          <BrandWordmark />
        </Link>
        <p className="admin-sidebar-label">Administration</p>
        <nav className="admin-nav" aria-label="Admin dashboard views">
          {TABS.map((tab) => (
            <button
              className={activeTab === tab.id ? 'is-active' : ''}
              type="button"
              key={tab.id}
              onClick={() => {
                setError('');
                if (activeTab === tab.id && LOADERS[tab.id]) {
                  setIsLoading(true);
                  setRefreshKey((current) => current + 1);
                } else {
                  if (LOADERS[tab.id]) setIsLoading(true);
                  setActiveTab(tab.id);
                }
              }}
              aria-current={activeTab === tab.id ? 'page' : undefined}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-footer">
          <span>{userName}</span>
          <button type="button" onClick={logout}>Log out</button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <p>Platform governance</p>
            <h1>{TABS.find((tab) => tab.id === activeTab)?.label}</h1>
          </div>
          <span className="admin-role-badge">Admin</span>
        </header>
        <div className="admin-content">
          {error && <p className="admin-alert admin-alert--error" role="alert">{error}</p>}
          {notice && <p className="admin-alert admin-alert--success" role="status">{notice}</p>}
          {activeTab === 'overview' ? (
            <section className="admin-stat-grid" aria-label="Platform metrics">
              {STAT_CARDS.map(([key, label]) => (
                <article className="admin-stat-card" key={key}>
                  <span>{label}</span>
                  <strong>{stats ? stats[key] : '—'}</strong>
                </article>
              ))}
              {!stats && !error && <p role="status">Loading platform metrics...</p>}
            </section>
          ) : (
            <section className="admin-panel" aria-label={TABS.find((tab) => tab.id === activeTab)?.label}>
              {isLoading ? (
                <p className="admin-empty-state" role="status">Loading records...</p>
              ) : (
                <>
                  {activeTab === 'jobs' && (
                    <label className="admin-list-filter">
                      Show vacancies
                      <select
                        value={jobStatusFilter}
                        onChange={(event) => {
                          setIsLoading(true);
                          setJobStatusFilter(event.target.value);
                        }}
                      >
                        <option value="pending">Pending</option>
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="closed">Closed</option>
                        <option value="expired">Expired</option>
                        <option value="rejected">Rejected</option>
                        <option value="all">All statuses</option>
                      </select>
                    </label>
                  )}
                  <AdminTable
                    columns={columns}
                    rows={records}
                    rowKey={getId}
                    emptyMessage="No records need review."
                  />
                </>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
