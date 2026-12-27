import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import DashboardAd from '../components/DashboardAd';
import NoticeBoard from '../components/NoticeBoard';
import { Card, ErrorNote, Stat } from '../components/ui';
import { money } from '../lib/format';
import { useApi } from '../lib/useApi';

/** BR-08 / BR-23: the manager's own dashboard, inside the canteen module. */
export default function ManagerDashboard() {
  const { session } = useAuth();
  const { data, error } = useApi('/dashboard');
  const stats = data?.stats ?? {};

  return (
    <>
      <Card title="Manager dashboard" subtitle={`Session ${stats.month_year ?? 'not opened'}`}>
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Pending meals today" value={stats.pending_today ?? 0} tone="warn" />
          <Stat label="Accepted today" value={stats.accepted_today ?? 0} />
          <Stat label="Headcount today" value={stats.headcount ?? 0} />
          <Stat label="Cash in hand" value={money(stats.cash_in_hand)} tone="accent" />
        </div>
      </Card>

      <div className="grid two">
        <Card title="Daily work">
          <ul className="links">
            <li><Link to="/manager/meals">Meal register</Link></li>
            <li><Link to="/manager/bazar">Bazar expenses</Link></li>
            <li><Link to="/manager/deposits">Collect a deposit</Link></li>
            <li><Link to="/manager/fixed-costs">Fixed costs</Link></li>
            <li><Link to="/reports">Financial reports</Link></li>
          </ul>
          {session?.allowed_modules?.includes('MEMBER') && (
            <p className="muted small">
              Your manager account also holds the member module: <Link to="/member/dashboard">book your own meals</Link>.
            </p>
          )}
        </Card>
        <Card title="Notices">
          <NoticeBoard notices={data?.notices ?? []} compact />
        </Card>
      </div>
      <DashboardAd />
    </>
  );
}
