import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Printer, RefreshCw } from 'lucide-react';
import {
  fetchCustomerDebtReport,
  fetchExpensesReport,
  fetchInventoryReport,
  fetchOverviewReport,
  fetchProfitLossReport,
  fetchPurchasesReport,
  fetchSalesReport,
  fetchSupplierPayablesReport,
} from '../api/reports';
import Alert from '../components/Alert';
import CategoryDoughnutChart from '../components/CategoryDoughnutChart';
import KpiCard from '../components/KpiCard';
import Pagination from '../components/Pagination';
import SalesTrendChart from '../components/SalesTrendChart';
import Tooltip from '../components/Tooltip';
import { useAuth } from '../context/AuthContext';
import { downloadCsv } from '../utils/csv';
import { formatAfn, formatDate, formatDateTime, getApiErrorMessage } from '../utils/format';

const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
];

const ALL_TABS = [
  { id: 'overview', label: 'Overview', roles: ['admin', 'cashier', 'stock_clerk'] },
  { id: 'sales', label: 'Sales', roles: ['admin', 'cashier'] },
  { id: 'purchases', label: 'Purchases', roles: ['admin', 'stock_clerk'] },
  { id: 'expenses', label: 'Expenses', roles: ['admin'] },
  { id: 'profit-loss', label: 'Profit & Loss', roles: ['admin'] },
  { id: 'inventory', label: 'Inventory', roles: ['admin', 'stock_clerk'] },
  { id: 'payables', label: 'Supplier Payables', roles: ['admin', 'stock_clerk'] },
  { id: 'customer-debt', label: 'Customer Credit / Debt', roles: ['admin', 'cashier'] },
];

