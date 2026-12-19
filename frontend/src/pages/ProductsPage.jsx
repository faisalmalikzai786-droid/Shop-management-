import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, Package, Pencil, Plus, Power, Search, Trash2 } from 'lucide-react';
import { fetchCategories } from '../api/categories';
import {
  deleteProduct,
  fetchProducts,
  updateProductStatus,
} from '../api/products';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import Tooltip from '../components/Tooltip';
import { useAuth } from '../context/AuthContext';
import { formatAfn, getApiErrorMessage } from '../utils/format';

function ProductsPage() {
  const { isAdmin } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.flash || '');
  const [confirm, setConfirm] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    if (location.state?.flash) {
      navigate(location.pathname + location.search, { replace: true, state: {} });
    }
  }, [location.pathname, location.search, location.state, navigate]);

  useEffect(() => {
    fetchCategories({ all: true, isActive: 'true' })
      .then((result) => setCategories(result.data || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    const fromUrl = searchParams.get('search') || '';
    setSearch(fromUrl);
    setPage(1);
  }, [searchParams]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (categoryFilter) params.category = categoryFilter;
      if (statusFilter) params.isActive = statusFilter;

      const result = await fetchProducts(params);
      setProducts(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load products'));
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, statusFilter]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const requestStatusChange = (product) => {
    setConfirm({
      type: 'status',
      product,
      nextActive: !product.isActive,
    });
  };

  const requestDelete = (product) => {
    setConfirm({
      type: 'delete',
      product,
    });
  };

  const applyConfirmAction = async () => {
    if (!confirm) return;
    setActionBusy(true);
    setError('');
    setSuccess('');
    try {
      if (confirm.type === 'delete') {
        await deleteProduct(confirm.product._id);
        setSuccess('Product deleted successfully');
      } else {
        await updateProductStatus(confirm.product._id, confirm.nextActive);
        setSuccess(
          `Product ${confirm.nextActive ? 'activated' : 'deactivated'} successfully`
        );
      }
      setConfirm(null);
      await loadProducts();
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          confirm.type === 'delete'
            ? 'Could not delete product'
            : 'Could not update product status'
        )
      );
      setConfirm(null);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            <Package className="h-7 w-7 text-brand-700" aria-hidden="true" />
            Products
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage supermarket products. Prices are in AFN. Prefer deactivate when a
            product has sales or stock history; permanent delete is only allowed for
            products with no related records.
          </p>
        </div>
        {isAdmin ? (
          <Link
            to="/products/new"
            className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Product
          </Link>
        ) : null}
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

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search by name or barcode…"
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none ring-brand-600 focus:ring-2"
              aria-label="Search products"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category._id} value={category._id}>
                {category.name}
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

        {loading ? <LoadingSpinner label="Loading products…" /> : null}

        {!loading && products.length === 0 ? (
          <EmptyState
            title="No products found"
            description="Add your first product, or adjust search and filters."
            action={
              isAdmin ? (
                <Link
                  to="/products/new"
                  className="inline-flex rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
                >
                  Add Product
                </Link>
              ) : null
            }
          />
        ) : null}

        {!loading && products.length > 0 ? (
          <>
            <div className="app-scroll overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium">Barcode</th>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 font-medium">Unit</th>
                    <th className="px-3 py-2 font-medium">Purchase</th>
                    <th className="px-3 py-2 font-medium">Selling</th>
                    <th className="px-3 py-2 font-medium">Stock</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const lowStock =
                      product.stockQuantity <= product.minStockThreshold;
                    return (
                      <tr key={product._id} className="border-b border-slate-100">
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">
                            {product.name?.en}
                          </div>
                          {product.name?.fa || product.name?.ps ? (
                            <div className="text-xs text-slate-500">
                              {[product.name?.fa, product.name?.ps]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {product.barcode ? (
                            <Tooltip
                              content="Barcode used for POS scanning"
                              side="top"
                            >
                              <span
                                tabIndex={0}
                                className="cursor-default font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                              >
                                {product.barcode}
                              </span>
                            </Tooltip>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {product.category?.name || '—'}
                        </td>
                        <td className="px-3 py-3 text-slate-600">{product.unit}</td>
                        <td className="px-3 py-3 text-slate-600">
                          {formatAfn(product.purchasePrice)}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {formatAfn(product.sellingPrice)}
                        </td>
                        <td className="px-3 py-3">
                          {lowStock ? (
                            <Tooltip
                              content={`At or below minimum (${product.minStockThreshold}) — reorder soon`}
                              side="top"
                            >
                              <span
                                tabIndex={0}
                                className="inline-flex cursor-default items-baseline gap-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                              >
                                <span className="font-semibold text-amber-700">
                                  {product.stockQuantity}
                                </span>
                                <span className="text-xs text-amber-700">
                                  Low
                                </span>
                              </span>
                            </Tooltip>
                          ) : (
                            <span className="text-slate-700">
                              {product.stockQuantity}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <Tooltip
                            content={
                              product.isActive
                                ? 'Visible and sellable in POS'
                                : 'Hidden from POS; history retained'
                            }
                            side="top"
                          >
                            <span
                              tabIndex={0}
                              className="inline-flex cursor-default outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                            >
                              <StatusBadge active={product.isActive} />
                            </span>
                          </Tooltip>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-2">
                            <Link
                              to={`/products/${product._id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              View
                            </Link>
                            {isAdmin ? (
                              <>
                                <Link
                                  to={`/products/${product._id}/edit`}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  Edit
                                </Link>
                                <Tooltip
                                  content={
                                    product.isActive
                                      ? 'Hide from POS; keeps sales history'
                                      : 'Make available in POS again'
                                  }
                                  side="top"
                                >
                                  <button
                                    type="button"
                                    onClick={() => requestStatusChange(product)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <Power className="h-3.5 w-3.5" aria-hidden="true" />
                                    {product.isActive ? 'Deactivate' : 'Activate'}
                                  </button>
                                </Tooltip>
                                <Tooltip
                                  content="Permanent delete (only if no history)"
                                  side="top"
                                >
                                  <button
                                    type="button"
                                    onClick={() => requestDelete(product)}
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Delete
                                  </button>
                                </Tooltip>
                              </>
                            ) : null}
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
            ? 'Delete product permanently?'
            : confirm?.nextActive
              ? 'Activate product?'
              : 'Deactivate product?'
        }
        message={
          confirm?.type === 'delete'
            ? `Permanently delete "${confirm?.product?.name?.en}"? This only succeeds if the product has no sales, purchases, or inventory movements. Otherwise deactivate it instead.`
            : confirm?.nextActive
              ? `Activate "${confirm?.product?.name?.en}"?`
              : `Deactivate "${confirm?.product?.name?.en}"? It will stay in history and reports but cannot be selected for new sales.`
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

export default ProductsPage;
