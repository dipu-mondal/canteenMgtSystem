import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Money, Table } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/**
 * BR-09 / BR-10: fixed monthly costs are split by active members and active days. A cost marked as
 * the subscription share is split the same way, and its amount goes into the Org Admin's
 * subscription fund, from which the software company is paid.
 */
export default function FixedCosts() {
  const { data, error, reload } = useApi('/fixed-costs');
  const [form, setForm] = useState({ title: '', monthly_amount: '', is_subscription: false });
  const action = useAction();

  const costs = data?.fixed_costs ?? [];
  const total = data?.total_monthly_fixed_costs ?? 0;
  const activeMembers = data?.active_members ?? 0;
  const days = data?.session?.days_in_session ?? 0;

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('fixedCostAdd', () =>
      api('/fixed-costs', { method: 'POST', body: { ...form, monthly_amount: Number(form.monthly_amount) } }),
    );
    if (!result.ok) return;
    setForm({ title: '', monthly_amount: '', is_subscription: false });
    await reload();
  };

  const remove = async (cost) => {
    const result = await action.run('fixedCostRemove', () => api(`/fixed-costs/${cost.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card
        title="Fixed costs"
        subtitle={`Total ${money(total)} ÷ ${activeMembers} active members ÷ ${days} days = ${money(
          activeMembers && days ? total / activeMembers / days : 0,
        )} per member per day`}
      >
        <ErrorNote error={error} />
        <Table head={['Title', 'Monthly amount', 'Daily share per member', 'Actions']} search="Search fixed costs" empty="No fixed cost for this session.">
          {costs.map((cost) => (
            <tr key={cost.id}>
              <td>
                {cost.title}
                {cost.is_subscription && <span className="cost-tag">Subscription</span>}
              </td>
              <td><Money value={cost.monthly_amount} /></td>
              <td>{money(cost.daily_per_member_share)}</td>
              <td>
                <button type="button" className="ghost danger" onClick={() => remove(cost)}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Add a fixed cost">
        <form className="form" onSubmit={create}>
          <div className="grid two">
            <Field label="Title">
              <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Cook salary" required />
            </Field>
            <Field label="Monthly amount">
              <input type="number" min="1" step="0.01" value={form.monthly_amount} onChange={(event) => setForm({ ...form, monthly_amount: event.target.value })} required />
            </Field>
          </div>
          <label className="cost-subscription">
            <input type="checkbox" checked={form.is_subscription} onChange={(event) => setForm({ ...form, is_subscription: event.target.checked })} />
            <span>Subscription share — goes to the Org Admin's fund</span>
          </label>
          <button type="submit" disabled={action.busy}>
            Add fixed cost
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Fixed cost" waiting="Splitting the cost over the session." />
    </>
  );
}
