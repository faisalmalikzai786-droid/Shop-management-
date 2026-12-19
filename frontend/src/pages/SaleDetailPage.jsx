import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { fetchSaleById } from '../api/sales';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import Tooltip from '../components/Tooltip';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

function SaleDetailPage() {
  const { id } = useParams();
  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const result = await fetchSaleById(id);
        if (!cancelled) setSale(result.data);
      } catch (err) {
        if (!cancelled) {
          setSale(null);
          setError(getApiErrorMessage(err, 'Failed to load sale'));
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

  if (loading) return <LoadingSpinner label="Loading sale…" />;

  if (!sale) {
    return (
      <div className="space-y-4">
        <Alert type="error">{error || 'Sale not found'}</Alert>
        <Link to="/sales" className="text-sm font-medium text-brand-800 hover:underline">
          Back to sales
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to="/sales"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Sales history
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            {sale.saleNumber}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {formatDateTime(sale.soldAt)} · {sale.cashierName}
          </p>
        </div>
        <Tooltip content="Print receipt" side="bottom">
          <Link
            to={`/sales/${sale._id}/receipt`}
            className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Receipt
          </Link>
        </Tooltip>
      </div>

      <div className="app-scroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">Qty</th>
              <th className="px-4 py-3 font-medium">Unit price</th>
              <th className="px-4 py-3 font-medium">Line total</th>
            </tr>
          </thead>
          <tbody>
            {sale.items?.map((item, index) => (
              <tr key={`${item.product}-${index}`} className="border-b border-slate-100">
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{item.productName?.en}</div>
                  <div className="text-xs text-slate-500">
                    {item.barcode || 'No barcode'} · {item.unit}
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-700">{item.quantity}</td>
                <td className="px-4 py-3 text-slate-700">{formatAfn(item.unitPrice)}</td>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {formatAfn(item.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Subtotal</dt>
          <dd className="mt-1 text-sm font-medium">{formatAfn(sale.subtotal)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Discount</dt>
          <dd className="mt-1 text-sm font-medium">
            {formatAfn(sale.discountAmount)}
            {sale.discountType !== 'none'
              ? ` (${sale.discountType} ${sale.discountValue})`
              : ''}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Total</dt>
          <dd className="mt-1 text-base font-semibold">{formatAfn(sale.total)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Payment</dt>
          <dd className="mt-1 text-sm font-medium capitalize">{sale.paymentMethod}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Amount paid</dt>
          <dd className="mt-1 text-sm font-medium">{formatAfn(sale.amountPaid)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Change due</dt>
          <dd className="mt-1 text-sm font-medium">{formatAfn(sale.changeDue)}</dd>
        </div>
      </dl>
    </div>
  );
}

export default SaleDetailPage;
