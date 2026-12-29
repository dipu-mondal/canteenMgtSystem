import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Money, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate, today } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const blankForm = () => ({ expense_date: today(), bazar_item_id: '', quantity: '', bazar_unit_id: '', total_amount: '' });

/**
 * BR-08: bazar expenses are manager-only and feed the cash-in-hand ledger at once. The item and
 * the unit are each picked from the canteen's bazar lists (kept by the Org Admin on Bazar
 * Management) and the quantity is typed; the server writes the line, e.g. "Rice 5 kg".
 */
export default function Bazar() {
  const { data, error, reload } = useApi('/manager/bazar');
  const [form, setForm] = useState(blankForm);
  const action = useAction();

  const expenses = data?.expenses ?? [];
  const items = data?.items ?? [];
  const units = data?.units ?? [];
  const nothingToPick = items.length === 0 || units.length === 0;
  const onForm = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('bazarExpense', () =>
      api('/manager/bazar', {
        method: 'POST',
        body: {
          expense_date: form.expense_date,
          bazar_item_id: Number(form.bazar_item_id),
          quantity: Number(form.quantity),
          bazar_unit_id: Number(form.bazar_unit_id),
          total_amount: Number(form.total_amount),
        },
      }),
    );
    if (!result.ok) return;
    setForm(blankForm());
    await reload();
  };

  const remove = async (expense) => {
    const result = await action.run('bazarRemove', () => api(`/manager/bazar/${expense.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Bazar expenses" subtitle={`Total this session ${money(data?.total_bazar)}`}>
        <ErrorNote error={error} />
        <Table head={['Date', 'Items', 'Amount', 'Actions']} search="Search bazar expenses" empty="No bazar expense recorded.">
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
          {data && nothingToPick && (
            <p className="note">No bazar items or units yet. Ask the Org Admin to add them on Bazar Management.</p>
          )}
          <div className="grid bazar-expense-grid">
            <Field label="Date">
              <input type="date" value={form.expense_date} onChange={onForm('expense_date')} required />
            </Field>
            <Field label="Item">
              <select value={form.bazar_item_id} onChange={onForm('bazar_item_id')} required>
                <option value="">Pick an item</option>
                {items.map((item) => (
                  <option key={item.id} value={String(item.id)}>{item.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Quantity">
              <input type="number" min="0.01" step="0.01" value={form.quantity} onChange={onForm('quantity')} required />
            </Field>
            <Field label="Unit">
              <select value={form.bazar_unit_id} onChange={onForm('bazar_unit_id')} required>
                <option value="">Pick a unit</option>
                {units.map((unit) => (
                  <option key={unit.id} value={String(unit.id)}>{unit.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Total amount">
              <input type="number" min="1" step="0.01" value={form.total_amount} onChange={onForm('total_amount')} required />
            </Field>
          </div>
          <button type="submit" disabled={action.busy || nothingToPick}>
            Add expense
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Bazar expense" waiting="Writing the expense into the ledger." />
    </>
  );
}
