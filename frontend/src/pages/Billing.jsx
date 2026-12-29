import { useState } from 'react';
import { faBangladeshiTakaSign, faCalendarDays, faHashtag } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Sheet } from '../components/StaffSheet';
import { useAuth } from '../auth/AuthContext';
import { Card, ErrorNote, Money, Stat, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate } from '../lib/format';
import { PAY_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';

const EMPTY = { amount: '', months: 1, transaction_ref: '' };

const press = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

/** A field's leading icon: it opens the field's hint sheet. */
function HintIcon({ hint, icon, onHint }) {
  const open = () => onHint(hint);
  return (
    <span className="field-icon" role="button" tabIndex={0} aria-label={`${PAY_HINTS[hint].title} help`} onClick={open} onKeyDown={press(open)}>
      <FontAwesomeIcon icon={icon} aria-hidden="true" />
    </span>
  );
}

/**
 * The payment sheet's form: the amount, the months it covers and the gateway reference, each with
 * its hint icon. An amount over the fund balance takes the red mark and is not sent.
 */
function PayForm({ form, wrong, balance, busy, onChange, onHint, onSubmit }) {
  return (
    <form className="bazar-name-form fund-pay" onSubmit={onSubmit} noValidate>
      <p className="fund-sheet-balance">{`Fund balance: ${money(balance)}`}</p>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="amount" icon={faBangladeshiTakaSign} onHint={onHint} />
          <input type="number" min="1" step="0.01" aria-label="Amount" placeholder="Amount" value={form.amount} aria-invalid={wrong} onChange={onChange('amount')} />
        </div>
      </div>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="months" icon={faCalendarDays} onHint={onHint} />
          <input type="number" min="1" max="36" aria-label="Months covered" placeholder="Months covered" value={form.months} onChange={onChange('months')} />
        </div>
      </div>
      <div className="field">
        <div className="field-wrap">
          <HintIcon hint="reference" icon={faHashtag} onHint={onHint} />
          <input aria-label="Gateway reference" placeholder="Gateway reference" maxLength={120} value={form.transaction_ref} onChange={onChange('transaction_ref')} />
        </div>
      </div>
      <button type="submit" className="members-add" disabled={busy}>Pay now</button>
    </form>
  );
}

/**
 * The Org Admin's subscription fund. What the manager sets aside as the subscription share of the
 * fixed costs comes in; the Org Admin pays the software company out of it, in the payment sheet the
 * Pay from fund button opens, and never more than the fund holds.
 */
export default function Billing() {
  const { refresh } = useAuth();
  const { data, error, reload } = useApi('/admin/billing');
  const [paying, setPaying] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [wrong, setWrong] = useState(false);
  const [help, setHelp] = useState(null);
  const action = useAction();

  const billing = data?.billing ?? {};
  const fund = data?.fund ?? { received: 0, paid: 0, balance: 0, entries: [] };
  const balance = Number(fund.balance ?? 0);

  // every payment sheet opens clean: no amount, one month, no reference and no mark
  const openSheet = () => {
    setForm(EMPTY);
    setWrong(false);
    setPaying(true);
  };

  const change = (key) => (event) => {
    setForm((now) => ({ ...now, [key]: event.target.value }));
    if (key === 'amount') setWrong(false);
  };

  const pay = async (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!(amount > 0) || amount > balance) {
      setWrong(true);
      return;
    }
    const result = await action.run('billingPay', () =>
      api('/admin/billing/pay', {
        method: 'POST',
        body: { amount, months: Number(form.months), transaction_ref: form.transaction_ref || null },
      }),
    );
    if (!result.ok) {
      // the server checks the balance again: a refused amount takes the mark
      if (result.failure?.payload?.errors?.amount) setWrong(true);
      return;
    }
    setPaying(false);
    await reload();
    await refresh();
  };

  return (
    <>
      <Card title="Subscription fund" subtitle="The manager's subscription share comes in, and you pay the software company from it.">
        <ErrorNote error={error} />
        <div className="stats fund-stats">
          <Stat label="Balance" value={balance < 0 ? `Short by ${money(-balance)}` : money(balance)} tone={balance < 0 ? 'warn' : 'accent'} />
          <Stat label="Received" value={money(fund.received)} />
          <Stat label="Paid out" value={money(fund.paid)} />
          <Stat label="Covered until" value={shortDate(billing.expires_at ?? billing.free_until)} />
        </div>
      </Card>

      <Card title="Pay the software company" subtitle={`Up to ${money(Math.max(balance, 0))} from the fund.`}>
        <button type="button" className="members-add" disabled={balance <= 0} onClick={openSheet}>Pay from fund</button>
      </Card>

      <Card title="Fund statement" subtitle="Every share that came in and every payment that went out, newest first.">
        <Table head={['Date', 'Entry', 'In', 'Out', 'Balance']} search="Search the fund" empty="Nothing has come into the fund yet." className="table-scroll fund-table">
          {(fund.entries ?? []).map((entry, index) => (
            <tr key={`${entry.kind}-${entry.date}-${index}`} className={entry.kind === 'OUT' ? 'out' : 'in'}>
              <td>{shortDate(entry.date)}</td>
              <td>{entry.label}</td>
              <td>{entry.kind === 'IN' ? <Money value={entry.amount} /> : '—'}</td>
              <td>{entry.kind === 'OUT' ? <Money value={entry.amount} /> : '—'}</td>
              <td><Money value={entry.balance} /></td>
            </tr>
          ))}
        </Table>
      </Card>

      {paying && (
        <Sheet label="Payment" title="Pay the software company" onClose={() => setPaying(false)}>
          <PayForm form={form} wrong={wrong} balance={balance} busy={action.busy} onChange={change} onHint={setHelp} onSubmit={pay} />
        </Sheet>
      )}

      {help !== null && <AuthHintSheet sheet={PAY_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Subscription payment" waiting="Paying the software company from the fund." />
    </>
  );
}
