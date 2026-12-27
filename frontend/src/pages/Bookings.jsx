import { useState } from 'react';
import { Link } from 'react-router-dom';

import ActionOverlays from '../components/ActionOverlays';
import { Card, ErrorNote, Field, Stat } from '../components/ui';
import { api } from '../lib/api';
import { money, today } from '../lib/format';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

/** BR-03 / BR-05: book up to the admin's max portions per slot, within the booking window, before each slot's cut-off. */
export default function Bookings() {
  // the session gives the rules and slots; the member's own bookings and balance come from /member/bookings
  const { data, error, reload: reloadSession } = useApi('/member/session');
  const list = useApi('/member/bookings');
  const [form, setForm] = useState({ meal_date: today(), breakfast: 0, lunch: 0, dinner: 0 });
  const action = useAction();

  const reload = () => Promise.all([reloadSession(), list.reload()]);

  const session = data?.session ?? {};
  const slots = data?.enabled_slots ?? [];
  const bookings = list.data?.bookings ?? [];
  const statement = list.data?.statement ?? {};
  // Meal Management: the Org Admin's caps - the form offers only what the server will accept
  const rules = data?.rules ?? {};
  const maxFor = (slot) => rules.max_meals?.[slot] ?? 3;
  const aheadDays = rules.advance_booking_days;
  const windowNote =
    aheadDays === undefined
      ? 'Past dates stay locked.'
      : aheadDays === 0
        ? 'Booking is open for today only.'
        : `You can book up to ${aheadDays} day${aheadDays === 1 ? '' : 's'} ahead (until ${rules.last_bookable_date}).`;

  const submit = async (event) => {
    event.preventDefault();
    const result = await action.run('bookMeals', () =>
      api('/member/bookings', {
        method: 'POST',
        body: {
          meal_date: form.meal_date,
          breakfast: Number(form.breakfast),
          lunch: Number(form.lunch),
          dinner: Number(form.dinner),
        },
      }),
    );
    if (result.ok) await reload();
  };

  const cancel = async (booking) => {
    const result = await action.run('cancelBooking', () => api(`/member/bookings/${booking.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title={`Book meals · ${session.month_year ?? ''}`} subtitle={`Cut-offs lock each slot. ${windowNote}`}>
        <ErrorNote error={error ?? list.error} />
        <div className="stats">
          <Stat label="Payable" value={money(statement.total_payable)} />
          <Stat label="Paid" value={money(statement.total_deposits)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
        </div>

        {/* the min/max are the spinner's guide only: the server decides, since it keeps an
            unchanged slot of an older booking even above a cap the admin has since lowered */}
        <form className="form" onSubmit={submit} noValidate>
          <div className="grid four">
            <Field label="Date">
              <input
                type="date"
                min={data?.today}
                max={rules.last_bookable_date}
                value={form.meal_date}
                onChange={(event) => setForm({ ...form, meal_date: event.target.value })}
                required
              />
            </Field>
            {['breakfast', 'lunch', 'dinner'].map((slot) => (
              <Field key={slot} label={slot === 'breakfast' ? 'Breakfast 🍳' : slot === 'lunch' ? 'Lunch 🍛' : 'Dinner 🍽'}>
                <input
                  type="number"
                  min="0"
                  max={maxFor(slot)}
                  disabled={!slots.includes(slot)}
                  value={form[slot]}
                  onChange={(event) => setForm({ ...form, [slot]: event.target.value })}
                />
              </Field>
            ))}
          </div>
          <button type="submit" disabled={action.busy}>
            Save booking
          </button>
        </form>
        <p className="muted small">
          {slots.length === 0
            ? 'No meal slot is enabled for this organization.'
            : `Enabled slots: ${slots.join(', ')}.`}{' '}
          <Link to="/member/ledger">See the full ledger</Link>
        </p>
      </Card>

      <Card title="My bookings this session">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Breakfast</th>
                <th>Lunch</th>
                <th>Dinner</th>
                <th>Cost</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    No booking yet.
                  </td>
                </tr>
              )}
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td>{booking.meal_date}</td>
                  <td>{booking.breakfast_qty}</td>
                  <td>{booking.lunch_qty}</td>
                  <td>{booking.dinner_qty}</td>
                  <td>{money(booking.meal_cost)}</td>
                  <td>
                    <span className={`badge ${booking.status === 'ACCEPTED' ? 'ok' : booking.status === 'CANCELLED' ? 'danger' : 'warning'}`}>
                      {booking.status}
                    </span>
                  </td>
                  <td>
                    {booking.status === 'PENDING' && (
                      <button type="button" className="ghost" onClick={() => cancel(booking)}>
                        Cancel
                      </button>
                    )}
                    {booking.status === 'ACCEPTED' && <span className="muted small">locked by the manager</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ActionOverlays action={action} label="Booking" waiting="Writing the booking into your ledger." />
    </>
  );
}
