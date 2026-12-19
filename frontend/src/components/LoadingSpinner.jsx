import { LoaderCircle } from 'lucide-react';

function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
      <LoaderCircle className="h-5 w-5 animate-spin text-brand-700" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export default LoadingSpinner;