function ReportsPage() {
  const { user, hasRole } = useAuth();
  const tabs = useMemo(
    () => ALL_TABS.filter((tab) => hasRole(...tab.roles)),
    [hasRole]
  );

  const [tab, setTab] = useState(tabs[0]?.id || 'overview');
  const [preset, setPreset] = useState('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!tabs.find((t) => t.id === tab)) {
      setTab(tabs[0]?.id || 'overview');
    }
  }, [tabs, tab]);

  const rangeParams = useMemo(() => {
    const params = { preset, page, limit: 20 };
    if (preset === 'custom') {
      params.from = from;
      params.to = to;
    }
    if (tab === 'sales' && paymentMethod) params.paymentMethod = paymentMethod;
    if (tab === 'expenses' && paymentMethod) params.paymentMethod = paymentMethod;
    if (tab === 'inventory' && stockFilter) params.stock = stockFilter;
    return params;
  }, [preset, from, to, page, paymentMethod, stockFilter, tab]);

  const loadReport = useCallback(async () => {
    if (preset === 'custom' && (!from || !to)) {
      setError('Custom range requires both from and to dates.');
      setLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');

    try {
      let result;
      switch (tab) {
        case 'sales':
          result = await fetchSalesReport(rangeParams);
          break;
        case 'purchases':
          result = await fetchPurchasesReport(rangeParams);
          break;
        case 'expenses':
          result = await fetchExpensesReport(rangeParams);
          break;
        case 'profit-loss':
          result = await fetchProfitLossReport(rangeParams);
          break;
        case 'inventory':
          result = await fetchInventoryReport(rangeParams);
          break;
        case 'payables':
          result = await fetchSupplierPayablesReport(rangeParams);
          break;
        case 'customer-debt':
          result = await fetchCustomerDebtReport(rangeParams);
          break;
        default:
          result = await fetchOverviewReport(rangeParams);
      }
      if (requestId !== requestIdRef.current) return;
      setReport(result.data);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setReport(null);
      setError(getApiErrorMessage(err, 'Could not load report'));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [tab, rangeParams, preset, from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const rangeLabel =
    report?.range?.label ||
    (preset === 'custom' && from && to ? `${from} to ${to}` : preset);

  const handlePrint = () => window.print();

  const handleExportCsv = () => {
    if (!report) return;
    const generated = new Date().toISOString().slice(0, 10);
    const baseName = `report-${tab}-${generated}.csv`;

    if (tab === 'overview') {
      downloadCsv(
        baseName,
        ['Metric', 'Value', 'Period'],
        [
          ['Sales revenue', report.sales?.revenue ?? '', rangeLabel],
          ['Sales transactions', report.sales?.transactionCount ?? '', rangeLabel],
          ['Received purchases', report.purchases?.receivedTotal ?? '', rangeLabel],
          ['Operating expenses', report.expenses?.total ?? '', rangeLabel],
          [
            'Supplier outstanding',
            report.supplierPayables?.totalOutstanding ?? '',
            'Current',
          ],
          ['Active products', report.inventory?.activeProducts ?? '', 'Current'],
          ['Low stock', report.inventory?.lowStockCount ?? '', 'Current'],
          ['Out of stock', report.inventory?.outOfStockCount ?? '', 'Current'],
          [
            'Gross profit',
            report.profitLoss?.grossProfit?.available
              ? report.profitLoss.grossProfit.value
              : '',
            rangeLabel,
          ],
          [
            'Net profit',
            report.profitLoss?.netProfit?.available
              ? report.profitLoss.netProfit.value
              : '',
            rangeLabel,
          ],
        ]
      );
      return;
    }

    if (tab === 'sales') {
      downloadCsv(
        baseName,
        ['Sale number', 'Date', 'Total AFN', 'Payment method', 'Cashier', 'Items'],
        (report.sales || []).map((s) => [
          s.saleNumber,
          s.soldAt,
          s.total,
          s.paymentMethod,
          s.cashierName,
          s.itemCount,
        ])
      );
      return;
    }

    if (tab === 'purchases') {
      downloadCsv(
        baseName,
        [
          'Purchase number',
          'Received at',
          'Supplier',
          'Total AFN',
          'Amount paid',
          'Outstanding',
          'Payment status',
        ],
        (report.purchases || []).map((p) => [
          p.purchaseNumber,
          p.receivedAt,
          p.supplierName,
          p.total,
          p.amountPaid,
          p.outstandingBalance,
          p.paymentStatus,
        ])
      );
      return;
    }

    if (tab === 'expenses') {
      downloadCsv(
        baseName,
        [
          'Expense number',
          'Date',
          'Category',
          'Description',
          'Amount AFN',
          'Payment method',
          'Recorded by',
        ],
        (report.expenses || []).map((e) => [
          e.expenseNumber,
          e.expenseDate,
          e.category,
          e.description,
          e.amount,
          e.paymentMethod,
          e.createdByName,
        ])
      );
      return;
    }

    if (tab === 'profit-loss') {
      downloadCsv(
        baseName,
        ['Metric', 'Value AFN', 'Notes'],
        [
          ['Sales revenue', report.salesRevenue, ''],
          [
            'COGS',
            report.cogs?.available ? report.cogs.value : '',
            report.note,
          ],
          [
            'Gross profit',
            report.grossProfit?.available ? report.grossProfit.value : '',
            report.note,
          ],
          ['Operating expenses', report.operatingExpenses, ''],
          [
            'Net profit',
            report.netProfit?.available ? report.netProfit.value : '',
            report.note,
          ],
        ]
      );
      return;
    }

    if (tab === 'inventory') {
      downloadCsv(
        baseName,
        [
          'Product',
          'Category',
          'Stock',
          'Reorder threshold',
          'Purchase price',
          'Estimated value',
        ],
        (report.products || []).map((p) => [
          p.productName,
          p.categoryName,
          p.stockQuantity,
          p.minStockThreshold,
          p.purchasePrice,
          p.estimatedValue,
        ])
      );
      return;
    }

    if (tab === 'payables') {
      downloadCsv(
        baseName,
        [
          'Purchase number',
          'Supplier',
          'Purchase date',
          'Original total',
          'Amount paid',
          'Outstanding',
          'Payment status',
        ],
        (report.purchases || []).map((p) => [
          p.purchaseNumber,
          p.supplierName,
          p.purchaseDate,
          p.total,
          p.amountPaid,
          p.outstandingBalance,
          p.paymentStatus,
        ])
      );
      return;
    }

    if (tab === 'customer-debt') {
      if (report.available === false) {
        downloadCsv(baseName, ['Status', 'Reason'], [
          ['Unavailable', report.reason || ''],
        ]);
        return;
      }
      downloadCsv(
        baseName,
        [
          'Customer',
          'Phone',
          'Total credit',
          'Amount paid',
          'Outstanding',
          'Sale count',
          'Status',
        ],
        (report.byCustomer || []).map((c) => [
          c.customerName,
          c.customerPhone,
          c.totalCredit,
          c.amountPaid,
          c.outstandingBalance,
          c.saleCount,
          c.paymentStatus,
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 print:block">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-[var(--app-text)] sm:text-2xl print:text-slate-900">
            <FileText className="h-6 w-6 text-[var(--app-primary)] print:hidden" aria-hidden="true" />
            Reports
          </h1>
          <p className="mt-1 text-sm text-[var(--app-muted)] print:text-slate-600">
            Business analytics in AFN · {rangeLabel}
            {user?.fullName ? ` · ${user.fullName}` : ''}
          </p>
          <p className="mt-1 hidden text-xs text-slate-500 print:block">
            Generated {new Date().toLocaleString()} · Currency AFN · Timezone
            Asia/Kabul
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Tooltip content="Reload report data" side="bottom">
            <button
              type="button"
              onClick={() => loadReport()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-3 py-2 text-sm font-medium text-[var(--app-text)] transition hover:border-[#22C55E]/40 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </Tooltip>
          <Tooltip content="Export this report as CSV" side="bottom">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report || loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-3 py-2 text-sm font-medium text-[var(--app-text)] transition hover:border-[#22C55E]/40 disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              CSV
            </button>
          </Tooltip>
          <Tooltip content="Print this report" side="bottom">
            <button
              type="button"
              onClick={handlePrint}
              disabled={!report || loading}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--app-primary)] px-3 py-2 text-sm font-medium text-[var(--app-primary-fg)] transition hover:bg-[var(--app-primary-hover)] disabled:opacity-60"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print
            </button>
          </Tooltip>
        </div>
      </header>

      <div className="print:hidden">
        <label
          htmlFor="report-type"
          className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--app-muted)]"
        >
          Report type
        </label>
        <select
          id="report-type"
          value={tab}
          onChange={(e) => {
            // Clear previous report immediately so the new type never
            // renders against a mismatched data shape (e.g. overview
            // `sales` object vs sales-report `sales` array).
            setTab(e.target.value);
            setPage(1);
            setPaymentMethod('');
            setStockFilter('');
            setReport(null);
            setLoading(true);
            setError('');
          }}
          className="w-full max-w-xs rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-3 py-2 text-sm font-medium text-[var(--app-text)] outline-none focus:border-[#22C55E] focus:ring-2 focus:ring-[#22C55E]/25"
          aria-label="Select report type"
        >
          {tabs.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {tab !== 'inventory' && tab !== 'payables' && tab !== 'customer-debt' ? (
        <div className="flex flex-wrap items-end gap-3 rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)] p-3 print:hidden">
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPreset(item.id);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  preset === item.id
                    ? 'bg-[var(--app-primary)] text-[var(--app-primary-fg)]'
                    : 'text-[var(--app-muted)] hover:bg-[var(--app-skeleton)] hover:text-[var(--app-text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {preset === 'custom' ? (
            <>
              <label className="text-xs text-[var(--app-muted)]">
                From
                <input
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                  className="ml-2 rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-2 py-1.5 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/25"
                />
              </label>
              <label className="text-xs text-[var(--app-muted)]">
                To
                <input
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                  className="ml-2 rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-2 py-1.5 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/25"
                />
              </label>
            </>
          ) : null}
          {(tab === 'sales' || tab === 'expenses') && (
            <select
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-2 py-1.5 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/25"
            >
              <option value="">All payments</option>
              <option value="cash">Cash</option>
              {tab === 'expenses' ? (
                <option value="bank_transfer">Bank transfer</option>
              ) : (
                <>
                  <option value="card">Card</option>
                </>
              )}
              <option value="other">Other</option>
            </select>
          )}
        </div>
      ) : null}

      {tab === 'inventory' ? (
        <div className="flex flex-wrap gap-2 print:hidden">
          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-3 py-2 text-sm text-[var(--app-text)] outline-none focus:ring-2 focus:ring-[#22C55E]/25"
          >
            <option value="">All active stock</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
          </select>
        </div>
      ) : null}

      {error ? (
        <Alert type="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={loadReport}
              className="text-xs font-semibold underline print:hidden"
            >
              Retry
            </button>
          </div>
        </Alert>
      ) : null}

      <div className="report-print-area space-y-5">
        {tab === 'overview' && (
          <OverviewPanel report={report} loading={loading} />
        )}
        {tab === 'sales' && (
          <SalesPanel
            report={report}
            loading={loading}
            page={page}
            onPageChange={setPage}
          />
        )}
        {tab === 'purchases' && (
          <PurchasesPanel
            report={report}
            loading={loading}
            page={page}
            onPageChange={setPage}
          />
        )}
        {tab === 'expenses' && (
          <ExpensesPanel
            report={report}
            loading={loading}
            page={page}
            onPageChange={setPage}
          />
        )}
        {tab === 'profit-loss' && (
          <ProfitLossPanel report={report} loading={loading} />
        )}
        {tab === 'inventory' && (
          <InventoryPanel
            report={report}
            loading={loading}
            page={page}
            onPageChange={setPage}
          />
        )}
        {tab === 'payables' && (
          <PayablesPanel
            report={report}
            loading={loading}
            page={page}
            onPageChange={setPage}
          />
        )}
        {tab === 'customer-debt' && (
          <CustomerDebtPanel report={report} loading={loading} />
        )}
      </div>
    </div>
  );
}

function OverviewPanel({ report, loading }) {
  if (loading) return <div className="h-40 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No overview report data to display.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {report.sales ? (
          <KpiCard
            label="Sales revenue"
            value={formatAfn(report.sales.revenue)}
            hint={`${report.sales.transactionCount} transactions`}
          />
        ) : null}
        {report.purchases ? (
          <KpiCard
            label="Received purchases"
            value={formatAfn(report.purchases.receivedTotal)}
            hint={`${report.purchases.receivedCount} received`}
          />
        ) : null}
        {report.expenses ? (
          <KpiCard
            label="Operating expenses"
            value={formatAfn(report.expenses.total)}
            hint={`${report.expenses.count} expense(s)`}
            accent="warning"
          />
        ) : null}
        {report.supplierPayables ? (
          <KpiCard
            label="Supplier outstanding"
            value={formatAfn(report.supplierPayables.totalOutstanding)}
            hint={`${report.supplierPayables.purchaseCount} open purchase(s)`}
          />
        ) : null}
        {report.customerDebt?.available ? (
          <KpiCard
            label="Customer outstanding debt"
            value={formatAfn(report.customerDebt.totalOutstanding)}
            hint={`${report.customerDebt.openSaleCount || 0} open credit sale(s)`}
            accent="warning"
          />
        ) : null}
      </div>
      <Alert type="info">
        Gross profit is sales revenue minus the purchase cost saved on each sale.
        Customer outstanding debt is not counted as cash collected — see the
        Customer Credit / Debt tab for detail.
      </Alert>
    </div>
  );
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function SalesPanel({ report, loading, page, onPageChange }) {
  if (loading) return <div className="h-56 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || !report.summary) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No sales report data to display.
      </p>
    );
  }
  const s = report.summary || {};
  const salesRows = asArray(report.sales);
  const byPayment = asArray(report.byPaymentMethod);
  const byCategory = asArray(report.byCategory);
  const topProducts = asArray(report.topProducts);
  const byDay = asArray(report.byDay);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Revenue" value={formatAfn(s.revenue)} />
        <KpiCard label="Transactions" value={String(s.transactionCount ?? 0)} />
        <KpiCard label="Products sold" value={String(s.quantitySold ?? 0)} />
        <KpiCard label="Avg transaction" value={formatAfn(s.averageTransaction)} />
      </div>
      <Section title="Sales by day">
        <SalesTrendChart series={byDay} loading={false} />
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="By payment method">
          <SimpleRows
            rows={byPayment.map((r) => ({
              label: r.paymentMethod,
              value: `${formatAfn(r.revenue)} · ${r.count}`,
            }))}
            empty="No payment method data."
          />
        </Section>
        <Section title="By category">
          <CategoryDoughnutChart
            categories={byCategory.map((c) => ({
              categoryName:
                typeof c.categoryName === 'string'
                  ? c.categoryName
                  : 'Uncategorized',
              revenue: c.revenue,
              percentage:
                s.revenue > 0
                  ? Math.round((c.revenue / s.revenue) * 1000) / 10
                  : 0,
            }))}
            totalRevenue={s.revenue || 0}
            loading={false}
          />
        </Section>
      </div>
      <Section title="Best-selling products">
        <SimpleRows
          rows={topProducts.map((p, i) => ({
            label: `${i + 1}. ${p.productName}`,
            value: `Qty ${p.quantitySold} · ${formatAfn(p.revenue)}`,
          }))}
          empty="No product sales in this period."
        />
      </Section>
      <Section title="Sales detail">
        <DetailTable
          columns={['Sale #', 'Date', 'Total', 'Payment', 'Cashier']}
          rows={salesRows.map((row) => [
            row.saleNumber,
            formatDateTime(row.soldAt),
            formatAfn(row.total),
            row.paymentMethod,
            row.cashierName,
          ])}
          empty="No completed sales in this period."
        />
        <Pagination
          page={report.meta?.page || page}
          totalPages={report.meta?.totalPages || 1}
          total={report.meta?.total}
          onPageChange={onPageChange}
        />
      </Section>
    </div>
  );
}

function PurchasesPanel({ report, loading, page, onPageChange }) {
  if (loading) return <div className="h-56 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || !report.summary) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No purchase report data to display.
      </p>
    );
  }
  const s = report.summary || {};
  const purchases = asArray(report.purchases);
  const bySupplier = asArray(report.bySupplier);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Received total" value={formatAfn(s.receivedTotal)} />
        <KpiCard label="Received count" value={String(s.receivedCount ?? 0)} />
        <KpiCard label="Amount paid (on those POs)" value={formatAfn(s.amountPaid)} />
        <KpiCard label="Outstanding (on those POs)" value={formatAfn(s.outstandingBalance)} />
      </div>
      {s.note ? <Alert type="info">{s.note}</Alert> : null}
      <Section title="By supplier">
        <SimpleRows
          rows={bySupplier.map((r) => ({
            label: r.supplierName,
            value: `${formatAfn(r.receivedTotal)} · due ${formatAfn(r.outstandingBalance)}`,
          }))}
          empty="No received purchases in this period."
        />
      </Section>
      <Section title="Purchase detail">
        <DetailTable
          columns={['PO #', 'Received', 'Supplier', 'Total', 'Paid', 'Due', 'Status']}
          rows={purchases.map((p) => [
            p.purchaseNumber,
            formatDateTime(p.receivedAt),
            p.supplierName,
            formatAfn(p.total),
            formatAfn(p.amountPaid),
            formatAfn(p.outstandingBalance),
            p.paymentStatus,
          ])}
          empty="No received purchases in this period."
        />
        <Pagination
          page={report.meta?.page || page}
          totalPages={report.meta?.totalPages || 1}
          total={report.meta?.total}
          onPageChange={onPageChange}
        />
      </Section>
    </div>
  );
}

