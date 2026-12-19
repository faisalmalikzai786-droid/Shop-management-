import { useCallback, useEffect, useState } from 'react';
import { Boxes, History } from 'lucide-react';
import { fetchCategories } from '../api/categories';
import { fetchProducts } from '../api/products';
import {
  createStockAdjustment,
  fetchInventory,
  fetchInventoryMovements,
} from '../api/inventory';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Pagination from '../components/Pagination';
import Tooltip from '../components/Tooltip';
import { createIdempotencyKey } from '../utils/cart';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

const statusBadge = {
  in_stock: 'bg-emerald-100 text-emerald-800',
  low: 'bg-amber-100 text-amber-800',
  out: 'bg-rose-100 text-rose-800',
};

const statusTip = {
  in_stock: 'Stock is above the minimum threshold',
  low: 'At or below the minimum threshold — reorder soon',
  out: 'Out of stock — cannot sell until restocked',
};

function InventoryPage() {
  const [tab, setTab] = useState('overview');
  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [stockStatus, setStockStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [adjust, setAdjust] = useState({
    productId: '',
    direction: 'increase',
    quantity: '1',
    reason: 'stock_count_correction',
    note: '',
  });
  const [confirmAdjust, setConfirmAdjust] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchCategories({ all: true })
      .then((result) => setCategories(result.data || []))
      .catch(() => setCategories([]));
    fetchProducts({ all: undefined, limit: 100, isActive: 'true' })
      .then((result) => setProducts(result.data || []))
      .catch(() => setProducts([]));
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (search.trim()) params.search = search.trim();
      if (category) params.category = category;
      if (stockStatus) params.stockStatus = stockStatus;
      const result = await fetchInventory(params);
      setItems(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load inventory'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, category, stockStatus]);

  const loadMovements = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchInventoryMovements({ page, limit: 15 });
      setMovements(result.data || []);
      setMeta(result.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load movements'));
      setMovements([]);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    if (tab === 'overview') loadOverview();
    else if (tab === 'movements') loadMovements();
  }, [tab, loadOverview, loadMovements]);

  const submitAdjustment = async () => {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await createStockAdjustment({
        ...adjust,
        quantity: Number(adjust.quantity),
        idempotencyKey: createIdempotencyKey(),
      });
      setSuccess('Stock adjustment applied and movement recorded.');
      setConfirmAdjust(false);
      setAdjust({
        productId: '',
        direction: 'increase',
        quantity: '1',
        reason: 'stock_count_correction',
        note: '',
      });
      if (tab === 'overview') await loadOverview();
      else await loadMovements();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Adjustment failed'));
      setConfirmAdjust(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          <Boxes className="h-7 w-7 text-brand-700" aria-hidden="true" />
          Inventory
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Stock overview, low-stock alerts, adjustments, and movement history. Cashiers cannot adjust stock.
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

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'adjust', label: 'Adjust stock' },
          { id: 'movements', label: 'Movements' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setPage(1);
              setTab(item.id);
            }}
            className={`rounded-md px-3 py-2 text-sm font-medium ${
              tab === item.id
                ? 'bg-brand-700 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search name or barcode…"
              className="min-w-[200px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
            <select
              value={category}
              onChange={(e) => {
                setPage(1);
                setCategory(e.target.value);
              }}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              <option value="">All categories</option>
              {categories.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              value={stockStatus}
              onChange={(e) => {
                setPage(1);
                setStockStatus(e.target.value);
              }}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              <option value="">All stock levels</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
              <option value="in_stock">Healthy stock</option>
            </select>
          </div>

          {loading ? <LoadingSpinner label="Loading inventory…" /> : null}
          {!loading && items.length === 0 ? (
            <EmptyState title="No products matched" description="Try another search or filter." />
          ) : null}

          {!loading && items.length > 0 ? (
            <>
              <div className="app-scroll overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Product</th>
                      <th className="px-3 py-2 font-medium">Category</th>
                      <th className="px-3 py-2 font-medium">Stock</th>
                      <th className="px-3 py-2 font-medium">Min</th>
                      <th className="px-3 py-2 font-medium">Purchase</th>
                      <th className="px-3 py-2 font-medium">Selling</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Last movement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item._id} className="border-b border-slate-100">
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{item.name?.en}</div>
                          <div className="text-xs text-slate-500">
                            {item.barcode || 'No barcode'} · {item.unit}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {item.category?.name || '—'}
                        </td>
                        <td className="px-3 py-3 font-medium">{item.stockQuantity}</td>
                        <td className="px-3 py-3 text-slate-600">{item.minStockThreshold}</td>
                        <td className="px-3 py-3 text-slate-600">
                          {formatAfn(item.purchasePrice)}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {formatAfn(item.sellingPrice)}
                        </td>
                        <td className="px-3 py-3">
                          <Tooltip
                            content={
                              statusTip[item.stockStatus] || statusTip.in_stock
                            }
                            side="top"
                          >
                            <span
                              tabIndex={0}
                              className={`inline-flex cursor-default rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                                statusBadge[item.stockStatus] ||
                                statusBadge.in_stock
                              }`}
                            >
                              {item.stockStatus.replace('_', ' ')}
                            </span>
                          </Tooltip>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-500">
                          {item.lastMovement
                            ? `${item.lastMovement.type} (${item.lastMovement.quantityChange}) · ${formatDateTime(item.lastMovement.createdAt)}`
                            : '—'}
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
      ) : null}

      {tab === 'adjust' ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Stock adjustment</h2>
          <p className="mt-1 text-sm text-slate-600">
            Use for damaged/expired goods or count corrections. Every adjustment creates an immutable movement.
          </p>
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              setConfirmAdjust(true);
            }}
          >
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="adj-product">
                Product
              </label>
              <select
                id="adj-product"
                value={adjust.productId}
                onChange={(e) => setAdjust((a) => ({ ...a, productId: e.target.value }))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
                required
              >
                <option value="">Select product</option>
                {products.map((product) => (
                  <option key={product._id} value={product._id}>
                    {product.name?.en} (stock {product.stockQuantity})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="adj-dir">
                Direction
              </label>
              <select
                id="adj-dir"
                value={adjust.direction}
                onChange={(e) => setAdjust((a) => ({ ...a, direction: e.target.value }))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              >
                <option value="increase">Increase</option>
                <option value="decrease">Decrease</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="adj-qty">
                Quantity
              </label>
              <input
                id="adj-qty"
                type="number"
                min="1"
                step="1"
                value={adjust.quantity}
                onChange={(e) => setAdjust((a) => ({ ...a, quantity: e.target.value }))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="adj-reason">
                Reason
              </label>
              <select
                id="adj-reason"
                value={adjust.reason}
                onChange={(e) => setAdjust((a) => ({ ...a, reason: e.target.value }))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              >
                <option value="damaged">Damaged goods</option>
                <option value="expired">Expired goods</option>
                <option value="stock_count_correction">Stock count correction</option>
                <option value="data_entry_correction">Data-entry correction</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="adj-note">
                Note
              </label>
              <input
                id="adj-note"
                value={adjust.note}
                onChange={(e) => setAdjust((a) => ({ ...a, note: e.target.value }))}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
              >
                Review & apply
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === 'movements' ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <History className="h-5 w-5 text-brand-700" aria-hidden="true" />
            Movement history
          </h2>
          {loading ? <LoadingSpinner label="Loading movements…" /> : null}
          {!loading && movements.length === 0 ? (
            <EmptyState title="No movements yet" description="Sales, purchase receipts, and adjustments appear here." />
          ) : null}
          {!loading && movements.length > 0 ? (
            <>
              <div className="app-scroll overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">When</th>
                      <th className="px-3 py-2 font-medium">Product</th>
                      <th className="px-3 py-2 font-medium">Type</th>
                      <th className="px-3 py-2 font-medium">Change</th>
                      <th className="px-3 py-2 font-medium">Before → After</th>
                      <th className="px-3 py-2 font-medium">User</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((movement) => (
                      <tr key={movement._id} className="border-b border-slate-100">
                        <td className="px-3 py-3 text-slate-600">
                          {formatDateTime(movement.createdAt)}
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-900">
                          {movement.productName}
                        </td>
                        <td className="px-3 py-3 text-slate-600">{movement.type}</td>
                        <td className="px-3 py-3 font-medium">
                          {movement.quantityChange > 0 ? '+' : ''}
                          {movement.quantityChange}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {movement.previousStock} → {movement.resultingStock}
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {movement.performedByName}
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
      ) : null}

      <ConfirmDialog
        open={confirmAdjust}
        title="Apply stock adjustment?"
        message={`This will ${adjust.direction} stock by ${adjust.quantity} and create a permanent movement record.`}
        confirmLabel="Apply adjustment"
        busy={busy}
        onConfirm={submitAdjustment}
        onCancel={() => setConfirmAdjust(false)}
      />
    </div>
  );
}

export default InventoryPage;
