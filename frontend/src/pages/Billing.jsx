import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Field, Money, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-19: the org admin pays online and sees paid amount, date and expiry at once. */
export default function Billing() {
  const { refresh } = useAuth();
  const { data, error, reload } = useApi('/admin/billing');
  const [form, setForm] = useState({ amount: 12000, months: 12, transaction_ref: '' });
  const action = useAction();

  const billing = data?.billing ?? {};
  const subscription = data?.subscription ?? {};

  const pay = async (event) => {
    event.preventDefault();
    const result = await action.run('billingPay', () =>
      api('/admin/billing/pay', {
        method: 'POST',
        body: {
          amount: Number(form.amount),
          months: Number(form.months),
          transaction_ref: form.transaction_ref || null,
        },
      }),
    );
    if (!result.ok) return;
    await reload();
    await refresh();
  };

  return (
    <>
      <Card title="Subscription" subtitle="Free year, active, grace, restricted, suspended — renewed online.">
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Phase" value={subscription.subscription_status ?? '—'} />
          <Stat label="Paid amount" value={money(billing.paid_amount)} />
          <Stat label="Last payment" value={shortDate(billing.last_paid_at)} />
          <Stat label="Covered until" value={shortDate(billing.expires_at)} />
          <Stat
            label="Reports"
            value={subscription.reports_blocked ? 'locked' : 'open'}
            tone={subscription.reports_blocked ? 'warn' : 'accent'}
          />
        </div>
      </Card>

      <Card title="Pay the subscription online">
        <form className="form" onSubmit={pay}>
          <div className="grid three">
            <Field label="Amount">
              <input type="number" min="1" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required />
            </Field>
            <Field label="Months covered">
              <input type="number" min="1" max="36" value={form.months} onChange={(event) => setForm({ ...form, months: event.target.value })} required />
            </Field>
            <Field label="Gateway reference">
              <input value={form.transaction_ref} onChange={(event) => setForm({ ...form, transaction_ref: event.target.value })} />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Pay now
          </button>
        </form>
      </Card>

      <Card title="Payment history">
        <Table head={['Paid at', 'Amount', 'Method', 'Covered until']} empty="No payment recorded yet.">
          {(billing.history ?? []).map((payment) => (
            <tr key={payment.id}>
              <td>{shortDate(payment.paid_at)}</td>
              <td><Money value={payment.amount} /></td>
              <td>{payment.method}</td>
              <td>{shortDate(payment.period_end)}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <ActionOverlays action={action} label="Subscription payment" waiting="Confirming the payment." />
    </>
  );
}
