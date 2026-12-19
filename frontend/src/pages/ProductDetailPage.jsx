import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Power, Trash2 } from 'lucide-react';
import {
  deleteProduct,
  fetchProductById,
  updateProductStatus,
} from '../api/products';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatAfn, formatDate, getApiErrorMessage } from '../utils/format';

function DetailItem({ label, children }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-slate-900">{children}</dd>
    </div>
  );
}

function ProductDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.flash || '');
  const [confirm, setConfirm] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadProduct = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchProductById(id);
      setProduct(result.data);
    } catch (err) {
      setProduct(null);
      setError(getApiErrorMessage(err, 'Failed to load product'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProduct();
    // Clear flash from history state so refresh does not re-show it
    if (location.state?.flash) {
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const applyConfirmAction = async () => {
    if (!product || !confirm) return;
    setActionBusy(true);
    setError('');
    try {
      if (confirm.type === 'delete') {
        await deleteProduct(product._id);
        navigate('/products', {
          replace: true,
          state: { flash: `Product "${product.name?.en}" deleted successfully` },
        });
        return;
      }

      const result = await updateProductStatus(product._id, !product.isActive);
      setProduct(result.data);
      setSuccess(
        `Product ${result.data.isActive ? 'activated' : 'deactivated'} successfully`
      );
      setConfirm(null);
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          confirm.type === 'delete'
            ? 'Could not delete product'
            : 'Could not update status'
        )
      );
      setConfirm(null);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading product…" />;

  if (!product) {
    return (
      <div className="space-y-4">
        <Alert type="error">{error || 'Product not found'}</Alert>
        <Link to="/products" className="text-sm font-medium text-brand-800 hover:underline">
          Back to products
        </Link>
      </div>
    );
  }

  const lowStock = product.stockQuantity <= product.minStockThreshold;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to="/products"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Products
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
            {product.name?.en}
          </h1>
          <div className="mt-2">
            <StatusBadge active={product.isActive} />
          </div>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/products/${product._id}/edit`}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit
            </Link>
            <button
              type="button"
              onClick={() => setConfirm({ type: 'status' })}
              className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
            >
              <Power className="h-4 w-4" aria-hidden="true" />
              {product.isActive ? 'Deactivate' : 'Activate'}
            </button>
            <button
              type="button"
              onClick={() => setConfirm({ type: 'delete' })}
              className="inline-flex items-center gap-2 rounded-md border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </button>
          </div>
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

      <dl className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        <DetailItem label="Dari / Persian">{product.name?.fa || '—'}</DetailItem>
        <DetailItem label="Pashto">{product.name?.ps || '—'}</DetailItem>
        <DetailItem label="Barcode">{product.barcode || '—'}</DetailItem>
        <DetailItem label="Category">{product.category?.name || '—'}</DetailItem>
        <DetailItem label="Unit">{product.unit}</DetailItem>
        <DetailItem label="Purchase price">{formatAfn(product.purchasePrice)}</DetailItem>
        <DetailItem label="Selling price">{formatAfn(product.sellingPrice)}</DetailItem>
        <DetailItem label="Stock">
          {product.stockQuantity}
          {lowStock ? (
            <span className="ml-2 text-xs font-semibold text-amber-700">Low stock</span>
          ) : null}
        </DetailItem>
        <DetailItem label="Low-stock threshold">
          {product.minStockThreshold}
        </DetailItem>
        <DetailItem label="Expiry date">{formatDate(product.expiryDate)}</DetailItem>
        <DetailItem label="Created">{formatDate(product.createdAt)}</DetailItem>
        <DetailItem label="Updated">{formatDate(product.updatedAt)}</DetailItem>
        <div className="sm:col-span-2 lg:col-span-3">
          <DetailItem label="Description">
            {product.description || '—'}
          </DetailItem>
        </div>
      </dl>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={
          confirm?.type === 'delete'
            ? 'Delete product permanently?'
            : product.isActive
              ? 'Deactivate product?'
              : 'Activate product?'
        }
        message={
          confirm?.type === 'delete'
            ? `Permanently delete "${product.name?.en}"? This only succeeds if the product has no sales, purchases, or inventory movements. Otherwise deactivate it instead.`
            : `Are you sure you want to ${
                product.isActive ? 'deactivate' : 'activate'
              } "${product.name?.en}"?`
        }
        confirmLabel={
          confirm?.type === 'delete'
            ? 'Delete'
            : product.isActive
              ? 'Deactivate'
              : 'Activate'
        }
        busy={actionBusy}
        onConfirm={applyConfirmAction}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

export default ProductDetailPage;
