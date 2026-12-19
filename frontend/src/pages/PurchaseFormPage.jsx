import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { fetchSuppliers } from '../api/suppliers';
import { fetchProducts } from '../api/products';
import { createPurchase, fetchPurchaseById, updatePurchase } from '../api/purchases';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import Tooltip from '../components/Tooltip';
import { roundMoney } from '../utils/cart';
import { formatAfn, getApiErrorMessage } from '../utils/format';

function PurchaseFormPage({ editId = null }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [supplierId, setSupplierId] = useState(searchParams.get('supplierId') || '');
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [discountAmount, setDiscountAmount] = useState('0');
  const [amountPaid, setAmountPaid] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([
    { productId: '', quantity: '1', unitCost: '' },
  ]);
  const [loading, setLoading] = useState(Boolean(editId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      fetchSuppliers({ all: true, isActive: 'true' }),
      fetchProducts({ limit: 100, isActive: 'true' }),
    ])
      .then(([supplierResult, productResult]) => {
        setSuppliers(supplierResult.data || []);
        setProducts(productResult.data || []);
      })
      .catch(() => {
        setSuppliers([]);
        setProducts([]);
      });
  }, []);

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const result = await fetchPurchaseById(editId);
        if (cancelled) return;
        const purchase = result.data;
        if (purchase.status !== 'draft') {
          setError('Only draft purchases can be edited.');
          return;
        }
        setSupplierId(purchase.supplier?._id || purchase.supplier || '');
        setPurchaseDate(
          purchase.purchaseDate
            ? new Date(purchase.purchaseDate).toISOString().slice(0, 10)
            : ''
        );
        setDiscountAmount(String(purchase.discountAmount || 0));
        setAmountPaid(String(purchase.amountPaid || 0));
        setNotes(purchase.notes || '');
        setLines(
          (purchase.items || []).map((item) => ({
            productId: item.product?._id || item.product,
            quantity: String(item.quantity),
            unitCost: String(item.unitCost),
          }))
        );
      } catch (err) {
        if (!cancelled) setError(getApiErrorMessage(err, 'Failed to load purchase'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [editId]);

  const provisional = useMemo(() => {
    const subtotal = roundMoney(
      lines.reduce((sum, line) => {
        const qty = Number(line.quantity) || 0;
        const cost = Number(line.unitCost) || 0;
        return sum + qty * cost;
      }, 0)
    );
    const discount = Math.min(roundMoney(Number(discountAmount) || 0), subtotal);
    const total = roundMoney(Math.max(0, subtotal - discount));
    return { subtotal, discount, total };
  }, [lines, discountAmount]);

  const updateLine = (index, key, value) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, [key]: value };
        if (key === 'productId') {
          const product = products.find((p) => p._id === value);
          if (product && !line.unitCost) {
            next.unitCost = String(product.purchasePrice ?? 0);
          }
        }
        return next;
      })
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!supplierId) {
      setError('Select a supplier.');
      return;
    }
    const items = lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        unitCost: Number(line.unitCost),
      }));
    if (items.length === 0) {
      setError('Add at least one product line.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        supplierId,
        purchaseDate,
        items,
        discountAmount: Number(discountAmount) || 0,
        notes,
      };
      if (!editId) {
        payload.amountPaid = Number(amountPaid) || 0;
        const result = await createPurchase(payload);
        navigate(`/purchases/${result.data._id}`, {
          state: { flash: 'Draft purchase created. Stock is unchanged until you receive it.' },
        });
      } else {
        const result = await updatePurchase(editId, payload);
        navigate(`/purchases/${result.data._id}`, {
          state: { flash: 'Draft purchase updated.' },
        });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not save purchase'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading purchase…" />;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          to="/purchases"
          className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Purchases
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          {editId ? 'Edit draft purchase' : 'New purchase draft'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Creating or editing a draft does not change stock. Receive the purchase to add inventory.
        </p>
      </div>

      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="supplier" className="mb-1 block text-sm font-medium text-slate-700">
              Supplier <span className="text-rose-600">*</span>
            </label>
            <select
              id="supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            >
              <option value="">Select supplier</option>
              {suppliers.map((supplier) => (
                <option key={supplier._id} value={supplier._id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="purchaseDate" className="mb-1 block text-sm font-medium text-slate-700">
              Purchase date
            </label>
            <input
              id="purchaseDate"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Items</h2>
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  { productId: '', quantity: '1', unitCost: '' },
                ])
              }
              className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add line
            </button>
          </div>

          {lines.map((line, index) => (
            <div
              key={`line-${index}`}
              className="grid gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-6">
                <select
                  value={line.productId}
                  onChange={(e) => updateLine(index, 'productId', e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
                  required
                >
                  <option value="">Select product</option>
                  {products.map((product) => (
                    <option key={product._id} value={product._id}>
                      {product.name?.en}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={line.quantity}
                  onChange={(e) => updateLine(index, 'quantity', e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
                  placeholder="Qty"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unitCost}
                  onChange={(e) => updateLine(index, 'unitCost', e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
                  placeholder="Unit cost AFN"
                  required
                />
              </div>
              <div className="flex items-center sm:col-span-1">
                <Tooltip content="Remove line" side="top">
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) =>
                        prev.length === 1 ? prev : prev.filter((_, i) => i !== index)
                      )
                    }
                    className="rounded p-2 text-slate-400 hover:bg-white hover:text-rose-600"
                    aria-label="Remove line"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </Tooltip>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="discount" className="mb-1 block text-sm font-medium text-slate-700">
              Discount (AFN)
            </label>
            <input
              id="discount"
              type="number"
              min="0"
              step="0.01"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
          {!editId ? (
            <div>
              <label htmlFor="paid" className="mb-1 block text-sm font-medium text-slate-700">
                Amount paid now (AFN)
              </label>
              <input
                id="paid"
                type="number"
                min="0"
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              />
            </div>
          ) : null}
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">Summary</p>
            <p className="mt-1 text-sm text-slate-600">
              Subtotal {formatAfn(provisional.subtotal)}
            </p>
            <p className="text-sm text-slate-600">
              Discount {formatAfn(provisional.discount)}
            </p>
            <p className="text-base font-semibold text-slate-900">
              Total {formatAfn(provisional.total)}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="notes" className="mb-1 block text-sm font-medium text-slate-700">
            Notes
          </label>
          <textarea
            id="notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          />
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
          >
            {saving ? 'Saving…' : editId ? 'Update draft' : 'Create draft'}
          </button>
          <Link
            to="/purchases"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

export default PurchaseFormPage;
