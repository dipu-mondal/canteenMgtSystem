import { useState } from 'react';

import ActionOverlays from '../components/ActionOverlays';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, today } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-06: the manager reviews each day and toggles meals to Accepted. */
export default function Meals() {
  const { session } = useAuth();
  const [date, setDate] = useState(today());
  const { data, error, reload } = useApi(`/manager/meals?date=${date}`);
  const action = useAction();

  const bookings = data?.bookings ?? [];
  const summary = data?.summary ?? {};

  const acceptAll = async () => {
    const result = await action.run('mealAccept', () =>
      api('/manager/meals/accept', { method: 'POST', body: { date } }),
    );
    if (result.ok) await reload();
  };

  const cancel = async (booking) => {
    const result = await action.run('mealCancel', () =>
      api(`/manager/bookings/${booking.id}/cancel`, { method: 'POST' }),
    );
    if (result.ok) await reload();
  };

  return (
    <>
      <Card
        title="Meal register"
        subtitle={`Session ${session?.user?.canteen_name ?? ''} · ${money(data?.session?.breakfast_rate)} / ${money(
          data?.session?.lunch_rate,
        )} / ${money(data?.session?.dinner_rate)}`}
        actions={
          <div className="row">
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            <button type="button" onClick={acceptAll} disabled={action.busy}>
              Accept all pending
            </button>
          </div>
        }
      >
        <ErrorNote error={error} />
        <div className="stats">
          <Stat label="Pending" value={summary.pending ?? 0} tone="warn" />
          <Stat label="Accepted" value={summary.accepted ?? 0} />
          <Stat label="Breakfast" value={summary.breakfast ?? 0} />
          <Stat label="Lunch" value={summary.lunch ?? 0} />
          <Stat label="Dinner" value={summary.dinner ?? 0} />
        </div>
        <Table head={['Member', 'Breakfast', 'Lunch', 'Dinner', 'Status', 'Actions']} search="Search members" empty="Nobody booked a meal for this day.">
          {bookings.map((booking) => (
            <tr key={booking.id}>
              <td>{booking.member_name}</td>
              <td>{booking.breakfast_qty}</td>
              <td>{booking.lunch_qty}</td>
              <td>{booking.dinner_qty}</td>
              <td>
                <span className={`badge ${booking.status === 'ACCEPTED' ? 'ok' : booking.status === 'CANCELLED' ? 'danger' : 'warning'}`}>
                  {booking.status}
                </span>
              </td>
              <td>
                {booking.status !== 'CANCELLED' && (
                  <button type="button" className="ghost" onClick={() => cancel(booking)}>
                    Cancel &amp; carry over
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <ActionOverlays action={action} label="Meal register" waiting="Updating the bookings." />
    </>
  );
}
