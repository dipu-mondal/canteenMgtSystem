import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import DashboardAd from '../components/DashboardAd';
import NoticeBoard from '../components/NoticeBoard';
import { Card, ErrorNote, Stat } from '../components/ui';
import { money } from '../lib/format';
import { useApi } from '../lib/useApi';

/** BR-12: the member sees live payable and net balance, without asking the manager. */
export default function MemberDashboard() {
  const { session } = useAuth();
  const { data, error } = useApi('/dashboard');
  const stats = data?.stats ?? {};
  const statement = stats.statement ?? {};
  const todayPayable = stats.today_payable ?? {};

  return (
    <>
      <Card title={`Hello ${session?.user?.name ?? ''}`} subtitle={`Session ${stats.month_year ?? 'not opened'}`}>
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Opening" value={money(statement.opening_balance)} />
          <Stat label="Deposited" value={money(statement.total_deposits)} />
          <Stat label="Meals" value={money(statement.meal_cost)} />
          <Stat label="Fixed share" value={money(statement.fixed_cost_share)} />
          <Stat label="Payable" value={money(statement.total_payable)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
        </div>
        <p className="muted small">
          Today: meal {money(todayPayable.meal_cost)} + fixed {money(todayPayable.fixed_cost_share)} ={' '}
          {money(todayPayable.total)}
        </p>
      </Card>

      <div className="grid two">
        <Card title="Do it now">
          <ul className="links">
            <li><Link to="/member/bookings">Book or cancel meals</Link></li>
            <li><Link to="/member/ledger">Ledger and history</Link></li>
            <li><Link to="/member/deposits">Top up through MFS</Link></li>
            <li><Link to="/member/messages">Write to the manager</Link></li>
          </ul>
        </Card>
        <Card title="Notices">
          <NoticeBoard notices={data?.notices ?? []} compact />
        </Card>
      </div>
      <DashboardAd />
    </>
  );
}
