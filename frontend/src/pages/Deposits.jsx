import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Money, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-11: cash deposits are recorded by the manager and post to the ledger immediately. */
export default function Deposits() {
  const { data, error, reload } = useApi('/manager/deposits');
  const roster = useApi('/manager/members');
  const [form, setForm] = useState({ user_id: '', amount: '', transaction_ref: '' });
  const action = useAction();

  const deposits = data?.deposits ?? [];
  const members = (roster.data?.members ?? []).filter((member) => member.is_active);

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('depositRecord', () =>
      api('/manager/deposits', {
        method: 'POST',
        body: {
          user_id: Number(form.user_id),
          amount: Number(form.amount),
          transaction_ref: form.transaction_ref || null,
        },
      }),
    );
    if (!result.ok) return;
    setForm({ user_id: '', amount: '', transaction_ref: '' });
    await reload();
  };

  return (
    <>
      <Card title="Deposits" subtitle="Cash collected here; members top up online themselves.">
        <ErrorNote error={error ?? roster.error} />
        <div className="stats">
          <Stat label="Cash total" value={money(data?.cash_total)} tone="accent" />
          <Stat label="Online total" value={money(data?.online_total)} />
        </div>
        <Table head={['Date', 'Member', 'Amount', 'Method', 'Reference']} search="Search deposits" empty="No deposit this session.">
          {deposits.map((deposit) => (
            <tr key={deposit.id}>
              <td>{shortDate(deposit.deposited_at)}</td>
              <td>{deposit.member_name}</td>
              <td><Money value={deposit.amount} /></td>
              <td><span className="badge">{deposit.method}</span></td>
              <td className="mono small">{deposit.transaction_ref ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Record a cash deposit">
        <form className="form" onSubmit={create}>
          <div className="grid three">
            <Field label="Member">
              <select value={form.user_id} onChange={(event) => setForm({ ...form, user_id: event.target.value })} required>
                <option value="">Select…</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount">
              <input type="number" min="1" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required />
            </Field>
            <Field label="Receipt no.">
              <input value={form.transaction_ref} onChange={(event) => setForm({ ...form, transaction_ref: event.target.value })} />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Record deposit
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Cash deposit" waiting="Writing the deposit into the ledger." />
    </>
  );
}
