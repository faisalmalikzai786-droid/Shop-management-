import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Banknote,
  CircleDollarSign,
  ClipboardList,
  CreditCard,
  Package,
  PackageMinus,
  PackageX,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  fetchDashboardSummary,
  fetchRecentActivity,
  fetchSalesByCategory,
  fetchSalesTrend,
  fetchTopProducts,
} from '../api/dashboard';
import CategoryDoughnutChart from '../components/CategoryDoughnutChart';
import KpiCard from '../components/KpiCard';
import SalesTrendChart from '../components/SalesTrendChart';
import Alert from '../components/Alert';
import Tooltip from '../components/Tooltip';
import { useAuth } from '../context/AuthContext';
import { formatAfn, formatDateTime, getApiErrorMessage } from '../utils/format';

const formatTodayLabel = (isoDate) => {
  if (!isoDate) return new Date().toLocaleDateString();
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

const paymentStatusLabel = (sale) => {
  if (sale.paymentMethod === 'credit') {
    if (sale.creditStatus === 'paid') return 'Paid';
    if (sale.creditStatus === 'partial') return 'Partial';
    if (sale.creditStatus === 'overdue') return 'Overdue';
    return 'Unpaid';
  }
  return 'Paid';
};

const paymentStatusClass = (sale) => {
  if (sale.paymentMethod !== 'credit') {
    return 'bg-[var(--app-primary-soft)] text-[var(--app-primary)]';
  }
  if (sale.creditStatus === 'paid') return 'bg-[var(--app-primary-soft)] text-[var(--app-primary)]';
  if (sale.creditStatus === 'partial') return 'bg-[#F59E0B]/15 text-[var(--app-warning)]';
  if (sale.creditStatus === 'overdue') return 'bg-[#EF4444]/15 text-[#EF4444]';
  return 'bg-[#F59E0B]/15 text-[var(--app-warning)]';
};

function Panel({ title, children, action }) {
  return (
    <section className="rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[var(--app-text)]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function RangeToggle({ range, onChange }) {
  return (
    <div className="flex rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] p-0.5 text-xs">
      {['7d', '30d'].map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={`rounded-md px-2.5 py-1.5 font-medium transition ${
            range === option
              ? 'bg-[var(--app-primary)] text-white'
              : 'text-[var(--app-muted)] hover:bg-[var(--app-skeleton)] hover:text-[var(--app-text)]'
          }`}
        >
          {option === '7d' ? '7 days' : '30 days'}
        </button>
      ))}
    </div>
  );
}

