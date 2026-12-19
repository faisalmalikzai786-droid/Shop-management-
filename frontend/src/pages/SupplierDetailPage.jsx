import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { fetchSupplierById } from '../api/suppliers';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

function SupplierDetailPage() {
  const { id } = useParams();
  const [supplier, setSupplier] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const result = await fetchSupplierById(id);
        if (!cancelled) setSupplier(result.data);
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, 'Failed to load supplier'));
          setSupplier(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <LoadingSpinner label="Loading supplier…" />;
  if (!supplier) {
    return (
      <div className="space-y-4">
        <Alert type="error">{error || 'Supplier not found'}</Alert>
        <Link to="/suppliers" className="text-sm font-medium text-brand-800 hover:underline">
          Back to suppliers
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/suppliers"
          className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Suppliers
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">
            {supplier.name}
          </h1>
          <StatusBadge active={supplier.isActive} />
        </div>
      </div>

      <dl className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Contact</dt>
          <dd className="mt-1 text-sm">{supplier.contactPerson || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Phone</dt>
          <dd className="mt-1 text-sm">{supplier.phone || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Email</dt>
          <dd className="mt-1 text-sm">{supplier.email || '—'}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Address</dt>
          <dd className="mt-1 text-sm">{supplier.address || '—'}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs uppercase tracking-wide text-slate-500">Notes</dt>
          <dd className="mt-1 text-sm">{supplier.notes || '—'}</dd>
        </div>
      </dl>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Recent purchases</h2>
          <Link
            to={`/purchases/new?supplierId=${supplier._id}`}
            className="text-sm font-medium text-brand-800 hover:underline"
          >
            New purchase
          </Link>
        </div>
        {(supplier.recentPurchases || []).length === 0 ? (
          <p className="text-sm text-slate-500">No purchases yet for this supplier.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {supplier.recentPurchases.map((purchase) => (
              <li key={purchase._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <Link
                    to={`/purchases/${purchase._id}`}
                    className="font-medium text-brand-800 hover:underline"
                  >
                    {purchase.purchaseNumber}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(purchase.purchaseDate)} · {purchase.status} ·{' '}
                    {purchase.paymentStatus}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-medium">{formatAfn(purchase.total)}</p>
                  <p className="text-xs text-slate-500">
                    Due {formatAfn(purchase.outstandingBalance)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default SupplierDetailPage;
