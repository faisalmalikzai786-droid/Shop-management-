import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Boxes,
  BarChart3,
  Eye,
  EyeOff,
  Lock,
  Package,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Alert from '../components/Alert';
import { getApiErrorMessage } from '../utils/format';

const FEATURES = [
  { label: 'Sales Reports', icon: BarChart3 },
  { label: 'Inventory Control', icon: Boxes },
  { label: 'Product Management', icon: Package },
  { label: 'User Management', icon: Users },
  { label: 'Secure Access', icon: ShieldCheck },
];

function LoginPage() {
  const { login, isAuthenticated, bootstrapping } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const expired = searchParams.get('expired') === '1';
  const redirectTo =
    location.state?.from ||
    (searchParams.get('from')
      ? decodeURIComponent(searchParams.get('from'))
      : '/') ||
    '/';

  if (bootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#064E3B] text-sm text-emerald-100">
        Loading…
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTo === '/login' ? '/' : redirectTo} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError('Enter your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate(redirectTo === '/login' ? '/' : redirectTo, { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Login failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden text-white">
      {/* Background image + dark green overlays */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/images/login-supermarket.jpg')" }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-[#064E3B]/82"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-br from-[#064E3B]/95 via-[#064E3B]/70 to-black/75"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-16 bottom-10 opacity-[0.08] sm:-right-8 sm:bottom-16"
        aria-hidden="true"
      >
        <ShoppingCart className="h-56 w-56 text-white sm:h-72 sm:w-72" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center gap-8 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:gap-12 lg:px-8 lg:py-12">
        {/* Left — branding */}
        <section className="w-full max-w-xl lg:flex-1">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#15803D] text-white shadow-lg shadow-black/30 ring-1 ring-[#EAB308]/40">
            <Store className="h-7 w-7" aria-hidden="true" />
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.6rem] lg:leading-tight">
            Supermarket Management System
          </h1>
          <p className="mt-3 text-base font-medium tracking-[0.18em] text-[#EAB308] sm:text-lg">
            Manage • Track • Grow
          </p>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-emerald-50/85 sm:text-[0.95rem]">
            A professional workspace for daily supermarket operations — sales,
            stock, catalog, and staff access in one secure place.
          </p>

          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {FEATURES.map(({ label, icon: Icon }) => (
              <li
                key={label}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3.5 py-3 backdrop-blur-[2px]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#15803D]/90 text-[#22C55E] ring-1 ring-[#EAB308]/25">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-medium text-white">{label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Right — cream login card */}
        <section className="w-full max-w-md shrink-0 lg:w-[26.5rem]">
          <div className="auth-surface overflow-hidden rounded-2xl bg-[#FFFBEB] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.55)] ring-1 ring-black/5">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#EAB308] via-[#FACC15] to-[#EAB308]" />

            <div className="px-6 pb-7 pt-6 sm:px-8 sm:pb-8 sm:pt-7">
              <div className="mb-5 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#15803D] text-white shadow-md shadow-[#15803D]/25">
                  <ShoppingCart className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="text-2xl font-semibold text-[#064E3B]">
                  Welcome Back
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Sign in to your account
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {expired ? (
                  <Alert type="warning">
                    Your session expired. Please sign in again.
                  </Alert>
                ) : null}
                {error ? (
                  <Alert type="error" onClose={() => setError('')}>
                    {error}
                  </Alert>
                ) : null}

                <div>
                  <label
                    htmlFor="username"
                    className="mb-1 block text-sm font-medium text-[#064E3B]"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="username"
                      name="username"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#15803D] focus:ring-2 focus:ring-[#15803D]/25"
                      placeholder="e.g. admin"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1 block text-sm font-medium text-[#064E3B]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-11 text-sm text-slate-900 outline-none transition focus:border-[#15803D] focus:ring-2 focus:ring-[#15803D]/25"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#064E3B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#166534] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EAB308] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFBEB] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Signing in…' : 'Sign In'}
                </button>
              </form>

              <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[#15803D]"
                  aria-hidden="true"
                />
                Secure staff access. Accounts are created by an administrator.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default LoginPage;
