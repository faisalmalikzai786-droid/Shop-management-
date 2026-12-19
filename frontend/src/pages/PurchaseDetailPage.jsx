import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Pencil, Printer, XCircle } from 'lucide-react';
import {
  addPurchasePayment,
  cancelPurchase,
  fetchPurchaseById,
  receivePurchase,
} from '../api/purchases';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import Tooltip from '../components/Tooltip';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

function PurchaseDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [purchase, setPurchase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.flash || '');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchPurchaseById(id);
      setPurchase(result.data);
    } catch (err) {
      setPurchase(null);
      setError(getApiErrorMessage(err, 'Failed to load purchase'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const runAction = async () => {
    if (!confirm) return;
    setBusy(true);
    setError('');
    try {
      if (confirm.type === 'receive') {
        const result = await receivePurchase(id);
        setPurchase(result.data);
        setSuccess('Purchase received. Stock increased and movements recorded.');
      } else if (confirm.type === 'cancel') {
        const result = await cancelPurchase(id);
        setPurchase(result.data);
        setSuccess('Draft purchase cancelled. Stock was not changed.');
      }
      setConfirm(null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Action failed'));
      setConfirm(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handlePayment = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const result = await addPurchasePayment(id, {
        amount: Number(payAmount),
        note: payNote,
      });
      setPurchase(result.data);
      setPayAmount('');
      setPayNote('');
      setSuccess('Payment recorded successfully');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not record payment'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading purchase…" />;
  if (!purchase) {
    return (
      <div className="space-y-4">
        <Alert type="error">{error || 'Purchase not found'}</Alert>
        <Link to="/purchases" className="text-sm font-medium text-brand-800 hover:underline">
          Back to purchases
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <Link
            to="/purchases"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Purchases
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            {purchase.purchaseNumber}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {purchase.supplierName} · {formatDateTime(purchase.purchaseDate)} ·{' '}
            <span className="capitalize">{purchase.status}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {purchase.status === 'draft' ? (
            <>
              <button
                type="button"
                onClick={() => navigate(`/purchases/${id}/edit`)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit draft
              </button>
              <button
                type="button"
                onClick={() => setConfirm({ type: 'receive' })}
                className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Receive & update stock
              </button>
              <button
                type="button"
                onClick={() => setConfirm({ type: 'cancel' })}
                className="inline-flex items-center gap-2 rounded-md border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Cancel draft
              </button>
            </>
          ) : null}
          <Tooltip content="Print this purchase" side="bottom">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print
            </button>
          </Tooltip>
        </div>
      </div>

      {success ? (
        <div className="print:hidden">
          <Alert type="success" onClose={() => setSuccess('')}>
            {success}
          </Alert>
        </div>
      ) : null}
      {error ? (
        <div className="print:hidden">
          <Alert type="error" onClose={() => setError('')}>
            {error}
          </Alert>
        </div>
      ) : null}

      <div className="app-scroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">Qty</th>
              <th className="px-4 py-3 font-medium">Unit cost</th>
              <th className="px-4 py-3 font-medium">Line total</th>
            </tr>
          </thead>
          <tbody>
            {purchase.items?.map((item, index) => (
              <tr key={`${item.product}-${index}`} className="border-b border-slate-100">
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{item.productName?.en}</div>
                  <div className="text-xs text-slate-500">
                    {item.barcode || 'No barcode'} · {item.unit}
                  </div>
                </td>
                <td className="px-4 py-3">{item.quantity}</td>
                <td className="px-4 py-3">{formatAfn(item.unitCost)}</td>
                <td className="px-4 py-3 font-medium">{formatAfn(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Subtotal</dt>
          <dd className="mt-1 font-medium">{formatAfn(purchase.subtotal)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Discount</dt>
          <dd className="mt-1 font-medium">{formatAfn(purchase.discountAmount)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Total</dt>
          <dd className="mt-1 text-base font-semibold">{formatAfn(purchase.total)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-500">Outstanding</dt>
          <dd className="mt-1 font-medium">{formatAfn(purchase.outstandingBalance)}</dd>
        </div>
      </dl>

      {purchase.status !== 'cancelled' ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
          <h2 className="text-lg font-semibold text-slate-900">
            Payments ({purchase.paymentStatus})
          </h2>
          <p className="text-sm text-slate-600">
            Paid {formatAfn(purchase.amountPaid)} of {formatAfn(purchase.total)}. Receiving goods
            does not mean the supplier was paid.
          </p>
          <form onSubmit={handlePayment} className="flex flex-wrap gap-3">
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="Amount AFN"
              className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            />
            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="Note (optional)"
              className="min-w-[180px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
            <button
              type="submit"
              disabled={busy || purchase.outstandingBalance <= 0}
              className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
            >
              Record payment
            </button>
          </form>
          {(purchase.payments || []).length > 0 ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {purchase.payments.map((payment) => (
                <li key={payment._id} className="flex justify-between gap-3 py-2">
                  <span>
                    {formatDateTime(payment.paidAt)} · {payment.recordedByName}
                    {payment.note ? ` · ${payment.note}` : ''}
                  </span>
                  <span className="font-medium">{formatAfn(payment.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No payments recorded yet.</p>
          )}
        </section>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={
          confirm?.type === 'receive'
            ? 'Receive this purchase?'
            : 'Cancel this draft purchase?'
        }
        message={
          confirm?.type === 'receive'
            ? 'Stock will increase for every line item and inventory movements will be created. This cannot be done twice.'
            : 'The draft will be cancelled. Stock will remain unchanged.'
        }
        confirmLabel={confirm?.type === 'receive' ? 'Receive' : 'Cancel draft'}
        busy={busy}
        onConfirm={runAction}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default PurchaseDetailPage;
