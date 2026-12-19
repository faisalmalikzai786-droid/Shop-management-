import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { fetchSaleReceipt } from '../api/sales';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime, getApiErrorMessage } from '../utils/format';

/** Compact money for 80mm thermal (no currency prefix on every row). */
const money = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return number.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
};

const paymentLabel = (method) => {
  if (method === 'credit') return 'Credit / Pay Later';
  if (method === 'card') return 'Card';
  if (method === 'cash') return 'Cash';
  if (method === 'other') return 'Other';
  return method || '—';
};

function ReceiptPage() {
  const { id } = useParams();
  const location = useLocation();
  const [receipt, setReceipt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flash] = useState(location.state?.flash || '');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const result = await fetchSaleReceipt(id);
        if (!cancelled) setReceipt(result.data);
      } catch (err) {
        if (!cancelled) {
          setReceipt(null);
          setError(getApiErrorMessage(err, 'Failed to load receipt'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    document.body.classList.add('receipt-print-page');

    // @page cannot be scoped by CSS selectors — inject only while this page is open
    const pageStyle = document.createElement('style');
    pageStyle.setAttribute('data-thermal-page', 'true');
    pageStyle.textContent = `
      @media print {
        @page {
          size: 80mm auto;
          margin: 2mm;
        }
      }
    `;
    document.head.appendChild(pageStyle);

    return () => {
      document.body.classList.remove('receipt-print-page');
      pageStyle.remove();
    };
  }, []);

  if (loading) return <LoadingSpinner label="Loading receipt…" />;

  if (!receipt?.sale) {
    return (
      <div className="space-y-4">
        <Alert type="error">{error || 'Receipt not found'}</Alert>
        <Link
          to="/sales"
          className="text-sm font-medium text-brand-800 hover:underline"
        >
          Back to sales
        </Link>
      </div>
    );
  }

  const { sale, businessName, thankYouMessage, currency } = receipt;
  const storeName = businessName || 'Supermarket';
  const storeAddress =
    import.meta.env.VITE_BUSINESS_ADDRESS ||
    'Main Market Street, Kabul, Afghanistan';
  const storePhone =
    import.meta.env.VITE_BUSINESS_PHONE || 'Phone: +93 700 000 000';
  const storeContact =
    import.meta.env.VITE_BUSINESS_CONTACT || storePhone;
  const currencyCode = currency || 'AFN';
  const customerName = sale.customerName || sale.customer?.fullName || '';
  const hasTax =
    sale.taxAmount != null &&
    Number.isFinite(Number(sale.taxAmount)) &&
    Number(sale.taxAmount) > 0;

  return (
    <div className="receipt-screen space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          to={`/sales/${sale._id}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Sale details
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          Print receipt
        </button>
      </div>

      {flash ? (
        <div className="print:hidden">
          <Alert type="success">{flash}</Alert>
        </div>
      ) : null}

      <article className="thermal-receipt" aria-label="Sale receipt">
        {/* 1. Header */}
        <header className="thermal-header">
          <img
            src="/images/store-logo.svg"
            alt=""
            className="thermal-logo"
            width="48"
            height="48"
          />
          <h1 className="thermal-store-name">{storeName}</h1>
          <p className="thermal-store-meta">{storeAddress}</p>
          <p className="thermal-store-meta">{storePhone}</p>
          <p className="thermal-title">SALES RECEIPT</p>
        </header>

        <div className="thermal-sep" aria-hidden="true" />

        {/* 2. Invoice info */}
        <section className="thermal-meta">
          <div className="thermal-row">
            <span>Invoice</span>
            <span className="thermal-strong">{sale.saleNumber}</span>
          </div>
          <div className="thermal-row">
            <span>Date</span>
            <span>{formatDateTime(sale.soldAt)}</span>
          </div>
          <div className="thermal-row">
            <span>Cashier</span>
            <span>{sale.cashierName || '—'}</span>
          </div>
          {customerName ? (
            <div className="thermal-row">
              <span>Customer</span>
              <span>{customerName}</span>
            </div>
          ) : null}
          {(sale.customerPhone || sale.customer?.phone) &&
          sale.paymentMethod === 'credit' ? (
            <div className="thermal-row">
              <span>Phone</span>
              <span>{sale.customerPhone || sale.customer?.phone}</span>
            </div>
          ) : null}
        </section>

        <div className="thermal-sep" aria-hidden="true" />

        {/* 3. Products */}
        <table className="thermal-table">
          <thead>
            <tr>
              <th className="col-item">Item</th>
              <th className="col-qty">Qty</th>
              <th className="col-price">Price</th>
              <th className="col-total">Total</th>
            </tr>
          </thead>
          <tbody>
            {(sale.items || []).map((item, index) => (
              <tr key={`${item.product || item._id || index}-${index}`}>
                <td className="col-item">
                  <span className="item-name">
                    {item.productName?.en || 'Product'}
                  </span>
                </td>
                <td className="col-qty">{item.quantity}</td>
                <td className="col-price">{money(item.unitPrice)}</td>
                <td className="col-total">{money(item.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="thermal-sep" aria-hidden="true" />

        {/* 4. Payment summary */}
        <section className="thermal-summary">
          <div className="thermal-row">
            <span>Subtotal</span>
            <span>
              {money(sale.subtotal)} {currencyCode}
            </span>
          </div>
          {Number(sale.discountAmount) > 0 ? (
            <div className="thermal-row">
              <span>Discount</span>
              <span>
                -{money(sale.discountAmount)} {currencyCode}
              </span>
            </div>
          ) : null}
          {hasTax ? (
            <div className="thermal-row">
              <span>Tax</span>
              <span>
                {money(sale.taxAmount)} {currencyCode}
              </span>
            </div>
          ) : null}
          <div className="thermal-row thermal-grand">
            <span>TOTAL</span>
            <span>
              {money(sale.total)} {currencyCode}
            </span>
          </div>
        </section>

        <div className="thermal-sep" aria-hidden="true" />

        {/* 5. Payment details */}
        <section className="thermal-summary">
          <div className="thermal-row">
            <span>Payment</span>
            <span>{paymentLabel(sale.paymentMethod)}</span>
          </div>
          <div className="thermal-row">
            <span>Amount paid</span>
            <span>
              {money(sale.amountPaid)} {currencyCode}
            </span>
          </div>
          {sale.paymentMethod === 'cash' ? (
            <div className="thermal-row">
              <span>Change</span>
              <span>
                {money(sale.changeDue)} {currencyCode}
              </span>
            </div>
          ) : null}
          {sale.paymentMethod === 'credit' ? (
            <>
              <div className="thermal-row thermal-strong-row">
                <span>Balance due</span>
                <span>
                  {money(sale.outstandingBalance || 0)} {currencyCode}
                </span>
              </div>
              {sale.dueDate ? (
                <div className="thermal-row">
                  <span>Due date</span>
                  <span>
                    {new Date(sale.dueDate).toLocaleDateString()}
                  </span>
                </div>
              ) : null}
            </>
          ) : null}
        </section>

        <div className="thermal-sep" aria-hidden="true" />

        {/* 6. Footer */}
        <footer className="thermal-footer">
          <p className="thermal-thanks">
            {thankYouMessage || 'Thank you for shopping with us!'}
          </p>
          <p className="thermal-store-meta">{storeContact}</p>
          <p className="thermal-store-meta">{storeAddress}</p>
        </footer>
      </article>
    </div>
  );
}

export default ReceiptPage;
