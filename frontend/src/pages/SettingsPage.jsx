import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Settings } from 'lucide-react';
import { fetchResetStatus, resetAllData } from '../api/settings';
import { setStoredAuth } from '../api/client';
import Alert from '../components/Alert';
import LoadingSpinner from '../components/LoadingSpinner';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage } from '../utils/format';

const REQUIRED_PHRASE = 'RESET ALL DATA';

function SettingsPage() {
  const { refreshUser } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [acknowledged, setAcknowledged] = useState(false);
  const [password, setPassword] = useState('');
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const submitLockRef = useRef(false);

  const loadStatus = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchResetStatus();
      setStatus(result.data);
    } catch (err) {
      setStatus(null);
      setError(getApiErrorMessage(err, 'Failed to load settings'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const phraseMatches = phrase.trim() === REQUIRED_PHRASE;
  const serverEnabled = Boolean(status?.enabled);
  const canContinueFromWarning = serverEnabled && acknowledged && !busy;
  const canConfirmFinal =
    serverEnabled &&
    acknowledged &&
    Boolean(password) &&
    phraseMatches &&
    !busy &&
    !submitLockRef.current;

  const resetDialogState = () => {
    setStep(1);
    setAcknowledged(false);
    setPassword('');
    setPhrase('');
    setDialogError('');
    submitLockRef.current = false;
  };

  const openDialog = () => {
    if (!serverEnabled || busy) return;
    resetDialogState();
    setError('');
    setSuccess('');
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (busy) return;
    setDialogOpen(false);
    resetDialogState();
  };

  const handleReset = async () => {
    if (!canConfirmFinal || submitLockRef.current) return;
    submitLockRef.current = true;
    setBusy(true);
    setError('');
    setDialogError('');
    setSuccess('');
    try {
      const result = await resetAllData({
        password,
        confirmationPhrase: phrase.trim(),
      });

      if (result.data?.accessToken) {
        setStoredAuth({
          accessToken: result.data.accessToken,
          csrfToken: result.data.csrfToken,
        });
      }

      await refreshUser();
      setDialogOpen(false);
      resetDialogState();
      setSuccess(
        `Reset completed. Backup saved at ${result.data?.backupPath || 'backups/'}. ` +
          'Business data was cleared. Your admin account remains. ' +
          'Deletion is only recoverable by restoring that backup.'
      );
      await loadStatus();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Reset failed');
      setDialogError(message);
      setError(message);
      submitLockRef.current = false;
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading settings…" />;

  const setup = status?.localSetup;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          <Settings className="h-7 w-7 text-brand-700" aria-hidden="true" />
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Administrator configuration. Destructive actions are restricted to this page.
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

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">About this shop</h2>
        <p className="mt-2 text-sm text-slate-600">
          Currency is AFN. Roles (admin, cashier, stock_clerk) are defined in application
          code and are not removed by a data reset.
        </p>
        {status?.databaseName ? (
          <p className="mt-2 text-xs text-slate-500">
            Connected database: <span className="font-medium">{status.databaseName}</span>
            {status?.nodeEnv ? (
              <>
                {' '}
                · NODE_ENV: <span className="font-medium">{status.nodeEnv}</span>
              </>
            ) : null}
          </p>
        ) : null}
      </section>

      <section
        className="rounded-xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 via-[#FFFBEB] to-amber-50 p-5 shadow-sm"
        aria-labelledby="danger-zone-heading"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700 ring-1 ring-rose-200">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="danger-zone-heading"
              className="text-lg font-semibold text-rose-900"
            >
              Danger Zone
            </h2>
            <p className="mt-1 text-sm text-rose-900/80">
              Reset All Data permanently clears shop business records after writing a
              verified local backup. Your admin login is preserved. This cannot be undone
              unless you restore that backup. The browser cannot bypass server checks.
            </p>

            {status && !status.enabled ? (
              <div className="mt-4 space-y-3">
                <Alert type="error">
                  Reset is currently disabled on the server:{' '}
                  {status.reason || 'ALLOW_DATA_RESET is not enabled.'}
                </Alert>
                {setup?.steps?.length ? (
                  <div className="rounded-lg border border-amber-300/80 bg-white/80 p-3">
                    <p className="text-sm font-semibold text-amber-900">
                      How to enable for local development (beginner steps)
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Env file: <span className="font-mono">{setup.envFilePath}</span>
                      {' · '}
                      Start command: <span className="font-mono">{setup.startCommand}</span>
                    </p>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                      {setup.steps.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ol>
                    <p className="mt-2 text-xs text-slate-500">
                      Do not put ALLOW_DATA_RESET or passwords in frontend files. Keep
                      ALLOW_PRODUCTION_DATA_RESET=false unless you have a deliberate
                      production authorization procedure.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {status?.enabled ? (
              <div className="mt-4">
                <Alert type="success">
                  Reset is enabled for this local server. Opening the dialog still requires
                  acknowledgement, typing <span className="font-mono">{REQUIRED_PHRASE}</span>,
                  and your admin password. The API re-validates all of these.
                </Alert>
              </div>
            ) : null}

            {status?.deleted?.length ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-rose-200/80 bg-white/70 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">
                    Will be deleted
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700">
                    {status.deleted.map((item) => (
                      <li key={item.key}>{item.label}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#eab308]/50 bg-white/70 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                    Will be preserved
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700">
                    {(status.preserved || []).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}

            <div className="mt-5">
              <button
                type="button"
                onClick={openDialog}
                disabled={!serverEnabled || busy}
                className="inline-flex items-center gap-2 rounded-md border border-rose-700 bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-800 disabled:cursor-not-allowed disabled:border-rose-300 disabled:bg-rose-300"
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Reset All Data
              </button>
            </div>
          </div>
        </div>
      </section>

      {dialogOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
        >
          <div className="app-scroll max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-rose-200 bg-white p-5 shadow-xl">
            <h2
              id="reset-dialog-title"
              className="flex items-center gap-2 text-lg font-semibold text-rose-900"
            >
              <AlertTriangle className="h-5 w-5 text-rose-700" aria-hidden="true" />
              {step === 1 ? 'Warning: Reset All Data' : 'Final confirmation'}
            </h2>

            {step === 1 ? (
              <>
                <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">
                  <p className="font-semibold">This is destructive and not casually reversible.</p>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>
                      Products, categories, sales, purchases, inventory movements, suppliers,
                      expenses, and counters will be deleted after a verified backup.
                    </li>
                    <li>User accounts and auth configuration stay.</li>
                    <li>
                      Recovery requires restoring the backup folder created during this
                      operation. There is no undo button.
                    </li>
                    <li>
                      Database: <span className="font-mono">{status?.databaseName || 'unknown'}</span>
                    </li>
                  </ul>
                </div>

                <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={acknowledged}
                    disabled={busy}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                  />
                  <span>
                    I understand this will permanently delete business data after backup, and
                    that frontend confirmation cannot bypass server security checks.
                  </span>
                </label>

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeDialog}
                    disabled={busy}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    disabled={!canContinueFromWarning}
                    className="rounded-md bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:bg-rose-300"
                  >
                    Continue
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-slate-600">
                  Re-authenticate as admin and type the exact confirmation phrase. The final
                  button stays disabled until both fields are correct.
                </p>

                {dialogError ? (
                  <div className="mt-3">
                    <Alert type="error">{dialogError}</Alert>
                  </div>
                ) : null}

                <div className="mt-4 space-y-3">
                  <div>
                    <label
                      htmlFor="reset-password"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Re-enter your admin password
                    </label>
                    <input
                      id="reset-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={busy}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none ring-rose-600 focus:ring-2"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reset-phrase"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Type{' '}
                      <span className="font-mono text-rose-800">{REQUIRED_PHRASE}</span> exactly
                    </label>
                    <input
                      id="reset-phrase"
                      type="text"
                      autoComplete="off"
                      spellCheck="false"
                      value={phrase}
                      onChange={(e) => setPhrase(e.target.value)}
                      disabled={busy}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm outline-none ring-rose-600 focus:ring-2"
                      placeholder={REQUIRED_PHRASE}
                    />
                    {phrase && !phraseMatches ? (
                      <p className="mt-1 text-xs text-rose-700">
                        Phrase must match exactly (capital letters and spaces).
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    disabled={busy}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={closeDialog}
                    disabled={busy}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={
                      !serverEnabled ||
                      !acknowledged ||
                      !password ||
                      !phraseMatches ||
                      busy
                    }
                    className="rounded-md bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:bg-rose-300"
                  >
                    {busy ? 'Resetting…' : 'Reset All Data'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default SettingsPage;
