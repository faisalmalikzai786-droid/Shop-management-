import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Printer, Receipt } from 'lucide-react';
import { fetchSales } from '../api/sales';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import Tooltip from '../components/Tooltip';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

function SalesPage() {
  const [sales, setSales] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSales = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (paymentMethod) params.paymentMethod = paymentMethod;
      if (from) params.from = from;
      if (to) params.to = to;

      const result = await fetchSales(params);
      setSales(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load sales'));
      setSales([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, paymentMethod, from, to]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-[var(--app-text)] sm:text-3xl">
            <Receipt className="h-7 w-7 text-[var(--app-primary)]" aria-hidden="true" />
            Sales history
          </h1>
          <p className="mt-1 text-sm text-[var(--app-muted)]">
            Completed POS sales. Cashiers see their own sales; admins see all.
          </p>
        </div>
        <Link
          to="/pos"
          className="rounded-lg bg-[var(--app-primary)] px-3 py-2 text-sm font-medium text-[var(--app-primary-fg)] hover:bg-[var(--app-primary-hover)]"
        >
          Open POS
        </Link>
      </div>

      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      <section className="space-y-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-card)] p-5 shadow-[var(--app-shadow)]">
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Receipt number…"
            className="min-w-[180px] flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-input)] px-3 py-2 text-sm text-[var(--app-text)] outline-none placeholder:text-[var(--app-muted)] focus:border-[var(--app-primary)] focus:ring-2 focus:ring-[var(--app-focus-ring)]"
            aria-label="Search receipt number"
          />
          <select
            value={paymentMethod}
            onChange={(e) => {
              setPage(1);
              setPaymentMethod(e.target.value);
            }}
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-input)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:border-[var(--app-primary)] focus:ring-2 focus:ring-[var(--app-focus-ring)]"
            aria-label="Filter by payment method"
          >
            <option value="">All payments</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="other">Other</option>
          </select>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPage(1);
              setFrom(e.target.value);
            }}
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-input)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:border-[var(--app-primary)] focus:ring-2 focus:ring-[var(--app-focus-ring)]"
            aria-label="From date"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPage(1);
              setTo(e.target.value);
            }}
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-input)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:border-[var(--app-primary)] focus:ring-2 focus:ring-[var(--app-focus-ring)]"
            aria-label="To date"
          />
        </div>

        {loading ? <LoadingSpinner label="Loading sales…" /> : null}

        {!loading && sales.length === 0 ? (
          <EmptyState
            title="No sales yet"
            description="Complete a sale from the POS page to see it here."
            action={
              <Link
                to="/pos"
                className="inline-flex rounded-lg bg-[var(--app-primary)] px-3 py-2 text-sm font-medium text-[var(--app-primary-fg)] hover:bg-[var(--app-primary-hover)]"
              >
                Open POS
              </Link>
            }
          />
        ) : null}

        {!loading && sales.length > 0 ? (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-[var(--app-border)] text-xs uppercase tracking-wide text-[var(--app-muted)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Receipt</th>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Cashier</th>
                    <th className="px-3 py-2 font-medium">Items</th>
                    <th className="px-3 py-2 font-medium">Total</th>
                    <th className="px-3 py-2 font-medium">Payment</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr key={sale._id} className="border-b border-[var(--app-border)]">
                      <td className="px-3 py-3 font-medium text-[var(--app-text)]">
                        {sale.saleNumber}
                      </td>
                      <td className="px-3 py-3 text-[var(--app-muted)]">
                        {formatDateTime(sale.soldAt)}
                      </td>
                      <td className="px-3 py-3 text-[var(--app-muted)]">
                        {sale.cashierName || sale.cashier?.fullName || '—'}
                      </td>
                      <td className="px-3 py-3 text-[var(--app-muted)]">{sale.itemCount}</td>
                      <td className="px-3 py-3 font-medium text-[var(--app-text)]">
                        {formatAfn(sale.total)}
                      </td>
                      <td className="px-3 py-3 capitalize text-[var(--app-muted)]">
                        {sale.paymentMethod}
                      </td>
                      <td className="px-3 py-3 capitalize text-[var(--app-muted)]">
                        {sale.status}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Link
                            to={`/sales/${sale._id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-text)] hover:bg-[var(--app-nav-hover)]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            View
                          </Link>
                          <Tooltip content="Print receipt" side="top">
                            <Link
                              to={`/sales/${sale._id}/receipt`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--app-text)] hover:bg-[var(--app-nav-hover)]"
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                              Receipt
                            </Link>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page || page}
              totalPages={meta.totalPages || 1}
              total={meta.total}
              onPageChange={setPage}
            />
          </>
        ) : null}
      </section>
    </div>
  );
}

export default SalesPage;
