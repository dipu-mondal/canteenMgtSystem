import { useState } from 'react';
import { faBan, faCalendarDays, faClock, faLock, faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link } from 'react-router-dom';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Card, ErrorNote, Stat, StatBody, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, today } from '../lib/format';
import { BOOKING_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';
import './bookings.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

const MEALS = [
  { key: 'breakfast', label: 'Breakfast 🍳', name: 'Breakfast', emoji: '🍳' },
  { key: 'lunch', label: 'Lunch 🍛', name: 'Lunch', emoji: '🍛' },
  { key: 'dinner', label: 'Dinner 🍽', name: 'Dinner', emoji: '🍽' },
];

/** "21:00" as "9:00 PM". */
function clock(time) {
  const [h, m] = String(time).split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(time);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Each offered meal's cut-off, the time after which that meal of a day can no longer be booked or
 * changed: "Breakfast by 9:00 PM the day before". A meal whose cut-off for today has passed says
 * so. The line stays still.
 */
function CutoffLine({ cutoffs, status, slots, today }) {
  const items = MEALS.filter((meal) => slots.includes(meal.key) && cutoffs?.[meal.key]?.time);
  if (items.length === 0) return null;
  return (
    <p className="bk-cutoffs" aria-label="Cut-off times">
      <FontAwesomeIcon icon={faClock} aria-hidden="true" className="bk-cutoffs-icon" />
      {items.map((meal) => {
        const rule = cutoffs[meal.key];
        const closed = (status ?? []).some((row) => row.slot === meal.key && row.meal_date === today && row.locked);
        return (
          <span key={meal.key} className={`bk-cutoff${closed ? ' is-closed' : ''}`}>
            <strong>{meal.name}</strong> by {clock(rule.time)}{Number(rule.offset_days) === -1 ? ' the day before' : ''}
            {closed && <em> · closed for today</em>}
          </span>
        );
      })}
    </p>
  );
}

const STATUS = {
  PENDING: { text: 'Pending', tone: 'is-pending' },
  ACCEPTED: { text: 'Accepted', tone: 'is-accepted' },
  CANCELLED: { text: 'Cancelled', tone: 'is-cancelled' },
};

/**
 * One meal of the day, as a tile: its mark (which opens its hint), its name and the most the
 * canteen allows, and a stepper with the number in the middle. A meal the canteen does not offer
 * reads "Not offered" and takes no number. The day and Save sit under the three tiles.
 */
function MealTile({ meal, value, max, offered, onChange, onHint }) {
  const qty = Number(value) || 0;
  const step = (by) => onChange(String(Math.min(max, Math.max(0, qty + by))));
  const name = meal.name.toLowerCase();
  return (
    <div className={`bk-meal${offered ? '' : ' is-off'}${qty > 0 && offered ? ' is-on' : ''}`}>
      <div className="bk-meal-top">
        <span
          className="bk-meal-mark"
          role="button"
          tabIndex={0}
          aria-label={`${BOOKING_HINTS[meal.key].title} help`}
          onClick={() => onHint(meal.key)}
          onKeyDown={activate(() => onHint(meal.key))}
        >
          <span aria-hidden="true">{meal.emoji}</span>
        </span>
        <div className="bk-meal-text">
          <strong>{meal.name}</strong>
          <span>{offered ? `Up to ${max} a day` : 'Not offered'}</span>
        </div>
      </div>
      <div className="bk-stepper">
        <span className="bk-step" role="button" tabIndex={offered ? 0 : -1} aria-label={`One less ${name}`} aria-disabled={!offered || qty <= 0} onClick={() => offered && step(-1)} onKeyDown={activate(() => offered && step(-1))}>
          <FontAwesomeIcon icon={faMinus} aria-hidden="true" />
        </span>
        {/* the min/max are the spinner's guide only: the server decides, since it keeps an
            unchanged slot of an older booking even above a cap the admin has since lowered */}
        <input type="number" min="0" max={max} aria-label={meal.label} title={meal.label} disabled={!offered} value={value} onChange={(event) => onChange(event.target.value)} />
        <span className="bk-step" role="button" tabIndex={offered ? 0 : -1} aria-label={`One more ${name}`} aria-disabled={!offered || qty >= max} onClick={() => offered && step(1)} onKeyDown={activate(() => offered && step(1))}>
          <FontAwesomeIcon icon={faPlus} aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

/**
 * BR-03 / BR-05: the member's Meal Bookings. A summary of the month (what is payable, paid and
 * left, the bookings made and how far ahead the window runs), then the three meals as
 * tiles with a stepper each (up to the admin's max), and under them the day beside Save — then the month's bookings in a table with their status and the cancel icon while one is
 * still pending.
 */
export default function Bookings() {
  // the session gives the rules and slots; the member's own bookings and balance come from /member/bookings
  const { data, error, reload: reloadSession } = useApi('/member/session');
  const list = useApi('/member/bookings');
  // one day for the three meals; a null number shows what is already booked that day
  const blank = (date) => ({ meal_date: date, breakfast: null, lunch: null, dinner: null });
  const [form, setForm] = useState(() => blank(today()));
  const [help, setHelp] = useState(null);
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
  const live = bookings.filter((booking) => booking.status !== 'CANCELLED').length;

  // the booking already made for a day, if any (a cancelled one counts: the server keeps one per day)
  const bookedOn = (date) => bookings.find((booking) => booking.meal_date === date);
  const bookedQty = (key, date) => Number(bookedOn(date)?.[`${key}_qty`] ?? 0);
  const qtyOf = (key) => form[key] ?? String(bookedQty(key, form.meal_date));

  // the three meals of the day go together; one left as booked is unchanged to the server
  const submit = async (event) => {
    event.preventDefault();
    const body = { meal_date: form.meal_date };
    for (const meal of MEALS) body[meal.key] = Number(qtyOf(meal.key)) || 0;
    const result = await action.run('bookMeals', () => api('/member/bookings', { method: 'POST', body }));
    if (result.ok) {
      setForm(blank(form.meal_date));
      await reload();
    }
  };

  const cancel = async (booking) => {
    const result = await action.run('cancelBooking', () => api(`/member/bookings/${booking.id}`, { method: 'DELETE' }));
    if (result.ok) await reload();
  };

  return (
    <>
      <Card title="Meal Bookings summary" subtitle={`Your meals and balance for ${session.month_year ?? 'this month'}.`}>
        <ErrorNote error={error ?? list.error} />
        <div className="stats member-stats">
          <Stat label="Payable" value={money(statement.total_payable)} />
          <Stat label="Paid" value={money(statement.total_deposits)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
          <Stat label="Bookings" value={list.data ? live : '—'} />
          <div className="stat stat-last">
            <StatBody label="Book until">{aheadDays === 0 ? 'Today only' : rules.last_bookable_date ?? '—'}</StatBody>
          </div>
        </div>
      </Card>

      <Card
        title="Book a meal"
        subtitle={`Pick how many of each meal, then the day, and save. Cut-offs lock each meal. ${windowNote}`}
      >
        <CutoffLine cutoffs={session.cutoffs_json} status={data?.cutoff_status} slots={slots} today={data?.today} />
        <form className="bk-form" onSubmit={submit} noValidate>
          <div className="bk-meals">
            {MEALS.map((meal) => (
              <MealTile
                key={meal.key}
                meal={meal}
                value={qtyOf(meal.key)}
                max={maxFor(meal.key)}
                offered={slots.includes(meal.key)}
                onChange={(qty) => setForm((was) => ({ ...was, [meal.key]: qty }))}
                onHint={setHelp}
              />
            ))}
          </div>
          <div className="bk-when">
            <div className="field bk-date">
              <div className="field-wrap">
                <span className="field-icon" role="button" tabIndex={0} aria-label={`${BOOKING_HINTS.date.title} help`} onClick={() => setHelp('date')} onKeyDown={activate(() => setHelp('date'))}>
                  <FontAwesomeIcon icon={faCalendarDays} aria-hidden="true" />
                </span>
                <input
                  type="date"
                  aria-label="Meal date"
                  title="Meal date"
                  min={data?.today}
                  max={rules.last_bookable_date}
                  value={form.meal_date}
                  onChange={(event) => setForm(blank(event.target.value))}
                  required
                />
              </div>
            </div>
            <button type="submit" className="members-add" disabled={action.busy || slots.length === 0}>
              Save booking
            </button>
          </div>
          {slots.length === 0 && <p className="muted small">No meal slot is enabled for this organization.</p>}
        </form>
      </Card>

      <Card
        title="My bookings this session"
        subtitle={<>The ban icon cancels a pending booking.<Link className="bk-ledger-link" to="/member/ledger">See the full ledger</Link></>}
      >
        <Table head={['Sl', 'Date', 'Breakfast', 'Lunch', 'Dinner', 'Cost', 'Status', 'Action']} empty="No booking yet." search="Search bookings" className="table-scroll bk-table">
          {bookings.map((booking, index) => {
            const status = STATUS[booking.status] ?? { text: booking.status, tone: '' };
            return (
              <tr key={booking.id}>
                <td>{index + 1}</td>
                <td>{booking.meal_date}</td>
                <td>{booking.breakfast_qty}</td>
                <td>{booking.lunch_qty}</td>
                <td>{booking.dinner_qty}</td>
                <td>{money(booking.meal_cost)}</td>
                <td><span className={`bk-status ${status.tone}`}>{status.text}</span></td>
                <td className="row-actions">
                  {booking.status === 'PENDING' && (
                    <span className="row-icon row-icon-danger" role="button" tabIndex={0} aria-label={`Cancel the booking for ${booking.meal_date}`} title="Cancel this booking" onClick={() => cancel(booking)} onKeyDown={activate(() => cancel(booking))}>
                      <FontAwesomeIcon icon={faBan} aria-hidden="true" />
                    </span>
                  )}
                  {booking.status === 'ACCEPTED' && (
                    <span className="row-icon" aria-disabled="true" title="Locked by the manager" aria-label="Locked by the manager">
                      <FontAwesomeIcon icon={faLock} aria-hidden="true" />
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {help !== null && <AuthHintSheet sheet={BOOKING_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Booking" waiting="Writing the booking into your ledger." />
    </>
  );
}
