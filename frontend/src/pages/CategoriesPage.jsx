import { useCallback, useEffect, useState } from 'react';
import { FolderTree, Pencil, Plus, Power } from 'lucide-react';
import {
  createCategory,
  fetchCategories,
  updateCategory,
  updateCategoryStatus,
} from '../api/categories';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../utils/format';

const emptyForm = { name: '', description: '', isActive: true };

function CategoriesPage() {
  const { isAdmin } = useAuth();
  const [categories, setCategories] = useState([]);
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

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.isActive = statusFilter;

      const result = await fetchCategories(params);
      setCategories(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load categories'));
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setFormError('');
  };

  const startEdit = (category) => {
    setEditingId(category._id);
    setForm({
      name: category.name || '',
      description: category.description || '',
      isActive: Boolean(category.isActive),
    });
    setFormError('');
    setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');

    if (!form.name.trim()) {
      setFormError('Category name is required');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        isActive: form.isActive,
      };

      if (editingId) {
        await updateCategory(editingId, payload);
        setSuccess('Category updated successfully');
      } else {
        await createCategory(payload);
        setSuccess('Category created successfully');
      }

      resetForm();
      if (page !== 1 && !editingId) setPage(1);
      else await loadCategories();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Could not save category'));
    } finally {
      setSaving(false);
    }
  };

  const requestStatusChange = (category) => {
    setConfirm({
      category,
      nextActive: !category.isActive,
    });
  };

  const applyStatusChange = async () => {
    if (!confirm) return;
    setStatusBusy(true);
    setError('');
    setSuccess('');
    try {
      await updateCategoryStatus(confirm.category._id, confirm.nextActive);
      setSuccess(
        `Category ${confirm.nextActive ? 'activated' : 'deactivated'} successfully`
      );
      setConfirm(null);
      await loadCategories();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update category status'));
      setConfirm(null);
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            <FolderTree className="h-7 w-7 text-brand-700" aria-hidden="true" />
            Categories
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Organize products into categories. Soft activate/deactivate only — no hard deletes.
          </p>
        </div>
      </div>

      {success ? (
        <Alert type="success" onClose={() => setSuccess('')}>
          {success}
        </Alert>
      ) : null}
      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      {isAdmin ? (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          {editingId ? 'Edit category' : 'Add category'}
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-1">
            <label htmlFor="category-name" className="mb-1 block text-sm font-medium text-slate-700">
              Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="category-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              placeholder="e.g. Beverages"
              maxLength={100}
              required
            />
          </div>
          <div className="sm:col-span-1">
            <label htmlFor="category-status" className="mb-1 block text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              id="category-status"
              value={form.isActive ? 'true' : 'false'}
              onChange={(e) =>
                setForm((f) => ({ ...f, isActive: e.target.value === 'true' }))
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="category-description"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Description
            </label>
            <textarea
              id="category-description"
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              rows={2}
              maxLength={500}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              placeholder="Optional notes"
            />
          </div>
          {formError ? (
            <div className="sm:col-span-2">
              <Alert type="error">{formError}</Alert>
            </div>
          ) : null}
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving…' : editingId ? 'Update category' : 'Add category'}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel edit
              </button>
            ) : null}
          </div>
        </form>
      </section>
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
            placeholder="Search categories…"
            className="min-w-[200px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            aria-label="Search categories"
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>

        {loading ? <LoadingSpinner label="Loading categories…" /> : null}

        {!loading && categories.length === 0 ? (
          <EmptyState
            title="No categories yet"
            description="Create your first category to group supermarket products."
          />
        ) : null}

        {!loading && categories.length > 0 ? (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category._id} className="border-b border-slate-100">
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {category.name}
                      </td>
                      <td className="max-w-xs truncate px-3 py-3 text-slate-600">
                        {category.description || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge active={category.isActive} />
                      </td>
                      <td className="px-3 py-3">
                        {isAdmin ? (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => startEdit(category)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => requestStatusChange(category)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Power className="h-3.5 w-3.5" aria-hidden="true" />
                              {category.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">View only</span>
                        )}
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

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.nextActive ? 'Activate category?' : 'Deactivate category?'}
        message={
          confirm?.nextActive
            ? `Activate "${confirm?.category?.name}"?`
            : `Deactivate "${confirm?.category?.name}"? This is blocked if active products still use this category.`
        }
        confirmLabel={confirm?.nextActive ? 'Activate' : 'Deactivate'}
        busy={statusBusy}
        onConfirm={applyStatusChange}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default CategoriesPage;
