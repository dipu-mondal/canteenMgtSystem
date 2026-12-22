import { Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import PendingOverlay from '../components/PendingOverlay';
import { FIRST_LOGIN_PATH, SUSPENDED_PATH, canVisit, isSetupPending, landingPath } from '../lib/routing';

/**
 * BR-23 / BR-24 / BR-25: the guard mirrors the API. Temporary credentials and suspended
 * tenants never reach a module screen, and a module outside the allowed list redirects
 * to the account's own landing screen.
 */
export default function ProtectedRoute({ module, allowPendingSetup = false, children }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PendingOverlay label="Please wait." message="Loading your workspace." />;
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (session.subscription?.login_blocked) {
    return <Navigate to={SUSPENDED_PATH} replace />;
  }

  if (session.must_change_credentials && location.pathname !== FIRST_LOGIN_PATH) {
    return <Navigate to={FIRST_LOGIN_PATH} replace />;
  }

  if (module && !canVisit(session, module)) {
    return <Navigate to={landingPath(session)} replace />;
  }

  if (isSetupPending(session) && !allowPendingSetup && location.pathname !== '/admin/setup') {
    return <Navigate to="/admin/setup" replace />;
  }

  return children;
}