function ExpensesPanel({ report, loading, page, onPageChange }) {
  if (loading) return <div className="h-56 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || !report.summary) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No expense report data to display.
      </p>
    );
  }
  const s = report.summary || {};
  const expenses = asArray(report.expenses);
  const byCategory = asArray(report.byCategory);
  const byPayment = asArray(report.byPaymentMethod);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard label="Operating expenses" value={formatAfn(s.total)} />
        <KpiCard label="Expense count" value={String(s.count ?? 0)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="By category">
          <SimpleRows
            rows={byCategory.map((r) => ({
              label: r.category,
              value: `${formatAfn(r.total)} · ${r.count}`,
            }))}
            empty="No expenses in this period."
          />
        </Section>
        <Section title="By payment method">
          <SimpleRows
            rows={byPayment.map((r) => ({
              label: r.paymentMethod,
              value: `${formatAfn(r.total)} · ${r.count}`,
            }))}
            empty="No expenses in this period."
          />
        </Section>
      </div>
      <Section title="Expense detail">
        <DetailTable
          columns={['Expense #', 'Date', 'Category', 'Description', 'Amount', 'Payment', 'By']}
          rows={expenses.map((e) => [
            e.expenseNumber,
            formatDate(e.expenseDate),
            e.category,
            e.description || '—',
            formatAfn(e.amount),
            e.paymentMethod,
            e.createdByName,
          ])}
          empty="No operating expenses in this period."
        />
        <Pagination
          page={report.meta?.page || page}
          totalPages={report.meta?.totalPages || 1}
          total={report.meta?.total}
          onPageChange={onPageChange}
        />
      </Section>
    </div>
  );
}

