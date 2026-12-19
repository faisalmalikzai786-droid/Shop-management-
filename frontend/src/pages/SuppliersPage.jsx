import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Power, Truck } from 'lucide-react';
import {
  createSupplier,
  fetchSuppliers,
  updateSupplier,
  updateSupplierStatus,
} from '../api/suppliers';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import { getApiErrorMessage } from '../utils/format';

const emptyForm = {
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
  isActive: true,
};

function SuppliersPage() {
  const [suppliers, setSuppliers] = useState([]);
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
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.isActive = statusFilter;
      const result = await fetchSuppliers(params);
      setSuppliers(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load suppliers'));
      setSuppliers([]);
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

  const startEdit = (supplier) => {
    setEditingId(supplier._id);
    setForm({
      name: supplier.name || '',
      contactPerson: supplier.contactPerson || '',
      phone: supplier.phone || '',
      email: supplier.email || '',
      address: supplier.address || '',
      notes: supplier.notes || '',
      isActive: Boolean(supplier.isActive),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');
    if (!form.name.trim()) {
      setFormError('Supplier name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        notes: form.notes.trim(),
      };
      if (editingId) {
        await updateSupplier(editingId, payload);
        setSuccess('Supplier updated successfully');
      } else {
        await createSupplier(payload);
        setSuccess('Supplier created successfully');
      }
      resetForm();
      if (page !== 1 && !editingId) setPage(1);
      else await load();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Could not save supplier'));
    } finally {
      setSaving(false);
    }
  };

  const applyStatus = async () => {
    if (!confirm) return;
    setStatusBusy(true);
    try {
      await updateSupplierStatus(confirm.supplier._id, confirm.nextActive);
      setSuccess(
        `Supplier ${confirm.nextActive ? 'activated' : 'deactivated'} successfully`
      );
      setConfirm(null);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update status'));
      setConfirm(null);
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          <Truck className="h-7 w-7 text-brand-700" aria-hidden="true" />
          Suppliers
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage vendors for purchase receiving. Prefer deactivate over delete.
        </p>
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

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          {editingId ? 'Edit supplier' : 'Add supplier'}
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="sup-name">
              Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="sup-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="sup-contact">
              Contact person
            </label>
            <input
              id="sup-contact"
              value={form.contactPerson}
              onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="sup-phone">
              Phone
            </label>
            <input
              id="sup-phone"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="sup-email">
              Email
            </label>
            <input
              id="sup-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="sup-address">
              Address
            </label>
            <input
              id="sup-address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="sup-notes">
              Notes
            </label>
            <textarea
              id="sup-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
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
              {saving ? 'Saving…' : editingId ? 'Update supplier' : 'Add supplier'}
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

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search name or phone…"
            className="min-w-[200px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </div>

        {loading ? <LoadingSpinner label="Loading suppliers…" /> : null}
        {!loading && suppliers.length === 0 ? (
          <EmptyState title="No suppliers yet" description="Add your first supplier to start purchasing." />
        ) : null}

        {!loading && suppliers.length > 0 ? (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Contact</th>
                    <th className="px-3 py-2 font-medium">Phone</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((supplier) => (
                    <tr key={supplier._id} className="border-b border-slate-100">
                      <td className="px-3 py-3">
                        <Link
                          to={`/suppliers/${supplier._id}`}
                          className="font-medium text-brand-800 hover:underline"
                        >
                          {supplier.name}
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {supplier.contactPerson || '—'}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{supplier.phone || '—'}</td>
                      <td className="px-3 py-3">
                        <StatusBadge active={supplier.isActive} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(supplier)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirm({
                                supplier,
                                nextActive: !supplier.isActive,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Power className="h-3.5 w-3.5" aria-hidden="true" />
                            {supplier.isActive ? 'Deactivate' : 'Activate'}
                          </button>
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

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.nextActive ? 'Activate supplier?' : 'Deactivate supplier?'}
        message={`${confirm?.nextActive ? 'Activate' : 'Deactivate'} "${confirm?.supplier?.name}"?`}
        confirmLabel={confirm?.nextActive ? 'Activate' : 'Deactivate'}
        busy={statusBusy}
        onConfirm={applyStatus}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default SuppliersPage;