function HomePage() {
  const { user, hasRole, isAdmin } = useAuth();
  const canSeeSales = hasRole('admin', 'cashier');
  const canSeeInventory = hasRole('admin', 'stock_clerk');
  const canSeePurchases = hasRole('admin', 'stock_clerk');
  const canSeeExpenses = isAdmin;

  const [range, setRange] = useState('7d');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  const [trend, setTrend] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [categorySales, setCategorySales] = useState({
    categories: [],
    totalRevenue: 0,
  });
  const [activity, setActivity] = useState({
    recentSales: [],
    recentPurchases: [],
  });
  const requestIdRef = useRef(0);

  const loadDashboard = useCallback(
    async ({ soft = false } = {}) => {
      const requestId = ++requestIdRef.current;
      if (soft) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const salesPromises = canSeeSales
          ? [
              fetchSalesTrend(range),
              fetchTopProducts(range),
              fetchSalesByCategory(range),
              fetchRecentActivity(),
            ]
          : [
              Promise.resolve(null),
              Promise.resolve(null),
              Promise.resolve(null),
              fetchRecentActivity(),
            ];

        const [summaryRes, trendRes, topRes, categoryRes, activityRes] =
          await Promise.all([fetchDashboardSummary(), ...salesPromises]);

        if (requestId !== requestIdRef.current) return;

        setSummary(summaryRes.data);
        setTrend(trendRes?.data?.series || []);
        setTopProducts(topRes?.data?.products || []);
        setCategorySales({
          categories: categoryRes?.data?.categories || [],
          totalRevenue: categoryRes?.data?.totalRevenue || 0,
        });
        setActivity(
          activityRes?.data || {
            recentSales: summaryRes.data?.recentSales || [],
            recentPurchases: summaryRes.data?.recentPurchases || [],
          }
        );
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setError(getApiErrorMessage(err, 'Could not load dashboard'));
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [canSeeSales, range]
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = summary?.kpis || {};
  const grossProfit = summary?.grossProfit;
  const totalGrossProfit = summary?.totalGrossProfit;
  const netProfit = summary?.netProfit;
  const totalGrossProfitAvailable =
    canSeeSales &&
    totalGrossProfit?.available === true &&
    totalGrossProfit?.value != null;
  const grossProfitAvailable =
    canSeeSales &&
    grossProfit?.available === true &&
    grossProfit?.value != null;
  const netProfitAvailable =
    canSeeSales &&
    netProfit?.available === true &&
    netProfit?.value != null;

  const rangeRevenue = useMemo(
    () =>
      (trend || []).reduce(
        (sum, point) => sum + (Number(point.revenue) || 0),
        0
      ),
    [trend]
  );

  const lowStockCount = canSeeInventory ? kpis.lowStockCount ?? 0 : null;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--app-text)] sm:text-2xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--app-muted)]">
            Welcome{user?.fullName ? `, ${user.fullName}` : ''}.{' '}
            {formatTodayLabel(summary?.businessDate)}
            {canSeeSales && user?.role === 'cashier'
              ? ' · showing your sales only'
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tooltip content="Refresh dashboard data" side="bottom">
            <button
              type="button"
              onClick={() => loadDashboard({ soft: true })}
              disabled={loading || refreshing}
              aria-label="Refresh dashboard data"
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--app-primary)] px-3 py-2 text-sm font-medium text-white transition hover:bg-[var(--app-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing || loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </Tooltip>
        </div>
      </header>

      {error ? (
        <Alert type="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadDashboard()}
              className="text-xs font-semibold underline"
            >
              Retry
            </button>
          </div>
        </Alert>
      ) : null}

      {/* Statistic cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard
          label="Total Sales"
          value={canSeeSales ? formatAfn(kpis.todayRevenue ?? 0) : '—'}
          icon={Banknote}
          hint={
            canSeeSales
              ? `Today · ${kpis.todaySalesCount ?? 0} sale(s)`
              : 'Not available for your role'
          }
          accent={canSeeSales ? 'default' : 'muted'}
          loading={loading}
        />
        <KpiCard
          label="Total Profit"
          value={
            !canSeeSales
              ? '—'
              : totalGrossProfitAvailable
                ? formatAfn(totalGrossProfit.value)
                : 'Unavailable'
          }
          icon={CircleDollarSign}
          hint={
            !canSeeSales
              ? 'Not available for your role'
              : totalGrossProfitAvailable
                ? 'All completed sales · selling price minus cost'
                : 'Cost at sale is not stored'
          }
          accent={canSeeSales && totalGrossProfitAvailable ? 'default' : 'muted'}
          loading={loading}
        />
        <KpiCard
          label="Total Purchases"
          value={
            canSeePurchases ? formatAfn(kpis.todayPurchasesTotal ?? 0) : '—'
          }
          icon={ClipboardList}
          hint={
            canSeePurchases
              ? `Today's received · ${kpis.todayPurchasesCount ?? 0}`
              : 'Not available for your role'
          }
          accent={canSeePurchases ? 'default' : 'muted'}
          loading={loading}
        />
        <KpiCard
          label="Total Products"
          value={
            kpis.activeProductCount != null
              ? Number(kpis.activeProductCount).toLocaleString('en-US')
              : '—'
          }
          icon={Package}
          hint="Active products in catalog"
          accent="default"
          loading={loading}
        />
        <KpiCard
          label="Customer Outstanding Debt"
          value={canSeeSales ? formatAfn(kpis.customerOutstanding ?? 0) : '—'}
          icon={CreditCard}
          hint={
            canSeeSales
              ? 'Open credit balances'
              : 'Not available for your role'
          }
          accent={
            canSeeSales && Number(kpis.customerOutstanding) > 0
              ? 'warning'
              : canSeeSales
                ? 'default'
                : 'muted'
          }
          loading={loading}
        />
        <KpiCard
          label="Today's Operating Expenses"
          value={
            canSeeExpenses ? formatAfn(kpis.todayExpensesTotal ?? 0) : '—'
          }
          icon={Wallet}
          hint={
            canSeeExpenses
              ? `${kpis.todayExpensesCount ?? 0} expense(s) today`
              : 'Admin only'
          }
          accent={canSeeExpenses ? 'default' : 'muted'}
          loading={loading}
        />
      </div>

      {/* Activity panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        {canSeeSales ? (
          <Panel
            title="Recent Sales"
            action={
              <Link
                to="/sales"
                className="text-sm font-medium text-[var(--app-primary)] hover:underline"
              >
                View all
              </Link>
            }
          >
            <RecentSalesPanel
              loading={loading}
              sales={activity.recentSales || summary?.recentSales || []}
            />
          </Panel>
        ) : (
          <Panel title="Recent Sales">
            <p className="py-8 text-center text-sm text-[var(--app-muted)]">
              Sales activity is not available for your role.
            </p>
          </Panel>
        )}

        {canSeeInventory ? (
          <Panel
            title="Inventory Alerts"
            action={
              <Link
                to="/inventory"
                className="text-sm font-medium text-[var(--app-primary)] hover:underline"
              >
                Open inventory
              </Link>
            }
          >
            <InventoryAlertsPanel
              loading={loading}
              lowStockCount={lowStockCount}
              outOfStockCount={kpis.outOfStockCount}
              lowStock={summary?.inventoryAlerts?.lowStockProducts || []}
              outOfStock={summary?.inventoryAlerts?.outOfStockProducts || []}
            />
          </Panel>
        ) : (
          <Panel title="Inventory Alerts">
            <p className="py-8 text-center text-sm text-[var(--app-muted)]">
              Inventory alerts are not available for your role.
            </p>
          </Panel>
        )}
      </div>

      {/* Analytics */}
      {canSeeSales ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel
            title="Sales Overview"
            action={<RangeToggle range={range} onChange={setRange} />}
          >
            <p className="mb-3 text-xs text-[var(--app-muted)]">
              Daily revenue for the selected period · period total{' '}
              <span className="font-medium text-[var(--app-text)]">
                {loading ? '…' : formatAfn(rangeRevenue)}
              </span>
            </p>
            <SalesTrendChart series={trend} loading={loading} />
          </Panel>

          <Panel
            title="Profit Overview"
            action={<RangeToggle range={range} onChange={setRange} />}
          >
            <ProfitOverview
              loading={loading}
              rangeLabel={range === '7d' ? '7 days' : '30 days'}
              revenue={rangeRevenue}
              expensesToday={
                canSeeExpenses ? kpis.todayExpensesTotal : null
              }
              canSeeExpenses={canSeeExpenses}
              netProfitAvailable={netProfitAvailable}
              netProfitValue={netProfit?.value}
              grossProfitAvailable={grossProfitAvailable}
              grossProfitValue={grossProfit?.value}
            />
          </Panel>
        </div>
      ) : null}

      {canSeeSales ? (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <Panel title={`Top Selling Products (${range})`}>
              {loading ? (
                <div className="space-y-2">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-10 animate-pulse rounded-lg bg-[var(--app-skeleton)]"
                    />
                  ))}
                </div>
              ) : topProducts.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--app-muted)]">
                  No completed sales in this period.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--app-border)]">
                  {topProducts.map((product, index) => (
                    <li
                      key={product.productId || index}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--app-text)]">
                          <span className="mr-2 text-[var(--app-muted)]">
                            {index + 1}.
                          </span>
                          {product.productName || 'Product'}
                        </p>
                        <p className="text-xs text-[var(--app-muted)]">
                          Qty {product.quantitySold}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-medium text-[var(--app-primary)]">
                        {formatAfn(product.revenue)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          <div className="lg:col-span-2">
            <Panel title="Sales by Category">
              <CategoryDoughnutChart
                categories={categorySales.categories}
                totalRevenue={categorySales.totalRevenue}
                loading={loading}
              />
            </Panel>
          </div>
        </div>
      ) : null}

      {canSeePurchases ? (
        <Panel
          title="Recent Purchases"
          action={
            <Link
              to="/purchases"
              className="text-sm font-medium text-[var(--app-primary)] hover:underline"
            >
              View all
            </Link>
          }
        >
          <ActivityList
            loading={loading}
            empty="No purchases yet."
            rows={(activity.recentPurchases || []).map((purchase) => ({
              key: purchase._id,
              primary: purchase.purchaseNumber,
              secondary: `${purchase.supplierName || 'Supplier'} · ${formatDateTime(
                purchase.purchaseDate || purchase.createdAt
              )}`,
              amount: formatAfn(purchase.total),
              meta: purchase.paymentStatus || purchase.status,
              to: `/purchases/${purchase._id}`,
            }))}
          />
        </Panel>
      ) : null}
    </div>
  );
}

