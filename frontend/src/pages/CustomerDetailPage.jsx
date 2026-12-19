import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { fetchCustomerById, recordCustomerPayment } from '../api/customers';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import { createIdempotencyKey, roundMoney } from '../utils/cart';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

const statusLabel = {
  unpaid: 'Unpaid',
  partial: 'Partially Paid',
  paid: 'Paid',
  overdue: 'Overdue',
};

function CustomerDetailPage() {
  const { id } = useParams();
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchCustomerById(id);
      setCustomer(result.data);
      const openSale = (result.data?.creditSales || []).find(
        (s) => (s.outstandingBalance || 0) > 0
      );
      setSelectedSaleId((prev) => prev || openSale?._id || '');
    } catch (err) {
      setCustomer(null);
      setError(getApiErrorMessage(err, 'Failed to load customer'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedSale = (customer?.creditSales || []).find(
    (s) => s._id === selectedSaleId
  );
  const openOutstanding = (customer?.creditSales || []).reduce(
    (sum, sale) =>
      sum + ((sale.outstandingBalance || 0) > 0 ? Number(sale.outstandingBalance) : 0),
    0
  );

  const handleRepayment = async (event) => {
    event.preventDefault();
    setPayError('');
    setSuccess('');
    if (!selectedSaleId) {
      setPayError('Select a credit sale to apply the payment.');
      return;
    }
    const paid = Number(amount);
    if (!Number.isFinite(paid) || paid <= 0) {
      setPayError('Enter a payment amount greater than zero.');
      return;
    }
    if (paid > openOutstanding + 0.001) {
      setPayError(
        `Payment cannot exceed outstanding balance of ${formatAfn(openOutstanding)}.`
      );
      return;
    }

    setPaying(true);
    try {
      await recordCustomerPayment(id, {
        amount: paid,
        method,
        note,
        saleId: selectedSaleId,
        idempotencyKey,
      });
      setSuccess(`Payment of ${formatAfn(paid)} recorded.`);
      setAmount('');
      setNote('');
      setIdempotencyKey(createIdempotencyKey());
      await load();
    } catch (err) {
      setPayError(getApiErrorMessage(err, 'Could not record payment'));
    } finally {
      setPaying(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading customer account…" />;

  if (!customer) {
    return (
      <div className="space-y-4">
        <Alert type="error">{error || 'Customer not found'}</Alert>
        <Link
          to="/customer-credit"
          className="text-sm font-medium text-brand-800 hover:underline"
        >
          Back to Customer Credit
        </Link>
      </div>
    );
  }

  const openSales = (customer.creditSales || []).filter(
    (s) => (s.outstandingBalance || 0) > 0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 print:block">
        <div>
          <Link
            to="/customer-credit"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline print:hidden"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Customer Credit
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">
              {customer.fullName}
            </h1>
            <StatusBadge active={customer.isActive !== false} />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {customer.phone}
            {customer.address ? ` · ${customer.address}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 print:hidden"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          Print statement
        </button>
      </div>

      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}
      {success ? (
        <Alert type="success" onClose={() => setSuccess('')}>
          {success}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">
            Total credit purchases
          </p>
          <p className="mt-1 text-xl font-semibold">
            {formatAfn(customer.totalCreditPurchases)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">
            Total paid
          </p>
          <p className="mt-1 text-xl font-semibold">
            {formatAfn(customer.totalAmountPaid)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">
            Outstanding balance
          </p>
          <p className="mt-1 text-xl font-semibold text-amber-800">
            {formatAfn(customer.outstandingBalance)}
          </p>
        </div>
      </div>

      {customer.notes ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Notes: {customer.notes}
        </p>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 print:hidden">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Record repayment
        </h2>
        {openSales.length === 0 ? (
          <p className="text-sm text-slate-600">
            No open credit balances for this customer.
          </p>
        ) : (
          <form onSubmit={handleRepayment} className="grid gap-3 sm:grid-cols-2">
            {payError ? (
              <div className="sm:col-span-2">
                <Alert type="error">{payError}</Alert>
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Credit sale
              </label>
              <select
                value={selectedSaleId}
                onChange={(e) => setSelectedSaleId(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              >
                {openSales.map((sale) => (
                  <option key={sale._id} value={sale._id}>
                    {sale.saleNumber} · outstanding{' '}
                    {formatAfn(sale.outstandingBalance)}
                    {sale.dueDate
                      ? ` · due ${new Date(sale.dueDate).toLocaleDateString()}`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Amount (AFN)
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
              {selectedSale ? (
                <p className="mt-1 text-xs text-slate-500">
                  This sale: {formatAfn(selectedSale.outstandingBalance)}. You can
                  pay up to {formatAfn(openOutstanding)}, the full amount still owed.
                  Anything above this sale is applied to the other open sales.
                </p>
              ) : null}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Note / reference
              </label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={paying}
                className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
              >
                {paying ? 'Recording…' : 'Record payment'}
              </button>
              {selectedSale ? (
                <>
                  <button
                    type="button"
                    disabled={paying}
                    onClick={() => setAmount(String(roundMoney(openOutstanding)))}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Pay full balance
                  </button>
                  <Link
                    to={`/sales/${selectedSale._id}/receipt`}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Print sale receipt
                  </Link>
                </>
              ) : null}
            </div>
          </form>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Credit sales history
        </h2>
        {(customer.creditSales || []).length === 0 ? (
          <p className="text-sm text-slate-500">No credit sales yet.</p>
        ) : (
          <div className="app-scroll overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Sale</th>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Total</th>
                  <th className="py-2 pr-3 font-medium">Paid</th>
                  <th className="py-2 pr-3 font-medium">Outstanding</th>
                  <th className="py-2 pr-3 font-medium">Due</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customer.creditSales.map((sale) => (
                  <tr key={sale._id}>
                    <td className="py-2 pr-3">
                      <Link
                        to={`/sales/${sale._id}`}
                        className="font-medium text-brand-800 hover:underline"
                      >
                        {sale.saleNumber}
                      </Link>
                    </td>
                    <td className="py-2 pr-3">{formatDateTime(sale.soldAt)}</td>
                    <td className="py-2 pr-3">{formatAfn(sale.total)}</td>
                    <td className="py-2 pr-3">{formatAfn(sale.amountPaid)}</td>
                    <td className="py-2 pr-3">
                      {formatAfn(sale.outstandingBalance)}
                    </td>
                    <td className="py-2 pr-3">
                      {sale.dueDate
                        ? new Date(sale.dueDate).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="py-2">
                      {statusLabel[sale.creditStatus] || sale.creditStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Repayment history
        </h2>
        {(customer.repayments || []).length === 0 ? (
          <p className="text-sm text-slate-500">No payments recorded yet.</p>
        ) : (
          <div className="app-scroll overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Sale</th>
                  <th className="py-2 pr-3 font-medium">Amount</th>
                  <th className="py-2 pr-3 font-medium">Method</th>
                  <th className="py-2 pr-3 font-medium">Recorded by</th>
                  <th className="py-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customer.repayments.map((payment) => (
                  <tr key={payment._id || `${payment.saleId}-${payment.paidAt}`}>
                    <td className="py-2 pr-3">
                      {formatDateTime(payment.paidAt)}
                    </td>
                    <td className="py-2 pr-3">
                      <Link
                        to={`/sales/${payment.saleId}`}
                        className="text-brand-800 hover:underline"
                      >
                        {payment.saleNumber}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 font-medium">
                      {formatAfn(payment.amount)}
                    </td>
                    <td className="py-2 pr-3 capitalize">{payment.method}</td>
                    <td className="py-2 pr-3">{payment.recordedByName}</td>
                    <td className="py-2 text-slate-600">
                      {payment.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <style>{`
        @media print {
          .print\\:hidden { display: none !important; }
        }
      `}</style>
    </div>
  );
}

export default CustomerDetailPage;
