function StatusBadge({ active }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        active
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-slate-200 text-slate-700'
      }`}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export default StatusBadge;
