import { useState } from 'react';
import { faMobileScreen, faMoneyBill } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import ActionOverlays from '../components/ActionOverlays';
import AuthHintSheet from '../components/AuthHintSheet';
import { Card, ErrorNote, Stat, StatBody, Table } from '../components/ui';
import { api } from '../lib/api';
import { money, shortDate } from '../lib/format';
import { DEPOSIT_HINTS } from '../lib/hintSheets';
import useAction from '../lib/useAction';
import { useApi } from '../lib/useApi';
import './deposits.css';

const activate = (run) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    run();
  }
};

const METHOD = { CASH: { text: 'Cash', tone: 'is-cash' }, ONLINE_MFS: { text: 'Mobile banking', tone: 'is-online' } };

/** The amounts a member pays most, a tap each; the amount still owed comes first when there is one. */
const QUICK = [200, 500, 1000, 2000];

/** One unlabelled field: the icon that opens its hint, then the control named by its aria-label. */
function HintField({ hint, icon, onHint, children }) {
  const open = () => onHint(hint);
  return (
    <div className="field">
      <div className="field-wrap">
        <span className="field-icon" role="button" tabIndex={0} aria-label={`${DEPOSIT_HINTS[hint].title} help`} onClick={open} onKeyDown={activate(open)}>
          <FontAwesomeIcon icon={icon} aria-hidden="true" />
        </span>
        {children}
      </div>
    </div>
  );
}

/**
 * BR-11: the member's Deposits. A summary of the month (paid in, payable, the net balance, the
 * payments made and the last one); then the top-up — the amount, with a tap for the amount owed
 * and the usual sums, and the bKash or Nagad transaction id, beside Pay now — checked first, a
 * wrong amount marked on its field and nothing printed; then every deposit of the month in a
 * searchable table.
 */
export default function MemberDeposits() {
  const { data, error, reload } = useApi('/member/deposits');
  const [form, setForm] = useState({ amount: '', transaction_ref: '' });
  const [wrong, setWrong] = useState(false);
  const [help, setHelp] = useState(null);
  const action = useAction();

  const deposits = data?.deposits ?? [];
  const statement = data?.statement ?? {};
  const net = Number(statement.net_balance ?? 0);
  const owed = net < 0 ? Math.round(-net * 100) / 100 : 0;
  const last = deposits[0] ?? null;
  const month = data?.session?.month_year ?? 'this month';

  const setAmount = (amount) => {
    setForm((was) => ({ ...was, amount: String(amount) }));
    setWrong(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.amount || !Number.isFinite(amount) || amount < 1) {
      setWrong(true);
      return;
    }
    const result = await action.run('topUp', () =>
      api('/member/deposits', {
        method: 'POST',
        body: { amount, transaction_ref: form.transaction_ref.trim() || null },
      }),
    );
    if (!result.ok) return;
    setForm({ amount: '', transaction_ref: '' });
    await reload();
  };

  return (
    <>
      <Card title="Deposits summary" subtitle={`What you have paid into your canteen account for ${month}.`}>
        <ErrorNote error={error} />
        <div className="stats member-stats">
          <Stat label="Deposited" value={money(statement.total_deposits)} />
          <Stat label="Payable" value={money(statement.total_payable)} />
          <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
          <Stat label="Payments" value={data ? deposits.length : '—'} />
          <div className="stat stat-last">
            <StatBody label="Last deposit" title={last ? `${money(last.amount)} on ${shortDate(last.deposited_at)}` : ''}>{last ? shortDate(last.deposited_at) : '—'}</StatBody>
          </div>
        </div>
      </Card>

      <Card
        title="Top up online"
        subtitle="Pay with bKash or Nagad, then put the amount and its transaction id here. It goes into your ledger at once."
      >
        <form className="dp-form" onSubmit={submit} noValidate>
          <div className="dp-row">
            <HintField hint="amount" icon={faMoneyBill} onHint={setHelp}>
              <input
                type="number"
                min="1"
                step="0.01"
                inputMode="decimal"
                aria-label="Amount"
                title="Amount"
                placeholder="Amount in taka"
                aria-invalid={wrong}
                value={form.amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </HintField>
            <HintField hint="reference" icon={faMobileScreen} onHint={setHelp}>
              <input
                type="text"
                maxLength={120}
                aria-label="Transaction id"
                title="Transaction id"
                placeholder="bKash / Nagad transaction id"
                value={form.transaction_ref}
                onChange={(event) => setForm({ ...form, transaction_ref: event.target.value })}
              />
            </HintField>
            <button type="submit" className="members-add" disabled={action.busy}>
              Pay now
            </button>
          </div>
          <div className="dp-quick" role="group" aria-label="Quick amounts">
            {owed > 0 && (
              <span className="dp-chip is-owed" role="button" tabIndex={0} onClick={() => setAmount(owed)} onKeyDown={activate(() => setAmount(owed))}>
                Pay the due {money(owed)}
              </span>
            )}
            {QUICK.map((sum) => (
              <span
                key={sum}
                className={`dp-chip${Number(form.amount) === sum ? ' is-on' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => setAmount(sum)}
                onKeyDown={activate(() => setAmount(sum))}
              >
                {money(sum)}
              </span>
            ))}
          </div>
        </form>
      </Card>

      <Card title="My deposits" subtitle="Every payment of the month, newest first.">
        <Table head={['Sl', 'Date', 'Amount', 'Method', 'Reference']} search="Search deposits" empty="No deposit this session.">
          {deposits.map((deposit, index) => {
            const method = METHOD[deposit.method] ?? { text: deposit.method, tone: '' };
            return (
              <tr key={deposit.id}>
                <td>{index + 1}</td>
                <td>{shortDate(deposit.deposited_at)}</td>
                <td className="dp-amount">{money(deposit.amount)}</td>
                <td><span className={`dp-method ${method.tone}`}>{method.text}</span></td>
                <td className="mono small">{deposit.transaction_ref ?? '—'}</td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {help !== null && <AuthHintSheet sheet={DEPOSIT_HINTS[help]} onClose={() => setHelp(null)} />}

      <ActionOverlays action={action} label="Deposit" waiting="Posting the payment to your ledger." />
    </>
  );
}
