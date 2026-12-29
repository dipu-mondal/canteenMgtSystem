import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Table } from '../components/ui';
import { api } from '../lib/api';
import { shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-17 / BR-20: lifecycle overrides and cash subscription settlement per organization. */
export default function Canteens() {
  const { data, error, reload } = useApi('/super-admin/canteens');
  const [settling, setSettling] = useState(null);
  const [amount, setAmount] = useState('');
  const [expiry, setExpiry] = useState('');
  const [months, setMonths] = useState(12);
  const action = useAction();

  const canteens = data?.canteens ?? [];

  const record = async (canteen) => {
    const result = await action.run('cashSettlement', () =>
      api(`/super-admin/canteens/${canteen.id}/subscription-payments`, {
        method: 'POST',
        body: { amount: Number(amount), months: Number(months) },
      }),
    );
    if (!result.ok) return;
    setSettling(null);
    setAmount('');
    await reload();
  };

  const override = async (canteen) => {
    const result = await action.run('lifecycleOverride', () =>
      api(`/super-admin/canteens/${canteen.id}/lifecycle`, {
        method: 'PATCH',
        body: expiry ? { subscription_expires_at: expiry } : {},
      }),
    );
    if (!result.ok) return;
    setExpiry('');
    await reload();
  };

  return (
    <Card title="Organizations" subtitle="Super admin sees aggregates and subscription state, never canteen-internal ledgers.">
      <ErrorNote error={error} />
      <Table head={['Organization', 'Setup', 'Lifecycle', 'Covered until', 'Actions']} search="Search organizations" empty="No organization yet.">
        {canteens.map((canteen) => (
          <tr key={canteen.id}>
            <td>
              <strong>{canteen.name}</strong>
              <div className="muted small">{canteen.members_count ?? 0} accounts</div>
            </td>
            <td><span className={`badge ${canteen.setup_completed ? 'ok' : 'warning'}`}>{canteen.setup_completed ? 'complete' : 'pending'}</span></td>
            <td><span className="badge">{canteen.subscription_status}</span></td>
            <td>{shortDate(canteen.coverage_ends_at)}</td>
            <td className="row">
              <button type="button" className="ghost" onClick={() => setSettling(settling === canteen.id ? null : canteen.id)}>
                Record cash
              </button>
              <button type="button" className="ghost" onClick={() => override(canteen)}>
                Override dates
              </button>
              {settling === canteen.id && (
                <span className="row">
                  <Field label="Amount">
                    <input type="number" min="1" value={amount} onChange={(event) => setAmount(event.target.value)} />
                  </Field>
                  <Field label="Months">
                    <input type="number" min="1" value={months} onChange={(event) => setMonths(event.target.value)} />
                  </Field>
                  <button type="button" onClick={() => record(canteen)}>
                    Save
                  </button>
                </span>
              )}
            </td>
          </tr>
        ))}
      </Table>

      <div className="row">
        <Field label="Override: covered until (YYYY-MM-DD)">
          <input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} />
        </Field>
      </div>

      <ActionOverlays action={action} label="Organization subscription" waiting="Recording the change." />
    </Card>
  );
}
