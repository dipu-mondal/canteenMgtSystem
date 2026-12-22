import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Money, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate, today } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-08: bazar expenses are manager-only and feed the cash-in-hand ledger at once. */
export default function Bazar() {
  const { data, error, reload } = useApi('/manager/bazar');
  const [form, setForm] = useState({ expense_date: today(), items_summary: '', total_amount: '' });
  const action = useAction();

  const expenses = data?.expenses ?? [];

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('bazarExpense', () =>
      api('/manager/bazar', {
        method: 'POST',
        body: { ...form, total_amount: Number(form.total_amount) },
      }),
    );
    if (!result.ok) return;
    setForm({ expense_date: today(), items_summary: '', total_amount: '' });
    await reload();
  };

  const remove = async (expense) => {
    const result = await action.run('bazarRemove', () => api(`/manager/bazar/${expense.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Bazar expenses" subtitle={`Total this session ${money(data?.total)}`}>
        <ErrorNote error={error} />
        <Table head={['Date', 'Items', 'Amount', 'Actions']} empty="No bazar expense recorded.">
          {expenses.map((expense) => (
            <tr key={expense.id}>
              <td>{shortDate(expense.expense_date)}</td>
              <td>{expense.items_summary}</td>
              <td><Money value={expense.total_amount} /></td>
              <td>
                <button type="button" className="ghost danger" onClick={() => remove(expense)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Record a bazar expense">
        <form className="form" onSubmit={create}>
          <div className="grid three">
            <Field label="Date">
              <input type="date" value={form.expense_date} onChange={(event) => setForm({ ...form, expense_date: event.target.value })} required />
            </Field>
            <Field label="Items">
              <input value={form.items_summary} onChange={(event) => setForm({ ...form, items_summary: event.target.value })} required />
            </Field>
            <Field label="Total amount">
              <input type="number" min="1" step="0.01" value={form.total_amount} onChange={(event) => setForm({ ...form, total_amount: event.target.value })} required />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Add expense
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Bazar expense" waiting="Writing the expense into the ledger." />
    </>
  );
}
