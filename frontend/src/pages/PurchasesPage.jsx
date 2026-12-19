import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Plus } from 'lucide-react';
import { fetchPurchases } from '../api/purchases';
import { fetchSuppliers } from '../api/suppliers';
import Alert from '../components/Alert';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

const statusClass = {
  draft: 'bg-amber-100 text-amber-800',
  received: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-slate-200 text-slate-700',
};

function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchSuppliers({ all: true })
      .then((result) => setSuppliers(result.data || []))
      .catch(() => setSuppliers([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (status) params.status = status;
      if (supplierId) params.supplier = supplierId;
      if (from) params.from = from;
      if (to) params.to = to;
      const result = await fetchPurchases(params);
      setPurchases(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load purchases'));
      setPurchases([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, status, supplierId, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            <ClipboardList className="h-7 w-7 text-brand-700" aria-hidden="true" />
            Purchases
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Draft purchases do not change stock. Receiving a purchase increases inventory.
          </p>
        </div>
        <Link
          to="/purchases/new"
          className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New purchase
        </Link>
      </div>

      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Purchase number…"
            className="min-w-[160px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          />
          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="received">Received</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={supplierId}
            onChange={(e) => {
              setPage(1);
              setSupplierId(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          >
            <option value="">All suppliers</option>
            {suppliers.map((supplier) => (
              <option key={supplier._id} value={supplier._id}>
                {supplier.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPage(1);
              setFrom(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPage(1);
              setTo(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          />
        </div>

        {loading ? <LoadingSpinner label="Loading purchases…" /> : null}
        {!loading && purchases.length === 0 ? (
          <EmptyState
            title="No purchases found"
            description="Create a draft purchase, then receive it to increase stock."
            action={
              <Link
                to="/purchases/new"
                className="inline-flex rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
              >
                New purchase
              </Link>
            }
          />
        ) : null}

        {!loading && purchases.length > 0 ? (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Number</th>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Supplier</th>
                    <th className="px-3 py-2 font-medium">Total</th>
                    <th className="px-3 py-2 font-medium">Payment</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((purchase) => (
                    <tr key={purchase._id} className="border-b border-slate-100">
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {purchase.purchaseNumber}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {formatDateTime(purchase.purchaseDate)}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {purchase.supplierName}
                      </td>
                      <td className="px-3 py-3 font-medium">
                        {formatAfn(purchase.total)}
                      </td>
                      <td className="px-3 py-3 capitalize text-slate-600">
                        {purchase.paymentStatus}
                        <div className="text-xs text-slate-500">
                          Due {formatAfn(purchase.outstandingBalance)}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            statusClass[purchase.status] || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {purchase.status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          to={`/purchases/${purchase._id}`}
                          className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          View
                        </Link>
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

export default PurchasesPage;
