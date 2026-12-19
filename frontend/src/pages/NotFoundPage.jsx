import { Link } from 'react-router-dom';

function NotFoundPage() {
  return (
    <div className="space-y-3 py-16 text-center">
      <h1 className="text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="text-slate-600">This route is not part of Phase 1 yet.</p>
      <Link
        to="/"
        className="inline-flex rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
      >
        Back to home
      </Link>
    </div>
  );
}

export default NotFoundPage;
