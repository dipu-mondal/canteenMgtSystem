import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Table } from '../components/ui';
import { api } from '../lib/api';
import { monthOfNow, money, shortDate } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-02: the org admin opens the monthly session, sets prices and closes it at month end. */
export default function Sessions() {
  const { data, error, reload } = useApi('/admin/sessions');
  const [form, setForm] = useState({ month_year: monthOfNow(), breakfast_rate: 40, lunch_rate: 70, dinner_rate: 65 });
  const action = useAction();

  const sessions = data?.sessions ?? [];

  const create = async (event) => {
    event.preventDefault();
    const result = await action.run('sessionOpen', () =>
      api('/admin/sessions', {
        method: 'POST',
        body: {
          ...form,
          breakfast_rate: Number(form.breakfast_rate),
          lunch_rate: Number(form.lunch_rate),
          dinner_rate: Number(form.dinner_rate),
        },
      }),
    );
    if (result.ok) await reload();
  };

  const close = async (id) => {
    const result = await action.run('sessionClose', () => api(`/admin/sessions/${id}/close`, { method: 'POST' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Monthly sessions" subtitle="Rates and cut-offs of the open session drive every charge.">
        <ErrorNote error={error} />
        <Table head={['Month', 'Status', 'Breakfast', 'Lunch', 'Dinner', 'Members', 'Actions']} empty="No session yet — open the first one.">
          {sessions.map((session) => (
            <tr key={session.id}>
              <td>{session.month_year}</td>
              <td><span className={`badge ${session.status === 'OPEN' ? 'ok' : ''}`}>{session.status}</span></td>
              <td>{money(session.breakfast_rate)}</td>
              <td>{money(session.lunch_rate)}</td>
              <td>{money(session.dinner_rate)}</td>
              <td>{session.members_count ?? '—'}</td>
              <td>
                {session.status === 'OPEN' ? (
                  <button type="button" className="ghost" onClick={() => close(session.id)}>
                    Close &amp; carry forward
                  </button>
                ) : (
                  <span className="muted small">closed {shortDate(session.closed_at)}</span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Open a monthly session">
        <form className="form" onSubmit={create}>
          <div className="grid four">
            <Field label="Month (YYYY-MM)">
              <input value={form.month_year} onChange={(event) => setForm({ ...form, month_year: event.target.value })} required />
            </Field>
            <Field label="Breakfast">
              <input type="number" min="0" value={form.breakfast_rate} onChange={(event) => setForm({ ...form, breakfast_rate: event.target.value })} />
            </Field>
            <Field label="Lunch">
              <input type="number" min="0" value={form.lunch_rate} onChange={(event) => setForm({ ...form, lunch_rate: event.target.value })} />
            </Field>
            <Field label="Dinner">
              <input type="number" min="0" value={form.dinner_rate} onChange={(event) => setForm({ ...form, dinner_rate: event.target.value })} />
            </Field>
          </div>
          <button type="submit" disabled={action.busy}>
            Open session
          </button>
        </form>
      </Card>

      <ActionOverlays action={action} label="Monthly session" waiting="Opening the session." />
    </>
  );
}
