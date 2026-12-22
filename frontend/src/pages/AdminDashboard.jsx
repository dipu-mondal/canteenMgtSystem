import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import NoticeBoard from '../components/NoticeBoard';
import { Card, ErrorNote, Stat } from '../components/ui';
import { money, shortDate } from '../lib/format';
import { useApi } from '../lib/useApi';

/** BR-01 / BR-16: the org admin oversees one organization only. */
export default function AdminDashboard() {
  const { session } = useAuth();
  const { data, error } = useApi('/dashboard');

  const stats = data?.stats ?? {};
  const monthSession = stats.session ?? {};
  const billing = data?.billing ?? {};

  return (
    <>
      <Card title={session?.user?.canteen_name ?? 'Organization'} subtitle={`Signed in as ${session?.user?.name ?? ''}`}>
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Members" value={stats.members ?? 0} />
          <Stat label="Managers" value={stats.managers ?? 0} />
          <Stat label="Open session" value={monthSession.month_year ?? '—'} />
          <Stat label="Deposits" value={money(monthSession.total_deposits)} />
          <Stat label="Payable" value={money(monthSession.total_payable)} />
          <Stat label="Cash in hand" value={money(monthSession.cash_in_hand)} tone="accent" />
        </div>
        <p className="muted small">
          Subscription {billing.status ?? ''} · paid {money(billing.paid_amount)} · covered until{' '}
          {shortDate(billing.expires_at)}
        </p>
      </Card>

      {!session?.setup_completed && (
        <Card title="Finish the setup">
          <p className="note">
            Open the one-time configuration to set the organization profile, meal slots, prices and cut-off times.{' '}
            <Link to="/admin/setup">Go to setup</Link>
          </p>
        </Card>
      )}

      <div className="grid two">
        <Card title="Quick links">
          <ul className="links">
            <li><Link to="/admin/sessions">Monthly sessions</Link></li>
            <li><Link to="/admin/members">Members and roles</Link></li>
            <li><Link to="/admin/billing">Subscription and payment</Link></li>
            <li><Link to="/admin/advertisements">Organization pop-ups</Link></li>
            <li><Link to="/admin/notices">Notice board</Link></li>
            <li><Link to="/reports">Financial reports</Link></li>
          </ul>
        </Card>
        <Card title="Notices">
          <NoticeBoard notices={data?.notices ?? []} compact />
        </Card>
      </div>
    </>
  );
}
