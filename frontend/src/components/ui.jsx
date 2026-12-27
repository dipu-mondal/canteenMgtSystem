import { useState } from 'react';

import { money, shortDate } from '../lib/format';

export function Card({ title, subtitle, actions, children }) {
  return (
    <section className="card">
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, tone }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function Money({ value }) {
  return <span className="money">{money(value)}</span>;
}

export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <p className="note danger">
      {error.message}
      {error.payload?.errors ? ` (${Object.values(error.payload.errors).flat()[0]})` : ''}
    </p>
  );
}

export function Table({ head, children, empty, className }) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : children;
  if (!rows || (Array.isArray(rows) && rows.length === 0)) {
    return <p className="muted">{empty ?? 'Nothing recorded yet.'}</p>;
  }

  return (
    <div className={className ? `table-wrap ${className}` : 'table-wrap'}>
      <table>
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

/** BR-25: the temporary credentials are shown once, right after creation. */
export function TemporaryCredentials({ credentials }) {
  const [copied, setCopied] = useState(false);
  if (!credentials) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`login_id: ${credentials.login_id}\npassword: ${credentials.password}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="note warning">
      <strong>Temporary credentials — hand these over now, they are shown once.</strong>
      <div className="mono">login id: {credentials.login_id}</div>
      <div className="mono">password: {credentials.password}</div>
      <p className="muted">The account must replace both on its first sign-in.</p>
      <button type="button" className="ghost" onClick={copy}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

export function StatementGrid({ statement }) {
  if (!statement) return null;

  return (
    <div className="stats">
      <Stat label="Opening" value={money(statement.opening_balance)} />
      <Stat label="Deposits" value={money(statement.total_deposits)} />
      <Stat label="Meals" value={money(statement.meal_cost)} />
      <Stat label="Fixed share" value={money(statement.fixed_cost_share)} />
      <Stat label="Carry-over credit" value={money(statement.carry_over_credit)} />
      <Stat label="Payable" value={money(statement.total_payable)} />
      <Stat label="Net balance" value={money(statement.net_balance)} tone="accent" />
    </div>
  );
}

export function DateCell({ value }) {
  return <span>{shortDate(value)}</span>;
}
