import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Minus,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { searchPosProducts } from '../api/pos';
import { createSale } from '../api/sales';
import { createCustomer, fetchCustomers } from '../api/customers';
import { fetchCategories } from '../api/categories';
import Alert from '../components/Alert';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import Tooltip from '../components/Tooltip';
import { calcCartTotals, createIdempotencyKey, roundMoney } from '../utils/cart';
import { formatAfn, getApiErrorMessage } from '../utils/format';

const panelClass =
  'rounded-xl border border-[var(--app-border)] bg-[var(--app-card)] p-4 shadow-[var(--app-shadow)]';
const fieldClass =
  'rounded-lg border border-[var(--app-border)] bg-[var(--app-input)] text-[var(--app-text)] outline-none placeholder:text-[var(--app-muted)] focus:border-[var(--app-primary)] focus:ring-2 focus:ring-[var(--app-focus-ring)]';
const labelClass =
  'mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--app-muted)]';

function PosPage() {
  const navigate = useNavigate();
  const barcodeRef = useRef(null);
  const searchTimer = useRef(null);

  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [scanMessage, setScanMessage] = useState('');
  const [cart, setCart] = useState([]);
  const [discountType, setDiscountType] = useState('none');
  const [discountValue, setDiscountValue] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountReceived, setAmountReceived] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [creditConfirmOpen, setCreditConfirmOpen] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    fullName: '',
    phone: '',
    address: '',
  });
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  useEffect(() => {
    fetchCategories({ all: true, isActive: 'true' })
      .then((result) => setCategories(result.data || []))
      .catch(() => setCategories([]));
    barcodeRef.current?.focus();
  }, []);

  const loadCustomers = useCallback(async (term = '') => {
    try {
      const params = { all: 'true', isActive: 'true' };
      if (term.trim()) params.search = term.trim();
      const result = await fetchCustomers(params);
      setCustomers(result.data || []);
    } catch {
      setCustomers([]);
    }
  }, []);

  useEffect(() => {
    if (paymentMethod !== 'credit') return undefined;
    const timer = setTimeout(() => {
      loadCustomers(customerSearch);
    }, 250);
    return () => clearTimeout(timer);
  }, [paymentMethod, customerSearch, loadCustomers]);

  const loadProducts = useCallback(async (params) => {
    setSearching(true);
    try {
      const result = await searchPosProducts(params);
      setResults(result.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to search products'));
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);

    searchTimer.current = setTimeout(() => {
      const params = { limit: 24 };
      if (categoryFilter) params.category = categoryFilter;
      if (search.trim()) params.search = search.trim();
      if (categoryFilter || search.trim()) {
        loadProducts(params);
      } else {
        setResults([]);
      }
    }, 250);

    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [search, categoryFilter, loadProducts]);

  const addToCart = useCallback((product, qty = 1) => {
    setError('');
    setScanMessage('');
    setSuccess('');

    if (!product?.isActive) {
      setError('This product is inactive and cannot be sold.');
      return;
    }

    if (product.stockQuantity < 1) {
      setError(`"${product.name?.en}" is out of stock.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product._id);
      if (existing) {
        const nextQty = existing.quantity + qty;
        if (nextQty > product.stockQuantity) {
          setError(
            `Only ${product.stockQuantity} available for "${product.name?.en}".`
          );
          return prev;
        }
        return prev.map((item) =>
          item.productId === product._id
            ? { ...item, quantity: nextQty, stockQuantity: product.stockQuantity }
            : item
        );
      }

      if (qty > product.stockQuantity) {
        setError(
          `Only ${product.stockQuantity} available for "${product.name?.en}".`
        );
        return prev;
      }

      return [
        ...prev,
        {
          productId: product._id,
          name: product.name?.en || 'Product',
          barcode: product.barcode || '',
          unit: product.unit,
          unitPrice: product.sellingPrice,
          quantity: qty,
          stockQuantity: product.stockQuantity,
        },
      ];
    });
  }, []);

  const handleBarcodeSubmit = async (event) => {
    event.preventDefault();
    const code = barcode.trim();
    if (!code) return;

    setScanMessage('');
    setError('');
    try {
      const result = await searchPosProducts({ barcode: code, limit: 1 });
      const product = result.data?.[0];
      if (!product) {
        setScanMessage(`Unknown barcode: ${code}`);
        setBarcode('');
        barcodeRef.current?.focus();
        return;
      }
      addToCart(product, 1);
      setBarcode('');
      setScanMessage(`Added: ${product.name?.en}`);
      barcodeRef.current?.focus();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Barcode lookup failed'));
    }
  };

  const updateQuantity = (productId, quantity) => {
    const qty = Number(quantity);
    setCart((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        if (!Number.isInteger(qty) || qty < 1) return item;
        if (qty > item.stockQuantity) {
          setError(`Only ${item.stockQuantity} available for "${item.name}".`);
          return { ...item, quantity: item.stockQuantity };
        }
        setError('');
        return { ...item, quantity: qty };
      })
    );
  };

  const removeItem = (productId) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const totals = useMemo(
    () =>
      calcCartTotals({
        items: cart,
        discountType,
        discountValue: Number(discountValue) || 0,
      }),
    [cart, discountType, discountValue]
  );

  const changeDue = useMemo(() => {
    if (paymentMethod !== 'cash') return 0;
    const received = Number(amountReceived);
    if (!Number.isFinite(received)) return 0;
    return roundMoney(Math.max(0, received - totals.total));
  }, [paymentMethod, amountReceived, totals.total]);

  const creditInitialPaid = useMemo(() => {
    if (paymentMethod !== 'credit') return 0;
    const paid = Number(amountReceived);
    if (!Number.isFinite(paid) || paid < 0) return 0;
    return roundMoney(Math.min(paid, totals.total));
  }, [paymentMethod, amountReceived, totals.total]);

  const creditOutstanding = useMemo(
    () =>
      paymentMethod === 'credit'
        ? roundMoney(Math.max(0, totals.total - creditInitialPaid))
        : 0,
    [paymentMethod, totals.total, creditInitialPaid]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c._id === customerId) || null,
    [customers, customerId]
  );

  const clearCart = () => {
    setCart([]);
    setDiscountType('none');
    setDiscountValue('0');
    setPaymentMethod('cash');
    setAmountReceived('');
    setCustomerId('');
    setCustomerSearch('');
    setDueDate('');
    setIdempotencyKey(createIdempotencyKey());
  };

  const completeSale = async () => {
    let paid = Number(amountReceived);
    if (paymentMethod === 'card' || paymentMethod === 'other') {
      paid = totals.total;
    }
    if (paymentMethod === 'credit') {
      paid = creditInitialPaid;
    }

    setCheckingOut(true);
    setCreditConfirmOpen(false);
    try {
      const payload = {
        items: cart.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        discountType,
        discountValue: Number(discountValue) || 0,
        paymentMethod,
        amountPaid: paid,
        idempotencyKey,
      };
      if (paymentMethod === 'credit') {
        payload.customerId = customerId;
        if (dueDate) payload.dueDate = dueDate;
      }

      const result = await createSale(payload);
      const saleId = result.data?._id;
      clearCart();
      setSuccess(`Sale ${result.data?.saleNumber} completed.`);
      if (saleId) {
        navigate(`/sales/${saleId}/receipt`, {
          state: {
            flash:
              paymentMethod === 'credit'
                ? 'Credit sale completed successfully'
                : 'Sale completed successfully',
          },
        });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Checkout failed'));
    } finally {
      setCheckingOut(false);
      barcodeRef.current?.focus();
    }
  };

  const handleCheckout = async () => {
    setError('');
    setSuccess('');

    if (cart.length === 0) {
      setError('Add at least one product to the cart.');
      return;
    }

    if (paymentMethod === 'cash') {
      const paid = Number(amountReceived);
      if (!Number.isFinite(paid) || paid < totals.total) {
        setError('Cash received must be at least the total due.');
        return;
      }
    }

    if (paymentMethod === 'credit') {
      if (!customerId) {
        setError('Select or register a customer for credit / pay later.');
        return;
      }
      const paid = Number(amountReceived || 0);
      if (!Number.isFinite(paid) || paid < 0) {
        setError('Initial payment must be a valid non-negative amount.');
        return;
      }
      if (paid > totals.total) {
        setError('Initial payment cannot exceed the sale total.');
        return;
      }
      setCreditConfirmOpen(true);
      return;
    }

    await completeSale();
  };

  const handleCreateCustomer = async (event) => {
    event.preventDefault();
    setCreatingCustomer(true);
    setError('');
    try {
      const result = await createCustomer({
        fullName: newCustomer.fullName,
        phone: newCustomer.phone,
        address: newCustomer.address,
        isActive: true,
      });
      const created = result.data;
      await loadCustomers(created.fullName);
      setCustomerId(created._id);
      setCustomerSearch(created.fullName);
      setNewCustomer({ fullName: '', phone: '', address: '' });
      setNewCustomerOpen(false);
      setSuccess(`Customer ${created.fullName} registered.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not register customer'));
    } finally {
      setCreatingCustomer(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-[var(--app-text)] sm:text-3xl">
            <ShoppingCart className="h-7 w-7 text-[var(--app-primary)]" aria-hidden="true" />
            Point of Sale
          </h1>
          <p className="mt-1 text-sm text-[var(--app-muted)]">
            Scan barcodes or search products. Totals are in AFN. USB scanners that
            type digits + Enter are supported.
          </p>
        </div>
        <Link
          to="/sales"
          className="rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-3 py-2 text-sm font-medium text-[var(--app-text)] hover:bg-[var(--app-nav-hover)]"
        >
          Sales history
        </Link>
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
      {scanMessage ? (
        <Alert type={scanMessage.startsWith('Unknown') ? 'warning' : 'info'}>
          {scanMessage}
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="space-y-4 lg:col-span-3">
          <form
            onSubmit={handleBarcodeSubmit}
            className={panelClass}
          >
            <label
              htmlFor="barcode-input"
              className="mb-2 flex items-center gap-2 text-sm font-medium text-[var(--app-text)]"
            >
              <ScanBarcode className="h-4 w-4 text-[var(--app-primary)]" aria-hidden="true" />
              Barcode scanner / keyboard
            </label>
            <input
              id="barcode-input"
              ref={barcodeRef}
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className={`w-full px-3 py-3 text-base ${fieldClass}`}
              placeholder="Scan barcode and press Enter"
              autoComplete="off"
            />
          </form>

          <div className={panelClass}>
            <div className="flex flex-wrap gap-3">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or barcode…"
                  className={`w-full py-2 pl-9 pr-3 text-sm ${fieldClass}`}
                  aria-label="Search products"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={`px-3 py-2 text-sm ${fieldClass}`}
                aria-label="Filter by category"
              >
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category._id} value={category._id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 min-h-[220px]">
              {searching ? <LoadingSpinner label="Searching…" /> : null}

              {!searching && results.length === 0 ? (
                <EmptyState
                  className="border-[var(--app-border)] bg-[var(--app-bg)]"
                  title="Search or scan a product"
                  description="Type a name, choose a category, or scan a barcode to add items."
                />
              ) : null}

              {!searching && results.length > 0 ? (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {results.map((product) => (
                    <li key={product._id}>
                      <button
                        type="button"
                        onClick={() => addToCart(product, 1)}
                        className="flex w-full flex-col rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] p-3 text-left transition hover:border-[var(--app-primary)] hover:bg-[var(--app-nav-hover)]"
                      >
                        <span className="font-medium text-[var(--app-text)]">
                          {product.name?.en}
                        </span>
                        <span className="mt-1 text-xs text-[var(--app-muted)]">
                          {product.barcode || 'No barcode'} · Stock{' '}
                          {product.stockQuantity} {product.unit}
                        </span>
                        <span className="mt-2 text-sm font-semibold text-[var(--app-primary)]">
                          {formatAfn(product.sellingPrice)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </section>

        <section className="space-y-4 lg:col-span-2">
          <div className={panelClass}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--app-text)]">Cart</h2>
              {cart.length > 0 ? (
                <button
                  type="button"
                  onClick={clearCart}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--app-muted)] hover:text-[var(--app-danger)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </button>
              ) : null}
            </div>

            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--app-muted)]">
                Cart is empty
              </p>
            ) : (
              <ul className="app-scroll max-h-[320px] space-y-3 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <li
                    key={item.productId}
                    className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[var(--app-text)]">
                          {item.name}
                        </p>
                        <p className="text-xs text-[var(--app-muted)]">
                          {formatAfn(item.unitPrice)} / {item.unit}
                        </p>
                      </div>
                      <Tooltip content="Remove from cart" side="top">
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="rounded p-1 text-[var(--app-muted)] hover:bg-[var(--app-danger-soft)] hover:text-[var(--app-danger)]"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </Tooltip>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-input)]">
                        <Tooltip content="Decrease quantity" side="top">
                          <button
                            type="button"
                            className="px-2 py-1 text-[var(--app-text)] hover:bg-[var(--app-nav-hover)]"
                            onClick={() =>
                              updateQuantity(item.productId, item.quantity - 1)
                            }
                            disabled={item.quantity <= 1}
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Tooltip>
                        <input
                          type="number"
                          min={1}
                          max={item.stockQuantity}
                          value={item.quantity}
                          onChange={(e) =>
                            updateQuantity(
                              item.productId,
                              parseInt(e.target.value, 10)
                            )
                          }
                          className="w-12 border-x border-[var(--app-border)] bg-[var(--app-input)] py-1 text-center text-sm text-[var(--app-text)] outline-none"
                          aria-label={`Quantity for ${item.name}`}
                        />
                        <Tooltip content="Increase quantity" side="top">
                          <button
                            type="button"
                            className="px-2 py-1 text-[var(--app-text)] hover:bg-[var(--app-nav-hover)]"
                            onClick={() =>
                              updateQuantity(item.productId, item.quantity + 1)
                            }
                            disabled={item.quantity >= item.stockQuantity}
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Tooltip>
                      </div>
                      <p className="text-sm font-semibold text-[var(--app-text)]">
                        {formatAfn(
                          roundMoney(item.unitPrice * item.quantity)
                        )}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={`space-y-3 ${panelClass}`}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="discountType"
                  className={labelClass}
                >
                  Discount
                </label>
                <Tooltip
                  content="Apply a fixed AFN or percent discount to this sale"
                  side="top"
                >
                  <select
                    id="discountType"
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value)}
                    className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                  >
                    <option value="none">None</option>
                    <option value="fixed">Fixed (AFN)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                </Tooltip>
              </div>
              <div>
                <label
                  htmlFor="discountValue"
                  className={labelClass}
                >
                  Discount value
                </label>
                <input
                  id="discountValue"
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={discountType === 'none'}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className={`w-full px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${fieldClass}`}
                />
              </div>
            </div>

            <dl className="space-y-1 border-t border-[var(--app-border)] pt-3 text-sm">
              <div className="flex justify-between text-[var(--app-muted)]">
                <dt>Subtotal</dt>
                <dd>{formatAfn(totals.subtotal)}</dd>
              </div>
              <div className="flex justify-between text-[var(--app-muted)]">
                <dt>Discount</dt>
                <dd>- {formatAfn(totals.discountAmount)}</dd>
              </div>
              <div className="flex justify-between text-base font-semibold text-[var(--app-text)]">
                <dt>Total</dt>
                <dd>{formatAfn(totals.total)}</dd>
              </div>
            </dl>

            <div>
              <label
                htmlFor="paymentMethod"
                className={labelClass}
              >
                Payment method
              </label>
              <Tooltip
                content="Cash calculates change; credit requires a customer and tracks outstanding balance"
                side="top"
              >
                <select
                  id="paymentMethod"
                  value={paymentMethod}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPaymentMethod(next);
                    if (next === 'cash') {
                      setAmountReceived('');
                    } else if (next === 'credit') {
                      setAmountReceived('0');
                      loadCustomers(customerSearch);
                    } else {
                      setAmountReceived(String(totals.total));
                    }
                  }}
                  className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                >
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="other">Other / manual</option>
                  <option value="credit">Credit / Pay Later</option>
                </select>
              </Tooltip>
            </div>

            {paymentMethod === 'cash' ? (
              <div>
                <label
                  htmlFor="amountReceived"
                  className={labelClass}
                >
                  Amount received (AFN)
                </label>
                <input
                  id="amountReceived"
                  type="number"
                  min="0"
                  step="0.01"
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                  className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                />
                <p className="mt-1 text-sm text-[var(--app-muted)]">
                  Change due: <strong>{formatAfn(changeDue)}</strong>
                </p>
              </div>
            ) : null}

            {paymentMethod === 'card' || paymentMethod === 'other' ? (
              <p className="text-sm text-[var(--app-muted)]">
                Amount recorded: <strong>{formatAfn(totals.total)}</strong>
              </p>
            ) : null}

            {paymentMethod === 'credit' ? (
              <div className="space-y-3 rounded-lg border border-[var(--app-warning)]/35 bg-[var(--app-warning-soft)] p-3">
                <div>
                  <label className={labelClass}>
                    Find customer
                  </label>
                  <input
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search name or phone"
                    className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                  />
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className={`mt-2 w-full px-3 py-2 text-sm ${fieldClass}`}
                  >
                    <option value="">Select customer…</option>
                    {customers.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.fullName} · {c.phone}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setNewCustomerOpen((v) => !v)}
                    className="mt-2 text-xs font-semibold text-[var(--app-primary)] hover:underline"
                  >
                    {newCustomerOpen ? 'Hide new customer form' : 'Register new customer'}
                  </button>
                </div>

                {newCustomerOpen ? (
                  <form onSubmit={handleCreateCustomer} className="space-y-2 border-t border-[var(--app-warning)]/30 pt-2">
                    <input
                      required
                      placeholder="Full name"
                      value={newCustomer.fullName}
                      onChange={(e) =>
                        setNewCustomer((p) => ({ ...p, fullName: e.target.value }))
                      }
                      className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                    />
                    <input
                      required
                      placeholder="Phone"
                      value={newCustomer.phone}
                      onChange={(e) =>
                        setNewCustomer((p) => ({ ...p, phone: e.target.value }))
                      }
                      className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                    />
                    <input
                      placeholder="Address (optional)"
                      value={newCustomer.address}
                      onChange={(e) =>
                        setNewCustomer((p) => ({ ...p, address: e.target.value }))
                      }
                      className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                    />
                    <button
                      type="submit"
                      disabled={creatingCustomer}
                      className="rounded-lg bg-[var(--app-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--app-primary-fg)] disabled:opacity-60"
                    >
                      {creatingCustomer ? 'Saving…' : 'Save customer'}
                    </button>
                  </form>
                ) : null}

                <div>
                  <label className={labelClass}>
                    Initial payment / deposit (AFN)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountReceived}
                    onChange={(e) => setAmountReceived(e.target.value)}
                    className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Due date (optional)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className={`w-full px-3 py-2 text-sm ${fieldClass}`}
                  />
                </div>
                <dl className="space-y-1 text-sm text-[var(--app-text)]">
                  <div className="flex justify-between">
                    <dt>Sale total</dt>
                    <dd className="font-medium">{formatAfn(totals.total)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Initial payment</dt>
                    <dd>{formatAfn(creditInitialPaid)}</dd>
                  </div>
                  <div className="flex justify-between font-semibold text-[var(--app-warning)]">
                    <dt>Outstanding</dt>
                    <dd>{formatAfn(creditOutstanding)}</dd>
                  </div>
                </dl>
              </div>
            ) : null}

            <Tooltip
              content={
                cart.length === 0
                  ? 'Add products to the cart first'
                  : paymentMethod === 'credit'
                    ? 'Record credit sale and deduct stock immediately'
                    : 'Finalize sale, update stock, and open receipt'
              }
              side="top"
            >
              <span className="block w-full">
                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={checkingOut || cart.length === 0}
                  className="w-full rounded-lg bg-[var(--app-primary)] px-4 py-3 text-sm font-semibold text-[var(--app-primary-fg)] hover:bg-[var(--app-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {checkingOut
                    ? 'Processing…'
                    : paymentMethod === 'credit'
                      ? 'Confirm credit sale'
                      : 'Complete sale'}
                </button>
              </span>
            </Tooltip>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={creditConfirmOpen}
        title="Confirm credit sale?"
        message={
          selectedCustomer
            ? `${selectedCustomer.fullName} · Total ${formatAfn(
                totals.total
              )} · Paid now ${formatAfn(
                creditInitialPaid
              )} · Outstanding ${formatAfn(
                creditOutstanding
              )}. Stock will be deducted immediately.`
            : 'Confirm this credit sale?'
        }
        confirmLabel="Complete credit sale"
        busy={checkingOut}
        onConfirm={completeSale}
        onCancel={() => setCreditConfirmOpen(false)}
      />
    </div>
  );
}

export default PosPage;
