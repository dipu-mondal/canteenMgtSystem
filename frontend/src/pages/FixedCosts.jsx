import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Money, Table } from '../components/ui';
import { api } from '../lib/api';
import { money } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-09 / BR-10: fixed monthly costs are split by active members and active days. */
export default function FixedCosts() {
  const { data, error, reload } = useApi('/fixed-costs');
  const [form, setForm] = useState({ title: '', monthly_amount: '' });
  const action = useAction();

  const costs = data?.fixed_costs ?? [];
  const total = data?.total_monthly_amount ?? 0;
  const activeMembers = data?.active_members ?? 0;
  const days = data?.days_in_session ?? 0;

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('fixedCostAdd', () =>
      api('/fixed-costs', { method: 'POST', body: { ...form, monthly_amount: Number(form.monthly_amount) } }),
    );
    if (!result.ok) return;
    setForm({ title: '', monthly_amount: '' });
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
        <Table head={['Title', 'Monthly amount', 'Daily share per member', 'Actions']} empty="No fixed cost for this session.">
          {costs.map((cost) => (
            <tr key={cost.id}>
              <td>{cost.title}</td>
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
          <button type="submit" disabled={action.busy}>
            Add fixed cost
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Fixed cost" waiting="Splitting the cost over the session." />
    </>
  );
}