function ProfitOverview({
  loading,
  rangeLabel,
  revenue,
  expensesToday,
  canSeeExpenses,
  netProfitAvailable,
  netProfitValue,
  grossProfitAvailable,
  grossProfitValue,
}) {
  if (loading) {
    return <div className="h-56 animate-pulse rounded-lg bg-[var(--app-skeleton)]" />;
  }

  const rows = [
    {
      label: `Revenue (${rangeLabel})`,
      value: formatAfn(revenue),
      tone: 'text-[var(--app-primary)]',
    },
    {
      label: "Operating expenses (today)",
      value: canSeeExpenses
        ? formatAfn(expensesToday ?? 0)
        : 'Not available for your role',
      tone: canSeeExpenses ? 'text-[var(--app-text)]' : 'text-[var(--app-muted)]',
    },
    {
      label: 'Gross profit (today)',
      value: grossProfitAvailable
        ? formatAfn(grossProfitValue)
        : 'Unavailable',
      tone: grossProfitAvailable ? 'text-[var(--app-text)]' : 'text-[var(--app-muted)]',
      hint: grossProfitAvailable ? null : 'Cost at sale is not stored',
    },
    {
      label: 'Net profit',
      value: netProfitAvailable ? formatAfn(netProfitValue) : 'Unavailable',
      tone: netProfitAvailable ? 'text-[var(--app-primary)]' : 'text-[var(--app-muted)]',
      hint: netProfitAvailable
        ? null
        : 'Requires cost-at-sale to calculate accurately',
      emphasize: true,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-[var(--app-muted)]">
        <TrendingUp className="h-3.5 w-3.5 text-[var(--app-primary)]" aria-hidden="true" />
        Values use live API data only — nothing is estimated.
      </div>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.label}
            className={`rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]/60 px-3 py-3 ${
              row.emphasize ? 'border-[#22C55E]/25' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-[var(--app-muted)]">{row.label}</p>
                {row.hint ? (
                  <p className="mt-0.5 text-[11px] text-[var(--app-muted)]/80">
                    {row.hint}
                  </p>
                ) : null}
              </div>
              <p
                className={`shrink-0 text-sm font-semibold ${row.tone} ${
                  row.emphasize ? 'text-base' : ''
                }`}
              >
                {row.value}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecentSalesPanel({ sales, loading }) {
  if (loading) {
    return <div className="h-40 animate-pulse rounded-lg bg-[var(--app-skeleton)]" />;
  }
  if (!sales.length) {
    return (
      <p className="py-8 text-center text-sm text-[var(--app-muted)]">
        No completed sales yet.
      </p>
    );
  }

  return (
    <div className="app-scroll-dark overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--app-border)] text-xs uppercase tracking-wide text-[var(--app-muted)]">
            <th className="pb-2 pr-3 font-medium">Invoice</th>
            <th className="pb-2 pr-3 font-medium">Customer</th>
            <th className="pb-2 pr-3 font-medium">Amount</th>
            <th className="pb-2 pr-3 font-medium">Date</th>
            <th className="pb-2 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--app-border)]">
          {sales.slice(0, 8).map((sale) => (
            <tr key={sale._id} className="align-top">
              <td className="py-2.5 pr-3">
                <Link
                  to={`/sales/${sale._id}`}
                  className="font-medium text-[var(--app-text)] hover:text-[var(--app-primary)]"
                >
                  {sale.saleNumber}
                </Link>
              </td>
              <td className="py-2.5 pr-3 text-[var(--app-muted)]">
                {sale.customerName ||
                  sale.customer?.fullName ||
                  (sale.paymentMethod === 'credit' ? '—' : 'Walk-in')}
              </td>
              <td className="py-2.5 pr-3 font-medium text-[var(--app-text)]">
                {formatAfn(sale.total)}
              </td>
              <td className="py-2.5 pr-3 text-[var(--app-muted)]">
                {formatDateTime(sale.soldAt)}
              </td>
              <td className="py-2.5">
                <span
                  className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${paymentStatusClass(
                    sale
                  )}`}
                >
                  {paymentStatusLabel(sale)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InventoryAlertsPanel({
  loading,
  lowStockCount,
  outOfStockCount,
  lowStock,
  outOfStock,
}) {
  if (loading) {
    return <div className="h-40 animate-pulse rounded-lg bg-[var(--app-skeleton)]" />;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]/50 p-3">
          <div className="flex items-center gap-2 text-xs text-[var(--app-muted)]">
            <PackageMinus className="h-3.5 w-3.5 text-[var(--app-warning)]" />
            Low stock
          </div>
          <p className="mt-1 text-xl font-semibold text-[var(--app-text)]">
            {Number(lowStockCount ?? 0).toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]/50 p-3">
          <div className="flex items-center gap-2 text-xs text-[var(--app-muted)]">
            <PackageX className="h-3.5 w-3.5 text-[#EF4444]" />
            Out of stock
          </div>
          <p className="mt-1 text-xl font-semibold text-[var(--app-text)]">
            {Number(outOfStockCount ?? 0).toLocaleString('en-US')}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <AlertList
          title="Low stock"
          icon={AlertTriangle}
          empty="No low-stock products."
          items={lowStock}
          statusLabel="Low"
          statusClass="bg-[#F59E0B]/15 text-[var(--app-warning)]"
        />
        <AlertList
          title="Out of stock"
          icon={PackageX}
          empty="No out-of-stock products."
          items={outOfStock}
          statusLabel="Out"
          statusClass="bg-[#EF4444]/15 text-[#EF4444]"
        />
      </div>
    </div>
  );
}

function AlertList({ title, icon: Icon, items, empty, statusLabel, statusClass }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[var(--app-text)]">
        <Icon className="h-4 w-4 text-[var(--app-warning)]" aria-hidden="true" />
        {title}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--app-muted)]">{empty}</p>
      ) : (
        <ul className="divide-y divide-[var(--app-border)] overflow-hidden rounded-xl border border-[var(--app-border)]">
          {items.map((product) => (
            <li
              key={product._id}
              className="flex items-center justify-between gap-2 px-3 py-2"
            >
              <div className="min-w-0">
                <Link
                  to={`/products/${product._id}`}
                  className="truncate text-sm font-medium text-[var(--app-text)] hover:text-[var(--app-primary)]"
                >
                  {typeof product.name === 'object'
                    ? product.name.en
                    : product.name}
                </Link>
                <p className="text-xs text-[var(--app-muted)]">
                  Qty {product.stockQuantity}
                  {product.minStockThreshold != null
                    ? ` · reorder ≤ ${product.minStockThreshold}`
                    : ''}
                </p>
              </div>
              <span
                className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${statusClass}`}
              >
                {statusLabel}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ActivityList({ rows, loading, empty }) {
  if (loading) {
    return <div className="h-32 animate-pulse rounded-lg bg-[var(--app-skeleton)]" />;
  }
  if (!rows.length) {
    return (
      <p className="py-6 text-center text-sm text-[var(--app-muted)]">{empty}</p>
    );
  }
  return (
    <ul className="divide-y divide-[var(--app-border)]">
      {rows.map((row) => (
        <li
          key={row.key}
          className="flex items-center justify-between gap-3 py-2.5"
        >
          <div className="min-w-0">
            <Link
              to={row.to}
              className="text-sm font-medium text-[var(--app-text)] hover:text-[var(--app-primary)]"
            >
              {row.primary}
            </Link>
            <p className="truncate text-xs text-[var(--app-muted)]">{row.secondary}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-medium text-[var(--app-text)]">{row.amount}</p>
            {row.meta ? (
              <p className="text-xs capitalize text-[var(--app-muted)]">{row.meta}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default HomePage;