function ProfitLossPanel({ report, loading }) {
  if (loading) return <div className="h-40 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || report.salesRevenue == null) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No profit and loss data to display.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard label="Sales revenue" value={formatAfn(report.salesRevenue)} />
        <KpiCard
          label="Gross profit"
          value={
            report.grossProfit?.available
              ? formatAfn(report.grossProfit.value)
              : 'Unavailable'
          }
          hint={
            report.cogs?.available
              ? `Cost of goods ${formatAfn(report.cogs.value)}`
              : 'Cost of goods is not available'
          }
        />
        <KpiCard
          label="Operating expenses"
          value={formatAfn(report.operatingExpenses)}
          hint={`${report.expenseCount || 0} expense(s)`}
          accent="warning"
        />
        <KpiCard
          label="Net profit"
          value={
            report.netProfit?.available
              ? formatAfn(report.netProfit.value)
              : 'Unavailable'
          }
          hint="Gross profit minus operating expenses"
        />
      </div>
      {report.note ? <Alert type="warning">{report.note}</Alert> : null}
    </div>
  );
}

function InventoryPanel({ report, loading, page, onPageChange }) {
  if (loading) return <div className="h-56 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || !report.summary) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No inventory report data to display.
      </p>
    );
  }
  const s = report.summary || {};
  const products = asArray(report.products);
  const movements = asArray(report.movements);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Active products" value={String(s.activeProducts ?? 0)} />
        <KpiCard label="Low stock" value={String(s.lowStockCount ?? 0)} accent="warning" />
        <KpiCard label="Out of stock" value={String(s.outOfStockCount ?? 0)} accent="warning" />
        <KpiCard
          label="Est. inventory value"
          value={formatAfn(s.estimatedInventoryValue)}
          hint={s.valuationBasis}
        />
      </div>
      <Section title="Stock detail">
        <DetailTable
          columns={['Product', 'Category', 'Stock', 'Reorder ≤', 'Est. value']}
          rows={products.map((p) => [
            p.productName,
            p.categoryName,
            p.stockQuantity,
            p.minStockThreshold,
            formatAfn(p.estimatedValue),
          ])}
          empty="No products match this filter."
        />
        <Pagination
          page={report.meta?.products?.page || page}
          totalPages={report.meta?.products?.totalPages || 1}
          total={report.meta?.products?.total}
          onPageChange={onPageChange}
        />
      </Section>
      <Section title="Recent inventory movements">
        <DetailTable
          columns={['When', 'Product', 'Type', 'Change', 'Result', 'Reason']}
          rows={movements.map((m) => [
            formatDateTime(m.createdAt),
            m.productName,
            m.type,
            m.quantityChange,
            m.resultingStock,
            m.reason || '—',
          ])}
          empty="No inventory movements found."
        />
      </Section>
    </div>
  );
}

