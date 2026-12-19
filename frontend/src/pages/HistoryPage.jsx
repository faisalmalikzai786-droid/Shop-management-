import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Eye,
  History,
  Search,
  Users as UsersIcon,
  X,
} from 'lucide-react';
import {
  exportAuditLogsCsv,
  fetchAuditLogById,
  fetchAuditLogs,
  fetchHistoryMeta,
  fetchHistorySummary,
  fetchTransactionHistory,
} from '../api/history';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import KpiCard from '../components/KpiCard';
import LoadingSpinner from '../components/LoadingSpinner';
import Tooltip from '../components/Tooltip';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

const TX_TYPES = [
  { id: 'all', label: 'All transactions' },
  { id: 'sales', label: 'Sales' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'credit', label: 'Customer credit' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'inventory', label: 'Inventory movements' },
  { id: 'adjustments', label: 'Stock adjustments' },
];

const emptyFilters = {
  from: '',
  to: '',
  userId: '',
  action: '',
  module: '',
  recordId: '',
  q: '',
};

function JsonBlock({ title, value }) {
  if (value == null) {
    return (
      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--app-muted)]">
          {title}
        </h4>
        <p className="text-sm text-[var(--app-muted)]">—</p>
      </div>
    );
  }

  const entries =
    typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value)
      : null;

  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--app-muted)]">
        {title}
      </h4>
      {entries ? (
        <dl className="space-y-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] p-3 text-sm">
          {entries.map(([key, val]) => (
            <div
              key={key}
              className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--app-border)]/60 pb-1.5 last:border-0 last:pb-0"
            >
              <dt className="text-[var(--app-muted)]">{key}</dt>
              <dd className="max-w-[60%] break-words text-right font-medium text-[var(--app-text)]">
                {val == null || val === ''
                  ? '—'
                  : typeof val === 'object'
                    ? JSON.stringify(val)
                    : String(val)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <pre className="app-scroll-dark overflow-x-auto rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] p-3 text-xs text-[var(--app-text)]">
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

function HistoryPage() {
  const [view, setView] = useState('audit');
  const [summary, setSummary] = useState(null);
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState([]);
  const [logMeta, setLogMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [txType, setTxType] = useState('all');
  const [transactions, setTransactions] = useState([]);
  const [txMeta, setTxMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadShell = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, metaRes] = await Promise.all([
        fetchHistorySummary(),
        fetchHistoryMeta(),
      ]);
      setSummary(summaryRes.data || null);
      setMeta(metaRes.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load history summary'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    setTableLoading(true);
    setError('');
    try {
      const params = {
        page,
        limit: 20,
      };
      if (applied.from) params.from = applied.from;
      if (applied.to) params.to = applied.to;
      if (applied.userId) params.userId = applied.userId;
      if (applied.action) params.action = applied.action;
      if (applied.module) params.module = applied.module;
      if (applied.recordId) params.recordId = applied.recordId;
      if (applied.q) params.q = applied.q;

      const result = await fetchAuditLogs(params);
      setLogs(result.data || []);
      setLogMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load audit logs'));
      setLogs([]);
    } finally {
      setTableLoading(false);
    }
  }, [applied, page]);

  const loadTransactions = useCallback(async () => {
    setTableLoading(true);
    setError('');
    try {
      const params = { page, limit: 20, type: txType };
      if (applied.from) params.from = applied.from;
      if (applied.to) params.to = applied.to;
      const result = await fetchTransactionHistory(params);
      setTransactions(result.data || []);
      setTxMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load transactions'));
      setTransactions([]);
    } finally {
      setTableLoading(false);
    }
  }, [applied.from, applied.to, page, txType]);

  useEffect(() => {
    loadShell();
  }, [loadShell]);

  useEffect(() => {
    if (view === 'audit') loadAudit();
    else loadTransactions();
  }, [view, loadAudit, loadTransactions]);

  const applyFilters = (event) => {
    event.preventDefault();
    setPage(1);
    setApplied({ ...filters });
  };

  const resetFilters = () => {
    setFilters(emptyFilters);
    setApplied(emptyFilters);
    setPage(1);
  };

  const openDetails = async (id) => {
    setDetailLoading(true);
    setError('');
    try {
      const result = await fetchAuditLogById(id);
      setDetail(result.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load audit details'));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      const params = {};
      if (applied.from) params.from = applied.from;
      if (applied.to) params.to = applied.to;
      if (applied.userId) params.userId = applied.userId;
      if (applied.action) params.action = applied.action;
      if (applied.module) params.module = applied.module;
      if (applied.recordId) params.recordId = applied.recordId;
      if (applied.q) params.q = applied.q;

      const response = await exportAuditLogsCsv(params);
      const blob = new Blob([response.data], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Export failed'));
    } finally {
      setExporting(false);
    }
  };

  const actors = useMemo(() => {
    if (meta?.actors?.length) return meta.actors;
    return (meta?.users || []).map((u) => ({
      _id: u._id,
      username: u.username,
      fullName: u.fullName,
    }));
  }, [meta]);

  const pager = view === 'audit' ? logMeta : txMeta;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-[var(--app-text)] sm:text-2xl">
            <History className="h-6 w-6 text-[var(--app-primary)]" aria-hidden="true" />
            History &amp; Audit Logs
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--app-muted)]">
            Append-only activity trail for accountability. Passwords and tokens
            are never stored. Returns/refunds are listed only when the business
            feature exists.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tooltip content="Download filtered audit logs as CSV" side="bottom">
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || view !== 'audit'}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-3 py-2 text-sm font-medium text-[var(--app-text)] transition hover:border-[#22C55E]/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </Tooltip>
        </div>
      </header>

      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total activities"
          value={summary?.totalActivities ?? '—'}
          icon={Activity}
          loading={loading}
          hint="All recorded audit events"
        />
        <KpiCard
          label="Today's activities"
          value={summary?.todayActivities ?? '—'}
          icon={History}
          loading={loading}
          hint="Business day (Asia/Kabul)"
        />
        <KpiCard
          label="Active users"
          value={summary?.activeUsers ?? '—'}
          icon={UsersIcon}
          loading={loading}
          hint="Accounts currently active"
        />
        <KpiCard
          label="Recent activity"
          value={
            summary?.recentActivities?.[0]
              ? summary.recentActivities[0].action
              : '—'
          }
          icon={Search}
          loading={loading}
          hint={
            summary?.recentActivities?.[0]
              ? summary.recentActivities[0].description
              : 'No events yet'
          }
        />
      </div>

      {summary?.recentActivities?.length ? (
        <section className="rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)] p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-[var(--app-text)]">
            Recent activities
          </h2>
          <ul className="mt-3 divide-y divide-[var(--app-border)]">
            {summary.recentActivities.map((item) => (
              <li
                key={item._id}
                className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--app-text)]">
                    {item.action} · {item.module}
                  </p>
                  <p className="truncate text-[var(--app-muted)]">{item.description}</p>
                </div>
                <div className="text-right text-xs text-[var(--app-muted)]">
                  <p>{item.userFullName || item.username || 'System'}</p>
                  <p>{formatDateTime(item.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setView('audit');
            setPage(1);
          }}
          className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
            view === 'audit'
              ? 'bg-[var(--app-primary)] text-[var(--app-primary-fg)]'
              : 'border border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-muted)] hover:text-[var(--app-text)]'
          }`}
        >
          System audit logs
        </button>
        <button
          type="button"
          onClick={() => {
            setView('transactions');
            setPage(1);
          }}
          className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
            view === 'transactions'
              ? 'bg-[var(--app-primary)] text-[var(--app-primary-fg)]'
              : 'border border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-muted)] hover:text-[var(--app-text)]'
          }`}
        >
          Business transactions
        </button>
      </div>

      <form
        onSubmit={applyFilters}
        className="grid gap-3 rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)] p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
      >
        <label className="text-xs text-[var(--app-muted)]">
          From
          <input
            type="date"
            value={filters.from}
            onChange={(e) =>
              setFilters((f) => ({ ...f, from: e.target.value }))
            }
            className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/40"
          />
        </label>
        <label className="text-xs text-[var(--app-muted)]">
          To
          <input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/40"
          />
        </label>
        {view === 'audit' ? (
          <>
            <label className="text-xs text-[var(--app-muted)]">
              User
              <select
                value={filters.userId}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, userId: e.target.value }))
                }
                className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/40"
              >
                <option value="">All users</option>
                {actors.map((user) => (
                  <option key={user._id} value={user._id}>
                    {user.fullName || user.username}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[var(--app-muted)]">
              Action
              <select
                value={filters.action}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, action: e.target.value }))
                }
                className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/40"
              >
                <option value="">All actions</option>
                {(meta?.actions || []).map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[var(--app-muted)]">
              Module
              <select
                value={filters.module}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, module: e.target.value }))
                }
                className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/40"
              >
                <option value="">All modules</option>
                {(meta?.modules || []).map((moduleName) => (
                  <option key={moduleName} value={moduleName}>
                    {moduleName}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-[var(--app-muted)]">
              Record ID
              <input
                value={filters.recordId}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, recordId: e.target.value }))
                }
                placeholder="Record ID"
                className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none placeholder:text-[var(--app-muted)]/70 focus:ring-2 focus:ring-[#22C55E]/40"
              />
            </label>
            <label className="text-xs text-[var(--app-muted)] sm:col-span-2">
              Search
              <input
                value={filters.q}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, q: e.target.value }))
                }
                placeholder="Description, username, reference…"
                className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none placeholder:text-[var(--app-muted)]/70 focus:ring-2 focus:ring-[#22C55E]/40"
              />
            </label>
          </>
        ) : (
          <label className="text-xs text-[var(--app-muted)]">
            Transaction type
            <select
              value={txType}
              onChange={(e) => {
                setTxType(e.target.value);
                setPage(1);
              }}
              className="mt-1 w-full rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/40"
            >
              {TX_TYPES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-2">
          <button
            type="submit"
            className="rounded-lg bg-[var(--app-primary)] px-4 py-2 text-sm font-semibold text-[var(--app-primary-fg)] hover:bg-[var(--app-primary-hover)]"
          >
            Apply filters
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-lg border border-[var(--app-border)] px-4 py-2 text-sm font-medium text-[var(--app-muted)] hover:text-[var(--app-text)]"
          >
            Reset
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)]">
        {tableLoading ? (
          <div className="flex justify-center py-16">
            <LoadingSpinner />
          </div>
        ) : view === 'audit' ? (
          logs.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="No audit events"
                description="Activity will appear here as users work in the system."
              />
            </div>
          ) : (
            <div className="app-scroll-dark overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-[var(--app-border)] bg-[var(--app-bg)]/60 text-xs uppercase tracking-wide text-[var(--app-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date &amp; time</th>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">Module</th>
                    <th className="px-4 py-3 font-medium">Description</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((row) => (
                    <tr
                      key={row._id}
                      className="border-b border-[var(--app-border)]/80 text-[var(--app-text)]"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-[var(--app-muted)]">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">
                          {row.userFullName || '—'}
                        </div>
                        <div className="text-xs text-[var(--app-muted)]">
                          {row.username ? `@${row.username}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-md bg-[var(--app-primary-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--app-primary)]">
                          {row.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 capitalize text-[var(--app-muted)]">
                        {row.module}
                      </td>
                      <td className="max-w-[280px] truncate px-4 py-3 text-[var(--app-muted)]">
                        {row.description || '—'}
                      </td>
                      <td className="px-4 py-3 capitalize">{row.status}</td>
                      <td className="px-4 py-3">
                        <Tooltip content="View audit details" side="top">
                          <button
                            type="button"
                            onClick={() => openDetails(row._id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--app-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-text)] hover:border-[#22C55E]/50 hover:text-[var(--app-primary)]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            View
                          </button>
                        </Tooltip>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : transactions.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No transactions in this range"
              description="Sales, purchases, credit repayments, expenses, and stock movements appear here from live business data."
            />
          </div>
        ) : (
          <div className="app-scroll-dark overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-[var(--app-border)] bg-[var(--app-bg)]/60 text-xs uppercase tracking-wide text-[var(--app-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((row) => (
                  <tr
                    key={`${row.type}-${row.recordId}`}
                    className="border-b border-[var(--app-border)]/80 text-[var(--app-text)]"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--app-muted)]">
                      {formatDateTime(row.date)}
                    </td>
                    <td className="px-4 py-3 capitalize">
                      {String(row.type || '').replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--app-muted)]">
                      {row.reference || row.recordId}
                    </td>
                    <td className="px-4 py-3">{row.user || '—'}</td>
                    <td className="px-4 py-3">
                      {row.amount != null
                        ? formatAfn(row.amount)
                        : row.quantityChange != null
                          ? `${row.quantityChange > 0 ? '+' : ''}${row.quantityChange}`
                          : '—'}
                    </td>
                    <td className="px-4 py-3 capitalize">{row.status}</td>
                    <td className="max-w-[260px] truncate px-4 py-3 text-[var(--app-muted)]">
                      {row.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pager.totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--app-border)] px-4 py-3 text-sm text-[var(--app-muted)]">
            <p>
              Page {pager.page} of {pager.totalPages}
              {typeof pager.total === 'number' ? ` · ${pager.total} total` : ''}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-[var(--app-border)] px-3 py-1.5 font-medium text-[var(--app-text)] hover:bg-[var(--app-bg)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pager.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-[var(--app-border)] px-3 py-1.5 font-medium text-[var(--app-text)] hover:bg-[var(--app-bg)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {detail || detailLoading ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-detail-title"
        >
          <div className="app-scroll-dark max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-card)] p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="audit-detail-title"
                  className="text-lg font-semibold text-[var(--app-text)]"
                >
                  Activity details
                </h2>
                <p className="text-sm text-[var(--app-muted)]">
                  Append-only audit record
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg p-2 text-[var(--app-muted)] hover:bg-[var(--app-bg)] hover:text-[var(--app-text)]"
                aria-label="Close details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="flex justify-center py-10">
                <LoadingSpinner />
              </div>
            ) : (
              <div className="space-y-4">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs uppercase text-[var(--app-muted)]">Who</dt>
                    <dd className="text-sm font-medium text-[var(--app-text)]">
                      {detail.userFullName || '—'}
                      {detail.username ? ` (@${detail.username})` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase text-[var(--app-muted)]">When</dt>
                    <dd className="text-sm text-[var(--app-text)]">
                      {formatDateTime(detail.createdAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase text-[var(--app-muted)]">Action</dt>
                    <dd className="text-sm text-[var(--app-text)]">{detail.action}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase text-[var(--app-muted)]">Module</dt>
                    <dd className="text-sm capitalize text-[var(--app-text)]">
                      {detail.module}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase text-[var(--app-muted)]">
                      Record ID
                    </dt>
                    <dd className="font-mono text-sm text-[var(--app-text)]">
                      {detail.recordId || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase text-[var(--app-muted)]">
                      Reference
                    </dt>
                    <dd className="font-mono text-sm text-[var(--app-text)]">
                      {detail.recordRef || '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs uppercase text-[var(--app-muted)]">
                      Description
                    </dt>
                    <dd className="text-sm text-[var(--app-text)]">
                      {detail.description || '—'}
                    </dd>
                  </div>
                  {detail.ipAddress ? (
                    <div>
                      <dt className="text-xs uppercase text-[var(--app-muted)]">IP</dt>
                      <dd className="font-mono text-sm text-[var(--app-text)]">
                        {detail.ipAddress}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <JsonBlock title="Previous values" value={detail.previousValues} />
                <JsonBlock title="New values" value={detail.newValues} />
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default HistoryPage;
