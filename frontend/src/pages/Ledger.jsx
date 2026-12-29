import { useState } from 'react';
import { faArrowDown, faArrowUp, faCalendarDay, faEquals, faUtensils, faWallet } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import PillSwitch from '../components/PillSwitch';

import { Card, ErrorNote, Stat, Table } from '../components/ui';
import { money, shortDate } from '../lib/format';
import { useApi } from '../lib/useApi';
import './ledger.css';

const STATUS = {
  PENDING: { text: 'Pending', tone: 'is-pending' },
  ACCEPTED: { text: 'Accepted', tone: 'is-accepted' },
  CANCELLED: { text: 'Cancelled', tone: 'is-cancelled' },
};

const METHOD = { CASH: 'Cash', ONLINE_MFS: 'Mobile banking' };

/** One line of the statement: what it is, whether it adds or takes away, and the amount. */
function Line({ label, note, sign, value }) {
  return (
    <li className={`lg-line ${sign === '+' ? 'is-in' : 'is-out'}`}>
      <span className="lg-sign" aria-hidden="true"><FontAwesomeIcon icon={sign === '+' ? faArrowUp : faArrowDown} /></span>
      <span className="lg-what">
        <strong>{label}</strong>
        <span>{note}</span>
      </span>
      <span className="lg-amount">{sign} {money(value)}</span>
    </li>
  );
}

/**
 * BR-12 / BR-14: the member's ledger for the session. A summary of the month; then the statement
 * worked out line by line — what came in (the balance carried, the deposits, any carry-over
 * credit), what went out (the meals and the share of the fixed costs) and the net balance it
 * leaves, credit or due — beside what today costs; then the session's records: two pills, Meals
 * and Deposits, over one searchable table that lists whichever is picked (Meals first). The summary stays put; all under it scrolls in its own box.
 */
export default function Ledger() {
  const { data, error } = useApi('/member/ledger');

  const statement = data?.statement ?? {};
  const today = data?.daily_payable ?? null;
  const bookings = data?.bookings ?? [];
  const deposits = data?.deposits ?? [];
  const net = Number(statement.net_balance ?? 0);
  const due = net < 0;
  const month = data?.session?.month_year ?? 'this month';
  const [shown, setShown] = useState('meals');
  const pills = (
    <PillSwitch
      label="Which records"
      value={shown}
      onChange={setShown}
      options={[
        { key: 'meals', label: 'Meals', icon: faUtensils, count: bookings.length },
        { key: 'deposits', label: 'Deposits', icon: faWallet, count: deposits.length },
      ]}
    />
  );

  return (
    <>
      <Card title="My Ledger summary" subtitle={`Your account for ${month}: what you paid, what you ate and what is left.`}>
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Deposits" value={money(statement.total_deposits)} />
          <Stat label="Meal cost" value={money(statement.meal_cost)} />
          <Stat label="Fixed share" value={money(statement.fixed_cost_share)} />
          <Stat label="Total payable" value={money(statement.total_payable)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
        </div>
      </Card>

      {/* everything under the summary scrolls in its own box when it runs past the window; the
          window itself never scrolls on this page */}
      <div className="lg-scroll">
      <Card title="How your balance is worked out" subtitle="What came in, less what went out, leaves your net balance.">
        <div className="lg-split">
          <ol className="lg-statement" aria-label="Statement">
            <Line sign="+" label="Opening balance" note="Carried from last month" value={statement.opening_balance} />
            <Line sign="+" label="Deposits" note="Paid in this month" value={statement.total_deposits} />
            <Line sign="+" label="Carry-over credit" note="Meals cancelled after the manager accepted them" value={statement.carry_over_credit} />
            <Line sign="−" label="Meal cost" note={`${statement.meals_booked ?? 0} meal${statement.meals_booked === 1 ? '' : 's'} booked at the canteen's rates`} value={statement.meal_cost} />
            <Line sign="−" label="Fixed share" note="Your part of the month's fixed costs" value={statement.fixed_cost_share} />
            <li className={`lg-total ${due ? 'is-due' : 'is-credit'}`}>
              <span className="lg-sign" aria-hidden="true"><FontAwesomeIcon icon={faEquals} /></span>
              <span className="lg-what">
                <strong>Net balance</strong>
                <span>{due ? 'You owe this to the canteen' : 'Yours to spend on meals'}</span>
              </span>
              <span className="lg-amount">
                {money(statement.net_balance)}
                <span className="lg-chip">{due ? 'Due' : 'Credit'}</span>
              </span>
            </li>
          </ol>

          <aside className="lg-today" aria-label="Today">
            <span className="lg-today-head">
              <FontAwesomeIcon icon={faCalendarDay} aria-hidden="true" />
              Today{today?.date ? ` · ${today.date}` : ''}
            </span>
            <dl>
              <div><dt>Meal cost</dt><dd>{money(today?.meal_cost)}</dd></div>
              <div><dt>Fixed share</dt><dd>{money(today?.fixed_cost_share)}</dd></div>
              <div className="lg-today-total"><dt>Payable today</dt><dd>{money(today?.total_payable)}</dd></div>
            </dl>
          </aside>
        </div>
      </Card>

      <Card
        title="My records"
        subtitle={shown === 'meals' ? 'Every day you booked this month. A cancelled day costs nothing.' : 'Every payment the canteen has from you this month, newest first.'}
      >
        {shown === 'meals' ? (
          <Table key="meals" tools={pills} head={['Sl', 'Date', 'Breakfast', 'Lunch', 'Dinner', 'Cost', 'Status', 'Carry-over']} search="Search meals" empty="No booking this session.">
            {bookings.map((booking, index) => {
              const status = STATUS[booking.status] ?? { text: booking.status, tone: '' };
              const cancelled = booking.status === 'CANCELLED';
              return (
                <tr key={booking.id}>
                  <td>{index + 1}</td>
                  <td>{booking.meal_date}</td>
                  <td>{booking.breakfast_qty}</td>
                  <td>{booking.lunch_qty}</td>
                  <td>{booking.dinner_qty}</td>
                  <td className={cancelled ? 'lg-struck' : undefined}>{money(booking.meal_cost)}</td>
                  <td><span className={`lg-status ${status.tone}`}>{status.text}</span></td>
                  <td>{Number(booking.carry_over_amount) > 0 ? money(booking.carry_over_amount) : '—'}</td>
                </tr>
              );
            })}
          </Table>
        ) : (
          <Table key="deposits" tools={pills} head={['Sl', 'Date', 'Amount', 'Method', 'Reference']} search="Search deposits" empty="No deposit this session.">
            {deposits.map((deposit, index) => (
              <tr key={deposit.id}>
                <td>{index + 1}</td>
                <td>{shortDate(deposit.deposited_at)}</td>
                <td className="lg-in">{money(deposit.amount)}</td>
                <td><span className="lg-method">{METHOD[deposit.method] ?? deposit.method}</span></td>
                <td className="mono small">{deposit.transaction_ref ?? '—'}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      </div>
    </>
  );
}