function PayablesPanel({ report, loading, page, onPageChange }) {
  if (loading) return <div className="h-56 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || !report.summary) {
    return (
      <p className="py-10 text-center text-sm text-[var(--app-muted)]">
        No supplier payables data to display.
      </p>
    );
  }
  const s = report.summary || {};
  const purchases = asArray(report.purchases);
  const bySupplier = asArray(report.bySupplier);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Total outstanding" value={formatAfn(s.totalOutstanding)} />
        <KpiCard label="Original purchase total" value={formatAfn(s.originalTotal)} />
        <KpiCard label="Amount paid" value={formatAfn(s.amountPaid)} />
        <KpiCard label="Open purchases" value={String(s.purchaseCount ?? 0)} />
      </div>
      {s.note ? <Alert type="info">{s.note}</Alert> : null}
      <Section title="Outstanding by supplier">
        <SimpleRows
          rows={bySupplier.map((r) => ({
            label: r.supplierName,
            value: formatAfn(r.totalOutstanding),
          }))}
          empty="No outstanding supplier balances."
        />
      </Section>
      <Section title="Payable detail">
        <DetailTable
          columns={['PO #', 'Supplier', 'Date', 'Total', 'Paid', 'Due', 'Status']}
          rows={purchases.map((p) => [
            p.purchaseNumber,
            p.supplierName,
            formatDate(p.purchaseDate),
            formatAfn(p.total),
            formatAfn(p.amountPaid),
            formatAfn(p.outstandingBalance),
            p.paymentStatus,
          ])}
          empty="No outstanding payables."
        />
        <Pagination
          page={report.meta?.page || page}
          totalPages={report.meta?.totalPages || 1}
          total={report.meta?.total}
          onPageChange={onPageChange}
        />
      </Section>
    </div>
  );
}

