import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import ProtectedRoute from './auth/ProtectedRoute';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Layout from './components/Layout';
import PendingOverlay from './components/PendingOverlay';
import Login from './pages/Login';
import Suspended from './pages/Suspended';
import CreateCanteen from './pages/CreateCanteen';
import DesignLab from './pages/DesignLab';
import ForgotPassword from './pages/ForgotPassword';
import AdminSetup from './pages/AdminSetup';
import AdminDashboard from './pages/AdminDashboard';
import Members from './pages/Members';
import RoleDelegation from './pages/RoleDelegation';
import StaffManagement from './pages/StaffManagement';
import BazarManagement from './pages/BazarManagement';
import MealManagement from './pages/MealManagement';
import Billing from './pages/Billing';
import AdminPopups from './pages/AdminPopups';
import Advertisements from './pages/Advertisements';
import AdminNotices from './pages/AdminNotices';
import Notices from './pages/Notices';
import MemberNotices from './pages/MemberNotices';
import MemberMessages from './pages/MemberMessages';
import MessageBox from './pages/MessageBox';
import ManagerDashboard from './pages/ManagerDashboard';
import Meals from './pages/Meals';
import Bazar from './pages/Bazar';
import Deposits from './pages/Deposits';
import FixedCosts from './pages/FixedCosts';
import StaffSalary from './pages/StaffSalary';
import MemberDashboard from './pages/MemberDashboard';
import AccountSettings from './pages/AccountSettings';
import Bookings from './pages/Bookings';
import Ledger from './pages/Ledger';
import MemberDeposits from './pages/MemberDeposits';
import Reports from './pages/Reports';
import ReportPrint from './pages/ReportPrint';
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import Canteens from './pages/Canteens';
import Revenue from './pages/Revenue';
import { landingPath } from './lib/routing';

function Home() {
  const { session, loading } = useAuth();
  if (loading) return <PendingOverlay label="Please wait." message="Loading your workspace." />;
  if (!session) return <Navigate to="/login" replace />;
  return <Navigate to={landingPath(session)} replace />;
}

function ReportsShell() {
  const { session, loading } = useAuth();
  if (loading) return <PendingOverlay label="Please wait." message="Loading your workspace." />;
  if (!session) return <Navigate to="/login" replace />;

  // the role sits on the user; a Manager on Reports keeps their own menu, not the Org Admin's
  const module = session.user?.role === 'MANAGER' ? 'MANAGER' : 'ORG_ADMIN';

  return (
    <Layout module={module}>
      <Reports />
    </Layout>
  );
}

function Module({ module, children, allowPendingSetup = false }) {
  return (
    <ProtectedRoute module={module} allowPendingSetup={allowPendingSetup}>
      <Layout module={module}>{children}</Layout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/create-canteen" element={<CreateCanteen />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/design-lab" element={<DesignLab />} />
          <Route path="/suspended" element={<Suspended />} />

          <Route
            path="/admin/setup"
            element={
              <Module module="ORG_ADMIN" allowPendingSetup>
                <AdminSetup />
              </Module>
            }
          />
          <Route path="/admin/dashboard" element={<Module module="ORG_ADMIN"><AdminDashboard /></Module>} />
          <Route path="/admin/members" element={<Module module="ORG_ADMIN"><Members /></Module>} />
          <Route path="/admin/role-delegation" element={<Module module="ORG_ADMIN"><RoleDelegation /></Module>} />
          <Route path="/admin/staff" element={<Module module="ORG_ADMIN"><StaffManagement /></Module>} />
          <Route path="/admin/bazar" element={<Module module="ORG_ADMIN"><BazarManagement /></Module>} />
          <Route path="/admin/meals" element={<Module module="ORG_ADMIN"><MealManagement /></Module>} />
          <Route path="/admin/billing" element={<Module module="ORG_ADMIN"><Billing /></Module>} />
          <Route path="/admin/advertisements" element={<Module module="ORG_ADMIN"><AdminPopups /></Module>} />
          <Route path="/admin/notices" element={<Module module="ORG_ADMIN"><AdminNotices /></Module>} />

          <Route path="/manager/dashboard" element={<Module module="MANAGER"><ManagerDashboard /></Module>} />
          <Route path="/manager/meals" element={<Module module="MANAGER"><Meals /></Module>} />
          <Route path="/manager/bazar" element={<Module module="MANAGER"><Bazar /></Module>} />
          <Route path="/manager/deposits" element={<Module module="MANAGER"><Deposits /></Module>} />
          <Route path="/manager/fixed-costs" element={<Module module="MANAGER"><FixedCosts /></Module>} />
          <Route path="/manager/staff" element={<Module module="MANAGER"><StaffSalary /></Module>} />
          <Route path="/manager/notices" element={<Module module="MANAGER"><Notices kind="canteen" /></Module>} />
          <Route path="/manager/messages" element={<Module module="MANAGER"><MessageBox /></Module>} />

          <Route path="/member/account" element={<Module module="MEMBER"><AccountSettings /></Module>} />
          <Route path="/member/dashboard" element={<Module module="MEMBER"><MemberDashboard /></Module>} />
          <Route path="/member/bookings" element={<Module module="MEMBER"><Bookings /></Module>} />
          <Route path="/member/ledger" element={<Module module="MEMBER"><Ledger /></Module>} />
          <Route path="/member/deposits" element={<Module module="MEMBER"><MemberDeposits /></Module>} />
          <Route path="/member/notices" element={<Module module="MEMBER"><MemberNotices /></Module>} />
          <Route path="/member/messages" element={<Module module="MEMBER"><MemberMessages /></Module>} />

          <Route path="/reports" element={<ProtectedRoute><ReportsShell /></ProtectedRoute>} />
          {/* the print preview stands alone: no sidebar or ribbon, only the sheet and its toolbar */}
          <Route path="/reports/print/:type" element={<ProtectedRoute><ReportPrint /></ProtectedRoute>} />

          <Route path="/super-admin/dashboard" element={<Module module="SUPER_ADMIN"><SuperAdminDashboard /></Module>} />
          <Route path="/super-admin/canteens" element={<Module module="SUPER_ADMIN"><Canteens /></Module>} />
          <Route path="/super-admin/revenue" element={<Module module="SUPER_ADMIN"><Revenue /></Module>} />
          <Route path="/super-admin/advertisements" element={<Module module="SUPER_ADMIN"><Advertisements scope="PLATFORM" /></Module>} />
          <Route path="/super-admin/notices" element={<Module module="SUPER_ADMIN"><Notices kind="platform" /></Module>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
