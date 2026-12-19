import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Power, Trash2, Users } from 'lucide-react';
import {
  createUser,
  deleteUser,
  fetchUsers,
  updateUser,
  updateUserStatus,
} from '../api/users';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import Tooltip from '../components/Tooltip';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../utils/format';

const ROLES = [
  { value: 'admin', label: 'Admin / Owner' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'stock_clerk', label: 'Stock Clerk' },
];

const emptyForm = {
  fullName: '',
  username: '',
  password: '',
  role: 'cashier',
  isActive: true,
};

const roleLabel = (role) =>
  ROLES.find((item) => item.value === role)?.label || role;

function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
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
  const [actionBusy, setActionBusy] = useState(false);

  const isSelf = (user) =>
    Boolean(currentUser?._id && user?._id && currentUser._id === user._id);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (roleFilter) params.role = roleFilter;
      if (statusFilter) params.isActive = statusFilter;

      const result = await fetchUsers(params);
      setUsers(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load users'));
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setFormError('');
  };

  const startEdit = (user) => {
    setEditingId(user._id);
    setForm({
      fullName: user.fullName || '',
      username: user.username || '',
      password: '',
      role: user.role || 'cashier',
      isActive: Boolean(user.isActive),
    });
    setFormError('');
    setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');

    if (!form.fullName.trim() || !form.username.trim()) {
      setFormError('Full name and username are required.');
      return;
    }

    if (!editingId && form.password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }

    if (editingId && form.password && form.password.length < 8) {
      setFormError('New password must be at least 8 characters.');
      return;
    }

    setSaving(true);
    try {
      const editingSelf = Boolean(
        editingId && currentUser?._id && editingId === currentUser._id
      );
      const payload = {
        fullName: form.fullName.trim(),
        username: form.username.trim().toLowerCase(),
        role: form.role,
        // Never allow self-deactivation through the edit form
        isActive: editingSelf ? true : form.isActive,
      };

      if (!editingId || form.password) {
        payload.password = form.password;
      }

      if (editingId) {
        await updateUser(editingId, payload);
        setSuccess('User updated successfully');
      } else {
        await createUser(payload);
        setSuccess('User created successfully');
      }

      resetForm();
      if (page !== 1 && !editingId) setPage(1);
      else await loadUsers();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Could not save user'));
    } finally {
      setSaving(false);
    }
  };

  const applyConfirmAction = async () => {
    if (!confirm) return;
    setActionBusy(true);
    setError('');
    setSuccess('');
    try {
      if (confirm.type === 'delete') {
        await deleteUser(confirm.user._id);
        setSuccess(`User "${confirm.user.username}" deleted successfully`);
      } else {
        await updateUserStatus(confirm.user._id, confirm.nextActive);
        setSuccess(
          `User ${confirm.nextActive ? 'activated' : 'deactivated'} successfully`
        );
      }
      setConfirm(null);
      await loadUsers();
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          confirm.type === 'delete'
            ? 'Could not delete user'
            : 'Could not update user status'
        )
      );
      setConfirm(null);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          <Users className="h-7 w-7 text-brand-700" aria-hidden="true" />
          Users
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Create staff accounts and assign roles. Prefer deactivate when a user has sales or
          expense history; permanent delete is only allowed for users with no related records.
          You cannot deactivate or delete your own account, and the last active administrator is protected.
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
          {editingId ? 'Edit user' : 'Add user'}
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="fullName" className="mb-1 block text-sm font-medium text-slate-700">
              Full name <span className="text-rose-600">*</span>
            </label>
            <input
              id="fullName"
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            />
          </div>
          <div>
            <label htmlFor="username" className="mb-1 block text-sm font-medium text-slate-700">
              Username <span className="text-rose-600">*</span>
            </label>
            <input
              id="username"
              value={form.username}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              autoComplete="off"
              required
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
              Password {editingId ? '(leave blank to keep)' : <span className="text-rose-600">*</span>}
            </label>
            <input
              id="password"
              type="password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              autoComplete="new-password"
              minLength={editingId ? undefined : 8}
              required={!editingId}
            />
          </div>
          <div>
            <label htmlFor="role" className="mb-1 block text-sm font-medium text-slate-700">
              Role
            </label>
            <select
              id="role"
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              {ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="userStatus" className="mb-1 block text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              id="userStatus"
              value={form.isActive ? 'true' : 'false'}
              onChange={(e) =>
                setForm((f) => ({ ...f, isActive: e.target.value === 'true' }))
              }
              disabled={Boolean(editingId && currentUser?._id === editingId)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
            {editingId && currentUser?._id === editingId ? (
              <p className="mt-1 text-xs text-slate-500">
                You cannot deactivate your own account from this form.
              </p>
            ) : null}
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
              {saving ? 'Saving…' : editingId ? 'Update user' : 'Add user'}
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
            placeholder="Search name or username…"
            className="min-w-[200px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            aria-label="Search users"
          />
          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setRoleFilter(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            {ROLES.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </select>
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

        {loading ? <LoadingSpinner label="Loading users…" /> : null}

        {!loading && users.length === 0 ? (
          <EmptyState
            title="No users found"
            description="Create the first staff account using the form above."
          />
        ) : null}

        {!loading && users.length > 0 ? (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Username</th>
                    <th className="px-3 py-2 font-medium">Role</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const selfRow = isSelf(user);
                    return (
                    <tr key={user._id} className="border-b border-slate-100">
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {user.fullName}
                        {selfRow ? (
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            (you)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{user.username}</td>
                      <td className="px-3 py-3 text-slate-600">
                        {roleLabel(user.role)}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge active={user.isActive} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(user)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <Tooltip
                            content={
                              selfRow && user.isActive
                                ? 'You cannot deactivate your own account'
                                : user.isActive
                                  ? 'Deactivate this user account'
                                  : 'Activate this user account'
                            }
                            side="top"
                          >
                            <span className="inline-flex">
                              <button
                                type="button"
                                disabled={selfRow && user.isActive}
                                onClick={() =>
                                  setConfirm({
                                    type: 'status',
                                    user,
                                    nextActive: !user.isActive,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                                {user.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </span>
                          </Tooltip>
                          <Tooltip
                            content={
                              selfRow
                                ? 'You cannot delete your own account'
                                : 'Delete only if the user has no sales, expenses, purchases, or inventory history'
                            }
                            side="top"
                          >
                            <span className="inline-flex">
                              <button
                                type="button"
                                disabled={selfRow}
                                onClick={() =>
                                  setConfirm({
                                    type: 'delete',
                                    user,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Delete
                              </button>
                            </span>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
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
        title={
          confirm?.type === 'delete'
            ? 'Delete user permanently?'
            : confirm?.nextActive
              ? 'Activate user?'
              : 'Deactivate user?'
        }
        message={
          confirm?.type === 'delete'
            ? `Permanently delete "${confirm?.user?.username}"? This only succeeds if the user has no sales, expenses, purchases, or inventory movements. Otherwise deactivate instead.`
            : confirm?.nextActive
              ? `Activate "${confirm?.user?.username}"?`
              : `Deactivate "${confirm?.user?.username}"? Inactive users cannot sign in or use protected APIs. Historical sales and expenses remain intact.`
        }
        confirmLabel={
          confirm?.type === 'delete'
            ? 'Delete'
            : confirm?.nextActive
              ? 'Activate'
              : 'Deactivate'
        }
        busy={actionBusy}
        onConfirm={applyConfirmAction}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default UsersPage;
