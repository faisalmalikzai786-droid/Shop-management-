import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { fetchCategories } from '../api/categories';
import {
  createProduct,
  fetchProductById,
  updateProduct,
} from '../api/products';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import { getApiErrorMessage } from '../utils/format';

const UNITS = ['pcs', 'kg', 'liter', 'box', 'pack', 'meter', 'other'];

const emptyForm = {
  nameEn: '',
  nameFa: '',
  namePs: '',
  barcode: '',
  category: '',
  unit: 'pcs',
  purchasePrice: '',
  sellingPrice: '',
  stockQuantity: '0',
  minStockThreshold: '0',
  expiryDate: '',
  description: '',
  isActive: true,
};

function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState(emptyForm);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    fetchCategories({ all: true })
      .then((result) => {
        const list = result.data || [];
        setCategories(
          isEdit ? list : list.filter((category) => category.isActive)
        );
      })
      .catch(() => setCategories([]));
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) return;

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const result = await fetchProductById(id);
        if (cancelled) return;
        const product = result.data;
        setForm({
          nameEn: product.name?.en || '',
          nameFa: product.name?.fa || '',
          namePs: product.name?.ps || '',
          barcode: product.barcode || '',
          category: product.category?._id || product.category || '',
          unit: product.unit || 'pcs',
          purchasePrice: String(product.purchasePrice ?? ''),
          sellingPrice: String(product.sellingPrice ?? ''),
          stockQuantity: String(product.stockQuantity ?? 0),
          minStockThreshold: String(product.minStockThreshold ?? 0),
          expiryDate: product.expiryDate
            ? new Date(product.expiryDate).toISOString().slice(0, 10)
            : '',
          description: product.description || '',
          isActive: Boolean(product.isActive),
        });
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, 'Failed to load product'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const validateClient = () => {
    const next = {};
    if (!form.nameEn.trim()) next.nameEn = 'English name is required';
    if (form.purchasePrice === '' || Number(form.purchasePrice) < 0) {
      next.purchasePrice = 'Enter a valid non-negative purchase price';
    }
    if (form.sellingPrice === '' || Number(form.sellingPrice) < 0) {
      next.sellingPrice = 'Enter a valid non-negative selling price';
    }
    if (!isEdit && (form.stockQuantity === '' || Number(form.stockQuantity) < 0)) {
      next.stockQuantity = 'Enter a valid non-negative stock quantity';
    }
    if (form.minStockThreshold === '' || Number(form.minStockThreshold) < 0) {
      next.minStockThreshold = 'Enter a valid non-negative threshold';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!validateClient()) return;

    const payload = {
      name: {
        en: form.nameEn.trim(),
        fa: form.nameFa.trim(),
        ps: form.namePs.trim(),
      },
      barcode: form.barcode.trim(),
      category: form.category || null,
      unit: form.unit,
      purchasePrice: Number(form.purchasePrice),
      sellingPrice: Number(form.sellingPrice),
      minStockThreshold: Number(form.minStockThreshold),
      expiryDate: form.expiryDate || null,
      description: form.description.trim(),
      isActive: form.isActive,
    };

    if (!isEdit) {
      payload.stockQuantity = Number(form.stockQuantity);
    }

    setSaving(true);
    try {
      if (isEdit) {
        await updateProduct(id, payload);
        navigate(`/products/${id}`, {
          replace: true,
          state: { flash: 'Product updated successfully' },
        });
      } else {
        const result = await createProduct(payload);
        navigate(`/products/${result.data._id}`, {
          replace: true,
          state: { flash: 'Product created successfully' },
        });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not save product'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading product…" />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          to={isEdit ? `/products/${id}` : '/products'}
          className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          {isEdit ? 'Edit product' : 'Add product'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Prices are stored and displayed in AFN.
          {isEdit
            ? ' Stock quantity is not changed here — inventory adjustments come in a later phase.'
            : ' Set the initial stock quantity when creating the product.'}
        </p>
      </div>

      {error ? (
        <Alert type="error" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold text-slate-900 sm:col-span-2">
            Names
          </legend>
          <div className="sm:col-span-2">
            <label htmlFor="nameEn" className="mb-1 block text-sm font-medium text-slate-700">
              English name <span className="text-rose-600">*</span>
            </label>
            <input
              id="nameEn"
              value={form.nameEn}
              onChange={(e) => updateField('nameEn', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            />
            {fieldErrors.nameEn ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.nameEn}</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="nameFa" className="mb-1 block text-sm font-medium text-slate-700">
              Dari / Persian name
            </label>
            <input
              id="nameFa"
              value={form.nameFa}
              onChange={(e) => updateField('nameFa', e.target.value)}
              dir="rtl"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
          <div>
            <label htmlFor="namePs" className="mb-1 block text-sm font-medium text-slate-700">
              Pashto name
            </label>
            <input
              id="namePs"
              value={form.namePs}
              onChange={(e) => updateField('namePs', e.target.value)}
              dir="rtl"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold text-slate-900 sm:col-span-2">
            Details
          </legend>
          <div>
            <label htmlFor="barcode" className="mb-1 block text-sm font-medium text-slate-700">
              Barcode (optional)
            </label>
            <input
              id="barcode"
              value={form.barcode}
              onChange={(e) => updateField('barcode', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              placeholder="Leave empty if none"
            />
          </div>
          <div>
            <label htmlFor="category" className="mb-1 block text-sm font-medium text-slate-700">
              Category
            </label>
            <select
              id="category"
              value={form.category}
              onChange={(e) => updateField('category', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category._id} value={category._id}>
                  {category.name}
                  {!category.isActive ? ' (inactive)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="unit" className="mb-1 block text-sm font-medium text-slate-700">
              Unit
            </label>
            <select
              id="unit"
              value={form.unit}
              onChange={(e) => updateField('unit', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="isActive" className="mb-1 block text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              id="isActive"
              value={form.isActive ? 'true' : 'false'}
              onChange={(e) => updateField('isActive', e.target.value === 'true')}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold text-slate-900 sm:col-span-2">
            Pricing & stock (AFN)
          </legend>
          <div>
            <label
              htmlFor="purchasePrice"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Purchase price (AFN) <span className="text-rose-600">*</span>
            </label>
            <input
              id="purchasePrice"
              type="number"
              min="0"
              step="0.01"
              value={form.purchasePrice}
              onChange={(e) => updateField('purchasePrice', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            />
            {fieldErrors.purchasePrice ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.purchasePrice}</p>
            ) : null}
          </div>
          <div>
            <label
              htmlFor="sellingPrice"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Selling price (AFN) <span className="text-rose-600">*</span>
            </label>
            <input
              id="sellingPrice"
              type="number"
              min="0"
              step="0.01"
              value={form.sellingPrice}
              onChange={(e) => updateField('sellingPrice', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
              required
            />
            {fieldErrors.sellingPrice ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.sellingPrice}</p>
            ) : null}
          </div>
          <div>
            <label
              htmlFor="stockQuantity"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Stock quantity {isEdit ? '' : <span className="text-rose-600">*</span>}
            </label>
            <input
              id="stockQuantity"
              type="number"
              min="0"
              step="1"
              value={form.stockQuantity}
              onChange={(e) => updateField('stockQuantity', e.target.value)}
              disabled={isEdit}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2 disabled:bg-slate-100"
            />
            {isEdit ? (
              <p className="mt-1 text-xs text-slate-500">
                Locked on edit. Use inventory tools in a later phase to adjust stock.
              </p>
            ) : null}
            {fieldErrors.stockQuantity ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.stockQuantity}</p>
            ) : null}
          </div>
          <div>
            <label
              htmlFor="minStockThreshold"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Low-stock threshold
            </label>
            <input
              id="minStockThreshold"
              type="number"
              min="0"
              step="1"
              value={form.minStockThreshold}
              onChange={(e) => updateField('minStockThreshold', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
            {fieldErrors.minStockThreshold ? (
              <p className="mt-1 text-xs text-rose-600">
                {fieldErrors.minStockThreshold}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor="expiryDate" className="mb-1 block text-sm font-medium text-slate-700">
              Expiry date (optional)
            </label>
            <input
              id="expiryDate"
              type="date"
              value={form.expiryDate}
              onChange={(e) => updateField('expiryDate', e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
            />
          </div>
        </fieldset>

        <div>
          <label htmlFor="description" className="mb-1 block text-sm font-medium text-slate-700">
            Description
          </label>
          <textarea
            id="description"
            rows={3}
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-brand-600 focus:ring-2"
          />
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Saving…' : isEdit ? 'Update product' : 'Create product'}
          </button>
          <Link
            to={isEdit ? `/products/${id}` : '/products'}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

export default ProductFormPage;
