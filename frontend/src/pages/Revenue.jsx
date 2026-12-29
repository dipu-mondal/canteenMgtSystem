import { Card, ErrorNote, Money, Stat, Table } from '../components/ui';
import { money } from '../lib/format';
import { useApi } from '../lib/useApi';

/** BR-20: platform revenue balance and every settlement behind it. */
export default function Revenue() {
  const { data, error } = useApi('/super-admin/revenue');
  const revenue = data?.revenue ?? {};

  return (
    <>
      <Card title="Platform revenue" subtitle="Online and cash subscription settlements.">
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Total" value={money(revenue.total_revenue)} tone="accent" />
          <Stat label="Online" value={money(revenue.online_total)} />
          <Stat label="Cash" value={money(revenue.cash_total)} />
          <Stat label="Payments" value={revenue.payment_count ?? 0} />
        </div>
      </Card>

      <Card title="By organization">
        <Table head={['Organization', 'Total', 'Cash', 'Payments']} search="Search organizations" empty="No settlement yet.">
          {(revenue.by_canteen ?? []).map((row) => (
            <tr key={row.canteen_id}>
              <td>{row.canteen_name}</td>
              <td><Money value={row.total} /></td>
              <td>{money(row.cash_total)}</td>
              <td>{row.payments}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
