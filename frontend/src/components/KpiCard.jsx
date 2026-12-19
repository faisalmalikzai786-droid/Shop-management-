/**
 * Compact dashboard KPI card — follows active light/dark theme.
 * accent: "default" | "warning" | "danger" | "muted"
 */
function KpiCard({
  label,
  value,
  icon: Icon,
  hint,
  badge,
  loading,
  accent = 'default',
}) {
  const iconStyles = {
    default: 'bg-[var(--app-primary-soft)] text-[var(--app-primary)]',
    warning: 'bg-[var(--app-warning-soft)] text-[var(--app-warning)]',
    danger: 'bg-[var(--app-danger-soft)] text-[var(--app-danger)]',
    muted: 'bg-[var(--app-nav-hover)] text-[var(--app-muted)]',
  };

  return (
    <article className="flex h-full min-h-[118px] flex-col justify-between rounded-[12px] border border-[var(--app-border)] bg-[var(--app-card)] p-4 shadow-[var(--app-shadow)] transition hover:border-[var(--app-primary)]/40 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--app-muted)]">
          {label}
        </p>
        {Icon ? (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              iconStyles[accent] || iconStyles.default
            }`}
          >
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </div>
        ) : null}
      </div>

      <div className="mt-3 min-w-0">
        {loading ? (
          <div className="space-y-2">
            <div className="h-8 w-32 max-w-full animate-pulse rounded-md bg-[var(--app-skeleton)]" />
            <div className="h-3 w-24 max-w-full animate-pulse rounded bg-[var(--app-skeleton)]" />
          </div>
        ) : (
          <>
            <p
              className={`truncate text-2xl font-semibold tracking-tight ${
                accent === 'muted'
                  ? 'text-[var(--app-muted)]'
                  : 'text-[var(--app-text)]'
              }`}
              title={typeof value === 'string' ? value : undefined}
            >
              {value}
            </p>
            {(hint || badge) && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {badge ? (
                  <span className="inline-flex items-center rounded-md bg-[var(--app-warning-soft)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-warning)]">
                    {badge}
                  </span>
                ) : null}
                {hint ? (
                  <p className="text-xs leading-snug text-[var(--app-muted)]">
                    {hint}
                  </p>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>
    </article>
  );
}

export default KpiCard;
