import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  Pencil,
  Plus,
  Power,
  Search,
} from 'lucide-react';
import {
  createCustomer,
  fetchCreditLedger,
  fetchCreditSummary,
  fetchCustomerById,
  updateCustomer,
  updateCustomerStatus,
} from '../api/customers';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import KpiCard from '../components/KpiCard';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

const emptyForm = {
  fullName: '',
  phone: '',
  address: '',
  notes: '',
  isActive: true,
};

const statusLabel = {
  unpaid: 'Unpaid',
  partial: 'Partially Paid',
  paid: 'Paid',
  overdue: 'Overdue',
};

const statusClass = {
  unpaid: 'bg-amber-100 text-amber-900',
  partial: 'bg-sky-100 text-sky-900',
  paid: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-rose-100 text-rose-900',
};

function CustomerCreditPage() {
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const [summaryRes, ledgerRes] = await Promise.all([
        fetchCreditSummary(),
        fetchCreditLedger(params),
      ]);
      setSummary(summaryRes.data || null);
      setRows(ledgerRes.data || []);
      setMeta(ledgerRes.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load customer credit'));
      setRows([]);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setFormError('');
  };

  const startEdit = async (row) => {
    setFormError('');
    setEditingId(row._id);
    setForm({
      fullName: row.fullName || '',
      phone: row.phone || '',
      address: '',
      notes: '',
      isActive: row.isActive !== false,
    });
    try {
      const result = await fetchCustomerById(row._id);
      const c = result.data;
      setForm({
        fullName: c.fullName || '',
        phone: c.phone || '',
        address: c.address || '',
        notes: c.notes || '',
        isActive: c.isActive !== false,
      });
    } catch {
      // Keep ledger values if detail fetch fails
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (editingId) {
        await updateCustomer(editingId, form);
        setSuccess('Customer updated successfully');
      } else {
        await createCustomer(form);
        setSuccess('Customer created successfully');
      }
      resetForm();
      await load();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Could not save customer'));
    } finally {
      setSaving(false);
    }
  };

  const runStatusChange = async () => {
    if (!confirm) return;
    setStatusBusy(true);
    try {
      await updateCustomerStatus(confirm.id, confirm.nextActive);
      setSuccess(
        confirm.nextActive ? 'Customer activated' : 'Customer deactivated'
      );
      setConfirm(null);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update customer status'));
      setConfirm(null);
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            <CreditCard className="h-7 w-7 text-brand-700" aria-hidden="true" />
            Customer Credit
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track pay-later sales, outstanding debt, and repayments in AFN.
          </p>
        </div>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label="Total Outstanding Debt"
          value={formatAfn(summary?.totalOutstandingDebt ?? 0)}
          hint="Amount customers still owe"
          loading={loading}
          accent="warning"
        />
        <KpiCard
          label="Total Credit Sales"
          value={formatAfn(summary?.totalCreditSales ?? 0)}
          hint="All credit purchase totals"
          loading={loading}
        />
        <KpiCard
          label="Total Amount Collected"
          value={formatAfn(summary?.totalAmountCollected ?? 0)}
          hint="Initial deposits + repayments"
          loading={loading}
        />
        <KpiCard
          label="Unpaid Customers"
          value={String(summary?.unpaidCustomers ?? 0)}
          loading={loading}
        />
        <KpiCard
          label="Partially Paid Customers"
          value={String(summary?.partiallyPaidCustomers ?? 0)}
          loading={loading}
        />
        <KpiCard
          label="Overdue Accounts"
          value={String(summary?.overdueAccounts ?? 0)}
          loading={loading}
          accent={summary?.overdueAccounts ? 'warning' : 'default'}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {editingId ? 'Edit customer' : 'Register customer'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            {formError ? <Alert type="error">{formError}</Alert> : null}
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Full name
              </label>
              <input
                required
                value={form.fullName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, fullName: e.target.value }))
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Phone
              </label>
              <input
                required
                value={form.phone}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, phone: e.target.value }))
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Address
              </label>
              <input
                value={form.address}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, address: e.target.value }))
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Notes
              </label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, notes: e.target.value }))
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
              >
                {saving ? 'Saving…' : editingId ? 'Update' : 'Add customer'}
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Search
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                  placeholder="Name or phone"
                  className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none ring-brand-600 focus:ring-2"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setPage(1);
                  setStatusFilter(e.target.value);
                }}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              >
                <option value="">All</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partially Paid</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading ledger…" />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No customers found"
              description="Register a customer to start credit sales."
            />
          ) : (
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Customer</th>
                    <th className="py-2 pr-3 font-medium">Phone</th>
                    <th className="py-2 pr-3 font-medium">Total Credit</th>
                    <th className="py-2 pr-3 font-medium">Paid</th>
                    <th className="py-2 pr-3 font-medium">Outstanding</th>
                    <th className="py-2 pr-3 font-medium">Last Payment</th>
                    <th className="py-2 pr-3 font-medium">Due</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row._id}>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900">
                          {row.fullName}
                        </div>
                        <StatusBadge active={row.isActive !== false} />
                      </td>
                      <td className="py-3 pr-3 text-slate-700">{row.phone}</td>
                      <td className="py-3 pr-3">{formatAfn(row.totalCredit)}</td>
                      <td className="py-3 pr-3">{formatAfn(row.amountPaid)}</td>
                      <td className="py-3 pr-3 font-semibold">
                        {formatAfn(row.outstandingBalance)}
                      </td>
                      <td className="py-3 pr-3 text-slate-600">
                        {row.lastPaymentDate
                          ? formatDateTime(row.lastPaymentDate)
                          : '—'}
                      </td>
                      <td className="py-3 pr-3 text-slate-600">
                        {row.dueDate
                          ? new Date(row.dueDate).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            statusClass[row.paymentStatus] || statusClass.paid
                          }`}
                        >
                          {statusLabel[row.paymentStatus] || row.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-2">
                          <Link
                            to={`/customer-credit/${row._id}`}
                            className="text-xs font-semibold text-brand-800 hover:underline"
                          >
                            Account
                          </Link>
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:underline"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirm({
                                id: row._id,
                                name: row.fullName,
                                nextActive: row.isActive === false,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:underline"
                          >
                            <Power className="h-3 w-3" />
                            {row.isActive === false ? 'Activate' : 'Deactivate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4">
            <Pagination
              page={meta.page || page}
              totalPages={meta.totalPages || 1}
              onPageChange={setPage}
            />
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.nextActive ? 'Activate customer?' : 'Deactivate customer?'}
        message={
          confirm
            ? confirm.nextActive
              ? `Activate ${confirm.name}? They will be available for credit sales again.`
              : `Deactivate ${confirm.name}? They cannot receive new credit sales while inactive.`
            : ''
        }
        confirmLabel={confirm?.nextActive ? 'Activate' : 'Deactivate'}
        busy={statusBusy}
        onConfirm={runStatusChange}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default CustomerCreditPage;
