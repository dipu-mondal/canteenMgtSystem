import { Card, ErrorNote, Money, Stat, Table } from '../components/ui';
import { money, shortDate } from '../lib/format';
import { useApi } from '../lib/useApi';

/** BR-12 / BR-14: live payable, net balance and the deposit history of the session. */
export default function Ledger() {
  const { data, error } = useApi('/member/ledger');

  const statement = data?.statement ?? {};
  const bookings = data?.bookings ?? [];
  const deposits = data?.deposits ?? [];

  return (
    <>
      <Card title={`Ledger · ${data?.session?.month_year ?? ''}`} subtitle="Deposits minus meals and fixed share.">
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Opening (carried)" value={money(statement.opening_balance)} />
          <Stat label="Deposits" value={money(statement.total_deposits)} />
          <Stat label="Meal cost" value={money(statement.meal_cost)} />
          <Stat label="Fixed share" value={money(statement.fixed_cost_share)} />
          <Stat label="Carry-over credit" value={money(statement.carry_over_credit)} />
          <Stat label="Total payable" value={money(statement.total_payable)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
        </div>
      </Card>

      <Card title="Meals">
        <Table head={['Date', 'Breakfast', 'Lunch', 'Dinner', 'Cost', 'Status', 'Carry-over']} empty="No booking this session.">
          {bookings.map((booking) => (
            <tr key={booking.id}>
              <td>{booking.meal_date}</td>
              <td>{booking.breakfast_qty}</td>
              <td>{booking.lunch_qty}</td>
              <td>{booking.dinner_qty}</td>
              <td>{money(booking.meal_cost)}</td>
              <td>
                <span className={`badge ${booking.status === 'ACCEPTED' ? 'ok' : booking.status === 'CANCELLED' ? 'danger' : 'warning'}`}>
                  {booking.status}
                </span>
              </td>
              <td>{money(booking.carry_over_amount)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Deposits">
        <Table head={['Date', 'Amount', 'Method', 'Reference']} empty="No deposit this session.">
          {deposits.map((deposit) => (
            <tr key={deposit.id}>
              <td>{shortDate(deposit.deposited_at)}</td>
              <td><Money value={deposit.amount} /></td>
              <td><span className="badge">{deposit.method}</span></td>
              <td className="mono small">{deposit.transaction_ref ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