function CustomerDebtPanel({ report, loading }) {
  if (loading) return <div className="h-56 animate-pulse rounded-[12px] bg-[var(--app-skeleton)]" />;
  if (!report || report.available === false) {
    return (
      <Alert type="warning">
        {report?.reason ||
          'Customer debt reporting is unavailable.'}
      </Alert>
    );
  }
  const s = report.summary || {};
  const byCustomer = asArray(report.byCustomer);
  const debts = asArray(report.debts);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label="Outstanding (range)"
          value={formatAfn(s.totalOutstandingDebt)}
          hint="Open balances from credit sales in range"
          accent="warning"
        />
        <KpiCard
          label="Live outstanding debt"
          value={formatAfn(s.liveOutstandingDebt)}
          hint="All open credit balances today"
        />
        <KpiCard
          label="Total credit sales"
          value={formatAfn(s.totalCreditSales)}
          hint="Purchase value on account (not cash)"
        />
        <KpiCard
          label="Repayments collected"
          value={formatAfn(s.totalRepaymentsCollected)}
          hint="Initial deposits + repayments"
        />
        <KpiCard label="Unpaid balances" value={formatAfn(s.unpaidBalances)} />
        <KpiCard
          label="Partially paid"
          value={formatAfn(s.partiallyPaidBalances)}
        />
        <KpiCard
          label="Overdue balances"
          value={formatAfn(s.overdueBalances)}
          accent={s.overdueBalances ? 'warning' : 'default'}
        />
      </div>
      {s.note ? <Alert type="info">{s.note}</Alert> : null}
      <Section title="Customer-wise debt summary">
        <DetailTable
          columns={[
            'Customer',
            'Phone',
            'Credit sales',
            'Paid',
            'Outstanding',
            'Sales',
            'Status',
          ]}
          rows={byCustomer.map((c) => [
            c.customerName,
            c.customerPhone,
            formatAfn(c.totalCredit),
            formatAfn(c.amountPaid),
            formatAfn(c.outstandingBalance),
            String(c.saleCount ?? 0),
            c.paymentStatus,
          ])}
          empty="No customer credit activity in this range."
        />
      </Section>
      <Section title="Open credit sales">
        <DetailTable
          columns={[
            'Sale #',
            'Customer',
            'Date',
            'Total',
            'Paid',
            'Outstanding',
            'Due',
            'Status',
          ]}
          rows={debts.map((d) => [
            d.saleNumber,
            d.customerName,
            formatDateTime(d.soldAt),
            formatAfn(d.total),
            formatAfn(d.amountPaid),
            formatAfn(d.outstandingBalance),
            d.dueDate ? formatDate(d.dueDate) : '—',
            d.creditStatus,
          ])}
          empty="No open credit sales in this range."
        />
      </Section>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)] p-4 sm:p-5 print:border-slate-200 print:bg-white print:shadow-sm">
      <h2 className="mb-4 text-base font-semibold text-[var(--app-text)] print:text-slate-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SimpleRows({ rows, empty }) {
  const list = asArray(rows);
  if (!list.length) {
    return (
      <p className="py-6 text-center text-sm text-[var(--app-muted)] print:text-slate-500">
        {empty}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-[var(--app-border)] print:divide-slate-100">
      {list.map((row) => (
        <li
          key={row.label}
          className="flex items-center justify-between gap-3 py-2 text-sm"
        >
          <span className="truncate text-[var(--app-muted)] print:text-slate-700">
            {row.label}
          </span>
          <span className="shrink-0 font-medium text-[var(--app-text)] print:text-slate-900">
            {row.value}
          </span>
        </li>
      ))}
    </ul>
  );
}

function DetailTable({ columns, rows, empty }) {
  const list = asArray(rows);
  if (!list.length) {
    return (
      <p className="py-6 text-center text-sm text-[var(--app-muted)] print:text-slate-500">
        {empty}
      </p>
    );
  }
  return (
    <div className="app-scroll-dark overflow-x-auto print:overflow-visible">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-[var(--app-border)] text-xs uppercase tracking-wide text-[var(--app-muted)] print:border-slate-200 print:text-slate-500">
          <tr>
            {columns.map((col) => (
              <th key={col} className="px-3 py-2 font-medium">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--app-border)] print:divide-slate-100">
          {list.map((row, idx) => (
            <tr key={idx}>
              {asArray(row).map((cell, cellIdx) => (
                <td
                  key={cellIdx}
                  className="px-3 py-2 text-[var(--app-text)] print:text-slate-700"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default ReportsPage;
