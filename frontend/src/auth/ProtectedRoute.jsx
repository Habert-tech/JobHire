// eslint-disable-next-line no-unused-vars -- Navigate is referenced in JSX.
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth';
import { getRoleRedirect, normalizeRole } from './roles';

export default function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div role="status" aria-live="polite">Loading...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const role = normalizeRole(user?.role);
  const normalizedAllowedRoles = allowedRoles?.map(normalizeRole);
  if (normalizedAllowedRoles && !normalizedAllowedRoles.includes(role)) {
    return <Navigate to={getRoleRedirect(role)} replace state={{ from: location }} />;
  }

  return children;
}
