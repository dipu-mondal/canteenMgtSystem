import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { faMagnifyingGlass, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { money, shortDate } from '../lib/format';
import { statIcon } from '../lib/statIcons';
import './stats.css';
import './tableSearch.css';

/** The spot at the right end of a card's head where a table in the card puts its search bar. */
const CardHeadSlot = createContext(null);

/**
 * A section of a page: its head (the title, a line under it, any actions, and at the right end
 * the search bar of a table in the card), then its body.
 */
export function Card({ title, subtitle, actions, children }) {
  const [slot, setSlot] = useState(null);
  const head = Boolean(title || actions);
  return (
    <section className="card">
      {head && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          {actions}
          <div className="card-head-search" ref={setSlot} />
        </header>
      )}
      <CardHeadSlot.Provider value={head ? slot : null}>{children}</CardHeadSlot.Provider>
    </section>
  );
}

/** A summary card's icon (the label picks it, unless `icon` is given). */
export function StatIcon({ label, icon }) {
  return <FontAwesomeIcon icon={icon ?? statIcon(label)} className="stat-icon" aria-hidden="true" />;
}

/** A summary card's label. */
export function StatLabel({ label }) {
  return <span className="stat-label">{label}</span>;
}

/**
 * What a summary card holds, in two columns: its icon in the first, its label over its value,
 * centred, in the second. `title` is the value's hover text, for a value that may be cut.
 */
export function StatBody({ label, icon, title, children }) {
  return (
    <>
      <span className="stat-mark"><StatIcon label={label} icon={icon} /></span>
      <span className="stat-text">
        <StatLabel label={label} />
        <strong title={title}>{children}</strong>
      </span>
    </>
  );
}

export function Stat({ label, value, tone, icon }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <StatBody label={label} icon={icon}>{value}</StatBody>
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

/** The words a row is searched by: its cells' text, and any title a cell carries. */
const rowText = (row) => `${row.textContent} ${[...row.querySelectorAll('[title]')].map((node) => node.title).join(' ')}`.toLowerCase();

/**
 * A group's heading row (one cell across the table, like a bazar category): it shows while any
 * row of its group does. The empty-table row is not one: it holds the whole table's message.
 */
const isGroupRow = (row) => row.cells.length === 1 && row.cells[0].colSpan > 1 && !row.cells[0].classList.contains('table-empty');

/**
 * Hides the rows of a table that do not hold every word of the search (a row under a group
 * heading also holds the group's name), and the group headings left with no row under them;
 * true when the search hides every row.
 */
function filterRows(body, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = [...body.rows];
  let shown = 0;
  let total = 0;
  let group = '';
  for (const row of rows) {
    if (isGroupRow(row)) {
      group = rowText(row);
      continue;
    }
    if (row.querySelector('.table-empty')) continue;
    // a row under a group heading also answers to the group's name
    const text = `${rowText(row)} ${group}`;
    const match = words.every((word) => text.includes(word));
    row.hidden = !match;
    total += 1;
    if (match) shown += 1;
  }
  let heading = null;
  let headingHasRow = false;
  const closeGroup = () => {
    if (heading) heading.hidden = words.length > 0 && !headingHasRow;
  };
  for (const row of rows) {
    if (isGroupRow(row)) {
      closeGroup();
      heading = row;
      headingHasRow = false;
    } else if (!row.hidden) {
      headingHasRow = true;
    }
  }
  closeGroup();
  return words.length > 0 && total > 0 && shown === 0;
}

/**
 * The search bar over a table: a magnifier, the words to look for, and a cross that clears them.
 * Rows are matched as they read on screen, so every table searches the same way.
 */
export function TableSearch({ value, onChange, label }) {
  return (
    <div className="table-search" role="search">
      <FontAwesomeIcon icon={faMagnifyingGlass} className="table-search-icon" aria-hidden="true" />
      <input type="search" aria-label={label} title={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} />
      {value && (
        <span className="table-search-clear" role="button" tabIndex={0} aria-label="Clear the search" title="Clear the search" onClick={() => onChange('')} onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onChange('');
          }
        }}>
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

/**
 * A data table with its own search bar, at the right end of the container right above the
 * table: the row of `tools` (such as the pills that pick a list) when there is one, otherwise the
 * head of the card it is in; a table outside a card with no tools keeps a row of its own for it.
 * Typing hides the rows that do not match, and a line under the table says so when none is left.
 * `search` names the bar; `false` leaves it off.
 */
export function Table({ head, children, empty, className, search = 'Search this table', tools }) {
  const [query, setQuery] = useState('');
  const [noMatch, setNoMatch] = useState(false);
  const body = useRef(null);
  const slot = useContext(CardHeadSlot);
  const rows = Array.isArray(children) ? children.filter(Boolean) : children;
  const hasRows = !(!rows || (Array.isArray(rows) && rows.length === 0));

  // after every render: the rows on screen may have changed, so the search is laid on them again
  useLayoutEffect(() => {
    const none = body.current ? filterRows(body.current, query) : false;
    if (none !== noMatch) setNoMatch(none);
  });

  const field = search && hasRows && <TableSearch value={query} onChange={setQuery} label={search} />;
  // the bar joins the container right above the table: the row of tools when there is one,
  // otherwise the card's head (a table outside a card keeps a row of its own)
  const inHead = Boolean(slot && field && !tools);
  const bar = (tools || (field && !inHead)) && (
    <div className="table-tools">
      {tools}
      {!inHead && field}
    </div>
  );
  const portal = inHead ? createPortal(field, slot) : null;

  if (!hasRows) {
    return (
      <>
        {bar}
        <p className="muted">{empty ?? 'Nothing recorded yet.'}</p>
      </>
    );
  }

  return (
    <>
      {portal}
      {bar}
      <div className={className ? `table-wrap ${className}` : 'table-wrap'}>
        <table>
          <thead>
            <tr>
              {head.map((cell, index) => (
                <th key={`${index}-${cell}`}>{cell}</th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>{rows}</tbody>
        </table>
      </div>
      {noMatch && <p className="muted table-nomatch">Nothing matches “{query.trim()}”.</p>}
    </>
  );
}

/** The handed-over login id and password are shown once, right after creation. */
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
      <strong>Login details — hand these over now, they are shown once.</strong>
      <div className="mono">login id: {credentials.login_id}</div>
      <div className="mono">password: {credentials.password}</div>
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
