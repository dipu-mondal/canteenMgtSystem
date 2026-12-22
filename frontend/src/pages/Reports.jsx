import { useAuth } from '../auth/AuthContext';
import PendingOverlay from '../components/PendingOverlay';
import { Card, Money, Stat, Table } from '../components/ui';
import { money, shortDate } from '../lib/format';
import { isReportLocked } from '../lib/routing';
import { useApi } from '../lib/useApi';

/** BR-14 report module: canteen-wide summary with per-member statements, locked in phase 3. */
export default function Reports() {
  const { session } = useAuth();
  const locked = isReportLocked(session);
  const { data, error } = useApi('/reports/canteen', !locked);

  if (locked) {
    return (
      <Card title="Reports are locked" subtitle="BR-17 phase 3: the financial report module pauses here.">
        <p className="note danger">
          Renew the subscription from the subscription screen. Daily booking, bazar and deposits keep working; only
          reports are closed until the payment is recorded.
        </p>
      </Card>
    );
  }

  if (error) return <Card title="Reports"><p className="note danger">{error.message}</p></Card>;
  if (!data) return <PendingOverlay label="Please wait." message="Loading the report." />;

  const summary = data.summary ?? {};
  const members = summary.members ?? [];

  return (
    <>
      <Card title={`Session report · ${summary.month_year ?? ''}`} subtitle={`Status ${summary.status ?? '—'}`}>
        <div className="stats">
          <Stat label="Members" value={summary.member_count ?? members.length} />
          <Stat label="Deposits" value={money(summary.total_deposits)} />
          <Stat label="Meals" value={money(summary.total_meal_cost)} />
          <Stat label="Fixed share" value={money(summary.total_fixed_cost_share)} />
          <Stat label="Payable" value={money(summary.total_payable)} />
          <Stat label="Bazar" value={money(summary.total_bazar)} />
          <Stat label="Cash in hand" value={money(summary.cash_in_hand)} tone="accent" />
        </div>
      </Card>

      <Card title="Member statements">
        <Table head={['Member', 'Opening', 'Deposits', 'Meals', 'Fixed', 'Carry-over', 'Payable', 'Net balance']} empty="No member joined this session.">
          {members.map((row) => (
            <tr key={row.user_id}>
              <td>{row.user_name}</td>
              <td>{money(row.opening_balance)}</td>
              <td>{money(row.total_deposits)}</td>
              <td>{money(row.meal_cost)}</td>
              <td>{money(row.fixed_cost_share)}</td>
              <td>{money(row.carry_over_credit)}</td>
              <td>{money(row.total_payable)}</td>
              <td><strong>{money(row.net_balance)}</strong></td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Bazar expenses">
        <Table head={['Date', 'Items', 'Amount', 'Recorded by']} empty="No bazar expense this session.">
          {(data.bazar ?? []).map((row) => (
            <tr key={row.id}>
              <td>{shortDate(row.expense_date)}</td>
              <td>{row.items_summary}</td>
              <td><Money value={row.total_amount} /></td>
              <td>{row.recorded_by ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <MyStatement />
    </>
  );
}

/** BR-14: a member (and the manager) can always read their own history. */
function MyStatement() {
  const { data, error } = useApi('/reports/me');

  if (error) return null;
  if (!data) return null;

  return (
    <Card title="My statement" subtitle="Your own rows only, across sessions.">
      <Table head={['Session', 'Opening', 'Deposits', 'Meals', 'Fixed', 'Payable', 'Net balance']} empty="Nothing yet.">
        {(data.statements ?? []).map((row) => (
          <tr key={row.session_id}>
            <td>{row.month_year}</td>
            <td>{money(row.opening_balance)}</td>
            <td>{money(row.total_deposits)}</td>
            <td>{money(row.meal_cost)}</td>
            <td>{money(row.fixed_cost_share)}</td>
            <td>{money(row.total_payable)}</td>
            <td><strong>{money(row.net_balance)}</strong></td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
