import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Alert from './Alert';

/**
 * Requires the current user to have one of the allowed roles.
 * Frontend-only UX guard — backend still enforces authorization.
 */
function RequireRole({ roles, children }) {
  const { user, hasRole } = useAuth();

  if (!hasRole(...roles)) {
    return (
      <div className="space-y-4 py-8">
        <Alert type="error">
          You do not have permission to view this page
          {user?.role ? ` (role: ${user.role})` : ''}.
        </Alert>
        <Link to="/" className="text-sm font-medium text-brand-800 hover:underline">
          Back to home
        </Link>
      </div>
    );
  }

  return children;
}

export default RequireRole;
