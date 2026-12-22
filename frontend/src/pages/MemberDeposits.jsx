import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Money, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-11: the member tops up through the online MFS gateway. */
export default function MemberDeposits() {
  const { data, error, reload } = useApi('/member/deposits');
  const [form, setForm] = useState({ amount: '', transaction_ref: '' });
  const action = useAction();

  const deposits = data?.deposits ?? [];
  const statement = data?.statement ?? {};

  const submit = async (event) => {
    event.preventDefault();
    const result = await action.run('topUp', () =>
      api('/member/deposits', {
        method: 'POST',
        body: { amount: Number(form.amount), transaction_ref: form.transaction_ref || null },
      }),
    );
    if (!result.ok) return;
    setForm({ amount: '', transaction_ref: '' });
    await reload();
  };

  return (
    <>
      <Card title="Top up" subtitle="Online MFS payment posts to your ledger immediately.">
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Deposited" value={money(statement.total_deposits)} />
          <Stat label="Payable" value={money(statement.total_payable)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
        </div>

        <form className="form" onSubmit={submit}>
          <div className="grid two">
            <Field label="Amount">
              <input type="number" min="1" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required />
            </Field>
            <Field label="MFS transaction id">
              <input value={form.transaction_ref} onChange={(event) => setForm({ ...form, transaction_ref: event.target.value })} placeholder="bKash / Nagad trx id" />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Pay now
          </button>
        </form>
      </Card>

      <Card title="My deposits">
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

      <ActionOverlays action={action} label="Deposit" waiting="Posting the payment to your ledger." />
    </>
  );
}
