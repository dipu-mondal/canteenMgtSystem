import { Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import PendingOverlay from '../components/PendingOverlay';
import {
  ACCOUNT_PATH, SUSPENDED_PATH, canVisit, isProfilePending, isSetupPending, landingPath,
} from '../lib/routing';

/**
 * BR-23 / BR-24: the guard mirrors the API. A suspended tenant never reaches a module screen, and a module outside the allowed list redirects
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

  if (module && !canVisit(session, module)) {
    return <Navigate to={landingPath(session)} replace />;
  }

  if (isSetupPending(session) && !allowPendingSetup && location.pathname !== '/admin/setup') {
    return <Navigate to="/admin/setup" replace />;
  }

  // Account Settings: a Member or Manager who never saved a profile is held on that one page
  if (isProfilePending(session) && location.pathname !== ACCOUNT_PATH) {
    return <Navigate to={ACCOUNT_PATH} replace />;
  }

  return children;
}
