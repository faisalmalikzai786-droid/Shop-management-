import { useCallback, useEffect, useState } from 'react';
import {
  Pencil,
  Plus,
  Receipt,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  createExpense,
  deleteExpense,
  fetchExpenseCategories,
  fetchExpenseSummary,
  fetchExpenses,
  updateExpense,
} from '../api/expenses';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import KpiCard from '../components/KpiCard';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import Tooltip from '../components/Tooltip';
import { formatAfn, formatDate, getApiErrorMessage } from '../utils/format';

const emptyForm = {
  category: '',
  amount: '',
  expenseDate: new Date().toISOString().slice(0, 10),
  paymentMethod: 'cash',
  description: '',
};

const paymentLabel = (method) => {
  if (method === 'bank_transfer') return 'Bank transfer';
  if (method === 'cash') return 'Cash';
  if (method === 'other') return 'Other';
  return method || '—';
};

function ExpensesPage() {
  const [categories, setCategories] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetchExpenseCategories()
      .then((result) => setCategories(result.data || []))
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const listParams = { page, limit: 10 };
      if (search.trim()) listParams.search = search.trim();
      if (category) listParams.category = category;
      if (paymentMethod) listParams.paymentMethod = paymentMethod;
      if (from) listParams.from = from;
      if (to) listParams.to = to;

      const summaryParams = {};
      if (from) summaryParams.from = from;
      if (to) summaryParams.to = to;

      const [listResult, summaryResult] = await Promise.all([
        fetchExpenses(listParams),
        fetchExpenseSummary(summaryParams),
      ]);

      setExpenses(listResult.data || []);
      setMeta(listResult.meta || { page: 1, totalPages: 1, total: 0 });
      setSummary(summaryResult.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load expenses'));
      setExpenses([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, category, paymentMethod, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...emptyForm,
      category: categories[0] || '',
      expenseDate: new Date().toISOString().slice(0, 10),
    });
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (expense) => {
    setEditing(expense);
    setForm({
      category: expense.category,
      amount: String(expense.amount),
      expenseDate: expense.expenseDate
        ? new Date(expense.expenseDate).toISOString().slice(0, 10)
        : '',
      paymentMethod: expense.paymentMethod || 'cash',
      description: expense.description || '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
    setFormError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSaving(true);
    setSuccess('');
    try {
      const payload = {
        category: form.category,
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        paymentMethod: form.paymentMethod,
        description: form.description,
      };
      if (editing) {
        await updateExpense(editing._id, payload);
        setSuccess('Expense updated successfully');
      } else {
        await createExpense(payload);
        setSuccess('Expense recorded successfully');
      }
      setFormOpen(false);
      setEditing(null);
      setForm(emptyForm);
      setPage(1);
      await load();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Could not save expense'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    try {
      await deleteExpense(confirmDelete._id);
      setSuccess('Expense deleted successfully');
      setConfirmDelete(null);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not delete expense'));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const selectedTotal = summary?.selectedPeriod?.total ?? 0;
  const selectedHint = summary?.selectedPeriod?.label || (from || to ? 'Selected period' : 'All time');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900 sm:text-2xl">
            <Wallet className="h-6 w-6 text-[#15803D]" aria-hidden="true" />
            Expenses
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Record operating costs separately from inventory purchases. Amounts
            are in AFN (Asia/Kabul business days).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-md bg-[#15803D] px-4 py-2 text-sm font-medium text-white hover:bg-[#166534]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add expense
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Today's Expenses"
          value={formatAfn(summary?.today?.total ?? 0)}
          icon={Receipt}
          hint={summary?.today?.label || 'Today'}
          loading={loading}
        />
        <KpiCard
          label="This Week's Expenses"
          value={formatAfn(summary?.week?.total ?? 0)}
          icon={Wallet}
          hint={summary?.week?.label || 'This week (Mon–today)'}
          loading={loading}
        />
        <KpiCard
          label="This Month's Expenses"
          value={formatAfn(summary?.month?.total ?? 0)}
          icon={Wallet}
          hint={summary?.month?.label || 'This month to date'}
          loading={loading}
        />
        <KpiCard
          label="Selected Period Total"
          value={formatAfn(selectedTotal)}
          icon={Receipt}
          hint={selectedHint}
          accent="warning"
          loading={loading}
        />
      </div>

      <section className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search description or number…"
            className="min-w-[160px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#15803D]/30"
          />
          <select
            value={category}
            onChange={(e) => {
              setPage(1);
              setCategory(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#15803D]/30"
          >
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            value={paymentMethod}
            onChange={(e) => {
              setPage(1);
              setPaymentMethod(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#15803D]/30"
          >
            <option value="">All payment methods</option>
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="other">Other</option>
          </select>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPage(1);
              setFrom(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#15803D]/30"
            aria-label="From date"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPage(1);
              setTo(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#15803D]/30"
            aria-label="To date"
          />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading expenses…" />
        ) : expenses.length === 0 ? (
          <EmptyState
            title="No expenses found"
            description="Record rent, utilities, salaries, and other operating costs here. Inventory purchases stay under Purchases."
            action={
              <button
                type="button"
                onClick={openCreate}
                className="rounded-md bg-[#15803D] px-3 py-2 text-sm font-medium text-white hover:bg-[#166534]"
              >
                Add first expense
              </button>
            }
          />
        ) : (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium">Amount</th>
                    <th className="px-3 py-2 font-medium">Payment</th>
                    <th className="px-3 py-2 font-medium">Recorded by</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.map((expense) => (
                    <tr key={expense._id} className="hover:bg-slate-50/80">
                      <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                        {formatDate(expense.expenseDate)}
                        <p className="text-xs text-slate-400">
                          {expense.expenseNumber}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-slate-800">
                        {expense.category}
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-3 text-slate-600">
                        {expense.description || '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                        {formatAfn(expense.amount)}
                      </td>
                      <td className="px-3 py-3 capitalize text-slate-700">
                        {paymentLabel(expense.paymentMethod)}
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {expense.createdByName || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <Tooltip content="Edit expense" side="top">
                            <button
                              type="button"
                              onClick={() => openEdit(expense)}
                              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-[#15803D]"
                              aria-label="Edit expense"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          </Tooltip>
                          <Tooltip content="Delete expense" side="top">
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(expense)}
                              className="rounded-md p-2 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                              aria-label="Delete expense"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      {formOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-form-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
            <h2
              id="expense-form-title"
              className="text-lg font-semibold text-slate-900"
            >
              {editing ? 'Edit expense' : 'Add expense'}
            </h2>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              {formError ? <Alert type="error">{formError}</Alert> : null}
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Category
                </span>
                <select
                  required
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-[#15803D]/30"
                >
                  <option value="" disabled>
                    Select category
                  </option>
                  {categories.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Amount (AFN)
                </span>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, amount: e.target.value }))
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-[#15803D]/30"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Expense date
                </span>
                <input
                  required
                  type="date"
                  value={form.expenseDate}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      expenseDate: e.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-[#15803D]/30"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Payment method
                </span>
                <select
                  required
                  value={form.paymentMethod}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      paymentMethod: e.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-[#15803D]/30"
                >
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  Description
                </span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:ring-2 focus:ring-[#15803D]/30"
                  placeholder="Optional notes"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#15803D] px-3 py-2 text-sm font-medium text-white hover:bg-[#166534] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete expense?"
        message={
          confirmDelete
            ? `Delete ${confirmDelete.expenseNumber} (${formatAfn(confirmDelete.amount)})? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => (deleting ? null : setConfirmDelete(null))}
      />
    </div>
  );
}

export default ExpensesPage;
