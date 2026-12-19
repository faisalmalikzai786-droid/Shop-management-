function EmptyState({ title, description, action, className = '' }) {
  return (
    <div
      className={`rounded-xl border border-dashed border-[var(--app-border)] bg-[var(--app-card)] px-6 py-12 text-center ${className}`}
    >
      <h3 className="text-base font-semibold text-[var(--app-text)]">{title}</h3>
      {description ? (
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--app-muted)]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export default EmptyState;
