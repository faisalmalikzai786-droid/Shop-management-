import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Boxes,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FileText,
  FolderTree,
  History,
  Home,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Search,
  Settings,
  Sun,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import Tooltip from '../components/Tooltip';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const SIDEBAR_COLLAPSE_KEY = 'sms_sidebar_collapsed';
const SIDEBAR_EXPANDED_W = 272;
const SIDEBAR_COLLAPSED_W = 80;
const CLOCK_TICK_MS = 30 * 1000;

/* Palette
 * bg #1B242B | sidebar #202A32 | surface #28343D | border #37434C
 * accent #22C55E | text #F8FAFC | secondary #A3AFB8 | warning #F59E0B
 */

const roleLabel = (role) => {
  if (role === 'admin') return 'Admin';
  if (role === 'cashier') return 'Cashier';
  if (role === 'stock_clerk') return 'Stock Clerk';
  return role;
};

const formatHeaderDate = (date) =>
  date.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

const formatHeaderTime = (date) =>
  date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });

const getInitials = (name) =>
  (name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

const readCollapsedPref = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
};

function AppLayout() {
  const { user, isAdmin, hasRole, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsedPref);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const profileRef = useRef(null);
  const notificationsRef = useRef(null);

  const canSell = hasRole('admin', 'cashier');
  const canInventory = hasRole('admin', 'stock_clerk');
  const sidebarWidth = collapsed ? SIDEBAR_COLLAPSED_W : SIDEBAR_EXPANDED_W;

  const navSections = useMemo(() => {
    const sections = [
      {
        id: 'overview',
        label: 'Overview',
        items: [
          { to: '/', label: 'Dashboard', icon: Home, end: true },
          { to: '/reports', label: 'Reports', icon: FileText },
          ...(isAdmin
            ? [
                {
                  to: '/history',
                  label: 'History & Audit Logs',
                  icon: History,
                },
              ]
            : []),
        ],
      },
    ];

    if (canSell) {
      sections.push({
        id: 'sales',
        label: 'Sales',
        items: [
          { to: '/pos', label: 'POS', icon: ShoppingCart },
          { to: '/sales', label: 'Sales', icon: Receipt },
          {
            to: '/customer-credit',
            label: 'Customer Credit',
            icon: CreditCard,
          },
        ],
      });
    }

    const catalogItems = [
      { to: '/products', label: 'Products', icon: Package },
    ];
    if (canInventory) {
      catalogItems.push({
        to: '/inventory',
        label: 'Inventory',
        icon: Boxes,
      });
    }
    catalogItems.push({
      to: '/categories',
      label: 'Categories',
      icon: FolderTree,
    });
    if (canInventory) {
      catalogItems.push({
        to: '/purchases',
        label: 'Purchases',
        icon: ClipboardList,
      });
      catalogItems.push({
        to: '/suppliers',
        label: 'Suppliers',
        icon: Truck,
      });
    }
    sections.push({
      id: 'catalog',
      label: 'Catalog & Stock',
      items: catalogItems,
    });

    if (isAdmin) {
      sections.push({
        id: 'admin',
        label: 'Administration',
        items: [
          { to: '/expenses', label: 'Expenses', icon: Wallet },
          { to: '/users', label: 'Users', icon: Users },
          { to: '/settings', label: 'Settings', icon: Settings },
        ],
      });
    }

    return sections;
  }, [canSell, canInventory, isAdmin]);


  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
    setNotificationsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [collapsed]);

  // Live date + time, refreshed every 30 seconds.
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (!profileRef.current?.contains(event.target)) {
        setProfileOpen(false);
      }
      if (!notificationsRef.current?.contains(event.target)) {
        setNotificationsOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setNotificationsOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const requestLogout = () => {
    setProfileOpen(false);
    setMobileOpen(false);
    setLogoutConfirmOpen(true);
  };

  const applyLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      await logout();
      setSearchQuery('');
      setLogoutConfirmOpen(false);
      navigate('/login', { replace: true });
    } finally {
      setLogoutBusy(false);
    }
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      navigate('/products');
      return;
    }
    navigate(`/products?search=${encodeURIComponent(q)}`);
  };

  const renderNav = ({ iconOnly = false, onNavigate } = {}) => (
    <nav
      aria-label="Main"
      className="sidebar-scroll flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-3 py-3"
    >
      {navSections.map((section) => (
        <div key={section.id}>
          {!iconOnly ? (
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--app-muted)]/70">
              {section.label}
            </p>
          ) : (
            <div
              className="mx-auto mb-2 h-px w-8 bg-[var(--app-border)]"
              aria-hidden="true"
              title={section.label}
            />
          )}
          <div className="space-y-1">
            {section.items.map((item) => {
              const Icon = item.icon;
              const link = (
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    [
                      'group relative flex items-center rounded-lg text-sm font-medium transition-all duration-200',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-primary)]/60',
                      iconOnly
                        ? 'justify-center px-2 py-2.5'
                        : 'gap-3 px-3 py-2.5',
                      isActive
                        ? 'bg-[var(--app-nav-active-bg)] text-[var(--app-nav-active-text)]'
                        : 'text-[var(--app-muted)] hover:bg-[var(--app-nav-hover)] hover:text-[var(--app-text)]',
                    ].join(' ')
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        aria-hidden="true"
                        className={[
                          'absolute left-0 top-1/2 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--app-primary)] transition-all duration-200',
                          isActive ? 'h-6 opacity-100' : 'h-0 opacity-0',
                        ].join(' ')}
                      />
                      <Icon
                        className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-105"
                        aria-hidden="true"
                      />
                      {!iconOnly ? (
                        <span className="truncate">{item.label}</span>
                      ) : (
                        <span className="sr-only">{item.label}</span>
                      )}
                    </>
                  )}
                </NavLink>
              );

              return (
                <Tooltip
                  key={item.to}
                  content={item.label}
                  side="right"
                  disabled={!iconOnly}
                >
                  {link}
                </Tooltip>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  const renderBrand = ({ iconOnly = false, showClose = false } = {}) => (
    <div
      className={[
        'flex h-16 shrink-0 items-center border-b border-[var(--app-border)] px-3',
        iconOnly ? 'justify-center' : 'gap-3',
      ].join(' ')}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--app-primary)] text-[var(--app-primary-fg)] shadow-sm">
        <Store className="h-5 w-5" aria-hidden="true" />
      </div>
      {!iconOnly ? (
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold tracking-tight text-[var(--app-text)]">
            Supermarket
          </p>
          <p className="truncate text-xs text-[var(--app-muted)]">
            Management System
          </p>
        </div>
      ) : null}
      {showClose ? (
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-2 text-[var(--app-muted)] transition hover:bg-[var(--app-nav-hover)] hover:text-[var(--app-text)]"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      ) : null}
    </div>
  );

  const headerIconBtn =
    'relative flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-[var(--app-muted)] transition-colors duration-200 hover:border-[var(--app-border)] hover:bg-[var(--app-nav-hover)] hover:text-[var(--app-text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-primary)]/60';

  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text)] lg:flex">
      {/* Desktop sidebar */}
      <aside
        className="fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-[var(--app-border)] bg-[var(--app-sidebar)] text-[var(--app-text)] transition-[width] duration-300 ease-out print:hidden lg:flex"
        style={{ width: sidebarWidth }}
        aria-label="Application sidebar"
      >
        {renderBrand({ iconOnly: collapsed })}
        {renderNav({ iconOnly: collapsed })}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 print:hidden lg:hidden">
          <button
            type="button"
            className="absolute inset-0 backdrop-blur-[1px]"
            style={{ background: 'var(--app-overlay)' }}
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[min(288px,86vw)] flex-col border-r border-[var(--app-border)] bg-[var(--app-sidebar)] text-[var(--app-text)] shadow-[var(--app-shadow-lg)]">
            {renderBrand({ showClose: true })}
            {renderNav({ onNavigate: () => setMobileOpen(false) })}
          </aside>
        </div>
      ) : null}

      <div
        className="flex min-h-screen min-w-0 flex-1 flex-col transition-[padding-left] duration-300 ease-out lg:pl-[var(--app-sidebar-w)]"
        style={{ ['--app-sidebar-w']: `${sidebarWidth}px` }}
      >
        <header className="sticky top-0 z-20 h-16 border-b border-[var(--app-border)] bg-[var(--app-header)]/95 backdrop-blur print:hidden">
          <div className="flex h-full items-center gap-2 px-4 sm:gap-3 sm:px-6">
            {/* Mobile menu */}
            <Tooltip content="Open navigation" side="bottom">
              <button
                type="button"
                className={`${headerIconBtn} lg:hidden`}
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </Tooltip>

            {/* Desktop collapse toggle */}
            <Tooltip
              content={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              side="bottom"
            >
              <button
                type="button"
                className={`${headerIconBtn} hidden lg:inline-flex`}
                onClick={() => setCollapsed((value) => !value)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-pressed={collapsed}
              >
                {collapsed ? (
                  <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </Tooltip>

            {/* Global product search */}
            <form
              onSubmit={handleSearchSubmit}
              className="relative min-w-0 max-w-md flex-1"
              role="search"
            >
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-muted)]"
                aria-hidden="true"
              />
              <Tooltip content="Search products by name or barcode" side="bottom">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products…"
                  aria-label="Search products by name or barcode"
                  className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-input)] py-2 pl-9 pr-3 text-sm text-[var(--app-text)] outline-none transition-colors placeholder:text-[var(--app-muted)]/70 hover:border-[var(--app-border-strong)] focus:border-[var(--app-primary)] focus:ring-2 focus:ring-[var(--app-focus-ring)]"
                />
              </Tooltip>
            </form>

            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              {/* Live date & time */}
              <div
                className="hidden flex-col items-end pr-2 leading-tight md:flex"
                aria-live="off"
              >
                <time
                  dateTime={now.toISOString()}
                  className="text-sm font-medium tabular-nums text-[var(--app-text)]"
                >
                  {formatHeaderTime(now)}
                </time>
                <span className="text-xs text-[var(--app-muted)]">
                  {formatHeaderDate(now)}
                </span>
              </div>

              {/* Theme toggle */}
              <Tooltip
                content={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                side="bottom"
              >
                <button
                  type="button"
                  onClick={toggleTheme}
                  className={headerIconBtn}
                  aria-label={
                    theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
                  }
                  aria-pressed={theme === 'light'}
                >
                  {theme === 'dark' ? (
                    <Sun className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Moon className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </Tooltip>

              {/* Notifications */}
              <div className="relative" ref={notificationsRef}>
                <Tooltip content="Notifications" side="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setNotificationsOpen((open) => !open);
                      setProfileOpen(false);
                    }}
                    className={headerIconBtn}
                    aria-label="Notifications"
                    aria-expanded={notificationsOpen}
                    aria-haspopup="menu"
                  >
                    <Bell className="h-5 w-5" aria-hidden="true" />
                  </button>
                </Tooltip>

                {notificationsOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-card)] shadow-[var(--app-shadow-lg)]"
                  >
                    <div className="border-b border-[var(--app-border)] px-4 py-3">
                      <p className="text-sm font-semibold text-[var(--app-text)]">
                        Notifications
                      </p>
                    </div>
                    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--app-bg)] text-[var(--app-muted)]">
                        <Bell className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <p className="text-sm text-[var(--app-muted)]">
                        No new notifications
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Settings (admin only) */}
              {isAdmin ? (
                <Tooltip content="Settings" side="bottom">
                  <Link
                    to="/settings"
                    className={headerIconBtn}
                    aria-label="Settings"
                  >
                    <Settings className="h-5 w-5" aria-hidden="true" />
                  </Link>
                </Tooltip>
              ) : null}

              {/* Profile */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((open) => !open);
                    setNotificationsOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-card)] px-2 py-1.5 text-left transition-colors duration-200 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-nav-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-primary)]/60"
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--app-primary-soft)] text-xs font-semibold text-[var(--app-primary)] ring-1 ring-[var(--app-primary)]/30">
                    {getInitials(user?.fullName)}
                  </span>
                  <span className="hidden min-w-0 sm:block">
                    <span className="block max-w-[140px] truncate text-sm font-medium text-[var(--app-text)]">
                      {user?.fullName}
                    </span>
                    <span className="block truncate text-xs text-[var(--app-role)]">
                      {roleLabel(user?.role)}
                    </span>
                  </span>
                  <ChevronDown
                    className={[
                      'hidden h-4 w-4 text-[var(--app-muted)] transition-transform duration-200 sm:block',
                      profileOpen ? 'rotate-180' : '',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                </button>

                {profileOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-52 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-card)] py-1 shadow-[var(--app-shadow-lg)]"
                  >
                    <div className="border-b border-[var(--app-border)] px-3 py-2.5">
                      <p className="truncate text-sm font-medium text-[var(--app-text)]">
                        {user?.fullName}
                      </p>
                      <p className="truncate text-xs text-[var(--app-muted)]">
                        @{user?.username}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--app-role)]">
                        {roleLabel(user?.role)}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={requestLogout}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-sm text-[var(--app-text)] transition-colors hover:bg-[var(--app-warning-soft)] hover:text-[var(--app-warning)] focus:outline-none focus-visible:bg-[var(--app-warning-soft)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-primary)]"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Logout
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 bg-[var(--app-bg)] px-4 py-6 sm:px-6 print:max-w-none print:bg-white print:px-0 print:py-0">
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Log out?"
        message="You will need to sign in again to use the supermarket system. No shop data will be deleted."
        confirmLabel="Logout"
        cancelLabel="Stay signed in"
        busy={logoutBusy}
        onConfirm={applyLogout}
        onCancel={() => {
          if (!logoutBusy) setLogoutConfirmOpen(false);
        }}
      />
    </div>
  );
}

export default AppLayout;
